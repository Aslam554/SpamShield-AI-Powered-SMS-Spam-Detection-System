"""Quick exploratory analysis.  Run:  python eda.py   (saves charts to /models)"""
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
import seaborn as sns

df = pd.read_csv(Path(__file__).parent / "dataset" / "spam.csv", encoding="latin-1")[["v1", "v2"]]
df.columns = ["label", "text"]
df = df.drop_duplicates()
df["length"] = df["text"].str.len()

print(df["label"].value_counts(), "\n")
print(df.groupby("label")["length"].describe().round(1))

fig, ax = plt.subplots(1, 2, figsize=(11, 4))
sns.countplot(data=df, x="label", palette=["#3b82f6", "#7c5cfc"], ax=ax[0]); ax[0].set_title("Class distribution")
sns.histplot(data=df, x="length", hue="label", bins=40, ax=ax[1]); ax[1].set_title("Message length by class")
plt.tight_layout(); plt.savefig(Path(__file__).parent / "models" / "eda.png", dpi=150)
print("Saved models/eda.png")
