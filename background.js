// Handle installation
chrome.runtime.onInstalled.addListener(() => {
  console.log('AVRL-Glass extension installed successfully!');
});

async function makeApiRequest(apiRequest) {
  if (!apiRequest || !apiRequest.url) {
    return {
      success: false,
      error: 'Missing API request URL'
    };
  }

  const url = new URL(apiRequest.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return {
      success: false,
      error: 'Unsupported API request URL protocol'
    };
  }

  const headers = apiRequest.headers && typeof apiRequest.headers === 'object'
    ? apiRequest.headers
    : {};
  const options = {
    method: apiRequest.method || 'GET',
    headers,
    redirect: apiRequest.redirect || 'follow'
  };

  if (apiRequest.body !== undefined && apiRequest.body !== null) {
    options.body = typeof apiRequest.body === 'string'
      ? apiRequest.body
      : JSON.stringify(apiRequest.body);
  }

  const response = await fetch(url.toString(), options);
  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    data = { raw: text };
  }

  if (!response.ok) {
    return {
      success: false,
      status: response.status,
      error: data?.message || data?.error || `API request failed (Status: ${response.status})`,
      data
    };
  }

  return {
    success: true,
    status: response.status,
    data
  };
}

let latestSelectedText = {
  text: '',
  url: '',
  tabId: null,
  windowId: null,
  updatedAt: 0
};

function getFreshCachedSelection(maxAgeMs = 15 * 60 * 1000) {
  if (!latestSelectedText.text) return null;
  if (Date.now() - latestSelectedText.updatedAt > maxAgeMs) return null;
  return latestSelectedText;
}

function storeSelectedText(text, sender) {
  console.log(text,sender)
  const trimmedText = String(text || '').trim();
  if (!trimmedText) return;
  latestSelectedText = {
    text: trimmedText,
    url: sender?.tab?.url || '',
    tabId: sender?.tab?.id || null,
    windowId: sender?.tab?.windowId || null,
    updatedAt: Date.now()
  };
}

function clearSelectionInOtherTabs(sourceTabId) {
  if (!sourceTabId) return;

  chrome.tabs.query({}, (tabs) => {
    (tabs || [])
      .filter((tab) => tab?.id && tab.id !== sourceTabId)
      .forEach((tab) => {
        chrome.tabs.sendMessage(tab.id, { action: 'clear-selection-direct' }, () => {
          // Some tabs will not have our content script. Ignore those expected failures.
          void chrome.runtime.lastError;
        });
      });
  });
}

function clearSelectionInTab(tabId, callback) {
  if (!tabId) {
    if (callback) callback();
    return;
  }

  chrome.tabs.sendMessage(tabId, { action: 'clear-selection-direct' }, () => {
    if (callback) callback();
  });
}

function clearSelectionInAllTabs(sendResponse) {
  latestSelectedText = { text: '', url: '', tabId: null, windowId: null, updatedAt: 0 };

  chrome.tabs.query({}, (tabs) => {
    const targetTabs = (tabs || []).filter((tab) => tab?.id);
    if (!targetTabs.length) {
      sendResponse({ success: true, clearedTabs: 0 });
      return;
    }

    let pending = targetTabs.length;
    let clearedTabs = 0;

    targetTabs.forEach((tab) => {
      chrome.tabs.sendMessage(tab.id, { action: 'clear-selection-direct' }, () => {
        if (!chrome.runtime.lastError) {
          clearedTabs += 1;
        }

        pending -= 1;
        if (pending === 0) {
          sendResponse({ success: true, clearedTabs });
        }
      });
    });
  });
}

function getSelectedTextFromActiveTab(sendResponse) {
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab?.id) {
      const cached = getFreshCachedSelection();
      sendResponse({ success: Boolean(cached), text: cached?.text || '' });
      return;
    }

    chrome.tabs.sendMessage(tab.id, { action: 'get-selected-text-direct' }, (response) => {
      const runtimeError = chrome.runtime.lastError;
      const selectedText = String(response?.text || '').trim();
      if (!runtimeError && selectedText) {
        latestSelectedText = {
          text: selectedText,
          url: tab.url || '',
          tabId: tab.id,
          windowId: tab.windowId,
          updatedAt: Date.now()
        };
        sendResponse({ success: true, text: selectedText, source: 'active-tab' });
        return;
      }

      const cached = getFreshCachedSelection();
      sendResponse({
        success: Boolean(cached),
        text: cached?.text || '',
        source: cached ? 'cached-selection' : 'none',
        error: runtimeError?.message || ''
      });
    });
  });
}

function clearSelectionFromActiveTab(sendResponse) {
  clearSelectionInAllTabs(sendResponse);
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'avrl.selection.update') {
    storeSelectedText(request.text, sender);
    clearSelectionInOtherTabs(sender?.tab?.id);
    sendResponse({ success: true });
    return false;
  }

  if (request.action === 'get-selected-text-from-active-tab') {
    getSelectedTextFromActiveTab(sendResponse);
    return true;
  }

  if (request.action === 'clear-selection-from-active-tab') {
    clearSelectionFromActiveTab(sendResponse);
    return true;
  }

  if (request.action === 'api.fetch') {
    makeApiRequest(request.apiRequest)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({
          success: false,
          error: error.message || String(error)
        });
      });

    return true;
  }

  if (request.action === 'open-login-page') {
    // Store the current tab ID before opening login page
    const originTabId = sender.tab?.id;
    
    if (originTabId) {
      // Store the origin tab ID with timestamp (expires in 5 minutes)
      const expiresAt = Date.now() + (5 * 60 * 1000); // 5 minutes from now
      chrome.storage.local.set({ 
        'glass_origin_tab_id': originTabId,
        'glass_origin_tab_expires': expiresAt
      }, () => {
        console.log('[Background] Stored origin tab ID:', originTabId, 'expires at:', new Date(expiresAt).toISOString());
      });
    }
    
    // Open the login page in a new tab
    const loginUrl = request.url || 'https://glass.1avrl.com/render_page_to_user';
    chrome.tabs.create({ url: loginUrl }, (newTab) => {
      console.log('[Background] Opened login page in new tab:', newTab.id);
      sendResponse({ success: true, newTabId: newTab.id, originTabId: originTabId });
    });
    
    return true; // Keep message channel open for async response
  }
  
  if (request.action === 'return-to-origin-tab') {
    // Get the stored origin tab ID and check if it's still valid
    chrome.storage.local.get(['glass_origin_tab_id', 'glass_origin_tab_expires'], (result) => {
      const originTabId = result.glass_origin_tab_id;
      const expiresAt = result.glass_origin_tab_expires;
      
      // Check if expired
      if (!originTabId || !expiresAt || Date.now() > expiresAt) {
        console.log('[Background] Origin tab ID expired or not found');
        // Clear expired data
        chrome.storage.local.remove(['glass_origin_tab_id', 'glass_origin_tab_expires']);
        sendResponse({ success: false, error: 'Origin tab ID expired or not found' });
        return;
      }
      
      chrome.tabs.update(originTabId, { active: true }, () => {
        console.log('[Background] Switched back to origin tab:', originTabId);
        // Clear the stored tab ID after use
        chrome.storage.local.remove(['glass_origin_tab_id', 'glass_origin_tab_expires']);
        sendResponse({ success: true });
      });
    });
    
    return true; // Keep message channel open for async response
  }
});
