"""template.html + art/*.png + shared/autosave.js -> index.html（画像を data URI で うめこむ）"""
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
ART = HERE / "art"
AUTOSAVE = HERE.parents[1] / "shared" / "autosave.js"

# atlas.png の 3x3 のならび（緑の背景）
CELLS = ["kentoA", "kentoB", "mouseA", "mouseB", "bear", "boss", "barrel", "shuriken", "chest"]
# atlas2.png の 3x3 のならび（マゼンタの背景）
CELLS2 = ["back_taichi", "back_nozomi", "back_erika", "back_yushi", "crowA", "crowB", "king", "wind", "fire"]
# atlas3.png（面ごとの ざこ敵）と atlas4.png（ボスと ぶき）。どちらも マゼンタの背景
CELLS3 = ["frogA", "frogB", "turtle", "boar", "batA", "batB", "ghost", "ninja", "guard"]
CELLS4 = ["bossFrog", "bossTengu", "bossNyudo", "arrow", "spear", "kusari", "bombIcon", "onigiri", "amulet"]
HEIGHT = {"frogA": 140, "frogB": 140, "turtle": 190, "boar": 190, "batA": 130, "batB": 130,
          "ghost": 150, "ninja": 150, "guard": 220, "bossFrog": 360, "bossTengu": 360, "bossNyudo": 360,
          "arrow": 96, "spear": 130, "kusari": 96, "bombIcon": 88, "onigiri": 96, "amulet": 110,
          "kentoA": 190, "kentoB": 190, "mouseA": 140, "mouseB": 140, "bear": 220,
          "boss": 420, "barrel": 170, "shuriken": 64, "chest": 170,
          "back_taichi": 190, "back_nozomi": 190, "back_erika": 190, "back_yushi": 190,
          "crowA": 140, "crowB": 140, "king": 440, "wind": 72, "fire": 72}
# ref-family.png の ならび（quest の player-atlas。紺の背景）
FACES = ["kento", "taichi", "nozomi", "erika", "yushi"]


def key_green(img):
    """緑の背景を 透明にする。ふちに のこる 緑みも おさえる。"""
    img = img.convert("RGBA")
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            over = g - max(r, b)
            if over > 90 and g > 140:
                px[x, y] = (0, 0, 0, 0)
            elif over > 24:
                alpha = max(0, 255 - (over - 24) * 3)
                px[x, y] = (r, max(r, b), b, min(a, alpha))
    return img


def key_magenta(img):
    """マゼンタの背景を 透明にする。ピンクや 紫の 服は のこしたいので、
    「赤と青が どちらも 緑より ずっと強い」ところだけを ぬく。"""
    img = img.convert("RGBA")
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            over = min(r, b) - g
            if over > 150 and abs(r - b) < 80:
                px[x, y] = (0, 0, 0, 0)
            elif over > 90 and abs(r - b) < 60 and r > 170:
                px[x, y] = (g + 40, g, g + 40, max(0, 255 - (over - 90) * 4))
    return img


def data_uri(img, quality=86):
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=quality, method=6)
    return "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def shrink(img, height):
    return img.resize((max(1, round(img.width * height / img.height)), height), Image.LANCZOS)


def sprites(filename, names, key, pairs):
    atlas = Image.open(ART / filename).convert("RGBA")
    cw, ch = atlas.width // 3, atlas.height // 3
    cells = {}
    for i, name in enumerate(names):
        x, y = (i % 3) * cw, (i // 3) * ch
        cells[name] = key(atlas.crop((x, y, x + cw, y + ch)))
    boxes = {n: c.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox() for n, c in cells.items()}
    # 2コマの 絵は 同じ わくで 切る（がたつき防止）
    for a, b in pairs:
        p, q = boxes[a], boxes[b]
        boxes[a] = boxes[b] = (min(p[0], q[0]), min(p[1], q[1]), max(p[2], q[2]), max(p[3], q[3]))
    return {n: data_uri(shrink(c.crop(boxes[n]), HEIGHT[n])) for n, c in cells.items()}


def background(filename):
    img = Image.open(ART / filename).convert("RGB")
    # らんかんと 川を のこすため、切らずに 540x960 へ ちぢめる
    return data_uri(img.resize((540, 960), Image.LANCZOS), 76)


def cut_out(img):
    """紺の背景を ふちから 塗りつぶして 透明にする"""
    img = img.convert("RGBA")
    w, h = img.size
    for seed in [(2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3), (w // 2, 2)]:
        ImageDraw.floodfill(img, seed, (0, 0, 0, 0), thresh=28)
    # ふちに のこる 紺色を 1〜2px けずる
    img.putalpha(img.getchannel("A").filter(ImageFilter.MinFilter(5)))
    return img.crop(img.getchannel("A").getbbox())


def hero():
    """タイトル用の けんと"""
    return data_uri(shrink(cut_out(Image.open(ART / "ref-kento.png")), 480), 90)


def faces():
    """なかま紹介に つかう 正面の 絵"""
    sheet = Image.open(ART / "ref-family.png").convert("RGBA")
    cw = sheet.width // len(FACES)
    out = {}
    for i, name in enumerate(FACES[1:], start=1):
        cell = sheet.crop((i * cw, 0, (i + 1) * cw, sheet.height))
        cell = cell.resize((cell.width * 2, cell.height * 2), Image.LANCZOS)
        out["face_" + name] = data_uri(shrink(cut_out(cell), 260))
    return out


def main():
    art = sprites("atlas.png", CELLS, key_green, [("kentoA", "kentoB"), ("mouseA", "mouseB")])
    if (ART / "atlas2.png").exists():
        art.update(sprites("atlas2.png", CELLS2, key_magenta, [("crowA", "crowB")]))
    else:
        print("注意: art/atlas2.png が ないので 代わりの 表示に なります")
    art.update(sprites("atlas3.png", CELLS3, key_magenta, [("frogA", "frogB"), ("batA", "batB")]))
    art.update(sprites("atlas4.png", CELLS4, key_magenta, []))
    for name in ["bridge", "bridge2", "bridge3", "bridge4", "bridge5"]:
        if (ART / f"{name}.png").exists():
            art[name] = background(f"{name}.png")
    art["hero"] = hero()
    art.update(faces())
    html = (HERE / "template.html").read_text(encoding="utf-8")
    out = html.replace("__AUTOSAVE__", AUTOSAVE.read_text(encoding="utf-8").rstrip()).replace("__ART__", json.dumps(art))
    (HERE / "index.html").write_text(out, encoding="utf-8", newline="\n")
    print(f"index.html: {len(out.encode('utf-8')) / 1024:.0f} KB  画像 {len(art)}点")


if __name__ == "__main__":
    main()
