// background.js — Service Worker
// Handles messages between content script and popup

chrome.runtime.onInstalled.addListener(() => {
  console.log("Highlight Saver installed.");
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "SAVE_HIGHLIGHT") {
    const { text, url, title, color } = message.payload;

    chrome.storage.local.get({ highlights: [] }, (data) => {
      const highlights = data.highlights;
      const newHighlight = {
        id: Date.now().toString(),
        text,
        url,
        title,
        color: color || "#e8a838",
        savedAt: new Date().toISOString(),
      };
      highlights.unshift(newHighlight);
      chrome.storage.local.set({ highlights }, () => {
        sendResponse({ success: true, highlight: newHighlight });
      });
    });

    return true; // keep message channel open for async
  }

  if (message.type === "DELETE_HIGHLIGHT") {
    const { id } = message.payload;
    chrome.storage.local.get({ highlights: [] }, (data) => {
      const updated = data.highlights.filter((h) => h.id !== id);
      chrome.storage.local.set({ highlights: updated }, () => {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.type === "GET_HIGHLIGHTS") {
    chrome.storage.local.get({ highlights: [] }, (data) => {
      sendResponse({ highlights: data.highlights });
    });
    return true;
  }

  // Open a URL in a new tab, wait for it to load, then highlight the text
  if (message.type === "OPEN_AND_HIGHLIGHT") {
    const { url, text, color } = message.payload;

    chrome.tabs.create({ url }, (tab) => {
      const tabId = tab.id;

      function onUpdated(updatedTabId, changeInfo) {
        if (updatedTabId !== tabId || changeInfo.status !== "complete") return;
        chrome.tabs.onUpdated.removeListener(onUpdated);

        // Small delay to let page JS settle
        setTimeout(() => {
          chrome.tabs.sendMessage(tabId, {
            type: "FIND_AND_HIGHLIGHT",
            payload: { text, color },
          });
        }, 600);
      }

      chrome.tabs.onUpdated.addListener(onUpdated);
    });

    sendResponse({ success: true });
    return true;
  }
});
