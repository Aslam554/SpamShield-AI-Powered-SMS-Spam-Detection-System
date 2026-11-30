const $ = (id) => document.getElementById(id);

const API_BASE = window.location.protocol === "file:" || window.location.origin === "null"
  ? "http://127.0.0.1:5000"
  : "";

const box = $("message");
const counter = $("counter");
const wordCountTag = $("wordCountTag");
const linkTag = $("linkTag");
const phoneTag = $("phoneTag");
const urgencyTag = $("urgencyTag");
const errorEl = $("error");
const errorMsg = $("errorMsg");
const analyzeBtn = $("analyzeBtn");
const resultEl = $("result");
const statusText = $("statusText");
const systemStatus = $("systemStatus");

let currentFilter = "all";
let lastAnalysis = null;

const SAMPLES = [
  "Congratulations! You've won a £1000 gift card. Click http://bit.ly/claim-now to claim your free prize today!",
  "URGENT: Your bank account has been suspended due to suspicious activity. Call 09061234567 immediately to verify.",
  "USPS: Your package could not be delivered due to incomplete street address. Please update details at: usps-postdelivery.com",
  "Hey, are we still meeting for lunch tomorrow at 1? Let me know if that time works.",
  "Can you pick up some milk and eggs on your way home? Thanks so much!",
  "Your one-time authentication passcode is 749210. Valid for 10 minutes. Please do not share this code with anyone."
];

const URGENCY_RE = /\b(urgent|immediately|action required|suspended|verify|expire|limited time|act now|winner|claim|congratulations|alert|locked)\b/i;
const URL_RE = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-z0-9-]+\.(com|net|org|info|co|uk|ly|io)\b)/i;
const PHONE_RE = /(\+?\d[\d\s\-()]{6,}\d|\b0\d{9,10}\b|\b\d{5,6}\b)/;

function initTheme() {
  const saved = localStorage.getItem("spamshield_theme") || "dark";
  document.documentElement.setAttribute("data-theme", saved);
}

$("themeToggle").addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "dark";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("spamshield_theme", next);
  showToast(`Switched to ${next} mode`);
});

async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    if (res.ok && data.status === "ok") {
      statusText.textContent = "Model Ready";
      systemStatus.querySelector(".status-dot").style.backgroundColor = "var(--ham)";
      systemStatus.querySelector(".status-dot").style.boxShadow = "0 0 8px var(--ham)";
    } else {
      statusText.textContent = "Model Not Loaded";
      systemStatus.querySelector(".status-dot").style.backgroundColor = "var(--warning)";
    }
  } catch {
    statusText.textContent = "Server Offline";
    systemStatus.querySelector(".status-dot").style.backgroundColor = "var(--spam)";
    systemStatus.querySelector(".status-dot").style.boxShadow = "0 0 8px var(--spam)";
  }
}

function updateLiveMeta() {
  const val = box.value;
  counter.textContent = `${val.length} / 1000`;
  const words = val.trim() ? val.trim().split(/\s+/).length : 0;
  wordCountTag.textContent = `${words} ${words === 1 ? "word" : "words"}`;

  const hasUrl = URL_RE.test(val);
  const hasPhone = PHONE_RE.test(val);
  const hasUrgency = URGENCY_RE.test(val);

  linkTag.hidden = !hasUrl;
  linkTag.className = hasUrl ? "meta-tag alert" : "meta-tag";
  phoneTag.hidden = !hasPhone;
  phoneTag.className = hasPhone ? "meta-tag alert" : "meta-tag";
  urgencyTag.hidden = !hasUrgency;
  urgencyTag.className = hasUrgency ? "meta-tag alert" : "meta-tag";
}

box.addEventListener("input", updateLiveMeta);

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    box.value = chip.dataset.text;
    updateLiveMeta();
    analyze();
  });
});

$("pasteBtn").addEventListener("click", async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return showToast("Clipboard is empty");
    box.value = text.slice(0, 1000);
    updateLiveMeta();
    showToast("Pasted from clipboard");
    box.focus();
  } catch {
    showToast("Clipboard permission denied. Use Ctrl+V");
    box.focus();
  }
});

$("randomBtn").addEventListener("click", () => {
  const pick = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
  box.value = pick;
  updateLiveMeta();
  analyze();
});

$("clearBtn").addEventListener("click", () => {
  box.value = "";
  updateLiveMeta();
  resultEl.hidden = true;
  showError("");
  box.focus();
});

$("newScanBtn").addEventListener("click", () => {
  box.value = "";
  updateLiveMeta();
  resultEl.hidden = true;
  showError("");
  box.focus();
});

analyzeBtn.addEventListener("click", analyze);
box.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    analyze();
  }
});

function showError(msg) {
  errorMsg.textContent = msg;
  errorEl.hidden = !msg;
}

function setLoading(on) {
  analyzeBtn.disabled = on;
  analyzeBtn.querySelector(".spinner").hidden = !on;
  analyzeBtn.querySelector(".btn-icon").hidden = on;
  analyzeBtn.querySelector(".label").textContent = on ? "Analyzing..." : "Analyze Message";
}

async function analyze() {
  const message = box.value.trim();
  showError("");
  if (!message) return showError("Please enter or paste an SMS message to analyze.");

  setLoading(true);
  const t0 = performance.now();
  try {
    const res = await fetch(`${API_BASE}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    const elapsed = Math.max(1, Math.round(performance.now() - t0));

    lastAnalysis = { message, data, elapsed };
    renderResult(message, data, elapsed);
    addHistory(message, data);
    checkHealth();
  } catch (err) {
    resultEl.hidden = true;
    showError(
      err instanceof TypeError
        ? "Cannot reach the server at http://127.0.0.1:5000. Start it with 'python app.py'."
        : err.message
    );
    checkHealth();
  } finally {
    setLoading(false);
  }
}

function updateCheckItem(elId, statusId, flagged, flaggedText, safeText) {
  const el = $(elId);
  const st = $(statusId);
  el.classList.toggle("flagged", flagged);
  el.querySelector(".check-icon").textContent = flagged ? "!" : "✓";
  st.textContent = flagged ? flaggedText : safeText;
}

function renderResult(message, data, elapsed) {
  const isSpam = data.prediction === "Spam";
  const pct = Math.round(data.confidence * 1000) / 10;

  resultEl.className = `card result-card ${isSpam ? "spam" : "ham"}`;
  $("badge").innerHTML = isSpam
    ? `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>`
    : `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`;

  $("verdict").textContent = isSpam ? "THREAT DETECTED: SPAM" : "VERIFIED SAFE (HAM)";
  const riskPill = $("riskLevelPill");
  riskPill.textContent = isSpam ? (pct >= 85 ? "High Risk" : "Suspicious") : "Safe";

  $("verdictSub").textContent = isSpam
    ? "This message contains patterns strongly associated with SMS spam or phishing."
    : "This message resembles legitimate everyday communication.";

  $("confText").textContent = `${pct.toFixed(1)}%`;
  $("latencyTime").textContent = `${elapsed}ms`;

  const bar = $("bar");
  bar.style.width = "0%";
  resultEl.hidden = false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bar.style.width = `${pct}%`;
    });
  });

  // Render Keywords
  const kwList = $("kwList");
  const kwEmpty = $("kwEmpty");
  kwList.replaceChildren();
  const kws = data.keywords || [];
  if (kws.length > 0) {
    kwEmpty.hidden = true;
    kws.forEach((k) => {
      const tag = document.createElement("span");
      tag.className = `signal-tag ${k.signal}`;
      tag.textContent = `${k.signal === "spam" ? "▲" : "▼"} ${k.word}`;
      tag.title = k.signal === "spam" ? "Strong spam indicator" : "Legitimate message indicator";
      kwList.appendChild(tag);
    });
  } else {
    kwEmpty.hidden = false;
  }

  // Heuristic checks
  const hasUrl = URL_RE.test(message);
  const hasUrgency = URGENCY_RE.test(message);
  const hasPhone = PHONE_RE.test(message);
  const letters = message.replace(/[^a-zA-Z]/g, "");
  const upperCount = (message.match(/[A-Z]/g) || []).length;
  const highCaps = letters.length > 10 && upperCount / letters.length > 0.4;

  updateCheckItem("checkLinks", "statusLinks", hasUrl, "URL Detected", "None Detected");
  updateCheckItem("checkUrgency", "statusUrgency", hasUrgency, "Flagged", "None Detected");
  updateCheckItem("checkPhone", "statusPhone", hasPhone, "Number Found", "None Detected");
  updateCheckItem("checkShouting", "statusShouting", highCaps, "Excessive Caps", "Normal");

  resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

$("copyReportBtn").addEventListener("click", async () => {
  if (!lastAnalysis) return;
  const { message, data, elapsed } = lastAnalysis;
  const pct = (Math.round(data.confidence * 1000) / 10).toFixed(1);
  const kws = (data.keywords || []).map((k) => `${k.word} (${k.signal})`).join(", ") || "None";
  const report = [
    `SpamShield AI Analysis Report`,
    `Verdict: ${data.prediction} (${pct}% confidence)`,
    `Latency: ${elapsed}ms`,
    `Key Signals: ${kws}`,
    `Message: "${message}"`
  ].join("\n");

  try {
    await navigator.clipboard.writeText(report);
    showToast("Report copied to clipboard");
  } catch {
    showToast("Could not copy report");
  }
});

// History Management
const HISTORY_KEY = "spamshield_history";

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {}
}

function addHistory(message, data) {
  const items = loadHistory().filter((i) => i.message !== message);
  items.unshift({
    message,
    prediction: data.prediction,
    confidence: data.confidence,
    time: Date.now(),
  });
  saveHistory(items.slice(0, 50));
  renderHistory();
}

function formatTimeAgo(ts) {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function renderHistory() {
  const allItems = loadHistory();
  const list = $("historyList");
  list.replaceChildren();
  $("historyCard").hidden = allItems.length === 0;
  $("historyCountBadge").textContent = allItems.length;

  const filtered = currentFilter === "all"
    ? allItems
    : allItems.filter((i) => i.prediction === currentFilter);

  filtered.forEach((item) => {
    const li = document.createElement("li");
    li.className = "history-item";

    const main = document.createElement("div");
    main.className = "history-main";

    const snippet = document.createElement("span");
    snippet.className = "history-snippet";
    snippet.textContent = item.message;

    const time = document.createElement("span");
    time.className = "history-time";
    time.textContent = formatTimeAgo(item.time);

    main.append(snippet, time);

    const meta = document.createElement("div");
    meta.className = "history-meta";

    const tag = document.createElement("span");
    const isSpam = item.prediction === "Spam";
    tag.className = `history-tag ${isSpam ? "spam" : "ham"}`;
    tag.textContent = `${isSpam ? "Spam" : "Safe"} · ${Math.round(item.confidence * 100)}%`;

    const del = document.createElement("button");
    del.className = "history-del-btn";
    del.type = "button";
    del.title = "Remove";
    del.textContent = "×";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      const updated = loadHistory().filter((x) => x.time !== item.time || x.message !== item.message);
      saveHistory(updated);
      renderHistory();
    });

    meta.append(tag, del);
    li.append(main, meta);

    li.addEventListener("click", () => {
      box.value = item.message;
      updateLiveMeta();
      analyze();
    });

    list.appendChild(li);
  });
}

document.querySelectorAll(".filter-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    currentFilter = tab.dataset.filter;
    renderHistory();
  });
});

$("clearHistory").addEventListener("click", () => {
  saveHistory([]);
  renderHistory();
  showToast("Scan history cleared");
});

// Modal Controls
const modal = $("benchmarkModal");
$("benchmarkBtn").addEventListener("click", () => {
  modal.hidden = false;
});
$("closeModalBtn").addEventListener("click", () => {
  modal.hidden = true;
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) modal.hidden = true;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !modal.hidden) modal.hidden = true;
});

// Toast System
function showToast(msg) {
  const container = $("toastContainer");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "all 0.2s ease";
    setTimeout(() => toast.remove(), 200);
  }, 2400);
}

// Initialize
initTheme();
updateLiveMeta();
renderHistory();
checkHealth();
