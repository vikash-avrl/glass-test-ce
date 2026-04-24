// Automatically toggle iframe when popup opens
(async function() {
  const statusEl = document.getElementById('popup-status');

  function showStatus(message) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.add('show');
    alert(message)
  }

  function isExtensionContextInvalidatedError(errorLike) {
    const message = typeof errorLike === 'string'
      ? errorLike
      : (errorLike?.message || '');
    return message.toLowerCase().includes('extension context invalidated');
  }

  function showContextInvalidatedMessage() {
    showStatus('Context Invalidated please reload the page');
  }

  function isRestrictedTabUrl(url) {
    const normalized = String(url || '').toLowerCase();
    return (
      normalized.startsWith('chrome://') ||
      normalized.startsWith('edge://') ||
      normalized.startsWith('about:') ||
      normalized.startsWith('chrome-extension://') ||
      normalized.startsWith('devtools://') ||
      normalized.startsWith('view-source:') ||
      normalized.startsWith('https://chrome.google.com/webstore') ||
      normalized.startsWith('https://microsoftedge.microsoft.com/addons')
    );
  }

  function sendToggleMessage(tabId, attemptsRemaining) {
    chrome.tabs.sendMessage(tabId, { action: 'toggleIframe' }, (response) => {
      const runtimeError = chrome.runtime.lastError;
      if (!runtimeError) {
        return;
      }

      console.error(runtimeError.message);
      const errorMessage = runtimeError.message || 'Failed to open AVRL-Glass';

      if (isExtensionContextInvalidatedError(runtimeError)) {
        showContextInvalidatedMessage();
        return;
      }

      if (errorMessage.toLowerCase().includes('receiving end does not exist') && attemptsRemaining > 0) {
        setTimeout(() => sendToggleMessage(tabId, attemptsRemaining - 1), 300);
        return;
      }

      showStatus(errorMessage);
    });
    
  }

  try {
    // Get the active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab) {
      console.error('No active tab found');
      showStatus('No active tab found');
      return;
    }

    if (isRestrictedTabUrl(tab.url)) {
      showStatus('AVRL-Glass cannot open on this browser page');
      return;
    }

    // Send message to content script to toggle iframe
    sendToggleMessage(tab.id, 3);
    setTimeout(() => {
        window.close();
      }, 300);
  } catch (error) {
    console.error(error);
    if (isExtensionContextInvalidatedError(error)) {
      showContextInvalidatedMessage();
      return;
    }
    showStatus(error?.message || 'Failed to open AVRL-Glass');
  }
})();
