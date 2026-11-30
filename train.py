"""Train, compare and save the SMS spam models.  Run:  python train.py"""
import json
from pathlib import Path

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score,
                             precision_score, recall_score)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

from preprocess import clean_text

BASE = Path(__file__).parent
DATA = BASE / "dataset" / "spam.csv"
MODELS = BASE / "models"
MODELS.mkdir(exist_ok=True)
SEED = 42


def load_data() -> pd.DataFrame:
    # The Kaggle file is latin-1 encoded; v1 = label, v2 = text, other columns are empty noise.
    df = pd.read_csv(DATA, encoding="latin-1")[["v1", "v2"]]
    df.columns = ["label", "text"]
    print(f"Raw shape: {df.shape}")
    print(f"Missing values:\n{df.isna().sum()}")
    print(f"Duplicate rows: {df.duplicated().sum()}")
    df = df.dropna().drop_duplicates().reset_index(drop=True)
    print(f"Shape after cleaning: {df.shape}")
    print("Class distribution:\n", df["label"].value_counts(), "\n")
    df["y"] = (df["label"] == "spam").astype(int)
    df["clean"] = df["text"].apply(clean_text)
    return df


def make_vectorizer() -> TfidfVectorizer:
    return TfidfVectorizer(stop_words="english", ngram_range=(1, 2), min_df=2, sublinear_tf=True)


def get_models() -> dict:
    return {
        "Multinomial Naive Bayes": MultinomialNB(alpha=0.1),
        "Logistic Regression": LogisticRegression(max_iter=1000, class_weight="balanced", random_state=SEED),
        # LinearSVC has no probabilities, so we calibrate it to get a usable confidence score.
        "Support Vector Machine": CalibratedClassifierCV(
            LinearSVC(class_weight="balanced", random_state=SEED), cv=5),
    }


def term_log_odds(vec, X_train, y_train) -> dict:
    """Smoothed spam-vs-ham log-odds per word, used only for the UI 'explanation'."""
    spam = np.asarray(X_train[y_train == 1].sum(axis=0)).ravel() + 1
    ham = np.asarray(X_train[y_train == 0].sum(axis=0)).ravel() + 1
    odds = np.log(spam / spam.sum()) - np.log(ham / ham.sum())
    return dict(zip(vec.get_feature_names_out(), odds.round(4).tolist()))


def main():
    df = load_data()
    X_tr, X_te, y_tr, y_te = train_test_split(
        df["clean"], df["y"], test_size=0.2, stratify=df["y"], random_state=SEED)

    # 1) Model selection with cross-validation on the TRAIN set only (the test set stays untouched).
    cv = StratifiedKFold(5, shuffle=True, random_state=SEED)
    cv_f1 = {}
    for name, model in get_models().items():
        pipe = make_pipeline(make_vectorizer(), model)   # vectorizer is re-fit inside each fold: no leakage
        cv_f1[name] = cross_val_score(pipe, X_tr, y_tr, cv=cv, scoring="f1").mean()
        print(f"CV spam-F1  {name:<26} {cv_f1[name]:.4f}")

    # 2) Fit the vectorizer on the training data only, then train and evaluate each model.
    vec = make_vectorizer()
    Xtr, Xte = vec.fit_transform(X_tr), vec.transform(X_te)
    results, fitted = [], {}
    fig, axes = plt.subplots(1, 3, figsize=(15, 4))
    for ax, (name, model) in zip(axes, get_models().items()):
        model.fit(Xtr, y_tr)
        fitted[name] = model
        pred = model.predict(Xte)
        results.append({
            "model": name,
            "accuracy": accuracy_score(y_te, pred),
            "precision": precision_score(y_te, pred),
            "recall": recall_score(y_te, pred),
            "f1": f1_score(y_te, pred),
            "cv_f1": cv_f1[name],
        })
        sns.heatmap(confusion_matrix(y_te, pred), annot=True, fmt="d", cmap="Purples", cbar=False,
                    xticklabels=["Ham", "Spam"], yticklabels=["Ham", "Spam"], ax=ax)
        ax.set_title(name); ax.set_xlabel("Predicted"); ax.set_ylabel("Actual")
    plt.tight_layout(); plt.savefig(MODELS / "confusion_matrices.png", dpi=150); plt.close()

    table = pd.DataFrame(results).round(4)
    print("\nTest-set results (spam = positive class):\n", table.to_string(index=False))

    # 3) Best model = highest cross-validated spam-F1 (accuracy alone is misleading on imbalanced data).
    best_name = max(cv_f1, key=cv_f1.get)
    print(f"\nBest model: {best_name}")

    joblib.dump(fitted[best_name], MODELS / "spam_model.pkl")
    joblib.dump(vec, MODELS / "tfidf_vectorizer.pkl")
    joblib.dump(term_log_odds(vec, Xtr, y_tr.values), MODELS / "term_weights.pkl")
    table.to_csv(MODELS / "metrics.csv", index=False)
    (MODELS / "metrics.md").write_text(table.to_markdown(index=False) if _has_tabulate() else table.to_string(index=False))
    (MODELS / "best_model.json").write_text(json.dumps({"best_model": best_name}))
    print("Saved model, vectorizer, term weights, metrics and confusion matrices to /models")


def _has_tabulate() -> bool:
    try:
        import tabulate  # noqa: F401
        return True
    except ImportError:
        return False


if __name__ == "__main__":
    main()
