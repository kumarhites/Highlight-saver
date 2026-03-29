// popup.js — Extension popup logic

(function () {
  "use strict";

  // ── State ──────────────────────────────────────────────────────────────────
  let allHighlights = [];
  let activeColor = "all";
  let searchQuery = "";

  // ── DOM refs ───────────────────────────────────────────────────────────────
  const listEl = document.getElementById("highlightList");
  const emptyEl = document.getElementById("emptyState");
  const countEl = document.getElementById("countLabel");
  const searchInput = document.getElementById("searchInput");
  const settingsToggle = document.getElementById("settingsToggle");
  const settingsPanel = document.getElementById("settingsPanel");
  const apiKeyInput = document.getElementById("apiKeyInput");
  const saveApiKeyBtn = document.getElementById("saveApiKey");
  const clearAllBtn = document.getElementById("clearAllBtn");
  const filterDots = document.querySelectorAll(".fdot");
  const summaryModal = document.getElementById("summaryModal");
  const modalClose = document.getElementById("modalClose");
  const summarySpinner = document.getElementById("summarySpinner");
  const summaryText = document.getElementById("summaryText");

  // ── Load saved API key ─────────────────────────────────────────────────────
  chrome.storage.local.get({ openaiKey: "" }, ({ openaiKey }) => {
    if (openaiKey) apiKeyInput.value = openaiKey;
  });

  // ── Settings toggle ────────────────────────────────────────────────────────
  settingsToggle.addEventListener("click", () => {
    settingsPanel.classList.toggle("hidden");
  });

  saveApiKeyBtn.addEventListener("click", () => {
    const key = apiKeyInput.value.trim();
    chrome.storage.local.set({ openaiKey: key }, () => {
      saveApiKeyBtn.textContent = "Saved!";
      setTimeout(() => (saveApiKeyBtn.textContent = "Save"), 1400);
    });
  });

  clearAllBtn.addEventListener("click", () => {
    if (!confirm("Delete all highlights? This cannot be undone.")) return;
    chrome.storage.local.set({ highlights: [] }, () => {
      allHighlights = [];
      render();
    });
  });

  // ── Search ─────────────────────────────────────────────────────────────────
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.toLowerCase().trim();
    render();
  });

  // ── Color filter ───────────────────────────────────────────────────────────
  filterDots.forEach((dot) => {
    dot.addEventListener("click", () => {
      filterDots.forEach((d) => d.classList.remove("active"));
      dot.classList.add("active");
      activeColor = dot.dataset.color;
      render();
    });
  });

  // ── Load highlights ────────────────────────────────────────────────────────
  function loadHighlights() {
    chrome.runtime.sendMessage({ type: "GET_HIGHLIGHTS" }, ({ highlights }) => {
      allHighlights = highlights || [];
      render();
    });
  }

  // ── Filter highlights ──────────────────────────────────────────────────────
  function getFiltered() {
    return allHighlights.filter((h) => {
      const matchColor = activeColor === "all" || h.color === activeColor;
      const matchSearch =
        !searchQuery ||
        h.text.toLowerCase().includes(searchQuery) ||
        (h.title || "").toLowerCase().includes(searchQuery);
      return matchColor && matchSearch;
    });
  }

  // ── Format date ────────────────────────────────────────────────────────────
  function formatDate(iso) {
    const d = new Date(iso);
    const now = new Date();
    const diff = (now - d) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }

  // ── Get domain ─────────────────────────────────────────────────────────────
  function getDomain(url) {
    try {
      return new URL(url).hostname.replace("www.", "");
    } catch {
      return url;
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  function render() {
    const filtered = getFiltered();
    listEl.innerHTML = "";

    countEl.textContent =
      filtered.length === 0
        ? "no highlights"
        : `${filtered.length} highlight${filtered.length !== 1 ? "s" : ""}`;

    if (filtered.length === 0) {
      emptyEl.classList.remove("hidden");
      listEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    listEl.classList.remove("hidden");

    filtered.forEach((h, i) => {
      const card = document.createElement("div");
      card.className = "h-card";
      card.style.animationDelay = `${i * 0.04}s`;

      // Accent bar
      const accent = document.createElement("div");
      accent.className = "h-card-accent";
      accent.style.background = h.color || "#e8a838";

      // Body
      const body = document.createElement("div");
      body.className = "h-card-body";

      // Quote text
      const text = document.createElement("p");
      text.className = "h-text";
      text.textContent = `"${h.text}"`;

      // Meta row
      const meta = document.createElement("div");
      meta.className = "h-meta";

      const metaLeft = document.createElement("div");
      metaLeft.className = "h-meta-left";

      const site = document.createElement("div");
      site.className = "h-site";
      site.textContent = getDomain(h.url);

      const date = document.createElement("div");
      date.className = "h-date";
      date.textContent = formatDate(h.savedAt);

      metaLeft.appendChild(site);
      metaLeft.appendChild(date);

      // Actions
      const actions = document.createElement("div");
      actions.className = "h-actions";

      const sumBtn = document.createElement("button");
      sumBtn.className = "h-btn summarize";
      sumBtn.textContent = "✦ AI";
      sumBtn.title = "Summarize with AI";
      sumBtn.addEventListener("click", () => openSummaryModal(h));

      const delBtn = document.createElement("button");
      delBtn.className = "h-btn delete";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteHighlight(h.id, card));

      actions.appendChild(sumBtn);
      actions.appendChild(delBtn);

      meta.appendChild(metaLeft);
      meta.appendChild(actions);

      body.appendChild(text);
      body.appendChild(meta);

      // Source link — opens page and jumps to highlight
      const link = document.createElement("button");
      link.className = "h-link";
      link.textContent = "↗ " + (h.title || h.url);
      link.title = h.url;
      link.addEventListener("click", () => {
        chrome.runtime.sendMessage({
          type: "OPEN_AND_HIGHLIGHT",
          payload: { url: h.url, text: h.text, color: h.color },
        });
        window.close(); // close popup after opening tab
      });

      card.appendChild(accent);
      card.appendChild(body);
      card.appendChild(link);
      listEl.appendChild(card);
    });
  }

  // ── Delete ─────────────────────────────────────────────────────────────────
  function deleteHighlight(id, cardEl) {
    cardEl.style.transition = "opacity 0.2s, transform 0.2s";
    cardEl.style.opacity = "0";
    cardEl.style.transform = "translateX(8px)";

    setTimeout(() => {
      chrome.runtime.sendMessage(
        { type: "DELETE_HIGHLIGHT", payload: { id } },
        () => {
          allHighlights = allHighlights.filter((h) => h.id !== id);
          render();
        },
      );
    }, 200);
  }

  // ── AI Summary Modal ───────────────────────────────────────────────────────
  async function openSummaryModal(highlight) {
    chrome.storage.local.get({ openaiKey: "" }, async ({ openaiKey }) => {
      if (!openaiKey) {
        settingsPanel.classList.remove("hidden");
        apiKeyInput.focus();
        apiKeyInput.style.borderColor = "#f07070";
        setTimeout(() => (apiKeyInput.style.borderColor = ""), 1500);
        return;
      }

      // Show modal with spinner
      summaryModal.classList.remove("hidden");
      summarySpinner.classList.remove("hidden");
      summaryText.textContent = "";
      summaryText.classList.add("hidden");

      try {
        const response = await fetch(
          "https://api.groq.com/openai/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${openaiKey}`,
            },
            body: JSON.stringify({
              model: "llama-3.1-8b-instant",
              messages: [
                {
                  role: "system",
                  content:
                    "You are a concise research assistant. Summarize the provided text excerpt in 2–3 clear sentences. Focus on the key insight or claim. Be direct and insightful.",
                },
                {
                  role: "user",
                  content: `Summarize this highlighted text:\n\n"${highlight.text}"`,
                },
              ],
              max_tokens: 200,
              temperature: 0.5,
            }),
          },
        );

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error?.message || `API error ${response.status}`);
        }

        const data = await response.json();
        const summary = data.choices?.[0]?.message?.content?.trim();

        summarySpinner.classList.add("hidden");
        summaryText.textContent = summary || "No summary returned.";
        summaryText.classList.remove("hidden");
      } catch (err) {
        summarySpinner.classList.add("hidden");
        summaryText.textContent = `Error: ${err.message}`;
        summaryText.style.fontStyle = "normal";
        summaryText.style.color = "#f07070";
        summaryText.classList.remove("hidden");
      }
    });
  }

  // ── Close modal ────────────────────────────────────────────────────────────
  modalClose.addEventListener("click", () => {
    summaryModal.classList.add("hidden");
    summaryText.style.fontStyle = "";
    summaryText.style.color = "";
  });

  summaryModal.addEventListener("click", (e) => {
    if (e.target === summaryModal) {
      summaryModal.classList.add("hidden");
    }
  });

  // ── Init ───────────────────────────────────────────────────────────────────
  loadHighlights();
})();
