const $ = (id) => document.getElementById(id);
const box = $("message"), counter = $("counter"), errorEl = $("error");
const analyzeBtn = $("analyzeBtn"), resultEl = $("result");

box.addEventListener("input", () => (counter.textContent = `${box.value.length} / 1000`));

document.querySelectorAll(".chip").forEach((chip) =>
  chip.addEventListener("click", () => {
    box.value = chip.dataset.text;
    box.dispatchEvent(new Event("input"));
    analyze();
  })
);

$("clearBtn").addEventListener("click", () => {
  box.value = "";
  box.dispatchEvent(new Event("input"));
  resultEl.hidden = true;
  showError("");
  box.focus();
});

analyzeBtn.addEventListener("click", analyze);
box.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") analyze();
});

function showError(msg) {
  errorEl.textContent = msg;
  errorEl.hidden = !msg;
}

function setLoading(on) {
  analyzeBtn.disabled = on;
  analyzeBtn.querySelector(".spinner").hidden = !on;
  analyzeBtn.querySelector(".label").textContent = on ? "Analyzing…" : "Analyze Message";
}

async function analyze() {
  const message = box.value.trim();
  showError("");
  if (!message) return showError("Please enter a message to analyze.");

  setLoading(true);
  try {
    const res = await fetch("/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    render(data);
  } catch (err) {
    resultEl.hidden = true;
    showError(err instanceof TypeError ? "Cannot reach the server. Is it running?" : err.message);
  } finally {
    setLoading(false);
  }
}

function render(data) {
  const isSpam = data.prediction === "Spam";
  const pct = Math.round(data.confidence * 1000) / 10;

  resultEl.className = `card result ${isSpam ? "spam" : "ham"}`;
  $("badge").textContent = isSpam ? "⚠" : "✓";
  $("verdict").textContent = isSpam ? "Likely Spam" : "Looks Safe (Ham)";
  $("verdictSub").textContent = isSpam
    ? "This message resembles spam seen in the training data."
    : "This message resembles normal messages seen in the training data.";
  $("confText").textContent = `${pct}%`;

  const bar = $("bar");
  bar.style.width = "0";
  resultEl.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = `${pct}%`)));

  const list = $("kwList");
  list.replaceChildren();
  (data.keywords || []).forEach((k) => {
    const t = document.createElement("span");
    t.className = `tag ${k.signal}`;
    t.textContent = k.word;
    list.appendChild(t);
  });
  $("kwWrap").hidden = !(data.keywords || []).length;
  resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
