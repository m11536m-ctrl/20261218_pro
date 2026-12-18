from flask import Flask, render_template, url_for

app = Flask(__name__)

PHOTOS = (
    ("aurora.jpg", "冰島極光", "冰島・斯奈山半島", "夜空中的綠色極光映照著冰島的山脈"),
    ("lake.jpg", "群山之間", "義大利・布萊埃斯湖", "晨光落在多洛米蒂山脈與平靜的湖面上"),
    ("desert.jpg", "沙丘與光影", "納米比亞・索蘇斯鹽沼", "沙漠中的沙丘與稀疏的樹木"),
    ("coast.jpg", "霧中的海岸", "美國・帕洛斯維德斯", "薄霧下的海岸懸崖與太平洋浪花"),
)


@app.get("/")
def gallery():
    photos = [
        {"src": url_for("static", filename=f"images/{file}"), "name": name, "place": place, "alt": alt}
        for file, name, place, alt in PHOTOS
    ]
    return render_template("index.html", photos=photos)


@app.get("/healthz")
def health():
    return {"status": "ok"}


def main() -> None:
    app.run(host="127.0.0.1", port=5000)
