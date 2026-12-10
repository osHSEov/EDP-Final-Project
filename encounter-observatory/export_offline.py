"""Package the current observatory assets into an HTML file for offline use."""

from pathlib import Path


ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"


def inline_asset(content, tag):
    if f"</{tag}" in content.lower():
        raise ValueError(f"The inline {tag} asset contains a closing tag")
    return f"<{tag}>\n{content}\n</{tag}>"


def main():
    html = (DIST / "index.html").read_text(encoding="utf-8")
    css = (DIST / "style.css").read_text(encoding="utf-8")
    script = (DIST / "app.js").read_text(encoding="utf-8")
    mission = (DIST / "mission.json").read_text(encoding="utf-8").replace("<", "\\u003c")
    assets = {
        '<link rel="stylesheet" href="style.css">': inline_asset(css, "style"),
        '<script defer src="app.js"></script>': "",
        "</body>": (
            f'<script id="mission-data" type="application/json">\n{mission}</script>\n'
            + inline_asset(script, "script")
            + "\n</body>"
        ),
    }
    for placeholder, content in assets.items():
        if html.count(placeholder) != 1:
            raise ValueError(f"Expected one occurrence of {placeholder}")
        html = html.replace(placeholder, content, 1)
    (ROOT / "Encounter Observatory Offline.html").write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()
