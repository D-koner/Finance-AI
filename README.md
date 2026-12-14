# Finance-AI-Monitor
An AI-powered financial planning platform built with Python, Flask, Machine Learning, MySQL, and Gemini API. Features include financial risk assessment, early retirement planning, savings goal calculators, interactive dashboards, and personalized AI-driven financial guidance.

# Finance AI: Risk Analyzer and Financial Planner

A Flask web app that rates financial risk, plans early retirement and savings goals,
and gives step-by-step guidance through a Gemini AI advisor.

## Features
- Risk calculator with a risk matrix and graphs
- Early retirement and goal planners that reuse your details
- AI advisor with advice in Indian rupees
- Sign up, sign in and personal risk history (MySQL)
- Feedback form

## Tech stack
Python, Flask, scikit-learn, MySQL, HTML, CSS, JavaScript, Gemini API

## Models
| Model | Test accuracy | Macro F1 |
|---|---|---|
| Gradient Boosting | 96.0% | 0.954 |
| Random Forest | 92.7% | 0.917 |
| Decision Tree | 87.8% | 0.870 |
| Logistic Regression | 83.7% | 0.828 |

## Important limitation
The dataset's original risk labels showed almost no relationship with the features
(ROC AUC about 0.5), so new labels were created with a rule-based points system.
The scores above show how well the models learned those rules. They do **not**
measure how well the app predicts real loan defaults.

Rupee income and loan amounts are converted to a loan-to-income ratio (limited to
0.1–1.0) to match the scale of the training data.

## Setup
1. Clone the repository and open the folder.
2. Install the packages: `pip install -r requirements.txt`
3. Run `database.sql` in MySQL.
4. Copy `.env.example` to `.env` and add your own values.
5. Make sure `financial_risk_assessment.csv` is in the folder.
6. Train the model: `python train_model.py`
7. Start the app: `python app.py`
8. Open http://127.0.0.1:5000

## Privacy and disclaimer
Details entered in the app are sent to the Gemini API to generate advice.
This is an educational project, not financial advice. It runs in Flask's
development mode and is not ready for public deployment.
