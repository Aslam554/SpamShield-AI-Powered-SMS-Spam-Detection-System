# SpamShield – AI-Powered SMS Spam Detector

A web app that classifies an SMS as **Spam** or **Ham** with a model confidence score, built with scikit-learn, Flask and vanilla HTML/CSS/JS.

## Features
- Compares Multinomial Naive Bayes, Logistic Regression and SVM, and picks the best by cross-validated spam F1
- REST API (`/predict`, `/health`) with input validation and proper status codes
- Responsive dashboard: character counter, loading state, confidence bar, example messages, keyword highlights
- No retraining at request time: the model is loaded once at startup

## Tech stack
Python · Pandas · NumPy · Matplotlib · Seaborn · scikit-learn · Joblib · Flask · HTML5 · CSS3 · JavaScript (Fetch API)

## Dataset
[SMS Spam Collection (UCI / Kaggle)](https://www.kaggle.com/datasets/uciml/sms-spam-collection-dataset). Place `spam.csv` in `dataset/`.

## ML workflow
1. Load CSV (latin-1), keep `v1` (label) and `v2` (text); drop missing values and duplicates
2. Clean text: lowercase, URLs → `urltoken`, numbers → `numtoken`, strip punctuation
3. Stratified 80/20 train/test split
4. TF-IDF (unigrams + bigrams, English stop words), **fit on training data only**
5. Train 3 models; choose by 5-fold CV F1 on the training set; evaluate once on the test set
6. Save `spam_model.pkl`, `tfidf_vectorizer.pkl` with Joblib

## Model comparison
Run `python train.py`, then paste the table from `models/metrics.md` here (spam is the positive class):

| Model | Accuracy | Precision | Recall | F1 |
|---|---|---|---|---|
| _fill in from your run_ | | | | |

## Screenshots
Add screenshots of the app and `models/confusion_matrices.png` here.

## Installation
```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
# put spam.csv in dataset/
python eda.py        # optional charts
python train.py      # trains + saves models
python app.py        # open http://localhost:5000
```

## API
**POST `/predict`**
```json
{ "message": "Congratulations! You won a free prize." }
```
```json
{ "prediction": "Spam", "confidence": 0.95, "keywords": [{"word": "free", "signal": "spam"}], "note": "..." }
```
Errors return `{"error": "..."}` with status 400 (empty/invalid input), 503 (model not loaded) or 500.
`confidence` is the model's probability for the predicted class, not a guarantee of correctness.

**GET `/health`** → `{"status": "ok"}`

## Future improvements
Larger/more recent datasets, multilingual support, threshold tuning, feedback button, Docker, CI tests.
