"""
Sketchfab 3D Model Search & Download API  (GLB edition)
---------------------------------------------------------
Strategy for model selection:
  1. Search Sketchfab sorted by likeCount DESC (most popular first)
  2. Walk through results one-by-one, call /download endpoint for each
  3. Pick the very first model whose download response contains a "glb" key
  4. Download that single GLB binary – no ZIP, no extraction needed
  5. Serve it locally under a permanent URL

Routes:
  GET  /search?q=<keyword>&count=<n>   -> search + show which have GLB
  POST /download  {"q": "..."}         -> find best GLB model, download, return local link
  POST /download  {"uid": "..."}       -> download a specific model as GLB
  GET  /models/<uid>/model.glb         -> stream the stored GLB file
  GET  /models                         -> list all downloaded models
"""

import os
import logging
import requests
from pathlib import Path
from flask import Flask, request, jsonify, send_from_directory, url_for

# ── App & logging ─────────────────────────────────────────────────────────────
app = Flask(__name__)
logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────────
SKETCHFAB_API_TOKEN = os.environ.get("SKETCHFAB_API_TOKEN", "dda27dcd48014a18b70379fff381c062")
SKETCHFAB_API_BASE  = "https://api.sketchfab.com/v3"
MODELS_DIR          = Path("downloaded_models")
MODELS_DIR.mkdir(exist_ok=True)

# Max candidates to inspect when hunting for a GLB-capable model (Sketchfab max = 24)
SEARCH_POOL_SIZE = 24

AUTH_HEADERS = {"Authorization": f"Token {SKETCHFAB_API_TOKEN}"}


# ── Sketchfab helpers ─────────────────────────────────────────────────────────

def search_models(query: str, count: int = SEARCH_POOL_SIZE) -> list:
    """
    Return up to *count* downloadable models sorted by most-liked first.
    Raises requests.HTTPError on API failure.
    """
    resp = requests.get(
        f"{SKETCHFAB_API_BASE}/models",
        headers=AUTH_HEADERS,
        params={
            "q":            query,
            "downloadable": "true",
            "count":        min(count, SEARCH_POOL_SIZE),
            "sort_by": "-relevance"  # highest like-count first
        },
        timeout=15,
    )
    resp.raise_for_status()
    return resp.json().get("results", [])


def get_download_urls(uid: str) -> dict | None:
    """
    Call /v3/models/{uid}/download.
    Returns the parsed JSON dict on success.
    Returns None if the model is not downloadable (403/404).
    Any other HTTP error is re-raised.
    """
    resp = requests.get(
        f"{SKETCHFAB_API_BASE}/models/{uid}/download",
        headers=AUTH_HEADERS,
        timeout=15,
    )
    if resp.status_code in (403, 404):
        return None
    resp.raise_for_status()
    return resp.json()


def find_best_glb_model(results: list) -> tuple:
    """
    Walk *results* (already sorted by likeCount DESC) and return the first
    (model_result_dict, glb_url) pair where the download endpoint exposes a
    "glb" key with a non-empty URL.

    Returns (None, None) if no such model is found.
    """
    for result in results:
        uid  = result["uid"]
        name = result.get("name", "")
        log.info("Checking GLB for uid=%-36s  likes=%-6s  %r",
                 uid, result.get("likeCount", "?"), name)

        urls = get_download_urls(uid)
        if urls is None:
            log.info("  -> not downloadable, skipping")
            continue

        glb_info = urls.get("glb")
        if glb_info and glb_info.get("url"):
            log.info("  -> GLB available  size=%s bytes  SELECTED",
                     glb_info.get("size", "?"))
            return result, glb_info["url"]

        log.info("  -> GLB key absent (available: %s), skipping",
                 list(urls.keys()))

    return None, None


def download_glb(uid: str, glb_url: str) -> Path:
    """
    Stream the GLB binary from *glb_url* to MODELS_DIR/<uid>/model.glb.
    No Authorization header needed – the URL already contains a signed token.
    Returns the saved file path.
    """
    model_dir = MODELS_DIR / uid
    model_dir.mkdir(exist_ok=True)
    dest = model_dir / "model.glb"

    log.info("Downloading GLB -> %s", dest)
    with requests.get(glb_url, stream=True, timeout=300) as r:
        r.raise_for_status()
        downloaded = 0
        with open(dest, "wb") as f:
            for chunk in r.iter_content(chunk_size=65_536):   # 64 KB chunks
                f.write(chunk)
                downloaded += len(chunk)

    log.info("Saved %.2f MB to %s", downloaded / 1_048_576, dest)
    return dest


def fetch_model_meta(uid: str) -> dict:
    """Fetch model metadata from Sketchfab and return a clean dict."""
    try:
        r = requests.get(f"{SKETCHFAB_API_BASE}/models/{uid}",
                         headers=AUTH_HEADERS, timeout=10)
        r.raise_for_status()
        return model_info(r.json())
    except requests.HTTPError:
        return {"uid": uid}


def model_info(result: dict) -> dict:
    """Extract display-friendly fields from a raw Sketchfab model object."""
    thumbnails = result.get("thumbnails", {}).get("images", [])
    best_thumb = max(thumbnails, key=lambda t: t.get("width", 0), default=None)
    return {
        "uid":          result["uid"],
        "name":         result.get("name", ""),
        "author":       result.get("user", {}).get("username", ""),
        "like_count":   result.get("likeCount", 0),
        "face_count":   result.get("faceCount"),
        "license":      result.get("license", {}).get("label", ""),
        "thumbnail":    best_thumb["url"] if best_thumb else None,
        "sketchfab_url": f"https://sketchfab.com/3d-models/{result['uid']}",
    }


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/search")
def search():
    """
    Search Sketchfab for downloadable models, sorted by likeCount (best first).

    Query params:
      q         - search keywords            [required]
      count     - max results  (default: 10, max: 24)
      check_glb - "true" probes each model for GLB availability (slower but precise)

    Examples:
      GET /search?q=helmet&count=8
      GET /search?q=helmet&count=8&check_glb=true
    """
    q = request.args.get("q", "").strip()
    if not q:
        return jsonify({"error": "Query parameter 'q' is required."}), 400

    count     = min(int(request.args.get("count", 10)), SEARCH_POOL_SIZE)
    check_glb = request.args.get("check_glb", "false").lower() == "true"

    try:
        results = search_models(q, count)
    except requests.HTTPError as e:
        return jsonify({"error": str(e), "status_code": e.response.status_code}), 502

    items = []
    for r in results:
        info = model_info(r)
        if check_glb:
            urls = get_download_urls(r["uid"])
            info["glb_available"] = bool(urls and urls.get("glb"))
        items.append(info)

    return jsonify({"query": q, "count": len(items), "results": items})


@app.route("/download", methods=["POST"])
def download():
    """
    Download the best-matching GLB model and return a permanent local link.

    JSON body:
      { "q": "sword" }           - search by keyword, auto-pick top model WITH GLB
      { "uid": "abc123..." }     - download a specific model (must have GLB)

    How keyword search works:
      - Fetches top 24 results sorted by likeCount DESC
      - Walks them in order and calls /download on each
      - Picks the FIRST one that has a "glb" URL (highest likes among GLB models)
      - This single model is downloaded as a binary .glb file (no ZIP, no extraction)

    Response:
      {
        "model":        { uid, name, author, like_count, license, thumbnail, sketchfab_url },
        "format":       "glb",
        "file_size_mb": 12.4,
        "download_url": "http://localhost:5000/models/<uid>/model.glb"
      }
    """
    body = request.get_json(silent=True) or {}
    uid  = body.get("uid", "").strip()
    q    = body.get("q",   "").strip()

    if not uid and not q:
        return jsonify({"error": "Provide either 'uid' or 'q' in the request body."}), 400

    meta    = {}
    glb_url = None

    # ── Path A: caller supplied a specific UID ────────────────────────────────
    if uid:
        meta = fetch_model_meta(uid)
        urls = get_download_urls(uid)
        if not urls:
            return jsonify({"error": f"Model {uid} is not downloadable."}), 404

        glb_info = urls.get("glb")
        if not glb_info or not glb_info.get("url"):
            return jsonify({
                "error": "GLB format is not available for this model.",
                "available_formats": [k for k in urls if urls[k]],
                "tip":   "Use /search?q=...&check_glb=true to find GLB-capable models.",
            }), 404
        glb_url = glb_info["url"]

    # ── Path B: keyword search → walk by likeCount → pick first with GLB ─────
    else:
        log.info("Searching '%s'  pool=%d  sorted by likeCount DESC", q, SEARCH_POOL_SIZE)
        try:
            results = search_models(q, SEARCH_POOL_SIZE)
        except requests.HTTPError as e:
            return jsonify({"error": str(e)}), 502

        if not results:
            return jsonify({"error": f"No downloadable models found for '{q}'."}), 404

        best_result, glb_url = find_best_glb_model(results)

        if not best_result:
            return jsonify({
                "error": (
                    f"None of the top {len(results)} most-liked models for '{q}' "
                    "have GLB format available."
                ),
                "tip": "Try a broader keyword or check Sketchfab directly.",
            }), 404

        uid  = best_result["uid"]
        meta = model_info(best_result)
        log.info("Selected uid=%s  %r  likes=%s", uid, meta["name"], meta["like_count"])

    # ── Disk cache check – skip download if already present ───────────────────
    glb_path = MODELS_DIR / uid / "model.glb"

    if glb_path.exists():
        log.info("Cache hit for uid=%s – skipping download", uid)
    else:
        try:
            download_glb(uid, glb_url)
        except Exception as e:
            return jsonify({"error": f"GLB download failed: {e}"}), 500

    file_size_mb = round(glb_path.stat().st_size / 1_048_576, 2)
    local_url    = url_for("serve_glb", uid=uid, _external=True)

    return jsonify({
        "model":        meta,
        "format":       "glb",
        "file_size_mb": file_size_mb,
        "download_url": local_url,
    })


@app.route("/models/<uid>/model.glb")
def serve_glb(uid):
    """
    Stream the locally-stored GLB file for the given model UID.
    Sets Content-Disposition so the browser triggers a file download.
    """
    directory = MODELS_DIR / uid
    if not (directory / "model.glb").exists():
        return jsonify({"error": "Model not found on this server."}), 404

    return send_from_directory(
        str(directory.resolve()),
        "model.glb",
        mimetype="model/gltf-binary",
        as_attachment=True,
        download_name=f"{uid}.glb",
    )


@app.route("/models")
def list_models():
    """
    List every GLB model saved on the local server.

    Response:
      {
        "count": 3,
        "models": [
          { "uid": "...", "file_size_mb": 8.2, "download_url": "http://..." },
          ...
        ]
      }
    """
    models = []
    for uid_dir in sorted(MODELS_DIR.iterdir()):
        if not uid_dir.is_dir():
            continue
        glb = uid_dir / "model.glb"
        if not glb.exists():
            continue
        models.append({
            "uid":          uid_dir.name,
            "file_size_mb": round(glb.stat().st_size / 1_048_576, 2),
            "download_url": url_for("serve_glb", uid=uid_dir.name, _external=True),
        })

    return jsonify({"count": len(models), "models": models})


# ── Entry point ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    if SKETCHFAB_API_TOKEN == "dda27dcd48014a18b70379fff381c062":
        print("\n  SKETCHFAB_API_TOKEN is not set!")
        print("  Get your token: https://sketchfab.com/settings/password")
        print("  Then:  export SKETCHFAB_API_TOKEN=your_token_here\n")
    app.run(debug=True, port=5000)