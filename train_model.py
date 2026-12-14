from pathlib import Path
import pandas as pd, numpy as np, joblib
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.tree import DecisionTreeClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.metrics import accuracy_score, f1_score

# Folder where this script is saved
FOLDER = Path(__file__).resolve().parent

df = pd.read_csv(FOLDER / "financial_risk_assessment.csv")
num = ["Credit Score", "Debt-to-Income Ratio", "Previous Defaults",
       "Income", "Loan Amount", "Years at Current Job"]
cat = ["Payment History", "Employment Status"]
df[num] = df[num].fillna(df[num].median())

# ---- Rules ----
s = pd.Series(0, index=df.index)
s += np.select([df["Credit Score"] < 650, df["Credit Score"] < 700], [3, 1], 0)
s += np.select([df["Debt-to-Income Ratio"] > 0.45, df["Debt-to-Income Ratio"] > 0.30], [3, 1], 0)
s += np.select([df["Previous Defaults"] >= 3, df["Previous Defaults"] >= 1], [3, 1], 0)
s += df["Payment History"].map({"Excellent": 0, "Good": 0, "Fair": 1, "Poor": 3})
s += df["Employment Status"].map({"Employed": 0, "Self-employed": 1, "Unemployed": 3})
ratio = df["Loan Amount"] / df["Income"]
s += np.select([ratio > 0.8, ratio > 0.4], [2, 1], 0)
s -= (df["Years at Current Job"] >= 10).astype(int)
df["Rule Risk"] = np.select([s >= 10, s >= 6], ["High", "Medium"], "Low")

# ---- Models ----
X, y = df[num + cat], df["Rule Risk"]
X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
prep = ColumnTransformer([("num", StandardScaler(), num), ("cat", OneHotEncoder(), cat)])

models = {
    "Logistic Regression": LogisticRegression(max_iter=2000),
    "Decision Tree": DecisionTreeClassifier(max_depth=10, random_state=42),
    "Random Forest": RandomForestClassifier(n_estimators=200, random_state=42),
    "Gradient Boosting": HistGradientBoostingClassifier(random_state=42),
}

results, fitted = [], {}
for name, model in models.items():
    pipe = Pipeline([("prep", prep), ("model", model)])
    cv = cross_val_score(pipe, X_tr, y_tr, cv=5, scoring="f1_macro").mean()
    fitted[name] = pipe.fit(X_tr, y_tr)
    pred = pipe.predict(X_te)
    results.append({"Model": name, "CV Macro F1": cv,
                    "Test Accuracy": accuracy_score(y_te, pred),
                    "Test Macro F1": f1_score(y_te, pred, average="macro")})

# ---- Save ----
table = pd.DataFrame(results).sort_values("CV Macro F1", ascending=False)
table.to_csv(FOLDER / "model_comparison.csv", index=False)

best = table.iloc[0]["Model"]
joblib.dump(fitted[best], FOLDER / "risk_model.joblib")
df.to_csv(FOLDER / "rule_labelled_data.csv", index=False)

print(table.round(3).to_string(index=False))
print("Best model saved:", best)