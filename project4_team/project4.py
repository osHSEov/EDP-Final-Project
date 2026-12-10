"""Project 4: GPS-only KF and joint GPS/RADAR EKF.
Run: python project4.py [path_to_zip_or_data_directory]
Requires numpy and matplotlib. Outputs are written beside this script.
"""
import argparse
import io
import zipfile
from pathlib import Path
import numpy as np
import matplotlib.pyplot as plt

T = 1.0
SIGMA_A, SIGMA_GPS = 0.01, 30.0
SIGMA_D, SIGMA_BETA = 20.0, 0.001
H_GPS = np.array([[1., 0, 0, 0], [0, 0, 1., 0]])
R_GPS = np.diag([SIGMA_GPS**2]*2)
R_JOINT = np.diag([SIGMA_GPS**2]*2 + [SIGMA_D**2, SIGMA_BETA**2])
P0 = np.eye(4)*1e4
POS, VEL = [0, 2], [1, 3]
OUT = Path(__file__).resolve().parent / 'Project4_results'


def load_data(path):
    def read(name):
        if path.is_file():
            with zipfile.ZipFile(path) as archive:
                matches = [n for n in archive.namelist()
                           if n.rsplit('/', 1)[-1] == name]
                if len(matches) != 1:
                    raise ValueError(f'Expected one file named {name}')
                a = np.loadtxt(io.BytesIO(archive.read(matches[0])))
        else:
            p = path / name
            if not p.exists():
                p = path / 'data' / name
            a = np.loadtxt(p)
        # Actual supplied files use two columns, not two rows.
        if a.shape == (2, 200):
            a = a.T
        if a.shape != (200, 2) or not np.isfinite(a).all():
            raise ValueError(f'Unexpected data in {name}: {a.shape}')
        return a
    return [(read(f'z{k}_GPS.txt'), read(f'z{k}_RADAR.txt'))
            for k in (1, 2)]


def model(dt):
    phi = np.array([[1., dt, 0, 0], [0, 1., 0, 0],
                    [0, 0, 1., dt], [0, 0, 0, 1.]])
    g = np.array([[dt**2/2, 0], [dt, 0], [0, dt**2/2], [0, dt]])
    return phi, SIGMA_A**2 * g @ g.T


def predict(x, p, dt=T):
    phi, q = model(dt)
    return phi @ x, phi @ p @ phi.T + q


def observation(x, joint):
    if not joint:
        return H_GPS @ x, H_GPS, R_GPS
    px, py = x[POS]
    d2 = px*px + py*py
    d = np.sqrt(d2)
    if d < 1e-9 or abs(py) < 1e-9:
        raise ValueError('Radar azimuth model is singular here')
    h = np.array([px, py, d, np.arctan(px/py)])
    H = np.vstack((H_GPS, [px/d, 0, py/d, 0],
                   [py/d2, 0, -px/d2, 0]))
    return h, H, R_JOINT


def filter_track(gps, radar, joint):
    n = len(gps)
    xf, pf = np.empty((n, 4)), np.empty((n, 4, 4))
    xp, pp = np.full_like(xf, np.nan), np.full_like(pf, np.nan)
    # The first GPS measurement initializes both filters; no double update.
    xf[0] = [gps[0, 0], 0., gps[0, 1], 0.]
    pf[0] = P0
    for i in range(1, n):
        xp[i], pp[i] = predict(xf[i-1], pf[i-1])
        h, H, R = observation(xp[i], joint)
        z = np.r_[gps[i], radar[i]] if joint else gps[i]
        S = H @ pp[i] @ H.T + R
        K = np.linalg.solve(S, H @ pp[i]).T
        xf[i] = xp[i] + K @ (z - h)
        pf[i] = (np.eye(4) - K @ H) @ pp[i]
        pf[i] = (pf[i] + pf[i].T)/2
    assert np.min(np.linalg.eigvalsh(pf)) >= -1e-8
    return xf, pf, xp, pp


def forecast(x, p, seconds=50):
    xs, ps = [x.copy()], [p.copy()]
    for _ in range(seconds):
        x, p = predict(x, p)
        xs.append(x)
        ps.append(p)
    return np.array(xs), np.array(ps)


def at_time(x, p, t):
    # Fractional final interval uses the same random acceleration model.
    if t < 0:
        raise ValueError('Closest approach is in the past')
    k = int(np.floor(t))
    for _ in range(k):
        x, p = predict(x, p)
    if t > k:
        x, p = predict(x, p, t-k)
    return x, p


def meeting(a, b):
    # Closest approach of the two mean constant-velocity forecasts.
    xa, pa = a[0][-1], a[1][-1]
    xb, pb = b[0][-1], b[1][-1]
    r, v = xa[POS]-xb[POS], xa[VEL]-xb[VEL]
    t = max(0., -r @ v / (v @ v))
    ya, ca = at_time(xa, pa, t)
    yb, cb = at_time(xb, pb, t)
    r = ya[POS] - yb[POS]
    C = ca + cb  # Independent vehicle estimation and process errors.
    # Linearize the closest-approach condition r dot v = 0.
    grad = np.zeros(4)
    grad[POS], grad[VEL] = -v/(v @ v), -r/(v @ v)
    sd_t = np.sqrt(grad @ C @ grad)
    normal = np.array([-v[1], v[0]]) / np.linalg.norm(v)
    signed_gap = normal @ r
    sd_gap = np.sqrt(normal @ C[np.ix_(POS, POS)] @ normal)
    # At the fixed nominal closest-approach time, not at a random event time.
    midpoint = (ya[POS]+yb[POS])/2
    sd_mid = np.sqrt(np.diag(C)[POS]/4)
    return t, sd_t, signed_gap, sd_gap, midpoint, sd_mid, ya, yb


def save_plot(fig, name):
    fig.tight_layout()
    fig.savefig(OUT / (name+'.png'), dpi=180, bbox_inches='tight')
    plt.close(fig)


def plots(data, tracks, forecasts, label, joint):
    colors = ['#2465a3', '#d16b28']
    fig, ax = plt.subplots(figsize=(9, 4.3))
    for k, ((gps, radar), (xf, pf, _, _), (xs, ps)) in enumerate(
            zip(data, tracks, forecasts)):
        c, name = colors[k], 'AB'[k]
        ax.scatter(*gps.T, s=8, alpha=.28, color=c, label=f'{name}: GPS')
        if joint:
            d, beta = radar.T
            ax.scatter(d*np.sin(beta), d*np.cos(beta), s=6, alpha=.22,
                       color=c, marker='x', label=f'{name}: RADAR (display)')
        ax.plot(*xf[:, POS].T, color=c, lw=1.8, label=f'{name}: filtered')
        ax.plot(*xs[:, POS].T, '--', color=c, lw=2, label=f'{name}: forecast')
        ax.scatter(*xs[-1, POS], color=c, marker='D', s=35)
    ax.set(xlabel='x, m', ylabel='y, m', title=label+' — tracking and 50 s forecast')
    ax.legend(ncol=2, fontsize=8); ax.grid(alpha=.25)
    save_plot(fig, label+'_trajectory')
    fig, ax = plt.subplots(figsize=(8, 3.5))
    for k, (_, ps) in enumerate(forecasts):
        ax.plot(np.arange(1, 51), ps[1:, 0, 0], label='Vehicle '+'AB'[k])
    ax.set(xlabel='Forecast horizon, s', ylabel='Pxx, m²',
           title=label+' — calculated prediction variance')
    ax.grid(alpha=.25); ax.legend(); save_plot(fig, label+'_variance')
    fig, axes = plt.subplots(2, 1, figsize=(8, 5.2), sharex=True)
    for k, ((_, pf, _, _), (_, ps)) in enumerate(zip(tracks, forecasts)):
        for ax, j, coord in zip(axes, POS, 'xy'):
            ax.plot(np.arange(1, 201), np.sqrt(pf[:, j, j]), color=colors[k],
                    label='AB'[k]+': filtered')
            ax.plot(np.arange(200, 251), np.sqrt(ps[:, j, j]), '--',
                    color=colors[k], label='AB'[k]+': forecast')
            ax.set_ylabel(f'SD of {coord}, m'); ax.set_yscale('log'); ax.grid(alpha=.25)
            ax.axvline(200, color='gray', lw=.8)
    axes[0].legend(ncol=2, fontsize=8); axes[-1].set_xlabel('Time since departure, s')
    fig.suptitle(label+' — calculated position errors'); save_plot(fig, label+'_errors')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data', nargs='?', type=Path,
                        default=Path(__file__).resolve().parent/'Project_4_export.zip')
    args = parser.parse_args()
    data = load_data(args.data)
    OUT.mkdir(exist_ok=True)
    results = {}
    for label, joint in [('GPS', False), ('GPS_RADAR', True)]:
        tracks = [filter_track(*d, joint) for d in data]
        fs = [forecast(xf[-1], pf[-1]) for xf, pf, _, _ in tracks]
        plots(data, tracks, fs, label, joint)
        for k, ((xf,pf,xp,pp), (xs,ps)) in enumerate(zip(tracks,fs)):
            np.savez(OUT/f'{label}_{"AB"[k]}.npz', filtered=xf, P_filtered=pf,
                     predicted=xp, P_predicted=pp, forecast=xs, P_forecast=ps)
            print(label, 'AB'[k], 'last state', xf[-1], 'forecast 50', xs[-1],
                  'SD x,y', np.sqrt(np.diag(ps[-1]))[POS])
        meet = meeting(*tracks)
        r50 = fs[0][0][-1, POS] - fs[1][0][-1, POS]
        print(label, 'separation at 50 s:', np.linalg.norm(r50))
        print(label, 'closest approach (t, SDt, signed gap, SDgap, midpoint, SDmid):', meet[:6])
        results[label] = (tracks, fs, meet)
    fig, axes = plt.subplots(2, 1, figsize=(8, 5.6), sharex=True)
    for label, (tracks, fs, meet) in results.items():
        horizon = int(np.ceil(max(60, meet[0]+10)))
        extended = [forecast(t[0][-1], t[1][-1], horizon) for t in tracks]
        relative = extended[0][0][:, POS]-extended[1][0][:, POS]
        cov = extended[0][1]+extended[1][1]
        for ax, j, coord in zip(axes, POS, 'xy'):
            delta = relative[:, POS.index(j)]
            sd = np.sqrt(cov[:,j,j]); time = np.arange(horizon+1)
            line, = ax.plot(time, delta, label=label)
            ax.fill_between(time, delta-1.96*sd, delta+1.96*sd,
                            alpha=.13, color=line.get_color())
            ax.axhline(0, color='black', lw=.7); ax.axvline(50,color='gray',ls=':')
            ax.set_ylabel(f'Δ{coord}, m'); ax.grid(alpha=.2)
    axes[0].legend(); axes[-1].set_xlabel('Seconds after last measurement')
    fig.suptitle('Relative coordinates and marginal 95% intervals')
    save_plot(fig, 'meeting')
    print('Outputs:', OUT)


if __name__ == '__main__':
    main()
