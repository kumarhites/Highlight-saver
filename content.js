// content.js — Detects text selection and shows Save bubble

(function () {
  "use strict";

  const COLORS = [
    { hex: "#e8a838", label: "Amber" },
    { hex: "#6bcf7f", label: "Sage" },
    { hex: "#7eb8f7", label: "Sky" },
    { hex: "#f07070", label: "Rose" },
    { hex: "#c97ff5", label: "Lavender" },
  ];

  let bubble = null;
  let selectedColor = COLORS[0].hex;
  let selectionRange = null;

  // ── Remove existing bubble ──────────────────────────────────────────────────
  function removeBubble() {
    if (bubble) {
      bubble.remove();
      bubble = null;
    }
  }

  // ── Show toast ──────────────────────────────────────────────────────────────
  function showToast(msg) {
    const existing = document.getElementById("hs-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.id = "hs-toast";
    toast.textContent = msg;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.animation = "hs-toastOut 0.25s ease forwards";
      setTimeout(() => toast.remove(), 260);
    }, 1800);
  }

  // ── Build bubble UI ─────────────────────────────────────────────────────────
  function createBubble(x, y, selectedText) {
    removeBubble();

    bubble = document.createElement("div");
    bubble.id = "hs-bubble";
    bubble.style.left = `${x}px`;
    bubble.style.top = `${y}px`;

    const card = document.createElement("div");
    card.className = "hs-card";

    // Label
    const label = document.createElement("span");
    label.className = "hs-label";
    label.textContent = "Save highlight?";

    // Color dots
    const colorRow = document.createElement("div");
    colorRow.className = "hs-colors";

    COLORS.forEach((c) => {
      const dot = document.createElement("button");
      dot.className = "hs-dot" + (c.hex === selectedColor ? " hs-selected" : "");
      dot.style.background = c.hex;
      dot.title = c.label;
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        selectedColor = c.hex;
        colorRow.querySelectorAll(".hs-dot").forEach((d) =>
          d.classList.remove("hs-selected")
        );
        dot.classList.add("hs-selected");
      });
      colorRow.appendChild(dot);
    });

    // Save button
    const saveBtn = document.createElement("button");
    saveBtn.className = "hs-save-btn";
    saveBtn.textContent = "Save";
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      saveHighlight(selectedText);
    });

    // Dismiss button
    const dismiss = document.createElement("button");
    dismiss.className = "hs-dismiss";
    dismiss.textContent = "×";
    dismiss.addEventListener("click", (e) => {
      e.stopPropagation();
      removeBubble();
    });

    card.appendChild(label);
    card.appendChild(colorRow);
    card.appendChild(saveBtn);
    card.appendChild(dismiss);
    bubble.appendChild(card);
    document.body.appendChild(bubble);
  }

  // ── Save highlight via background ────────────────────────────────────────────
  function saveHighlight(text) {
    chrome.runtime.sendMessage(
      {
        type: "SAVE_HIGHLIGHT",
        payload: {
          text: text.trim(),
          url: window.location.href,
          title: document.title,
          color: selectedColor,
        },
      },
      (response) => {
        if (response && response.success) {
          showToast("✓ Highlight saved");
          removeBubble();
        }
      }
    );
  }

  // ── Mouse up — detect selection ──────────────────────────────────────────────
  document.addEventListener("mouseup", (e) => {
    // Don't trigger inside the bubble itself
    if (bubble && bubble.contains(e.target)) return;

    setTimeout(() => {
      const selection = window.getSelection();
      const text = selection ? selection.toString().trim() : "";

      if (!text || text.length < 3) {
        removeBubble();
        return;
      }

      // Store range for possible use later
      selectionRange = selection.getRangeAt(0);

      // Position bubble above the selection end point
      const rect = selectionRange.getBoundingClientRect();
      const scrollX = window.scrollX || window.pageXOffset;
      const scrollY = window.scrollY || window.pageYOffset;

      const bubbleX = Math.min(
        rect.left + scrollX,
        window.innerWidth + scrollX - 240
      );
      const bubbleY = rect.top + scrollY - 52;

      createBubble(bubbleX, bubbleY, text);
    }, 10);
  });

  // ── Click outside — dismiss ─────────────────────────────────────────────────
  document.addEventListener("mousedown", (e) => {
    if (bubble && !bubble.contains(e.target)) {
      removeBubble();
    }
  });

  // ── Keydown Escape — dismiss ─────────────────────────────────────────────────
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") removeBubble();
  });

  // ── Find & highlight saved text on page load ─────────────────────────────────
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "FIND_AND_HIGHLIGHT") {
      const { text, color } = message.payload;
      findAndHighlight(text, color);
    }
  });

  function findAndHighlight(searchText, color) {
    if (!searchText) return;

    // Walk all text nodes in the document
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          // Skip script, style, our own injected elements
          const tag = node.parentElement?.tagName?.toLowerCase();
          if (["script", "style", "noscript", "hs-mark"].includes(tag)) {
            return NodeFilter.FILTER_REJECT;
          }
          if (node.parentElement?.closest("#hs-bubble, #hs-toast, hs-mark")) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );

    // Collect all text nodes
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) textNodes.push(node);

    // Build a concatenated string with node boundaries tracked
    let combined = "";
    const nodeMap = []; // { start, end, node }
    for (const n of textNodes) {
      const start = combined.length;
      combined += n.textContent;
      nodeMap.push({ start, end: combined.length, node: n });
    }

    // Case-insensitive search
    const idx = combined.toLowerCase().indexOf(searchText.toLowerCase());
    if (idx === -1) {
      showToast("⚠ Text not found on page");
      return;
    }

    const matchEnd = idx + searchText.length;

    // Find which nodes overlap the match
    const affected = nodeMap.filter(
      (m) => m.end > idx && m.start < matchEnd
    );
    if (!affected.length) return;

    // Inject a style tag for the animation if not already there
    if (!document.getElementById("hs-highlight-style")) {
      const style = document.createElement("style");
      style.id = "hs-highlight-style";
      style.textContent = `
        hs-mark {
          background: ${color}40;
          border-bottom: 2px solid ${color};
          border-radius: 2px;
          padding: 1px 0;
          animation: hs-pulse 1.8s ease 0.3s 3;
          display: inline;
        }
        @keyframes hs-pulse {
          0%   { background: ${color}40; }
          50%  { background: ${color}99; }
          100% { background: ${color}40; }
        }
      `;
      document.head.appendChild(style);
    }

    let firstMark = null;

    // Wrap each affected node
    for (const { start, end, node } of affected) {
      const overlapStart = Math.max(idx, start) - start;
      const overlapEnd = Math.min(matchEnd, end) - start;

      const before = node.textContent.slice(0, overlapStart);
      const matched = node.textContent.slice(overlapStart, overlapEnd);
      const after = node.textContent.slice(overlapEnd);

      const frag = document.createDocumentFragment();

      if (before) frag.appendChild(document.createTextNode(before));

      const mark = document.createElement("hs-mark");
      mark.textContent = matched;
      frag.appendChild(mark);
      if (!firstMark) firstMark = mark;

      if (after) frag.appendChild(document.createTextNode(after));

      node.parentNode.replaceChild(frag, node);
    }

    // Scroll to the highlighted text
    if (firstMark) {
      setTimeout(() => {
        firstMark.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    }
  }
})();
