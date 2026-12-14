import os, json
from pathlib import Path
import joblib, pandas as pd
from dotenv import load_dotenv
from flask import Flask, request, jsonify, send_from_directory
from openai import OpenAI
from auth import init_auth

FOLDER = Path(__file__).resolve().parent
load_dotenv(FOLDER / ".env", override=True)
app = Flask(__name__, static_folder=None)
init_auth(app)
model = joblib.load(FOLDER / "risk_model.joblib")

RANGES = {"Credit Score": (600, 800), "Debt-to-Income Ratio": (0, 60),
          "Previous Defaults": (0, 4), "Income": (1000, 1000000000),
          "Loan Amount": (0, 1000000000), "Years at Current Job": (0, 19)}
CHOICES = {"Payment History": ["Excellent", "Good", "Fair", "Poor"],
           "Employment Status": ["Employed", "Self-employed", "Unemployed"]}

@app.route("/")
def home():
    return send_from_directory(FOLDER, "index.html")

@app.route("/style.css")
def css():
    return send_from_directory(FOLDER, "style.css")

@app.route("/script.js")
def js():
    return send_from_directory(FOLDER, "script.js")

@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    try:
        row = {}
        for col, (low, high) in RANGES.items():
            row[col] = float(data[col])
            if not low <= row[col] <= high:
                return jsonify(error=f"{col} must be between {low} and {high}"), 400
        for col, options in CHOICES.items():
            if data[col] not in options:
                raise ValueError
            row[col] = data[col]
    except (KeyError, ValueError, TypeError):
        return jsonify(error="Please fill in every field correctly."), 400

    row["Debt-to-Income Ratio"] /= 100
    share = min(max(row["Loan Amount"] / row["Income"], 0.1), 1.0)
    X = pd.DataFrame([{**row, "Income": 50000, "Loan Amount": 50000 * share}])
    probs = {str(c): round(float(p) * 100, 1)
             for c, p in zip(model.classes_, model.predict_proba(X)[0])}

    cs, dti, d = row["Credit Score"], row["Debt-to-Income Ratio"], row["Previous Defaults"]
    ratio = row["Loan Amount"] / row["Income"]
    factors = {
        "Credit score": 3 if cs < 650 else 1 if cs < 700 else 0,
        "Payment history": {"Excellent": 0, "Good": 0, "Fair": 1, "Poor": 3}[row["Payment History"]],
        "Previous defaults": 3 if d >= 3 else 1 if d >= 1 else 0,
        "Debt-to-income": 3 if dti > 0.45 else 1 if dti > 0.30 else 0,
        "Employment": {"Employed": 0, "Self-employed": 1, "Unemployed": 3}[row["Employment Status"]],
        "Loan vs income": 2 if ratio > 0.8 else 1 if ratio > 0.4 else 0,
        "Job stability": -1 if row["Years at Current Job"] >= 10 else 0,
    }
    points = list(factors.values())
    return jsonify(risk=str(model.predict(X)[0]), probs=probs, factors=factors,
                   history=sum(points[:3]), debt=sum(points[3:]))

@app.post("/api/advisor")
def advisor():
    data = request.get_json(silent=True) or {}
    system = (
        "You are a detailed, careful financial education advisor. Use the user's actual "
        "numbers. Point out each problem, why it matters, how to recover, and give numbered "
        "steps with amounts and timelines. Suggest where to keep money by time period, using "
        "general types such as savings accounts, fixed deposits, bonds or index funds, "
        "not specific products. Never promise returns. Flag unrealistic inputs. "
        "Write plain text with clear headings, without Markdown symbols. "
        "All amounts are in Indian rupees. Always write them with ₹ and Indian digit "
        "grouping, never dollars. Where suitable, mention Indian options such as FD, RD, "
        "PPF, EPF, NPS and index funds. Risk points come from a demo rule-based model. User data: "
        + json.dumps(data.get("context", {}))[:4000])
    history = [{"role": m["role"], "content": str(m["content"])[:4000]}
               for m in data.get("history", [])[-6:]
               if m.get("role") in ("user", "assistant")]
    try:
        client = OpenAI(
            api_key=os.getenv("GEMINI_API_KEY"),
            base_url="https://generativelanguage.googleapis.com/v1beta/openai/")
        reply = client.chat.completions.create(
            model=os.getenv("GEMINI_MODEL", "gemini-3.8-flash"),
            messages=[{"role": "system", "content": system}] + history)
        return jsonify(reply=reply.choices[0].message.content)
    except Exception as e:
        app.logger.error(e)
        key = os.getenv("GEMINI_API_KEY") or "no-key"
        reason = str(e).replace(key, "[hidden]")[:300]
        return jsonify(reply="AI error: " + reason), 500

if __name__ == "__main__":
    app.run(debug=True)