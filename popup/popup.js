// Automatically toggle iframe when popup opens
(async function() {
  try {
    // Get the active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab) {
      console.error('No active tab found');
      return;
    }
    console.log(tab)
    // Send message to content script to toggle iframe
    chrome.tabs.sendMessage(tab.id, { action: 'toggleIframe' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error(chrome.runtime.lastError);
      }
      
      // Auto-close popup after triggering
      setTimeout(() => {
        window.close();
      }, 300);
    });
  } catch (error) {
    console.error(error);
  }
})();

