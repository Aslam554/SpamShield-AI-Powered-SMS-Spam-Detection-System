"""Text cleaning shared by train.py and app.py (so training and prediction match)."""
import re

URL_RE = re.compile(r"(https?://\S+|www\.\S+)")
NUM_RE = re.compile(r"\d+")
NON_LETTER_RE = re.compile(r"[^a-z\s]")


def clean_text(text: str) -> str:
    text = str(text).lower()
    text = URL_RE.sub(" urltoken ", text)   # keep the *signal* that a link exists
    text = NUM_RE.sub(" numtoken ", text)   # long numbers/prices are typical of spam
    text = NON_LETTER_RE.sub(" ", text)     # drop punctuation / special characters
    return re.sub(r"\s+", " ", text).strip()
