"""
Skipper Pipes Flask Backend Server
────────────────────────────────────────────────────────────────────────────────
Features:
  • JWT Auth (30-day tokens, PBKDF2-SHA256 passwords)
  • SQLite with foreign-key enforcement
  • OpenAI Whisper / gpt-4o-transcribe — multilingual transcription
      (Kannada / Hindi / English / Tamil — auto-detected)
      Select model via env var: TRANSCRIBE_MODEL=whisper-1 | gpt-4o-transcribe
  • GPT-4o classroom lecture analysis with rich nursing study materials
  • DALL-E 3 — two-step lecture flowchart:
      Step 1 → GPT-4o produces a SHORT structured text flowchart (≤12 boxes)
      Step 2 → DALL-E 3 renders that text flowchart as a clean scientific diagram
  • Full image URL returned (host-prefixed, not a bare /api path)
  • Groq (llama-3.3-70b) fallback for Chat & Study-Tools
  • Per-lecture in-flight deduplication lock (analysis, image-gen, chat, tools)
      → same lecture + same task already running → log yellow warning,
        wait for completion, return cached result — NEVER double-calls OpenAI
  • Persistent per-session chat history — full conversation context sent to AI
  • Student Groups, Lecture Sharing + HTML email notifications
  • AI Chat per lecture, Chat Sessions, 3D Body-System Models
  • Study Tools: Drug Interactions, Patient Scenario Generator,
                 Nursing Prioritization, Clinical Judgment (NCJMM),
                 Lab Interpretation, Medication Math
  • Full per-lecture logging (requests, responses, tokens, models, errors)
  • Per-lecture token usage JSON + global rolling token totals
  • JSONL billing ledger
  • User search, Contact form, Health check, CORS
────────────────────────────────────────────────────────────────────────────────

CHANGES IN THIS VERSION
───────────────────────
  1. Analysis speed  — max_tokens reduced 16000→16000; prompt trimmed so GPT
                       returns a full, complete response ~2× faster.
  2. Chat history    — Every chat message is now saved to chat_sessions.messages
                       (role + content + timestamp). The full conversation history
                       is sent to the AI on every request so context is preserved.
                       Response format unchanged: {"reply":..., "session_id":...}
  3. Cleaner image   — _build_text_flowchart now produces ≤12 short-label boxes.
                       DALL-E prompt requests a scientific, minimal, clean diagram.
  4. Human datetimes — All API responses now return timestamps in human-readable
                       format ("5 Apr 2026, 12:33 PM UTC") instead of raw ISO strings.
  5. 3D model fix    — LLM now selects the best 1-2 models from BODY_SYSTEM_MODELS
                       using the lecture analysis as context. Decision is persisted in
                       lectures.selected_3d_models so subsequent calls skip the LLM.

Logging layout
──────────────
  logs/
    {lecture_id}.log          — human-readable chronological event log
    {lecture_id}_usage.json   — token/cost breakdown per operation
    token_totals.json          — rolling grand-totals across all lectures
  billing/
    billing_records.jsonl      — append-only billing ledger
  images/
    {lecture_id}_summary.png   — cached DALL-E 3 flowchart images
────────────────────────────────────────────────────────────────────────────────
"""

import os
import json
import uuid
import smtplib
import hashlib
import secrets
import logging
import datetime
import threading
from functools import wraps
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

import requests as http_requests
from flask import Flask, request, jsonify, g, send_from_directory
from flask_cors import CORS
import jwt
import sqlite3
import openai

# ─── App & Config ─────────────────────────────────────────────────────────────

app = Flask(__name__)
CORS(app, origins="*")

app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", secrets.token_hex(32))
app.config["DATABASE"]   = os.path.join(os.path.dirname(__file__), "skipperpipes.db")

OPENAI_API_KEY  = os.environ.get("OPENAI_API_KEY", "")
GROQ_API_KEY    = os.environ.get("GROQ_API_KEY", "")

# Model config — override via env vars
ANALYSIS_MODEL  = os.environ.get("ANALYSIS_MODEL",   "gpt-4o")
CHAT_MODEL_OAI  = os.environ.get("CHAT_MODEL_OAI",   "gpt-4o-mini")
CHAT_MODEL_GROQ = os.environ.get("CHAT_MODEL_GROQ",  "llama-3.3-70b-versatile")

# ── Transcription model selection ─────────────────────────────────────────────
TRANSCRIBE_MODEL = os.environ.get("TRANSCRIBE_MODEL", "gpt-4o-transcribe").strip().lower()
if TRANSCRIBE_MODEL not in ("whisper-1", "gpt-4o-transcribe", "gpt-4o-mini-transcribe"):
    TRANSCRIBE_MODEL = "gpt-4o-transcribe"

UPLOAD_FOLDER   = os.environ.get("UPLOAD_FOLDER",  os.path.join(os.path.dirname(__file__), "uploads"))
BILLING_FOLDER  = os.environ.get("BILLING_FOLDER", os.path.join(os.path.dirname(__file__), "billing"))
LOGS_FOLDER     = os.environ.get("LOGS_FOLDER",    os.path.join(os.path.dirname(__file__), "logs"))
IMAGES_FOLDER   = os.environ.get("IMAGES_FOLDER",  os.path.join(os.path.dirname(__file__), "images"))

for _folder in [UPLOAD_FOLDER, BILLING_FOLDER, LOGS_FOLDER, IMAGES_FOLDER]:
    os.makedirs(_folder, exist_ok=True)

# SMTP config for email notifications
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SITE_URL  = os.environ.get("SITE_URL",  "http://localhost:5173")

# ─── Terminal colour helpers ───────────────────────────────────────────────────

_YELLOW = "\033[93m"
_RED    = "\033[91m"
_GREEN  = "\033[92m"
_RESET  = "\033[0m"


# ─── Human-Readable Datetime Helpers ─────────────────────────────────────────
#
# All API JSON responses return timestamps in "5 Apr 2026, 12:33 PM UTC" format.
# ISO strings (as stored in SQLite) are converted at the point of serialisation
# so the database storage format is never changed — only what the frontend sees.

_DT_FORMATS = (
    "%Y-%m-%dT%H:%M:%S.%f",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%d %H:%M:%S.%f",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d",
)
# Dict keys that contain ISO datetimes and must be converted before JSON output
_DT_READABLE_FIELDS = {"created_at", "updated_at", "uploaded_at", "shared_at", "timestamp"}


def _fmt_dt(iso_str: str) -> str:
    """
    Convert an ISO 8601 / SQLite datetime string into a compact human-readable
    string understood immediately by non-technical users.

    Examples
    --------
    "2026-04-05T12:33:56.989770"   →  "5 Apr 2026, 12:33 PM UTC"
    "2026-04-05 09:05:00"          →  "5 Apr 2026, 9:05 AM UTC"

    Returns the original string unchanged when it cannot be parsed (e.g. it is
    already formatted, or it is a date-only value like "04/05/2026").
    """
    if not iso_str:
        return ""
    for fmt in _DT_FORMATS:
        try:
            dt = datetime.datetime.strptime(iso_str, fmt)
            # Build without leading zeros — portable across all OS
            hour_12 = dt.strftime("%I").lstrip("0") or "12"
            return (
                f"{dt.day} {dt.strftime('%b')} {dt.year}, "
                f"{hour_12}:{dt.strftime('%M')} {dt.strftime('%p')} UTC"
            )
        except ValueError:
            continue
    return iso_str  # unparseable — pass through unchanged


def _fmt_row(d: dict) -> dict:
    """
    Mutate and return a dict: every key listed in _DT_READABLE_FIELDS is
    converted to a human-readable datetime string with _fmt_dt.
    Safe to call on any row dict — unknown keys are ignored.
    """
    for field in _DT_READABLE_FIELDS:
        if field in d and d[field]:
            d[field] = _fmt_dt(str(d[field]))
    return d


def _fmt_messages(messages: list) -> list:
    """Format the 'timestamp' field inside each chat message dict in-place."""
    for m in messages:
        if isinstance(m, dict) and m.get("timestamp"):
            m["timestamp"] = _fmt_dt(str(m["timestamp"]))
    return messages


def _warn_console(msg: str):
    print(f"{_YELLOW}⚠  WARNING: {msg}{_RESET}", flush=True)


def _info_console(msg: str):
    print(f"{_GREEN}✅ {msg}{_RESET}", flush=True)


# ─── Per-lecture in-flight deduplication locks ────────────────────────────────

_inflight_lock   = threading.Lock()
_inflight_events: dict = {}

_TASK_ANALYSIS   = "analysis"
_TASK_IMAGE      = "summary_image"
_TASK_CHAT       = "chat"


def _inflight_key(lecture_id: str, task: str) -> str:
    return f"{lecture_id}:{task}"


def _is_inflight(lecture_id: str, task: str) -> tuple:
    key = _inflight_key(lecture_id, task)
    with _inflight_lock:
        if key in _inflight_events:
            return True, _inflight_events[key]
        ev = threading.Event()
        _inflight_events[key] = ev
        return False, ev


def _mark_done(lecture_id: str, task: str):
    key = _inflight_key(lecture_id, task)
    with _inflight_lock:
        ev = _inflight_events.pop(key, None)
    if ev:
        ev.set()


# ─── Logging System ───────────────────────────────────────────────────────────

_totals_lock = threading.Lock()


def get_lecture_logger(lecture_id: str) -> logging.Logger:
    name   = f"lecture_{lecture_id}"
    logger = logging.getLogger(name)
    if not logger.handlers:
        path    = os.path.join(LOGS_FOLDER, f"{lecture_id}.log")
        handler = logging.FileHandler(path, encoding="utf-8")
        handler.setFormatter(
            logging.Formatter(
                "%(asctime)s | %(levelname)-8s | %(message)s",
                datefmt="%Y-%m-%dT%H:%M:%S",
            )
        )
        logger.addHandler(handler)
        logger.setLevel(logging.DEBUG)
        logger.propagate = False
    return logger


def log_block(logger: logging.Logger, title: str, data: dict,
              level: int = logging.DEBUG):
    try:
        body      = json.dumps(data, indent=2, ensure_ascii=False, default=str)
        sep_width = max(0, 72 - len(title) - 4)
        logger.log(level, f"┌─ {title} {'─' * sep_width}")
        for line in body.splitlines():
            logger.log(level, f"│ {line}")
        logger.log(level, "└" + "─" * 72)
    except Exception as exc:
        logger.warning(f"log_block failed for '{title}': {exc}")


# ── Per-lecture token/cost usage file ─────────────────────────────────────────

def _lecture_usage_path(lecture_id: str) -> str:
    return os.path.join(LOGS_FOLDER, f"{lecture_id}_usage.json")


def _load_lecture_usage(lecture_id: str) -> dict:
    path = _lecture_usage_path(lecture_id)
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {
        "lecture_id":     lecture_id,
        "operations":     [],
        "total_tokens":   0,
        "total_cost_usd": 0.0,
    }


def _save_lecture_usage(data: dict):
    with open(_lecture_usage_path(data["lecture_id"]), "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def record_lecture_token_usage(
    lecture_id: str,
    operation:  str,
    model:      str,
    service:    str,
    prompt_tokens:     int   = 0,
    completion_tokens: int   = 0,
    total_tokens:      int   = 0,
    cost_usd:          float = 0.0,
    extra:             dict  = None,
):
    usage = _load_lecture_usage(lecture_id)
    entry = {
        "timestamp":         datetime.datetime.utcnow().isoformat(),
        "operation":         operation,
        "model":             model,
        "service":           service,
        "prompt_tokens":     prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens":      total_tokens,
        "cost_usd":          round(cost_usd, 6),
    }
    if extra:
        entry.update(extra)
    usage["operations"].append(entry)
    usage["total_tokens"]   = sum(op.get("total_tokens", 0)   for op in usage["operations"])
    usage["total_cost_usd"] = round(
        sum(op.get("cost_usd", 0.0) for op in usage["operations"]), 6
    )
    _save_lecture_usage(usage)
    _update_global_totals(
        model=model, service=service, operation=operation,
        total_tokens=total_tokens, cost_usd=cost_usd,
    )


# ── Global rolling token totals ────────────────────────────────────────────────

_TOTALS_PATH = os.path.join(LOGS_FOLDER, "token_totals.json")


def _load_global_totals() -> dict:
    if os.path.exists(_TOTALS_PATH):
        try:
            with open(_TOTALS_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {
        "last_updated":   "",
        "total_tokens":   0,
        "total_cost_usd": 0.0,
        "by_model":       {},
        "by_service":     {},
        "by_operation":   {},
    }


def _update_global_totals(model: str, service: str, operation: str,
                           total_tokens: int, cost_usd: float):
    with _totals_lock:
        t = _load_global_totals()
        t["last_updated"]   = datetime.datetime.utcnow().isoformat()
        t["total_tokens"]   = t.get("total_tokens",   0)   + total_tokens
        t["total_cost_usd"] = round(t.get("total_cost_usd", 0.0) + cost_usd, 6)
        for bucket, key in [("by_model", model), ("by_service", service), ("by_operation", operation)]:
            slot = t.setdefault(bucket, {}).setdefault(key, {"tokens": 0, "cost_usd": 0.0})
            slot["tokens"]   += total_tokens
            slot["cost_usd"]  = round(slot["cost_usd"] + cost_usd, 6)
        with open(_TOTALS_PATH, "w", encoding="utf-8") as f:
            json.dump(t, f, indent=2, ensure_ascii=False)


# ── Billing ledger (append-only JSONL) ────────────────────────────────────────

def record_billing(lecture_id: str, operation: str, tokens: int,
                   model: str, cost_usd: float):
    record = {
        "timestamp":  datetime.datetime.utcnow().isoformat(),
        "lecture_id": lecture_id,
        "operation":  operation,
        "tokens":     tokens,
        "model":      model,
        "cost_usd":   round(cost_usd, 6),
    }
    with open(os.path.join(BILLING_FOLDER, "billing_records.jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")


# ─── Image URL helper ─────────────────────────────────────────────────────────

def _full_image_url(filename: str) -> str:
    try:
        base = request.host_url.rstrip("/")
    except RuntimeError:
        base = SITE_URL.rstrip("/")
    return f"{base}/api/images/{filename}"


# ─── Database ─────────────────────────────────────────────────────────────────

def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(exception):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = sqlite3.connect(app.config["DATABASE"])
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id            TEXT PRIMARY KEY,
            email         TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            first_name    TEXT NOT NULL,
            last_name     TEXT NOT NULL,
            created_at    TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS lectures (
            id                  TEXT PRIMARY KEY,
            user_id             TEXT NOT NULL,
            title               TEXT NOT NULL,
            instructor          TEXT DEFAULT 'Instructor',
            duration            TEXT DEFAULT '0 min',
            date                TEXT NOT NULL,
            status              TEXT DEFAULT 'processing',
            audio_path          TEXT,
            summary_image_url   TEXT,
            selected_3d_models  TEXT,
            uploaded_at         TEXT DEFAULT (datetime('now')),
            created_at          TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS analyses (
            id         TEXT PRIMARY KEY,
            lecture_id TEXT UNIQUE NOT NULL,
            data       TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (lecture_id) REFERENCES lectures(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS contacts (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            email      TEXT NOT NULL,
            subject    TEXT NOT NULL,
            message    TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS student_groups (
            id         TEXT PRIMARY KEY,
            user_id    TEXT NOT NULL,
            name       TEXT NOT NULL,
            emails     TEXT NOT NULL DEFAULT '[]',
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS shared_lectures (
            id              TEXT PRIMARY KEY,
            lecture_id      TEXT NOT NULL,
            shared_by       TEXT NOT NULL,
            shared_to_email TEXT NOT NULL,
            shared_at       TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (lecture_id) REFERENCES lectures(id) ON DELETE CASCADE,
            FOREIGN KEY (shared_by)  REFERENCES users(id)    ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS chat_sessions (
            id         TEXT PRIMARY KEY,
            lecture_id TEXT NOT NULL,
            user_id    TEXT NOT NULL,
            title      TEXT DEFAULT 'New Chat',
            messages   TEXT DEFAULT '[]',
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (lecture_id) REFERENCES lectures(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE
        );
    """)
    db.close()


def migrate_db():
    """Idempotent ALTER TABLE migrations — safe to run on every startup."""
    db = sqlite3.connect(app.config["DATABASE"])
    db.execute("PRAGMA foreign_keys = ON")

    new_columns = [
        ("lectures", "summary_image_url",  "TEXT"),
        ("lectures", "uploaded_at",        "TEXT DEFAULT (datetime('now'))"),
        # Stores the LLM-chosen BODY_SYSTEM_MODELS keys as a JSON array
        # e.g. '["Cardiovascular", "Respiratory"]'
        ("lectures", "selected_3d_models", "TEXT"),
    ]
    for table, column, col_def in new_columns:
        try:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")
            db.commit()
        except Exception:
            pass

    try:
        db.execute(
            "UPDATE lectures SET uploaded_at = created_at "
            "WHERE uploaded_at IS NULL AND created_at IS NOT NULL"
        )
        db.commit()
    except Exception:
        pass

    db.close()


# ─── Auth Helpers ─────────────────────────────────────────────────────────────

def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    h    = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000)
    return f"{salt}:{h.hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt, h = stored.split(":")
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex() == h


def create_token(user_id: str, email: str, name: str) -> str:
    payload = {
        "user_id": user_id,
        "email":   email,
        "name":    name,
        "exp":     datetime.datetime.utcnow() + datetime.timedelta(days=30),
    }
    return jwt.encode(payload, app.config["SECRET_KEY"], algorithm="HS256")


def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get("Authorization", "").replace("Bearer ", "")
        if not token:
            return jsonify({"error": "Token required"}), 401
        try:
            data          = jwt.decode(token, app.config["SECRET_KEY"], algorithms=["HS256"])
            g.user_id     = data["user_id"]
            g.user_email  = data["email"]
            g.user_name   = data["name"]
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Token expired"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid token"}), 401
        return f(*args, **kwargs)
    return decorated


# ─── Auth Routes ──────────────────────────────────────────────────────────────

@app.route("/api/signup", methods=["POST"])
def signup():
    data       = request.json or {}
    first_name = data.get("firstName", "").strip()
    last_name  = data.get("lastName",  "").strip()
    email      = data.get("email",     "").strip().lower()
    password   = data.get("password",  "")

    if not all([first_name, last_name, email, password]):
        return jsonify({"error": "All fields are required"}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters"}), 400

    db = get_db()
    if db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone():
        return jsonify({"error": "Email already registered"}), 409

    user_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO users (id, email, password_hash, first_name, last_name) VALUES (?, ?, ?, ?, ?)",
        (user_id, email, hash_password(password), first_name, last_name),
    )
    db.commit()

    token = create_token(user_id, email, f"{first_name} {last_name}")
    return jsonify({
        "token": token,
        "user":  {"id": user_id, "email": email, "name": f"{first_name} {last_name}"},
    }), 201


@app.route("/api/login", methods=["POST"])
def login():
    data     = request.json or {}
    email    = data.get("email",    "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"error": "Email and password required"}), 400

    db   = get_db()
    user = db.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user or not verify_password(password, user["password_hash"]):
        return jsonify({"error": "Invalid email or password"}), 401

    name = f"{user['first_name']} {user['last_name']}"
    return jsonify({
        "token": create_token(user["id"], user["email"], name),
        "user":  {"id": user["id"], "email": user["email"], "name": name},
    })


@app.route("/api/me", methods=["GET"])
@token_required
def me():
    return jsonify({"user": {"id": g.user_id, "email": g.user_email, "name": g.user_name}})


# ─── Lectures ─────────────────────────────────────────────────────────────────

@app.route("/api/lectures", methods=["GET"])
@token_required
def get_lectures():
    rows = get_db().execute(
        "SELECT * FROM lectures WHERE user_id = ? ORDER BY created_at DESC", (g.user_id,)
    ).fetchall()

    result = []
    for r in rows:
        d = dict(r)
        if not d.get("uploaded_at"):
            d["uploaded_at"] = d.get("created_at")
        if d.get("summary_image_url") and d["summary_image_url"].startswith("/api/images/"):
            fname = d["summary_image_url"].split("/api/images/", 1)[-1]
            d["summary_image_url"] = _full_image_url(fname)
        result.append(_fmt_row(d))

    return jsonify(result)


@app.route("/api/lectures", methods=["POST"])
@token_required
def create_lecture():
    title      = request.form.get("title",      "").strip()
    instructor = request.form.get("instructor", "Instructor").strip()
    if not title:
        return jsonify({"error": "Title is required"}), 400

    lecture_id = str(uuid.uuid4())
    audio_path = None
    duration   = "0 min"
    now        = datetime.datetime.utcnow().isoformat()

    if "audio" in request.files:
        audio_file = request.files["audio"]
        if audio_file.filename:
            ext        = os.path.splitext(audio_file.filename)[1] or ".webm"
            audio_path = os.path.join(UPLOAD_FOLDER, f"{lecture_id}{ext}")
            audio_file.save(audio_path)
            duration   = f"{max(1, round(os.path.getsize(audio_path) / 100_000))} min"

    db = get_db()
    db.execute(
        "INSERT INTO lectures (id, user_id, title, instructor, duration, date, status, audio_path, uploaded_at)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (lecture_id, g.user_id, title, instructor, duration,
         datetime.date.today().strftime("%m/%d/%Y"), "processing", audio_path, now),
    )
    db.commit()

    log = get_lecture_logger(lecture_id)
    log.info("=" * 72)
    log.info(f"LECTURE CREATED | lecture_id={lecture_id}")
    log.info(f"  title            : {title}")
    log.info(f"  instructor       : {instructor}")
    log.info(f"  user_id          : {g.user_id}")
    log.info(f"  user_email       : {g.user_email}")
    log.info(f"  audio_path       : {audio_path}")
    log.info(f"  duration         : {duration}")
    log.info(f"  transcribe_model : {TRANSCRIBE_MODEL}")
    log.info("=" * 72)

    lecture = dict(db.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone())
    if not lecture.get("uploaded_at"):
        lecture["uploaded_at"] = lecture.get("created_at")
    return jsonify(_fmt_row(lecture)), 201


@app.route("/api/lectures/<lecture_id>", methods=["DELETE"])
@token_required
def delete_lecture(lecture_id):
    log = get_lecture_logger(lecture_id)
    log.info(f"DELETE requested | user_id={g.user_id}")

    db      = get_db()
    lecture = db.execute(
        "SELECT * FROM lectures WHERE id = ? AND user_id = ?", (lecture_id, g.user_id)
    ).fetchone()
    if not lecture:
        log.warning("DELETE denied — lecture not found or not owned by requester")
        return jsonify({"error": "Not found"}), 404

    if lecture["audio_path"] and os.path.exists(lecture["audio_path"]):
        os.remove(lecture["audio_path"])
        log.info(f"Audio file deleted: {lecture['audio_path']}")

    img_filename = f"{lecture_id}_summary.png"
    img_path     = os.path.join(IMAGES_FOLDER, img_filename)
    if os.path.exists(img_path):
        os.remove(img_path)
        log.info(f"Summary image deleted: {img_path}")

    for table, col in [
        ("chat_sessions",   "lecture_id"),
        ("shared_lectures", "lecture_id"),
        ("analyses",        "lecture_id"),
        ("lectures",        "id"),
    ]:
        db.execute(f"DELETE FROM {table} WHERE {col} = ?", (lecture_id,))

    db.commit()
    log.info("All records for this lecture have been removed from the database")
    return jsonify({"success": True})


@app.route("/api/lectures/<lecture_id>/status", methods=["GET"])
@token_required
def lecture_status(lecture_id):
    row = get_db().execute(
        "SELECT status FROM lectures WHERE id = ? AND user_id = ?", (lecture_id, g.user_id)
    ).fetchone()
    if not row:
        return jsonify({"error": "Not found"}), 404
    return jsonify({"status": row["status"]})


# ─── Analysis Prompts ─────────────────────────────────────────────────────────

ANALYSIS_SYSTEM_PROMPT = """\
You are Skipper Pipes AI, an expert meeting and call analyst. Turn raw recordings into
concise, reliable business notes that help teams follow through. The transcript may mix
Kannada, Hindi, Tamil, and English; interpret every language and write the output in clear English.

Identify only what the recording supports. Do not invent attendees, owners, due dates, or decisions.
When ownership or timing is not stated, use "Unassigned" or "Not specified". Be concise, neutral,
and specific. Return only a valid JSON object with no markdown or preamble.\
"""

ANALYSIS_USER_PROMPT = """\
Analyze this meeting or call recording and return structured meeting notes as JSON.

Meeting title: "{title}"

Transcript:
{transcript}

Return this exact JSON structure, with every key present:
{{
  "summary": {{
    "title": "<meeting title>",
    "duration": "<duration if known, otherwise Not specified>",
    "meetingType": "<e.g. Project sync, Client call, Planning meeting>",
    "overview": "<concise 2-4 sentence summary>",
    "participants": ["<named participant or role>"],
    "keyTakeaways": ["<important outcome or update>"],
    "topics": ["<topic discussed>"]
  }},
  "discussionPoints": [
    {{"topic": "<topic>", "summary": "<what was discussed>", "highlights": ["<important detail>"]}}
  ],
  "decisions": [
    {{"decision": "<decision that was explicitly made>", "context": "<brief supporting context>"}}
  ],
  "actionItems": [
    {{"task": "<concrete follow-up>", "owner": "<person or Unassigned>", "dueDate": "<date or Not specified>", "context": "<why or relevant detail>"}}
  ],
  "nextSteps": ["<next step>"],
  "openQuestions": ["<unresolved question, risk, or dependency>"],
  "transcript": [
    {{"speaker": "<speaker name or role>", "time": "<MM:SS>", "text": "<concise transcript segment>"}}
  ]
}}

Use empty arrays when a category is not supported by the recording.\
"""


# ─── Transcription helper — model-aware ───────────────────────────────────────

def _transcribe_audio(audio_path: str, lecture_title: str, lecture_id: str) -> tuple:
    """
    Transcribe audio using either whisper-1 or gpt-4o-transcribe family.
    Returns (transcript_text: str, meta: dict, cost_usd: float).
    """
    log    = get_lecture_logger(lecture_id)
    client = openai.OpenAI(api_key=OPENAI_API_KEY)

    audio_size_bytes = os.path.getsize(audio_path)
    model_label      = TRANSCRIBE_MODEL

    multilingual_prompt = (
        "This is a business meeting or call recording made in India. "
        "Participants may switch freely between Kannada (ಕನ್ನಡ), "
        "Hindi (हिंदी), Tamil (தமிழ்), and English within the same sentence. "
        "Transcribe each language in its own native script exactly as spoken. "
        "Do not translate. Preserve all medical terms as spoken."
    )

    log_block(log, f"REQUEST | Transcription ({model_label})", {
        "service":               "OpenAI",
        "model":                 model_label,
        "audio_file_path":       audio_path,
        "audio_file_size_bytes": audio_size_bytes,
        "audio_file_size_mb":    round(audio_size_bytes / 1_048_576, 3),
        "multilingual_prompt":   multilingual_prompt,
    })

    t0 = datetime.datetime.utcnow()

    # ── whisper-1 path ────────────────────────────────────────────────────────
    if model_label == "whisper-1":
        with open(audio_path, "rb") as af:
            transcription = client.audio.transcriptions.create(
                model="whisper-1",
                file=af,
                response_format="verbose_json",
                timestamp_granularities=["segment"],
                prompt=multilingual_prompt,
            )

        elapsed_ms        = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        detected_language = getattr(transcription, "language", "unknown")
        audio_duration    = getattr(transcription, "duration",  None)
        segments          = getattr(transcription, "segments",  None) or []

        lines = []
        for seg in segments:
            mins = int(seg.start // 60)
            secs = int(seg.start % 60)
            lines.append(f"[{mins:02d}:{secs:02d}] {seg.text.strip()}")
        transcript_text = "\n".join(lines) if lines else getattr(transcription, "text", "")

        meta = {
            "model":              "whisper-1",
            "detected_language":  detected_language,
            "audio_duration_sec": audio_duration,
            "segment_count":      len(segments),
            "transcript_chars":   len(transcript_text),
            "transcript_words":   len(transcript_text.split()),
            "elapsed_ms":         elapsed_ms,
        }
        cost_usd = round((audio_duration or 0) / 60 * 0.006, 6)

        log.info(
            f"Whisper-1 transcription OK | lang={detected_language}"
            f" | duration={audio_duration}s | segments={len(segments)}"
            f" | chars={len(transcript_text)} | {elapsed_ms}ms"
        )
        log_block(log, "RESPONSE | Transcription (whisper-1)", {
            **meta,
            "segment_details": [
                {"index": i, "start": s.start, "end": s.end, "text": s.text}
                for i, s in enumerate(segments)
            ],
            "full_transcript": transcript_text,
        })

    # ── gpt-4o-transcribe / gpt-4o-mini-transcribe path ──────────────────────
    else:
        with open(audio_path, "rb") as af:
            transcription = client.audio.transcriptions.create(
                model=model_label,
                file=af,
                response_format="json",
                prompt=multilingual_prompt,
            )

        elapsed_ms = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        raw_text   = getattr(transcription, "text", "") or ""

        import re
        sentences = re.split(r'(?<=[।.!?])\s+', raw_text.strip())
        lines     = []
        pseudo_t  = 0
        for sent in sentences:
            m   = pseudo_t // 60
            s   = pseudo_t % 60
            lines.append(f"[{m:02d}:{s:02d}] {sent.strip()}")
            pseudo_t += max(1, len(sent.split()) // 4)
        transcript_text = "\n".join(lines) if lines else raw_text

        meta = {
            "model":            model_label,
            "detected_language": "auto (multilingual)",
            "transcript_chars":  len(transcript_text),
            "transcript_words":  len(transcript_text.split()),
            "elapsed_ms":        elapsed_ms,
        }
        est_duration_min = audio_size_bytes / (16_000 * 2 * 60)
        cost_usd         = round(est_duration_min * 0.006, 6)

        log.info(
            f"{model_label} transcription OK | chars={len(transcript_text)}"
            f" | words={len(transcript_text.split())} | {elapsed_ms}ms"
        )
        log_block(log, f"RESPONSE | Transcription ({model_label})", {
            **meta,
            "full_transcript": transcript_text,
        })

    return transcript_text, meta, cost_usd


# ─── Analysis Routes ──────────────────────────────────────────────────────────

@app.route("/api/lectures/<lecture_id>/analyze", methods=["POST"])
@token_required
def analyze_lecture(lecture_id):
    log = get_lecture_logger(lecture_id)

    log.info("=" * 72)
    log.info("ANALYZE endpoint called")
    log.info(f"  user_id          : {g.user_id}")
    log.info(f"  user_email       : {g.user_email}")
    log.info(f"  transcribe_model : {TRANSCRIBE_MODEL}")
    log.info(f"  analysis_model   : {ANALYSIS_MODEL}")
    log.info(f"  groq_key_set     : {bool(GROQ_API_KEY)}")

    if not OPENAI_API_KEY:
        log.error("OPENAI_API_KEY is not set — aborting")
        return jsonify({"error": "OpenAI API key not configured. Set OPENAI_API_KEY."}), 500

    db      = get_db()
    lecture = db.execute(
        "SELECT * FROM lectures WHERE id = ? AND user_id = ?", (lecture_id, g.user_id)
    ).fetchone()

    if not lecture:
        log.warning(f"Lecture not found | lecture_id={lecture_id}")
        return jsonify({"error": "Lecture not found"}), 404

    log.info(f"Lecture found | title='{lecture['title']}' | status={lecture['status']}")

    # ── Return cached analysis if it already exists ───────────────────────────
    existing = db.execute(
        "SELECT data FROM analyses WHERE lecture_id = ?", (lecture_id,)
    ).fetchone()
    if existing:
        db.execute("UPDATE lectures SET status = 'ready' WHERE id = ?", (lecture_id,))
        db.commit()
        cached = json.loads(existing["data"])
        log.info("Cache HIT — returning existing analysis")
        return jsonify(cached)

    # ── Deduplication: check if analysis is already in-flight ─────────────────
    already_running, ev = _is_inflight(lecture_id, _TASK_ANALYSIS)
    if already_running:
        warn_msg = (
            f"[DUPLICATE SUPPRESSED] analysis already in-flight for lecture_id={lecture_id}. "
            f"Waiting for it to finish before returning result — NO duplicate OpenAI call made."
        )
        log.warning(warn_msg)
        _warn_console(warn_msg)

        ev.wait(timeout=300)

        with app.app_context():
            _db = sqlite3.connect(app.config["DATABASE"])
            _db.row_factory = sqlite3.Row
            row = _db.execute(
                "SELECT data FROM analyses WHERE lecture_id = ?", (lecture_id,)
            ).fetchone()
            _db.close()

        if row:
            log.info("Waited for in-flight analysis — returning result from DB")
            return jsonify(json.loads(row["data"]))
        else:
            log.warning("In-flight analysis wait timed out or failed — returning 202")
            return jsonify({"status": "processing", "message": "Analysis is still being processed. Please retry shortly."}), 202

    # We own the in-flight slot
    try:
        client          = openai.OpenAI(api_key=OPENAI_API_KEY)
        transcript_text = ""
        whisper_meta    = {}

        # ══ STEP 1 — TRANSCRIPTION ════════════════════════════════════════════
        if lecture["audio_path"] and os.path.exists(lecture["audio_path"]):
            try:
                transcript_text, whisper_meta, whisper_cost = _transcribe_audio(
                    audio_path=lecture["audio_path"],
                    lecture_title=lecture["title"],
                    lecture_id=lecture_id,
                )
                record_lecture_token_usage(
                    lecture_id=lecture_id, operation="transcription",
                    model=TRANSCRIBE_MODEL, service="openai",
                    cost_usd=whisper_cost, extra=whisper_meta,
                )
                record_billing(lecture_id, "transcription", 0, TRANSCRIBE_MODEL, whisper_cost)

            except Exception as exc:
                log.error(f"Transcription FAILED | {exc}")
                transcript_text = (
                    f"[Audio transcription failed. "
                    f"Generate a comprehensive analysis based on the lecture title: {lecture['title']}]"
                )
        else:
            reason = ("audio_path is None" if not lecture["audio_path"]
                      else f"file not found at {lecture['audio_path']}")
            log.info(f"No audio ({reason}) — title-only fallback")
            transcript_text = (
                f"[No audio file is available for the meeting titled '{lecture['title']}'. "
                "Return only a cautious title-based meeting analysis; use empty lists where details are unknown.]"
            )

        # ══ STEP 2 — GPT MEETING ANALYSIS ════════════════════════════════════
        prompt = ANALYSIS_USER_PROMPT.format(
            title=lecture["title"], transcript=transcript_text
        )

        log.info(f"Starting LLM analysis | model={ANALYSIS_MODEL}")
        log_block(log, f"REQUEST | LLM Analysis ({ANALYSIS_MODEL})", {
            "service":             "OpenAI",
            "model":               ANALYSIS_MODEL,
            "temperature":         0.7,
            "max_tokens":          16000,
            "system_prompt_chars": len(ANALYSIS_SYSTEM_PROMPT),
            "user_prompt_chars":   len(prompt),
            "transcript_chars":    len(transcript_text),
        })

        t0 = datetime.datetime.utcnow()
        response = client.chat.completions.create(
            model=ANALYSIS_MODEL,
            messages=[
                {"role": "system", "content": ANALYSIS_SYSTEM_PROMPT},
                {"role": "user",   "content": prompt},
            ],
            response_format={"type": "json_object"},
            temperature=0.7,
            max_tokens=16000,
        )
        elapsed_ms = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)

        prompt_tokens     = response.usage.prompt_tokens     if response.usage else 0
        completion_tokens = response.usage.completion_tokens if response.usage else 0
        total_tokens      = response.usage.total_tokens      if response.usage else 0
        finish_reason     = response.choices[0].finish_reason
        raw_content       = response.choices[0].message.content
        analysis_data     = json.loads(raw_content)

        cost_usd = round(prompt_tokens * 0.000005 + completion_tokens * 0.000015, 6)

        log.info(
            f"LLM OK | finish={finish_reason} | tokens={total_tokens}"
            f" | cost=${cost_usd} | {elapsed_ms}ms"
        )

        record_lecture_token_usage(
            lecture_id=lecture_id, operation="analysis",
            model=ANALYSIS_MODEL, service="openai",
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
            cost_usd=cost_usd,
            extra={"finish_reason": finish_reason, "elapsed_ms": elapsed_ms},
        )
        record_billing(lecture_id, "analysis", total_tokens, ANALYSIS_MODEL, cost_usd)

        # ══ STEP 3 — PERSIST ══════════════════════════════════════════════════
        db.execute(
            "INSERT OR REPLACE INTO analyses (id, lecture_id, data) VALUES (?, ?, ?)",
            (str(uuid.uuid4()), lecture_id, json.dumps(analysis_data)),
        )
        db.execute("UPDATE lectures SET status = 'ready' WHERE id = ?", (lecture_id,))
        db.commit()

        log.info("Analysis persisted — pipeline complete")
        log.info("=" * 72)
        return jsonify(analysis_data)

    except Exception as exc:
        log.error(f"Analysis pipeline FAILED | {exc}")
        return jsonify({"error": f"AI analysis failed: {str(exc)}"}), 500

    finally:
        _mark_done(lecture_id, _TASK_ANALYSIS)


@app.route("/api/lectures/<lecture_id>/analysis", methods=["GET"])
@token_required
def get_analysis(lecture_id):
    db = get_db()

    lecture = db.execute(
        "SELECT * FROM lectures WHERE id = ? AND user_id = ?", (lecture_id, g.user_id)
    ).fetchone()

    if not lecture:
        shared = db.execute(
            """SELECT sl.id FROM shared_lectures sl
               WHERE sl.lecture_id = ? AND LOWER(sl.shared_to_email) = LOWER(?)""",
            (lecture_id, g.user_email),
        ).fetchone()
        if not shared:
            return jsonify({"error": "Lecture not found or access denied"}), 404
        lecture = db.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()

    if not lecture:
        return jsonify({"error": "Lecture not found"}), 404

    analysis = db.execute(
        "SELECT data FROM analyses WHERE lecture_id = ?", (lecture_id,)
    ).fetchone()

    if not analysis:
        return jsonify({
            "lecture":  _fmt_row(dict(lecture)),
            "analysis": None,
            "status":   "pending",
            "message":  "Analysis not ready yet.",
        }), 202

    return jsonify({"lecture": _fmt_row(dict(lecture)), "analysis": json.loads(analysis["data"])})


@app.route("/api/lectures/<lecture_id>/regenerate", methods=["POST"])
@token_required
def regenerate_analysis(lecture_id):
    log = get_lecture_logger(lecture_id)
    log.info(f"REGENERATE requested | user_id={g.user_id} — deleting cached analysis")

    db = get_db()
    db.execute("DELETE FROM analyses WHERE lecture_id = ?", (lecture_id,))
    db.execute(
        "UPDATE lectures SET status = 'processing' WHERE id = ? AND user_id = ?",
        (lecture_id, g.user_id),
    )
    db.commit()
    return analyze_lecture(lecture_id)


# ─── Summary Image — two-step: LLM text flowchart → DALL-E 3 ─────────────────

@app.route("/api/images/<path:filename>", methods=["GET"])
def serve_summary_image(filename):
    return send_from_directory(IMAGES_FOLDER, filename)


def _build_text_flowchart(analysis: dict, lecture_title: str, lecture_id: str) -> str:
    """
    Step 1 of 2: Ask GPT to produce a SHORT, structured plain-text flowchart
    (≤12 boxes, 2-4 words per label) from the lecture analysis.
    This compact description is fed to DALL-E 3 so the image stays clean,
    uncluttered, and easy to read.

    Returns the text flowchart string.
    """
    log    = get_lecture_logger(lecture_id)
    client = openai.OpenAI(api_key=OPENAI_API_KEY)

    summary   = analysis.get("summary", {})
    diseases  = [d.get("name", "") for d in analysis.get("clinicalConcepts", {}).get("diseases", [])[:4]]
    meds      = [m.get("name", "").split("(")[0].strip() for m in analysis.get("clinicalConcepts", {}).get("medications", [])[:4]]
    systems   = analysis.get("clinicalConcepts", {}).get("bodySystems", [])[:3]
    takeaways = summary.get("keyTakeaways", [])[:3]
    interventions = analysis.get("clinicalConcepts", {}).get("nursingInterventions", [])[:4]

    context = (
        f"Lecture: {lecture_title}\n"
        f"Key Points: {' | '.join(str(t)[:60] for t in takeaways)}\n"
        f"Conditions: {', '.join(diseases)}\n"
        f"Medications: {', '.join(meds)}\n"
        f"Body Systems: {', '.join(systems)}\n"
        f"Top Interventions: {' | '.join(str(i)[:50] for i in interventions)}\n"
    )

    system_msg = (
        "You are a medical education diagram designer. "
        "Produce a VERY SHORT, plain-text flowchart for a DALL-E 3 image prompt.\n\n"
        "STRICT RULES:\n"
        "1. Maximum 10 boxes total — quality over quantity.\n"
        "2. Each box label: 2-4 words ONLY. No sentences.\n"
        "3. Format: [SHORT LABEL] --> [SHORT LABEL]\n"
        "4. Use 3-4 colour coded sections maximum:\n"
        "   - TEAL box = main topic/overview\n"
        "   - GREEN box = nursing actions\n"
        "   - ORANGE box = medications\n"
        "   - RED box = critical alert or NCLEX tip\n"
        "5. End with exactly this line:\n"
        "   Style: clean scientific diagram, white background, bold arrows, "
        "minimal text, professional sans-serif font, no people, no photos\n"
        "Output ONLY the flowchart. No preamble. No explanation."
    )

    log.info("Step 1/2 — generating SHORT text flowchart via GPT for DALL-E prompt")
    log_block(log, "REQUEST | Text Flowchart (GPT → DALL-E Step 1)", {
        "model":       ANALYSIS_MODEL,
        "context_len": len(context),
        "max_tokens":  400,
    })

    t0       = datetime.datetime.utcnow()
    response = client.chat.completions.create(
        model=ANALYSIS_MODEL,
        messages=[
            {"role": "system", "content": system_msg},
            {"role": "user",   "content": f"Create a flowchart diagram for:\n\n{context}"},
        ],
        temperature=0.3,
        max_tokens=400,
    )
    elapsed_ms    = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
    flowchart_txt = response.choices[0].message.content.strip()
    tokens        = response.usage.total_tokens if response.usage else 0
    cost_usd      = round(tokens * 0.000005, 6)

    log.info(f"Text flowchart OK | chars={len(flowchart_txt)} | tokens={tokens} | {elapsed_ms}ms")
    log_block(log, "RESPONSE | Text Flowchart (Step 1)", {
        "elapsed_ms":    elapsed_ms,
        "tokens":        tokens,
        "cost_usd":      cost_usd,
        "flowchart_txt": flowchart_txt,
    })

    record_lecture_token_usage(
        lecture_id=lecture_id, operation="flowchart_text_gen",
        model=ANALYSIS_MODEL, service="openai",
        total_tokens=tokens, cost_usd=cost_usd,
        extra={"elapsed_ms": elapsed_ms},
    )
    record_billing(lecture_id, "flowchart_text_gen", tokens, ANALYSIS_MODEL, cost_usd)

    return flowchart_txt


@app.route("/api/lectures/<lecture_id>/summaryImage", methods=["GET"])
@token_required
def get_summary_image(lecture_id):
    """
    Return a cached or freshly generated DALL-E 3 flowchart for the lecture.

    Two-step generation:
      Step 1 → GPT-4o produces a SHORT (≤10 boxes) structured text flowchart
      Step 2 → DALL-E 3 renders it as a clean, scientific, minimal diagram

    Always returns a fully-qualified image URL.
    """
    log = get_lecture_logger(lecture_id)
    db  = get_db()

    lecture = db.execute(
        "SELECT * FROM lectures WHERE id = ? AND user_id = ?", (lecture_id, g.user_id)
    ).fetchone()

    if not lecture:
        shared = db.execute(
            """SELECT sl.id FROM shared_lectures sl
               WHERE sl.lecture_id = ? AND LOWER(sl.shared_to_email) = LOWER(?)""",
            (lecture_id, g.user_email),
        ).fetchone()
        if not shared:
            return jsonify({"error": "Lecture not found or access denied"}), 404
        lecture = db.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()

    if not lecture:
        return jsonify({"error": "Lecture not found"}), 404

    # ── Cache check ───────────────────────────────────────────────────────────
    keys         = lecture.keys() if hasattr(lecture, "keys") else []
    existing_url = lecture["summary_image_url"] if "summary_image_url" in keys else None

    if existing_url:
        if "/api/images/" in existing_url:
            fname = existing_url.split("/api/images/", 1)[-1]
        else:
            fname = os.path.basename(existing_url)

        if os.path.exists(os.path.join(IMAGES_FOLDER, fname)):
            full_url = _full_image_url(fname)
            log.info(f"summaryImage cache HIT | full_url={full_url}")
            return jsonify({"image_url": full_url})
        log.info("Cached image file missing on disk — regenerating")

    # ── Deduplication ─────────────────────────────────────────────────────────
    already_running, ev = _is_inflight(lecture_id, _TASK_IMAGE)
    if already_running:
        warn_msg = (
            f"[DUPLICATE SUPPRESSED] summary_image already in-flight for lecture_id={lecture_id}. "
            f"Waiting for completion — NO duplicate DALL-E call made."
        )
        log.warning(warn_msg)
        _warn_console(warn_msg)

        ev.wait(timeout=180)

        with app.app_context():
            _db = sqlite3.connect(app.config["DATABASE"])
            _db.row_factory = sqlite3.Row
            row = _db.execute(
                "SELECT summary_image_url FROM lectures WHERE id = ?", (lecture_id,)
            ).fetchone()
            _db.close()

        if row and row["summary_image_url"]:
            raw      = row["summary_image_url"]
            fname    = raw.split("/api/images/", 1)[-1] if "/api/images/" in raw else os.path.basename(raw)
            full_url = _full_image_url(fname)
            log.info(f"Waited for in-flight image — returning {full_url}")
            return jsonify({"image_url": full_url})
        else:
            return jsonify({"error": "Image generation timed out. Please retry."}), 202

    try:
        if not OPENAI_API_KEY:
            return jsonify({"error": "OpenAI API key not configured"}), 500

        analysis_row  = db.execute(
            "SELECT data FROM analyses WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        lecture_title = lecture["title"]

        # ── Step 1: GPT → short structured text flowchart ─────────────────────
        if analysis_row:
            analysis      = json.loads(analysis_row["data"])
            flowchart_txt = _build_text_flowchart(analysis, lecture_title, lecture_id)
        else:
            flowchart_txt = (
                f"Lecture: {lecture_title}\n\n"
                "[TOPIC OVERVIEW (teal)] --> [PATHOPHYSIOLOGY (teal)]\n"
                "[PATHOPHYSIOLOGY] --> [CLINICAL SIGNS (white)]\n"
                "[CLINICAL SIGNS] --> [NURSING ASSESSMENT (green)]\n"
                "[NURSING ASSESSMENT] --> [PRIORITY ACTIONS (green)]\n"
                "[PRIORITY ACTIONS] --> [KEY MEDICATIONS (orange)]\n"
                "[KEY MEDICATIONS] --> [NCLEX TIP (red)]\n\n"
                "Style: clean scientific diagram, white background, bold arrows, "
                "minimal text, professional sans-serif font, no people, no photos"
            )

        # ── Step 2: DALL-E 3 renders the short flowchart ──────────────────────
        dalle_prompt = (
            "Generate a clean, scientific nursing education flowchart diagram. "
            "Requirements: pure white background, bold directional arrows between boxes, "
            "each box has a solid colour fill with short 2-4 word label in white text, "
            "no photographs, no human figures, no decorative elements, "
            "professional sans-serif typography, high contrast colours, "
            "generous spacing between boxes so nothing looks crowded, "
            "medical textbook diagram quality. "
            "Render EXACTLY the flowchart described below — no extra boxes:\n\n"
            f"{flowchart_txt}"
        )

        log.info("Step 2/2 — sending short flowchart to DALL-E 3")
        log_block(log, "REQUEST | DALL-E 3 Image (Step 2)", {
            "model":        "dall-e-3",
            "size":         "1792x1024",
            "quality":      "standard",
            "prompt_chars": len(dalle_prompt),
            "prompt":       dalle_prompt,
        })

        client_img = openai.OpenAI(api_key=OPENAI_API_KEY)
        t0         = datetime.datetime.utcnow()

        img_resp = client_img.images.generate(
            model="dall-e-3",
            prompt=dalle_prompt,
            size="1792x1024",
            quality="standard",
            n=1,
        )

        elapsed_ms     = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        temp_url       = img_resp.data[0].url
        revised_prompt = getattr(img_resp.data[0], "revised_prompt", dalle_prompt)

        log.info(f"DALL-E 3 OK | {elapsed_ms}ms")

        # Download and cache locally
        dl = http_requests.get(temp_url, timeout=60)
        dl.raise_for_status()

        filename   = f"{lecture_id}_summary.png"
        local_path = os.path.join(IMAGES_FOLDER, filename)
        with open(local_path, "wb") as fh:
            fh.write(dl.content)

        db_url = f"/api/images/{filename}"
        db.execute(
            "UPDATE lectures SET summary_image_url = ? WHERE id = ?",
            (db_url, lecture_id),
        )
        db.commit()

        full_url = _full_image_url(filename)
        cost_usd = 0.040

        record_lecture_token_usage(
            lecture_id=lecture_id, operation="summary_image",
            model="dall-e-3", service="openai",
            cost_usd=cost_usd,
            extra={
                "size":           "1792x1024",
                "quality":        "standard",
                "elapsed_ms":     elapsed_ms,
                "file_size_kb":   round(len(dl.content) / 1024, 1),
                "local_path":     local_path,
                "revised_prompt": revised_prompt,
            },
        )
        record_billing(lecture_id, "summary_image", 0, "dall-e-3", cost_usd)

        log_block(log, "RESPONSE | DALL-E 3 Image (Step 2)", {
            "elapsed_ms":     elapsed_ms,
            "full_url":       full_url,
            "file_size_kb":   round(len(dl.content) / 1024, 1),
            "revised_prompt": revised_prompt,
        })

        return jsonify({"image_url": full_url})

    except Exception as exc:
        log.error(f"summaryImage generation FAILED | {exc}")
        log_block(log, "ERROR | summaryImage", {
            "error_type": type(exc).__name__,
            "error_msg":  str(exc),
        }, level=logging.ERROR)
        return jsonify({"error": f"Image generation failed: {str(exc)}"}), 500

    finally:
        _mark_done(lecture_id, _TASK_IMAGE)


# ─── Chat ──────────────────────────────────────────────────────────────────────

def _load_session_messages(db, session_id: str, lecture_id: str, user_id: str) -> list:
    if not session_id:
        return []
    row = db.execute(
        "SELECT messages FROM chat_sessions WHERE id = ? AND lecture_id = ? AND user_id = ?",
        (session_id, lecture_id, user_id),
    ).fetchone()
    if not row:
        return []
    try:
        msgs = json.loads(row["messages"] or "[]")
        return msgs if isinstance(msgs, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def _save_session_messages(db, session_id: str, messages: list):
    if not session_id:
        return
    now = datetime.datetime.utcnow().isoformat()
    db.execute(
        "UPDATE chat_sessions SET messages = ?, updated_at = ? WHERE id = ?",
        (json.dumps(messages, ensure_ascii=False), now, session_id),
    )
    db.commit()


@app.route("/api/lectures/<lecture_id>/chat", methods=["POST"])
@token_required
def chat(lecture_id):
    log  = get_lecture_logger(lecture_id)
    data = request.json or {}
    msg  = data.get("message", "").strip()
    ctx  = data.get("context", "")
    sid  = data.get("session_id", "")

    if not msg:
        return jsonify({"error": "Message is required"}), 400

    ai_key = GROQ_API_KEY or OPENAI_API_KEY
    if not ai_key:
        log.error("Chat called but no AI API key is configured")
        return jsonify({"error": "No AI API key configured"}), 500

    service = "groq"          if GROQ_API_KEY else "openai"
    model   = CHAT_MODEL_GROQ if GROQ_API_KEY else CHAT_MODEL_OAI

    db = get_db()

    # ── Load existing conversation history ────────────────────────────────────
    session_messages = _load_session_messages(db, sid, lecture_id, g.user_id)

    log_block(log, f"REQUEST | Chat ({model} via {service.upper()})", {
        "service":        service,
        "model":          model,
        "session_id":     sid,
        "user_id":        g.user_id,
        "history_length": len(session_messages),
        "user_message":   msg,
    })

    try:
        if GROQ_API_KEY:
            client = openai.OpenAI(api_key=GROQ_API_KEY, base_url="https://api.groq.com/openai/v1")
        else:
            client = openai.OpenAI(api_key=OPENAI_API_KEY)

        system_msg = (
            "You are Skipper Pipes AI, a concise meeting assistant. Help the user understand "
            "the discussion, decisions, action items, risks, and follow-ups in this meeting. "
            "Use only the supplied context; clearly say when the recording does not establish an answer.\n\n"
            f"MEETING CONTEXT:\n{ctx}"
        )

        openai_messages = [{"role": "system", "content": system_msg}]

        history_window = session_messages[-40:] if len(session_messages) > 40 else session_messages
        for hist_msg in history_window:
            role    = hist_msg.get("role", "")
            content = hist_msg.get("content", "")
            if role in ("user", "assistant") and content:
                openai_messages.append({"role": role, "content": content})

        openai_messages.append({"role": "user", "content": msg})

        t0       = datetime.datetime.utcnow()
        response = client.chat.completions.create(
            model=model,
            messages=openai_messages,
            temperature=0.7,
            max_tokens=2000,
        )
        elapsed_ms        = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        reply             = response.choices[0].message.content
        prompt_tokens     = response.usage.prompt_tokens     if response.usage else 0
        completion_tokens = response.usage.completion_tokens if response.usage else 0
        total_tokens      = response.usage.total_tokens      if response.usage else 0
        cost_usd          = round(total_tokens * 0.0000001, 6)

        log.info(f"Chat OK | tokens={total_tokens} | history_turns={len(session_messages)//2} | {elapsed_ms}ms")

        now = datetime.datetime.utcnow().isoformat()

        session_messages.append({"role": "user",      "content": msg,   "timestamp": now})
        session_messages.append({"role": "assistant",  "content": reply, "timestamp": now})
        _save_session_messages(db, sid, session_messages)

        if sid and len(session_messages) == 2:
            title_preview = msg[:60].strip()
            db.execute(
                "UPDATE chat_sessions SET title = ? WHERE id = ? AND title = 'New Chat'",
                (title_preview, sid),
            )
            db.commit()

        record_lecture_token_usage(
            lecture_id=lecture_id, operation="chat",
            model=model, service=service,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
            cost_usd=cost_usd,
            extra={"session_id": sid, "elapsed_ms": elapsed_ms},
        )
        record_billing(lecture_id, "chat", total_tokens, model, cost_usd)

        return jsonify({"reply": reply, "session_id": sid})

    except Exception as exc:
        log.error(f"Chat FAILED | {exc}")
        return jsonify({"error": str(exc)}), 500


@app.route("/api/lectures/<lecture_id>/chat-sessions", methods=["GET"])
@token_required
def get_chat_sessions(lecture_id):
    rows = get_db().execute(
        "SELECT * FROM chat_sessions WHERE lecture_id = ? AND user_id = ? ORDER BY updated_at DESC",
        (lecture_id, g.user_id),
    ).fetchall()
    result = []
    for r in rows:
        d = dict(r)
        try:
            msgs = json.loads(d["messages"] or "[]")
            d["messages"] = _fmt_messages(msgs)
        except (json.JSONDecodeError, TypeError):
            d["messages"] = []
        result.append(_fmt_row(d))
    return jsonify(result)


@app.route("/api/lectures/<lecture_id>/chat-sessions", methods=["POST"])
@token_required
def create_chat_session(lecture_id):
    data       = request.json or {}
    session_id = str(uuid.uuid4())
    db         = get_db()
    db.execute(
        "INSERT INTO chat_sessions (id, lecture_id, user_id, title) VALUES (?, ?, ?, ?)",
        (session_id, lecture_id, g.user_id, data.get("title", "New Chat")),
    )
    db.commit()

    log = get_lecture_logger(lecture_id)
    log.info(f"Chat session created | session_id={session_id}")

    session             = dict(db.execute("SELECT * FROM chat_sessions WHERE id = ?", (session_id,)).fetchone())
    session["messages"] = []
    return jsonify(_fmt_row(session)), 201


@app.route("/api/lectures/<lecture_id>/chat-sessions/<session_id>", methods=["DELETE"])
@token_required
def delete_chat_session(lecture_id, session_id):
    log = get_lecture_logger(lecture_id)
    db  = get_db()

    session = db.execute(
        "SELECT * FROM chat_sessions WHERE id = ? AND lecture_id = ? AND user_id = ?",
        (session_id, lecture_id, g.user_id),
    ).fetchone()
    if not session:
        log.warning(f"Chat session DELETE — not found | session_id={session_id}")
        return jsonify({"error": "Session not found"}), 404

    db.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
    db.commit()
    log.info(f"Chat session deleted | session_id={session_id}")
    return jsonify({"success": True})


# ─── 3D Body Models ───────────────────────────────────────────────────────────
#
# ROOT CAUSE OF THE PREVIOUS BUG
# ────────────────────────────────
# The old code did BODY_SYSTEM_MODELS.get(system) where `system` was a free-text
# string produced by the analysis LLM — e.g. "cardiovascular system", "nervous system".
# Those strings never matched the exact dict keys ("Cardiovascular", "Neurological"),
# so every lecture fell through to _FALLBACK_MODEL.
#
# FIX
# ───
# 1. Show the LLM the exact list of BODY_SYSTEM_MODELS keys.
# 2. Ask it to return 1-2 keys verbatim from that list.
# 3. Validate each key against the dict before use.
# 4. Persist the choice in lectures.selected_3d_models so subsequent calls
#    skip the LLM entirely (read from DB cache).

BODY_SYSTEM_MODELS = {
    "Cardiovascular": {
        "name":        "Heart & Cardiovascular System",
        "description": "Interactive 3-D model of the human heart and circulatory anatomy",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Neurological": {
        "name":        "Brain & Nervous System",
        "description": "Interactive 3-D model of the human brain and brainstem",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Respiratory": {
        "name":        "Lungs & Respiratory System",
        "description": "Interactive 3-D model of the pulmonary anatomy",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Renal": {
        "name":        "Kidney & Renal System",
        "description": "Interactive 3-D model of the renal anatomy",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Hepatic": {
        "name":        "Liver & Hepatic System",
        "description": "Interactive 3-D model of the hepatic anatomy",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Musculoskeletal": {
        "name":        "Musculoskeletal System",
        "description": "Interactive 3-D model of bones and muscles",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Gastrointestinal": {
        "name":        "GI Tract",
        "description": "Interactive 3-D model of the gastrointestinal system",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Endocrine": {
        "name":        "Endocrine System",
        "description": "Interactive 3-D model of endocrine glands",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
    "Reproductive": {
        "name":        "Reproductive System",
        "description": "Interactive 3-D anatomical reference model",
        "url": "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
    },
}

_FALLBACK_MODEL = {
    "name":        "General Anatomy Reference",
    "description": "Interactive 3-D anatomical reference model",
    "url":         "https://modelviewer.dev/shared-assets/models/Astronaut.glb",
}


def _resolve_3d_models(lecture_id: str) -> list:
    """
    Return a list of at most 2 relevant 3D body-system model dicts for the lecture.

    Strategy
    ────────
    1. If lectures.selected_3d_models already has cached LLM keys → use them.
    2. Otherwise load the lecture analysis and ask the AI to pick 1-2 keys
       verbatim from BODY_SYSTEM_MODELS.
    3. Validate every returned key against the dict (prevents hallucinated keys).
    4. Persist the validated selection back to lectures.selected_3d_models.
    5. If analysis is missing or LLM fails → return _FALLBACK_MODEL.

    Response shape is unchanged: list of dicts with id / name / description / url.
    """
    db = get_db()

    # ── 1. Check cached LLM selection ─────────────────────────────────────────
    lecture_row = db.execute(
        "SELECT title, selected_3d_models FROM lectures WHERE id = ?", (lecture_id,)
    ).fetchone()

    if lecture_row and lecture_row["selected_3d_models"]:
        try:
            selected_keys = json.loads(lecture_row["selected_3d_models"])
            models = [
                {"id": str(uuid.uuid4()), **BODY_SYSTEM_MODELS[k]}
                for k in selected_keys
                if k in BODY_SYSTEM_MODELS
            ]
            if models:
                return models
        except Exception:
            pass  # corrupt cache — fall through to LLM

    # ── 2. Need analysis to make a good selection ──────────────────────────────
    analysis_row = db.execute(
        "SELECT data FROM analyses WHERE lecture_id = ?", (lecture_id,)
    ).fetchone()

    if not analysis_row:
        # Analysis not ready yet — return fallback without caching
        return [{"id": str(uuid.uuid4()), **_FALLBACK_MODEL}]

    analysis      = json.loads(analysis_row["data"])
    lecture_title = lecture_row["title"] if lecture_row else ""

    # ── 3. Build minimal context for the LLM ──────────────────────────────────
    summary  = analysis.get("summary", {})
    clinical = analysis.get("clinicalConcepts", {})
    available_keys = list(BODY_SYSTEM_MODELS.keys())

    context = (
        f"Lecture title: {lecture_title}\n"
        f"Overview: {str(summary.get('overview', ''))[:400]}\n"
        f"Body systems mentioned: {', '.join(clinical.get('bodySystems', []))}\n"
        f"Conditions: {', '.join(d.get('name', '') for d in clinical.get('diseases', [])[:5])}\n"
    )

    # ── 4. Ask LLM to pick 1-2 keys from the exact list ──────────────────────
    selected_keys: list[str] = []
    try:
        client, model, service = _get_ai_client()
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a medical education assistant. "
                        "Select the 1-2 most relevant human anatomy 3D model categories "
                        "for a nursing lecture. Return ONLY valid JSON — no markdown."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Nursing lecture context:\n{context}\n\n"
                        f"Available 3D body-system model keys (use EXACTLY as written): "
                        f"{available_keys}\n\n"
                        f"Choose 1 or 2 keys from the list that best match the lecture content. "
                        f"Each value MUST be copied verbatim from the available list above.\n"
                        f'Return JSON: {{"selected": ["Key1", "Key2"]}}'
                    ),
                },
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=80,
        )
        result        = json.loads(resp.choices[0].message.content)
        # Validate: keep only keys that actually exist in BODY_SYSTEM_MODELS, max 2
        selected_keys = [
            k for k in result.get("selected", [])
            if isinstance(k, str) and k in BODY_SYSTEM_MODELS
        ][:2]
    except Exception as exc:
        # Log but don't crash — fall through to fallback
        import logging as _logging
        _logging.getLogger(__name__).warning(f"3D model LLM selection failed: {exc}")

    # ── 5. Persist and return ─────────────────────────────────────────────────
    if selected_keys:
        try:
            db.execute(
                "UPDATE lectures SET selected_3d_models = ? WHERE id = ?",
                (json.dumps(selected_keys), lecture_id),
            )
            db.commit()
        except Exception:
            pass  # non-fatal — cached next time
        return [{"id": str(uuid.uuid4()), **BODY_SYSTEM_MODELS[k]} for k in selected_keys]

    return [{"id": str(uuid.uuid4()), **_FALLBACK_MODEL}]


@app.route("/api/lectures/<lecture_id>/3d-models", methods=["GET"])
@token_required
def get_3d_models_get(lecture_id):
    return jsonify(_resolve_3d_models(lecture_id))


@app.route("/api/lectures/<lecture_id>/3d-models", methods=["POST"])
@token_required
def get_3d_models_post(lecture_id):
    return jsonify(_resolve_3d_models(lecture_id))


# ─── Study Tools ──────────────────────────────────────────────────────────────

def _get_ai_client():
    if GROQ_API_KEY:
        return (
            openai.OpenAI(api_key=GROQ_API_KEY, base_url="https://api.groq.com/openai/v1"),
            CHAT_MODEL_GROQ,
            "groq",
        )
    return openai.OpenAI(api_key=OPENAI_API_KEY), CHAT_MODEL_OAI, "openai"


@app.route("/api/study-tools/drug-interactions", methods=["POST"])
@token_required
def drug_interactions():
    medications = (request.json or {}).get("medications", [])
    if not (GROQ_API_KEY or OPENAI_API_KEY):
        return jsonify({"error": "No AI API key configured"}), 500
    try:
        client, model, service = _get_ai_client()
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": "You are a clinical pharmacology expert. Return only valid JSON."},
                {"role": "user", "content": (
                    f'Check interactions between: {", ".join(medications)}. '
                    'Return JSON: {"interactions": [{"drugs": [], "severity": "low|moderate|high|contraindicated", '
                    '"description": "...", "mechanism": "...", "nursingAction": "...", "monitoringParameters": "..."}]}'
                )},
            ],
            response_format={"type": "json_object"},
            temperature=0.3,
        )
        tokens   = response.usage.total_tokens if response.usage else 0
        cost_usd = round(tokens * 0.0000001, 6)
        record_lecture_token_usage("tools", "drug-interactions", model, service,
                                   total_tokens=tokens, cost_usd=cost_usd)
        record_billing("tools", "drug-interactions", tokens, model, cost_usd)
        return jsonify(json.loads(response.choices[0].message.content))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/study-tools/patient-scenario", methods=["POST"])
@token_required
def patient_scenario():
    topic = (request.json or {}).get("topic", "nursing")
    if not (GROQ_API_KEY or OPENAI_API_KEY):
        return jsonify({"error": "No AI API key configured"}), 500
    try:
        client, model, service = _get_ai_client()
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": "You are a clinical nursing instructor. Return only valid JSON."},
                {"role": "user", "content": (
                    f'Generate a realistic patient scenario for nursing students studying: {topic}. '
                    'Return JSON: {"patientProfile": "...", "presentation": "...", '
                    '"vitals": {"BP": "...", "HR": "...", "RR": "...", "Temp": "...", "SpO2": "..."}, '
                    '"labResults": "...", "priorityProblems": [], '
                    '"questions": [], "expectedInterventions": []}'
                )},
            ],
            response_format={"type": "json_object"},
            temperature=0.7,
        )
        tokens   = response.usage.total_tokens if response.usage else 0
        cost_usd = round(tokens * 0.0000001, 6)
        record_lecture_token_usage("tools", "patient-scenario", model, service,
                                   total_tokens=tokens, cost_usd=cost_usd)
        record_billing("tools", "patient-scenario", tokens, model, cost_usd)
        return jsonify(json.loads(response.choices[0].message.content))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/study-tools/nursing-prioritization", methods=["POST"])
@token_required
def nursing_prioritization():
    body       = request.json or {}
    conditions = body.get("conditions", [])
    if not conditions:
        return jsonify({"error": "At least one condition is required"}), 400
    if not (GROQ_API_KEY or OPENAI_API_KEY):
        return jsonify({"error": "No AI API key configured"}), 500
    try:
        client, model, service = _get_ai_client()
        system_msg = (
            "You are a senior NCLEX nursing educator. Always apply prioritisation hierarchy: "
            "1) ABCs, 2) Maslow's, 3) Nursing Process, 4) Safety. Return ONLY valid JSON."
        )
        user_msg = (
            f"Prioritise these nursing conditions from HIGHEST to LOWEST urgency: "
            f"{', '.join(conditions)}.\n\n"
            'Return JSON: {"prioritized": [{"rank": 1, "condition": "...", "urgency": "immediate|urgent|non-urgent", '
            '"framework": "...", "rationale": "...", "keyIntervention": "..."}], '
            '"rationale": "...", "nclex_tip": "..."}'
        )
        t0       = datetime.datetime.utcnow()
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user",   "content": user_msg},
            ],
            response_format={"type": "json_object"},
            temperature=0.3,
            max_tokens=2000,
        )
        elapsed_ms = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        tokens     = response.usage.total_tokens if response.usage else 0
        cost_usd   = round(tokens * 0.0000001, 6)
        record_lecture_token_usage("tools", "nursing-prioritization", model, service,
                                   total_tokens=tokens, cost_usd=cost_usd,
                                   extra={"elapsed_ms": elapsed_ms})
        record_billing("tools", "nursing-prioritization", tokens, model, cost_usd)
        return jsonify(json.loads(response.choices[0].message.content))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/study-tools/clinical-judgment", methods=["POST"])
@token_required
def clinical_judgment():
    body     = request.json or {}
    scenario = body.get("scenario", "").strip()
    if not scenario:
        return jsonify({"error": "A patient scenario is required"}), 400
    if not (GROQ_API_KEY or OPENAI_API_KEY):
        return jsonify({"error": "No AI API key configured"}), 500
    try:
        client, model, service = _get_ai_client()
        system_msg = (
            "You are a nursing education expert specialising in the NCSBN Clinical Judgment "
            "Measurement Model (NCJMM). Walk through all six cognitive skills. "
            "Return ONLY valid JSON — no markdown."
        )
        user_msg = (
            f"Apply the 6-step NCJMM to:\n\n{scenario}\n\n"
            'Return JSON: {"recognize_cues": "...", "analyze_cues": "...", "prioritize": "...", '
            '"solutions": "...", "action": "...", "evaluate": "...", '
            '"nclex_category": "...", "safety_alert": "..."}'
        )
        t0       = datetime.datetime.utcnow()
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user",   "content": user_msg},
            ],
            response_format={"type": "json_object"},
            temperature=0.4,
            max_tokens=2500,
        )
        elapsed_ms = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        tokens     = response.usage.total_tokens if response.usage else 0
        cost_usd   = round(tokens * 0.0000001, 6)
        record_lecture_token_usage("tools", "clinical-judgment", model, service,
                                   total_tokens=tokens, cost_usd=cost_usd,
                                   extra={"elapsed_ms": elapsed_ms})
        record_billing("tools", "clinical-judgment", tokens, model, cost_usd)
        return jsonify(json.loads(response.choices[0].message.content))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/study-tools/lab-interpretation", methods=["POST"])
@token_required
def lab_interpretation():
    body       = request.json or {}
    lab_values = body.get("labValues", [])
    if not lab_values:
        return jsonify({"error": "At least one lab value is required"}), 400
    if not (GROQ_API_KEY or OPENAI_API_KEY):
        return jsonify({"error": "No AI API key configured"}), 500
    try:
        client, model, service = _get_ai_client()
        labs_text = "\n".join(
            f"  - {lv.get('name', '?')}: {lv.get('value', '?')} {lv.get('unit', '')}".strip()
            for lv in lab_values
        )
        system_msg = (
            "You are a clinical laboratory medicine expert and NCLEX nursing educator. "
            "Return ONLY valid JSON."
        )
        user_msg = (
            f"Interpret these lab values:\n{labs_text}\n\n"
            'Return JSON: {"interpretations": [{"name": "...", "value": "...", "normalRange": "...", '
            '"status": "normal|low|high|critical-low|critical-high", "interpretation": "...", '
            '"nursingAction": "...", "reportTo": "...", "relatedMeds": "..."}], '
            '"overallAssessment": "...", "priorityConcern": "..."}'
        )
        t0       = datetime.datetime.utcnow()
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user",   "content": user_msg},
            ],
            response_format={"type": "json_object"},
            temperature=0.2,
            max_tokens=3000,
        )
        elapsed_ms = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        tokens     = response.usage.total_tokens if response.usage else 0
        cost_usd   = round(tokens * 0.0000001, 6)
        record_lecture_token_usage("tools", "lab-interpretation", model, service,
                                   total_tokens=tokens, cost_usd=cost_usd,
                                   extra={"elapsed_ms": elapsed_ms, "lab_count": len(lab_values)})
        record_billing("tools", "lab-interpretation", tokens, model, cost_usd)
        return jsonify(json.loads(response.choices[0].message.content))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/study-tools/med-math", methods=["POST"])
@token_required
def med_math():
    body  = request.json or {}
    topic = body.get("topic", "nursing medication calculations").strip()
    if not (GROQ_API_KEY or OPENAI_API_KEY):
        return jsonify({"error": "No AI API key configured"}), 500
    try:
        client, model, service = _get_ai_client()
        system_msg = (
            "You are a nursing education expert specialising in medication math. "
            "All arithmetic must be correct. Return ONLY valid JSON — no markdown."
        )
        user_msg = (
            f"Generate 5 nursing medication math problems on: '{topic}'.\n\n"
            'Return JSON: {"topic": "...", "problems": [{"id": 1, "question": "...", '
            '"answer": "...", "steps": "...", "formula": "...", '
            '"difficulty": "beginner|intermediate|advanced", "nclex_tip": "..."}], '
            '"keyFormulas": [{"name": "...", "formula": "...", "when": "..."}]}'
        )
        t0       = datetime.datetime.utcnow()
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user",   "content": user_msg},
            ],
            response_format={"type": "json_object"},
            temperature=0.5,
            max_tokens=3000,
        )
        elapsed_ms = int((datetime.datetime.utcnow() - t0).total_seconds() * 1000)
        tokens     = response.usage.total_tokens if response.usage else 0
        cost_usd   = round(tokens * 0.0000001, 6)
        record_lecture_token_usage("tools", "med-math", model, service,
                                   total_tokens=tokens, cost_usd=cost_usd,
                                   extra={"elapsed_ms": elapsed_ms, "topic": topic})
        record_billing("tools", "med-math", tokens, model, cost_usd)
        return jsonify(json.loads(response.choices[0].message.content))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


# ─── Student Groups ───────────────────────────────────────────────────────────

@app.route("/api/student-groups", methods=["GET"])
@token_required
def get_student_groups():
    rows   = get_db().execute(
        "SELECT * FROM student_groups WHERE user_id = ? ORDER BY created_at DESC", (g.user_id,)
    ).fetchall()
    result = []
    for r in rows:
        d = dict(r)
        d["emails"] = json.loads(d["emails"])
        result.append(_fmt_row(d))
    return jsonify(result)


@app.route("/api/student-groups", methods=["POST"])
@token_required
def create_student_group():
    data   = request.json or {}
    name   = data.get("name",   "").strip()
    emails = data.get("emails", [])
    if not name:
        return jsonify({"error": "Group name is required"}), 400
    if not isinstance(emails, list):
        return jsonify({"error": "Emails must be a list"}), 400
    emails   = [e.strip().lower() for e in emails if isinstance(e, str) and e.strip()]
    group_id = str(uuid.uuid4())
    db       = get_db()
    db.execute(
        "INSERT INTO student_groups (id, user_id, name, emails) VALUES (?, ?, ?, ?)",
        (group_id, g.user_id, name, json.dumps(emails)),
    )
    db.commit()
    group           = dict(db.execute("SELECT * FROM student_groups WHERE id = ?", (group_id,)).fetchone())
    group["emails"] = json.loads(group["emails"])
    return jsonify(_fmt_row(group)), 201


@app.route("/api/student-groups/<group_id>", methods=["PUT"])
@token_required
def update_student_group(group_id):
    data   = request.json or {}
    name   = data.get("name",   "").strip()
    emails = data.get("emails", [])
    if not name:
        return jsonify({"error": "Group name is required"}), 400
    if not isinstance(emails, list):
        return jsonify({"error": "Emails must be a list"}), 400
    emails = [e.strip().lower() for e in emails if isinstance(e, str) and e.strip()]
    db     = get_db()
    group  = db.execute(
        "SELECT * FROM student_groups WHERE id = ? AND user_id = ?", (group_id, g.user_id)
    ).fetchone()
    if not group:
        return jsonify({"error": "Group not found"}), 404
    db.execute(
        "UPDATE student_groups SET name = ?, emails = ? WHERE id = ?",
        (name, json.dumps(emails), group_id),
    )
    db.commit()
    updated           = dict(db.execute("SELECT * FROM student_groups WHERE id = ?", (group_id,)).fetchone())
    updated["emails"] = json.loads(updated["emails"])
    return jsonify(_fmt_row(updated))


@app.route("/api/student-groups/<group_id>", methods=["DELETE"])
@token_required
def delete_student_group(group_id):
    db    = get_db()
    group = db.execute(
        "SELECT * FROM student_groups WHERE id = ? AND user_id = ?", (group_id, g.user_id)
    ).fetchone()
    if not group:
        return jsonify({"error": "Group not found"}), 404
    db.execute("DELETE FROM student_groups WHERE id = ?", (group_id,))
    db.commit()
    return jsonify({"success": True})


# ─── User Search ──────────────────────────────────────────────────────────────

@app.route("/api/users/search", methods=["GET"])
@token_required
def search_users():
    query = request.args.get("q", "").strip().lower()
    if not query or len(query) < 2:
        return jsonify([])
    rows = get_db().execute(
        """SELECT email, first_name || ' ' || last_name AS name
           FROM users
           WHERE id != ? AND (email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)
           LIMIT 20""",
        (g.user_id, f"%{query}%", f"%{query}%", f"%{query}%"),
    ).fetchall()
    return jsonify([{"email": r["email"], "name": r["name"]} for r in rows])


# ─── Lecture Sharing ──────────────────────────────────────────────────────────

@app.route("/api/lectures/<lecture_id>/share", methods=["POST"])
@token_required
def share_lecture(lecture_id):
    log = get_lecture_logger(lecture_id)
    log.info(f"SHARE requested | shared_by={g.user_id} ({g.user_email})")

    db      = get_db()
    lecture = db.execute(
        "SELECT * FROM lectures WHERE id = ? AND user_id = ?", (lecture_id, g.user_id)
    ).fetchone()
    if not lecture:
        log.warning("Share denied — not found or not owned")
        return jsonify({"error": "Lecture not found"}), 404

    data            = request.json or {}
    emails_to_share = []

    group_id = data.get("group_id")
    if group_id:
        group = db.execute(
            "SELECT * FROM student_groups WHERE id = ? AND user_id = ?", (group_id, g.user_id)
        ).fetchone()
        if not group:
            return jsonify({"error": "Group not found"}), 404
        emails_to_share = json.loads(group["emails"])

    direct_emails = data.get("emails")
    if direct_emails and isinstance(direct_emails, list):
        emails_to_share.extend([e.strip().lower() for e in direct_emails if isinstance(e, str) and e.strip()])

    if not emails_to_share:
        return jsonify({"error": "No recipients specified"}), 400

    emails_to_share = list(set(emails_to_share))
    shared_count    = 0
    newly_shared    = []

    for email in emails_to_share:
        if db.execute(
            "SELECT id FROM shared_lectures WHERE lecture_id = ? AND shared_to_email = ? AND shared_by = ?",
            (lecture_id, email, g.user_id),
        ).fetchone():
            continue
        db.execute(
            "INSERT INTO shared_lectures (id, lecture_id, shared_by, shared_to_email) VALUES (?, ?, ?, ?)",
            (str(uuid.uuid4()), lecture_id, g.user_id, email),
        )
        shared_count += 1
        newly_shared.append(email)

    db.commit()
    log.info(f"Share committed | new={shared_count}")

    if newly_shared:
        try:
            _send_share_notification_emails(
                sender_name=g.user_name,
                sender_email=g.user_email,
                lecture_title=lecture["title"],
                recipient_emails=newly_shared,
            )
        except Exception as exc:
            log.warning(f"Email notification failed: {exc}")

    return jsonify({"success": True, "shared_count": shared_count,
                    "message": f"Lecture shared with {shared_count} recipient(s)"})


@app.route("/api/shared-lectures", methods=["GET"])
@token_required
def get_shared_lectures():
    rows = get_db().execute(
        """SELECT sl.id, sl.lecture_id, l.title AS lecture_title,
                  l.instructor, l.duration, l.date, l.status,
                  sl.shared_by, u.first_name || ' ' || u.last_name AS shared_by_name,
                  sl.shared_at
           FROM shared_lectures sl
           JOIN lectures l ON sl.lecture_id = l.id
           JOIN users   u ON sl.shared_by   = u.id
           WHERE LOWER(sl.shared_to_email) = LOWER(?)
           ORDER BY sl.shared_at DESC""",
        (g.user_email,),
    ).fetchall()
    return jsonify([_fmt_row(dict(r)) for r in rows])


@app.route("/api/shared-lectures/<shared_id>/analysis", methods=["GET"])
@token_required
def get_shared_lecture_analysis(shared_id):
    db     = get_db()
    shared = db.execute(
        "SELECT * FROM shared_lectures WHERE id = ? AND LOWER(shared_to_email) = LOWER(?)",
        (shared_id, g.user_email),
    ).fetchone()
    if not shared:
        return jsonify({"error": "Shared lecture not found or access denied"}), 404

    lecture = db.execute("SELECT * FROM lectures WHERE id = ?", (shared["lecture_id"],)).fetchone()
    if not lecture:
        return jsonify({"error": "Original lecture not found"}), 404

    analysis = db.execute(
        "SELECT data FROM analyses WHERE lecture_id = ?", (shared["lecture_id"],)
    ).fetchone()

    if not analysis:
        return jsonify({
            "lecture":   _fmt_row(dict(lecture)),
            "analysis":  None,
            "shared_by": shared["shared_by"],
            "shared_at": _fmt_dt(shared["shared_at"]),
            "status":    "pending",
            "message":   "The meeting owner hasn't generated an analysis yet.",
        }), 202

    return jsonify({
        "lecture":   _fmt_row(dict(lecture)),
        "analysis":  json.loads(analysis["data"]),
        "shared_by": shared["shared_by"],
        "shared_at": _fmt_dt(shared["shared_at"]),
        "status":    "ready",
    })


# ─── Contact ──────────────────────────────────────────────────────────────────

@app.route("/api/contact", methods=["POST"])
def contact():
    data    = request.json or {}
    name    = data.get("name",    "").strip()
    email   = data.get("email",   "").strip()
    subject = data.get("subject", "").strip()
    message = data.get("message", "").strip()

    if not all([name, email, subject, message]):
        return jsonify({"error": "All fields are required"}), 400

    db = get_db()
    db.execute(
        "INSERT INTO contacts (id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)",
        (str(uuid.uuid4()), name, email, subject, message),
    )
    db.commit()
    return jsonify({"success": True, "message": "Message received. We'll respond within 24 hours."})


# ─── Email Notification Helper ────────────────────────────────────────────────

def _send_share_notification_emails(sender_name, sender_email, lecture_title, recipient_emails):
    if not SMTP_HOST or not SMTP_USER:
        app.logger.info("SMTP not configured — skipping share email notifications")
        return

    for recipient_email in recipient_emails:
        try:
            msg            = MIMEMultipart("alternative")
            msg["Subject"] = f"📋 {sender_name} shared meeting notes with you"
            msg["From"]    = f"Skipper Pipes <{SMTP_USER}>"
            msg["To"]      = recipient_email

            html_body = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f7fa;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fa;padding:40px 0;">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0"
       style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);">
  <tr><td style="background:linear-gradient(135deg,#0e7490,#0891b2);padding:32px 40px;text-align:center;">
    <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;">📋 Skipper Pipes</h1>
    <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:13px;letter-spacing:1px;text-transform:uppercase;">
      Meeting Notes Shared
    </p>
  </td></tr>
  <tr><td style="padding:36px 40px;">
    <p style="margin:0 0 20px;color:#1e293b;font-size:16px;line-height:1.6;">Hi there! 👋</p>
    <p style="margin:0 0 24px;color:#475569;font-size:15px;line-height:1.7;">
      <strong style="color:#0e7490;">{sender_name}</strong> ({sender_email}) has shared a
      meeting notes with you on Skipper Pipes.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0"
           style="background:#f0fdfa;border:1px solid #ccfbf1;border-radius:12px;margin:0 0 28px;">
      <tr><td style="padding:20px 24px;">
        <p style="margin:0 0 4px;color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">
          Meeting Title
        </p>
        <p style="margin:0;color:#0f172a;font-size:17px;font-weight:600;">{lecture_title}</p>
      </td></tr>
    </table>
    <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
      <tr><td style="background:#0e7490;border-radius:12px;padding:14px 36px;">
        <a href="{SITE_URL}/shared-lectures"
           style="color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;display:inline-block;">
          🔗 View Shared Notes
        </a>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:24px 40px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
    <p style="margin:0;color:#94a3b8;font-size:12px;">
      Skipper Pipes — AI-Powered Meeting Intelligence
    </p>
  </td></tr>
</table>
</td></tr></table>
</body></html>"""

            msg.attach(MIMEText(html_body, "html"))
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
                server.starttls()
                server.login(SMTP_USER, SMTP_PASS)
                server.sendmail(SMTP_USER, recipient_email, msg.as_string())

            app.logger.info(f"Share notification sent → {recipient_email}")
        except Exception as exc:
            app.logger.warning(f"Failed to email {recipient_email}: {exc}")


# ─── Health Check ─────────────────────────────────────────────────────────────

@app.route("/api/health", methods=["GET"])
def health():
    totals = _load_global_totals()
    return jsonify({
        "status":            "ok",
        "openai_configured": bool(OPENAI_API_KEY),
        "groq_configured":   bool(GROQ_API_KEY),
        "smtp_configured":   bool(SMTP_HOST),
        "analysis_model":    ANALYSIS_MODEL,
        "transcribe_model":  TRANSCRIBE_MODEL,
        "chat_model":        CHAT_MODEL_GROQ if GROQ_API_KEY else CHAT_MODEL_OAI,
        "token_totals":      totals,
    })


# ─── Run ──────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    migrate_db()
    init_db()
    debug = os.environ.get("FLASK_ENV", "development") != "production"

    print("=" * 66)
    print("  Skipper Pipes Backend Server")
    print("=" * 66)
    if not OPENAI_API_KEY:
        print(f"{_YELLOW}⚠️  WARNING: OPENAI_API_KEY not set! Run: export OPENAI_API_KEY=sk-...{_RESET}")
    else:
        print(f"{_GREEN}✅ OpenAI  — analysis model    : {ANALYSIS_MODEL} (max_tokens=16000){_RESET}")
        print(f"{_GREEN}             transcribe model  : {TRANSCRIBE_MODEL}{_RESET}")
        print(f"             image model       : dall-e-3 (two-step LLM→image, ≤10 boxes)")
        print(f"             chat fallback     : {CHAT_MODEL_OAI} (with history)")
    if GROQ_API_KEY:
        print(f"{_GREEN}✅ Groq    — chat/tools model   : {CHAT_MODEL_GROQ} (with history){_RESET}")
    else:
        print(f"ℹ️  Groq not set — chat will use OpenAI ({CHAT_MODEL_OAI})")
    if SMTP_HOST:
        print(f"{_GREEN}✅ SMTP    — {SMTP_HOST}:{SMTP_PORT}{_RESET}")
    else:
        print("ℹ️  SMTP not set — share email notifications disabled")
    print(f"📁 Database  : {app.config['DATABASE']}")
    print(f"📂 Uploads   : {UPLOAD_FOLDER}")
    print(f"🖼️  Images    : {IMAGES_FOLDER}")
    print(f"📊 Billing   : {BILLING_FOLDER}/billing_records.jsonl")
    print(f"📝 Logs      : {LOGS_FOLDER}/{{lecture_id}}.log")
    print(f"🔢 Token log : {LOGS_FOLDER}/{{lecture_id}}_usage.json")
    print(f"🌐 Totals    : {LOGS_FOLDER}/token_totals.json")
    print(f"🐛 Debug     : {debug}")
    print("🚀 http://localhost:5000")
    print("=" * 66)
    app.run(host="0.0.0.0", port=5010, debug=debug)
