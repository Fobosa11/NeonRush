#!/usr/bin/env python3
"""Собирает автономный однофайловый HTML: three.js + стили + игра."""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
DIST = os.path.join(ROOT, "dist")

def read(p):
    with open(p, "r", encoding="utf-8") as f:
        return f.read()

def safe_js(js):
    # не даём браузеру закрыть тег <script> раньше времени
    return js.replace("</script", "<\\/script")

def main():
    html = read(os.path.join(SRC, "index.html"))
    three = safe_js(read(os.path.join(ROOT, "vendor", "three.min.js")))
    game = safe_js(read(os.path.join(SRC, "game.js")))

    marker_three = '<script src="../vendor/three.min.js"></script>'
    marker_game = '<script src="game.js"></script>'
    if marker_three not in html or marker_game not in html:
        sys.exit("Не найдены теги подключения скриптов в index.html")

    html = html.replace(marker_three, "<script>\n" + three + "\n</script>")
    html = html.replace(marker_game, "<script>\n" + game + "\n</script>")

    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, "NeonRush.html")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("OK", out, round(os.path.getsize(out) / 1024, 1), "KB")

if __name__ == "__main__":
    main()
