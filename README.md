# Forecasting the meeting of two vehicles

The [notebook](final_project.ipynb) reconstructs the motion of two cargo vehicles from 200 seconds of GPS and radar measurements and predicts their closest approach. The [assignment brief](<3_Forecasting the meeting of two moving vehicles_GPS_RADAR_COORD.pdf>) and all four [measurement files](<data 3/>) are included in this directory.

## Run the notebook

Run these commands from this directory. The Python version is pinned in `.python-version`, and `uv.lock` records the dependency versions.

```sh
uv sync --locked
uv run --locked jupyter lab final_project.ipynb
```

In JupyterLab, choose **Run → Run All Cells**. In an editor such as VS Code, select the kernel from this directory’s `.venv`.

## Explore the observatory

Open the [live observatory](https://82.22.129.102/) or serve the bundled copy locally.

```sh
uv run --locked python -m http.server 8000 --bind 127.0.0.1 --directory encounter-observatory/dist
```

Open [localhost:8000](http://127.0.0.1:8000/). After changing the analysis or measurements, regenerate the plot data with `uv run --locked python encounter-observatory/export_data.py`. The [observatory guide](encounter-observatory/README.md) covers the plots and deployment.
