// Background service worker for Shopify Admin + App Scraper
// Handles message collection from all frames and provides merged results

const keyFor = (tabId) => `scrape:${tabId}`;

chrome.runtime.onInstalled.addListener(() => {
  console.log('Shopify Admin + App Scraper extension installed');
});

// Handle scrape results from content scripts
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "scrapeResult" && sender?.tab?.id) {
    const tabId = sender.tab.id;
    console.log(`[BACKGROUND] Received scrape result from frame ${sender.frameId} in tab ${tabId}:`, msg.payload);
    
    chrome.storage.session.get(keyFor(tabId), (store) => {
      const arr = store[keyFor(tabId)] || [];
      arr.push({ frameId: sender.frameId, ...msg.payload });
      chrome.storage.session.set({ [keyFor(tabId)]: arr });
      console.log(`[BACKGROUND] Stored result. Total results for tab ${tabId}:`, arr.length);
    });
    sendResponse?.({ ok: true });
  }
});

// Handle requests for merged scrape results
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "getScrapeResults") {
    // Use tabId from message, fallback to sender's tab ID
    const tabId = msg.tabId || sender?.tab?.id;
    console.log(`[BACKGROUND] Getting scrape results for tab ${tabId}`);
    
    if (!tabId) {
      console.log('[BACKGROUND] No tab ID available');
      sendResponse([]);
      return;
    }
    
    chrome.storage.session.get(keyFor(tabId), (store) => {
      const results = store[keyFor(tabId)] || [];
      console.log(`[BACKGROUND] Returning ${results.length} results for tab ${tabId}:`, results);
      sendResponse(results);
    });
    return true; // async
  }
});

// Clean up old data when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(keyFor(tabId));
  console.log(`[BACKGROUND] Cleaned up data for closed tab ${tabId}`);
});
