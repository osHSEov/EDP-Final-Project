# Encounter observatory

The public site is available at [https://82.22.129.102/](https://82.22.129.102/). All plots run in the browser. The static files in `dist/` include the measured and filtered tracks, covariance matrices, and summaries of the notebook’s encounter simulations.

## Present offline

Double-click [Encounter Observatory Offline.html](<Encounter Observatory Offline.html>) to open it in a browser. The single file contains the plots, playback controls, styles, and measurement data. It works without internet access or a local server and can be copied to another computer by itself.

After changing anything in `dist/`, rebuild the offline copy from the final-project directory.

```sh
python3 encounter-observatory/export_offline.py
```

## Reproduce the plots

From the final-project directory, rebuild the data and serve the static files with the project environment.

```sh
uv run --locked python encounter-observatory/export_data.py
uv run --locked python -m http.server 8000 --bind 127.0.0.1 --directory encounter-observatory/dist
```

Open [the local observatory](http://127.0.0.1:8000/). The exporter runs the model and filter cells from the trusted local notebook and reuses its seeded simulation. The studio shows an extra ten forecast seconds beyond the assignment’s +50 s endpoint. Its space–time and plan plots expand the cross-track axis. The encounter lens uses equal scales and a 95% joint relative-position ellipse. The threshold probabilities use all 30,000 simulated paths per sensor. The lens displays 420 representative draws from the relative-position Gaussian.

## Deployment

The server serves the contents of `dist/` from `/srv/encounter-observatory/`. The Caddyfile, Compose file and persistent certificate state are in `/srv/encounter-observatory-config/`, outside the public directory. Caddy redirects HTTP to HTTPS and manages certificate renewal on port 443. To inspect or restart the deployment on the server, run the following from the configuration directory.

```sh
docker compose ps
docker compose logs --tail 30 web
docker compose up -d
```

To update the visualizations, replace the four files in the server’s public directory with the contents of `dist/`. Static asset changes are served immediately.
