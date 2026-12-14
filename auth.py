import os, json
from pathlib import Path
import mysql.connector
from flask import Blueprint, request, jsonify, session, send_from_directory, current_app
from werkzeug.security import generate_password_hash, check_password_hash

bp = Blueprint("auth", __name__)

def db(sql, args=(), fetch=False):
    con = mysql.connector.connect(
        host="localhost", user=os.getenv("MYSQL_USER", "root"),
        password=os.getenv("MYSQL_PASSWORD", ""), database="finance_ai")
    try:
        cur = con.cursor(dictionary=True)
        cur.execute(sql, args)
        if fetch:
            return cur.fetchall()
        con.commit()
        return cur.lastrowid
    finally:
        con.close()

def body():
    return {k: str(v).strip() for k, v in (request.get_json(silent=True) or {}).items()}

def start(user_id, name):
    session.clear()
    session.update(user_id=user_id, name=name)
    return jsonify(name=name)

@bp.route("/account.js")
def account_js():
    return send_from_directory(Path(__file__).resolve().parent, "account.js")

@bp.post("/api/signup")
def signup():
    d = body()
    if not d.get("name") or "@" not in d.get("email", "") or len(d.get("password", "")) < 8:
        return jsonify(error="Enter name, email and a password of 8+ characters."), 400
    try:
        uid = db("INSERT INTO users (name, email, password_hash) VALUES (%s,%s,%s)",
                 (d["name"], d["email"].lower(), generate_password_hash(d["password"])))
    except mysql.connector.IntegrityError:
        return jsonify(error="This email is already registered."), 400
    return start(uid, d["name"])

@bp.post("/api/login")
def login():
    d = body()
    rows = db("SELECT * FROM users WHERE email=%s", (d.get("email", "").lower(),), True)
    if not rows or not check_password_hash(rows[0]["password_hash"], d.get("password", "")):
        return jsonify(error="Wrong email or password."), 401
    return start(rows[0]["id"], rows[0]["name"])

@bp.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)

@bp.route("/api/me")
def me():
    return jsonify(name=session.get("name"))

@bp.route("/api/history")
def history():
    if "user_id" not in session:
        return jsonify(error="Please sign in."), 401
    rows = db("SELECT risk, inputs, created_at FROM history WHERE user_id=%s "
              "ORDER BY id DESC LIMIT 20", (session["user_id"],), True)
    return jsonify(items=[{"risk": r["risk"], "inputs": json.loads(r["inputs"]),
                           "date": str(r["created_at"])} for r in rows])

@bp.post("/api/feedback")
def feedback():
    d = body()
    if not d.get("message"):
        return jsonify(error="Please write a message."), 400
    db("INSERT INTO feedback (name, email, message) VALUES (%s,%s,%s)",
       (d.get("name", "")[:80], d.get("email", "")[:120], d["message"][:2000]))
    return jsonify(ok=True)

@bp.after_app_request
def save_history(response):
    if request.path == "/api/predict" and response.status_code == 200 and "user_id" in session:
        try:
            db("INSERT INTO history (user_id, risk, inputs) VALUES (%s,%s,%s)",
               (session["user_id"], response.get_json()["risk"], json.dumps(request.get_json())))
        except Exception as e:
            current_app.logger.error(e)
    return response

@bp.app_errorhandler(mysql.connector.Error)
def db_error(e):
    current_app.logger.error(e)
    return jsonify(error="Database error. Check MySQL and your .env file."), 500

def init_auth(app):
    app.secret_key = os.getenv("SECRET_KEY") or os.urandom(24)
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.register_blueprint(bp)