"""Flask API + static frontend.  Run:  python app.py"""
import os
import re
from pathlib import Path

import joblib
from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import BadRequest, HTTPException

from preprocess import clean_text

BASE = Path(__file__).parent
app = Flask(__name__, static_folder=str(BASE / "frontend"), static_url_path="")
MAX_LEN = 1000

@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return response

# Load once at startup -- never retrain per request.
try:
    model = joblib.load(BASE / "models" / "spam_model.pkl")
    vectorizer = joblib.load(BASE / "models" / "tfidf_vectorizer.pkl")
    term_weights = joblib.load(BASE / "models" / "term_weights.pkl")
except FileNotFoundError:
    model = vectorizer = term_weights = None


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/health")
def health():
    ok = model is not None
    return jsonify(status="ok" if ok else "model_not_loaded"), (200 if ok else 503)


def explain(clean: str, is_spam: bool):
    words = dict.fromkeys(re.findall(r"[a-z]+", clean))
    scored = [(w, term_weights[w]) for w in words if w in term_weights]
    scored.sort(key=lambda t: t[1], reverse=is_spam)
    return [{"word": w, "signal": "spam" if s > 0 else "ham"} for w, s in scored[:5] if abs(s) > 0.3]


@app.route("/predict", methods=["POST", "OPTIONS"])
def predict():
    if request.method == "OPTIONS":
        return "", 204
    if model is None:
        return jsonify(error="Model not loaded. Run train.py first."), 503
    try:
        data = request.get_json(force=True)
    except BadRequest:
        return jsonify(error="Invalid JSON body."), 400
    if not isinstance(data, dict) or not isinstance(data.get("message"), str):
        return jsonify(error="Send JSON like {\"message\": \"...\"}."), 400
    message = data["message"].strip()
    if not message:
        return jsonify(error="Message cannot be empty."), 400
    if len(message) > MAX_LEN:
        return jsonify(error=f"Message too long (max {MAX_LEN} characters)."), 400

    clean = clean_text(message)
    X = vectorizer.transform([clean])
    p_spam = float(model.predict_proba(X)[0][1])
    is_spam = p_spam >= 0.5
    return jsonify(
        prediction="Spam" if is_spam else "Ham",
        confidence=round(p_spam if is_spam else 1 - p_spam, 4),
        keywords=explain(clean, is_spam),
        note="Confidence is the model's probability score, not a guarantee of correctness.",
    )


@app.errorhandler(404)
def not_found(_):
    return jsonify(error="Not found."), 404


@app.errorhandler(Exception)
def server_error(e):
    if isinstance(e, HTTPException):
        return jsonify(error=e.description), e.code
    app.logger.exception(e)
    return jsonify(error="Internal server error."), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
