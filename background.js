// Handle installation
chrome.runtime.onInstalled.addListener(() => {
  console.log('AVRL-Glass extension installed successfully!');
});

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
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

