from io import BytesIO
import os
import json
import sqlite3
import uuid

from flask import Flask, jsonify, redirect, render_template, request, send_file, session, url_for
from PIL import Image, ImageOps
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.secret_key = os.environ.get("BONKS_HUES_SECRET", "dev-only-change-this-secret")
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bonks_hues.db")
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def get_db():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    with get_db() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS images (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                filename TEXT NOT NULL,
                filepath TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS palettes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                name TEXT NOT NULL,
                colors TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS saved_palettes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                image_filename TEXT NOT NULL,
                palette_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)


init_db()


def rgb_to_hex(rgb):
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def rgb_to_hsl(r, g, b):
    r, g, b = r / 255.0, g / 255.0, b / 255.0
    high, low = max(r, g, b), min(r, g, b)
    delta = high - low
    lightness = (high + low) / 2

    if delta == 0:
        hue = saturation = 0
    else:
        saturation = delta / (1 - abs(2 * lightness - 1)) if abs(2 * lightness - 1) != 1 else 0
        if high == r:
            hue = 60 * (((g - b) / delta) % 6)
        elif high == g:
            hue = 60 * ((b - r) / delta + 2)
        else:
            hue = 60 * ((r - g) / delta + 4)

    return round(hue), round(saturation * 100), round(lightness * 100)


def name_hue(h, s, l):
    if s < 8:
        if l < 20:
            return "Black"
        if l > 82:
            return "White"
        return "Gray"
    if h < 15 or h >= 345:
        return "Red"
    if h < 45:
        return "Orange"
    if h < 70:
        return "Yellow"
    if h < 165:
        return "Green"
    if h < 195:
        return "Cyan"
    if h < 255:
        return "Blue"
    if h < 290:
        return "Purple"
    if h < 345:
        return "Pink"
    return "Red"


def luminance(rgb):
    r, g, b = (channel / 255 for channel in rgb)
    linear = [channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4 for channel in (r, g, b)]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


@app.post("/api/analyze")
def analyze():
    file = request.files.get("image")
    if not file:
        return jsonify({"error": "Please upload an image."}), 400

    try:
        count = max(3, min(24, int(request.form.get("count", 6))))
    except ValueError:
        count = 6

    try:
        with Image.open(file.stream) as source:
            source.load()
            image = ImageOps.exif_transpose(source).convert("RGBA")
            image = ImageOps.contain(image, (640, 640), Image.Resampling.LANCZOS)

            background = Image.new("RGB", image.size, (255, 255, 255))
            background.paste(image, mask=image.getchannel("A"))

            quantized = background.quantize(colors=count, method=Image.Quantize.MEDIANCUT)
            palette = quantized.convert("RGB")
            pixels = list(palette.getdata())

            frequency = {}
            for pixel in pixels:
                frequency[pixel] = frequency.get(pixel, 0) + 1

            total = sum(frequency.values())
            ranked = sorted(frequency.items(), key=lambda item: item[1], reverse=True)

            colors = []
            hue_families = {}
            temperature = {"warm": 0, "cool": 0}
            value = {"dark": 0, "midtone": 0, "light": 0}

            for rgb, amount in ranked:
                h, s, l = rgb_to_hsl(*rgb)
                family = name_hue(h, s, l)
                percentage = round(amount / total * 100, 1)
                hue_families[family] = hue_families.get(family, 0) + percentage

                if h <= 70 or h >= 300:
                    temperature["warm"] += percentage
                else:
                    temperature["cool"] += percentage

                lum = luminance(rgb)
                if lum < 0.22:
                    value["dark"] += percentage
                elif lum > 0.72:
                    value["light"] += percentage
                else:
                    value["midtone"] += percentage

                colors.append({
                    "hex": rgb_to_hex(rgb),
                    "rgb": list(rgb),
                    "hsl": [h, s, l],
                    "name": family,
                    "percentage": percentage,
                })

            hue_summary = sorted(hue_families.items(), key=lambda item: item[1], reverse=True)
            dominant = hue_summary[0][0] if hue_summary else "Neutral"
            contrast_hint = "High contrast" if value["dark"] > 12 and value["light"] > 12 else "Balanced tonal range"

            return jsonify({
                "colors": colors,
                "analysis": {
                    "dominantHue": dominant,
                    "hueFamilies": [{"name": name, "percentage": round(pct, 1)} for name, pct in hue_summary],
                    "temperature": {key: round(pct, 1) for key, pct in temperature.items()},
                    "value": {key: round(pct, 1) for key, pct in value.items()},
                    "contrastHint": contrast_hint,
                    "gradient": " → ".join(color["hex"] for color in colors[:4]),
                },
            })
    except Exception as exc:
        return jsonify({"error": f"Could not analyze that image: {exc}"}), 400


@app.post("/register")
def register():
    username = request.form.get("username", "").strip()
    password = request.form.get("password", "")
    if not 3 <= len(username) <= 24:
        return render_template("auth.html", mode="register", error="Username must be 3–24 characters."), 400
    if len(password) < 6:
        return render_template("auth.html", mode="register", error="Password must be at least 6 characters."), 400

    try:
        with get_db() as connection:
            connection.execute(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                (username, generate_password_hash(password)),
            )
        session["username"] = username
        return redirect(url_for("index"))
    except sqlite3.IntegrityError:
        return render_template("auth.html", mode="register", error="That username is already taken."), 409


@app.post("/login")
def login():
    username = request.form.get("username", "").strip()
    password = request.form.get("password", "")
    with get_db() as connection:
        user = connection.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()

    if user and check_password_hash(user["password_hash"], password):
        session["username"] = user["username"]
        return redirect(url_for("index"))

    return render_template("auth.html", mode="login", error="Incorrect username or password."), 401


@app.get("/logout")
def logout():
    session.pop("username", None)
    return redirect(url_for("index"))


@app.route("/auth/<mode>")
def auth(mode):
    if mode not in ("login", "register"):
        return redirect(url_for("index"))
    return render_template("auth.html", mode=mode)


@app.route("/")
def index():
    return render_template("index.html", username=session.get("username"))


@app.post("/api/images")
def upload_image():
    if "username" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    file = request.files.get("image")
    if not file:
        return jsonify({"error": "No image provided"}), 400

    filename = file.filename
    if not filename.lower().endswith((".png", ".jpg", ".jpeg", ".gif")):
        return jsonify({"error": "Invalid image format"}), 400

    try:
        user_id = get_db().execute("SELECT id FROM users WHERE username = ?", (session["username"],)).fetchone()["id"]
        file_id = str(uuid.uuid4())
        filepath = os.path.join("uploads", f"{file_id}_{filename}")

        with get_db() as connection:
            connection.execute(
                "INSERT INTO images (user_id, filename, filepath) VALUES (?, ?, ?)",
                (user_id, filename, filepath),
            )

        file.save(filepath)
        return jsonify({"message": "Image uploaded successfully", "path": filepath}), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.get("/api/images")
def list_images():
    if "username" not in session:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        user_id = get_db().execute("SELECT id FROM users WHERE username = ?", (session["username"],)).fetchone()["id"]

        with get_db() as connection:
            images = connection.execute("SELECT * FROM images WHERE user_id = ?", (user_id,)).fetchall()

        return jsonify([{"id": img["id"], "filename": img["filename"], "path": img["filepath"]} for img in images]), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.post("/api/palettes/save")
def save_palette():
    user = current_user()
    if not user:
        return jsonify({"error": "Please sign in to save palettes."}), 401

    image = request.files.get("image")
    palette_text = request.form.get("palette")
    name = request.form.get("name", "Untitled palette").strip()[:80]
    if not image or not palette_text:
        return jsonify({"error": "Image and palette data are required."}), 400

    try:
        palette_data = json.loads(palette_text)
        with Image.open(image.stream) as source:
            source.load()

        extension = os.path.splitext(image.filename or "image")[1].lower()
        if extension not in (".jpg", ".jpeg", ".png", ".webp"):
            extension = ".png"
        filename = f"{uuid.uuid4().hex}{extension}"
        image.stream.seek(0)
        with open(os.path.join(UPLOAD_FOLDER, filename), "wb") as destination:
            destination.write(image.stream.read())

        with get_db() as connection:
            cursor = connection.execute(
                "INSERT INTO saved_palettes (user_id, name, image_filename, palette_json) VALUES (?, ?, ?, ?)",
                (user["id"], name or "Untitled palette", filename, json.dumps(palette_data)),
            )
        return jsonify({"id": cursor.lastrowid, "message": "Palette saved"})
    except Exception as exc:
        return jsonify({"error": f"Could not save palette: {exc}"}), 400


@app.get("/api/palettes")
def list_palettes():
    user = current_user()
    if not user:
        return jsonify({"error": "Please sign in."}), 401
    with get_db() as connection:
        rows = connection.execute(
            "SELECT id, name, image_filename, palette_json, created_at FROM saved_palettes WHERE user_id = ? ORDER BY created_at DESC",
            (user["id"],),
        ).fetchall()
    return jsonify({"palettes": [dict(row) for row in rows]})


@app.get("/api/palettes/<int:palette_id>")
def get_palette(palette_id):
    user = current_user()
    if not user:
        return jsonify({"error": "Please sign in."}), 401
    with get_db() as connection:
        row = connection.execute(
            "SELECT * FROM saved_palettes WHERE id = ? AND user_id = ?",
            (palette_id, user["id"]),
        ).fetchone()
    if not row:
        return jsonify({"error": "Saved palette not found."}), 404
    return jsonify({**dict(row), "palette": json.loads(row["palette_json"]), "image_url": url_for("static", filename=f"uploads/{row['image_filename']}")})


@app.post("/api/palettes/<int:palette_id>/delete")
def delete_palette(palette_id):
    user = current_user()
    if not user:
        return jsonify({"error": "Please sign in."}), 401
    with get_db() as connection:
        row = connection.execute(
            "SELECT image_filename FROM saved_palettes WHERE id = ? AND user_id = ?",
            (palette_id, user["id"]),
        ).fetchone()
        if not row:
            return jsonify({"error": "Saved palette not found."}), 404
        connection.execute("DELETE FROM saved_palettes WHERE id = ? AND user_id = ?", (palette_id, user["id"]))

    image_path = os.path.join(UPLOAD_FOLDER, row["image_filename"])
    if os.path.exists(image_path):
        os.remove(image_path)
    return jsonify({"message": "Palette deleted"})


def current_user():
    username = session.get("username")
    if not username:
        return None
    with get_db() as connection:
        return connection.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()


if __name__ == "__main__":
    app.run(debug=True)
