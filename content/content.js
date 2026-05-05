
function createInfoIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 512 512');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('rate-info-icon');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute(
    'd',
    'M256 8C119 8 8 119 8 256s111 248 248 248 248-111 248-248S393 8 256 8zm0 110c23.2 0 42 18.8 42 42s-18.8 42-42 42-42-18.8-42-42 18.8-42 42-42zm56 254c0 6.6-5.4 12-12 12h-88c-6.6 0-12-5.4-12-12v-24c0-6.6 5.4-12 12-12h12v-64h-12c-6.6 0-12-5.4-12-12v-24c0-6.6 5.4-12 12-12h64c6.6 0 12 5.4 12 12v100h12c6.6 0 12 5.4 12 12v24z'
  );

  svg.appendChild(path);
  return svg;
}

function safeRuntimeSendMessageTopLevel(payload, callback) {
  try {
    chrome.runtime.sendMessage(payload, (response) => {
      const runtimeError = chrome.runtime?.lastError || null;
      if (typeof callback === 'function') {
        callback(response, runtimeError);
      }
    });
  } catch (error) {
    if (typeof callback === 'function') {
      callback(undefined, error);
    }
  }
}


// Watch for account selection on render_page_to_user page
if (window.location.href.includes("glass.1avrl.com/render_page_to_user")) {

  let hasReturnedToOrigin = false; // Prevent multiple returns
  let accountSelectionWired = false;

  function isOriginTabValid(callback) {
    chrome.storage.local.get(['glass_origin_tab_id', 'glass_origin_tab_expires'], (result) => {
      const originTabId = result.glass_origin_tab_id;
      const expiresAt = result.glass_origin_tab_expires;

      // Check if exists and not expired (5 minute window)
      if (!originTabId || !expiresAt || Date.now() > expiresAt) {
        console.log('[content.js] Origin tab ID not found or expired');
        // Clear expired data
        if (originTabId || expiresAt) {
          chrome.storage.local.remove(['glass_origin_tab_id', 'glass_origin_tab_expires']);
        }
        callback(false, null);
        return;
      }

      callback(true, originTabId);
    });
  }

  function returnToOriginTab() {
    if (hasReturnedToOrigin) {
      console.log('[content.js] Already returned to origin tab, skipping');
      return;
    }

    // Check if origin tab is still valid before attempting return
    isOriginTabValid((isValid, originTabId) => {
      if (!isValid) {
        console.log('[content.js] Origin tab not valid, skipping return');
        return;
      }

      console.log('[content.js] Account selected, returning to origin tab:', originTabId);
      hasReturnedToOrigin = true;

      safeRuntimeSendMessageTopLevel({
        action: 'return-to-origin-tab'
      }, (response) => {
        if (response && response.success) {
          console.log('[content.js] Successfully returned to origin tab');
        } else {
          console.log('[content.js] Failed to return to origin tab');
          hasReturnedToOrigin = false; // Reset on failure
        }
      });
    });
  }

  function persistSelectedAccount(accountName) {
    const trimmedAccount = String(accountName || '').trim();
    if (!trimmedAccount) return;

    chrome.storage.local.set({ "glass_active_account": trimmedAccount });

    const heading = document.querySelector("H1");
    const activeUser = heading?.textContent?.replace("AVRL-Glass for", "").trim();
    if (activeUser) {
      chrome.storage.local.set({ "glass_active_user": activeUser });
    }
  }

  function scheduleReturnToOrigin(delayMs) {
    if (hasReturnedToOrigin) return;
    setTimeout(returnToOriginTab, delayMs);
  }

  function setupAccountSelectionWatcher() {
    // First check if we have a valid origin tab to return to
    isOriginTabValid((isValid, originTabId) => {
      if (!isValid) {
        console.log('[content.js] No valid origin tab, not setting up watcher (direct navigation or expired)');
        return;
      }

      const accountsContainer = document.getElementById("accounts-container");
      if (!accountsContainer) {
        // Container not ready yet, wait and retry (max 10 retries)
        console.log('[content.js] accounts-container not found, retrying in 500ms');
        setTimeout(setupAccountSelectionWatcher, 500);
        return;
      }

      console.log('[content.js] Setting up account selection watcher (origin tab:', originTabId, ')');

      // Check if an account button is already selected (must be an actual account-button)
      const alreadySelected = accountsContainer.querySelector('.account-button.selected, button.selected');
      if (alreadySelected) {
        console.log('[content.js] Account already selected on page load:', alreadySelected.textContent?.trim());
        persistSelectedAccount(alreadySelected.textContent);
        scheduleReturnToOrigin(500);
        return;
      }

      if (!accountSelectionWired) {
        accountsContainer.addEventListener('click', (event) => {
          const target = event.target?.closest?.('button, .account-button, .account-item');
          if (!target) return;
          console.log('[content.js] Account button clicked:', target.textContent?.trim());
          persistSelectedAccount(target.textContent);
          scheduleReturnToOrigin(900);
        }, true);
        accountSelectionWired = true;
      }

      // Watch for changes to the accounts container and its children
      const observer = new MutationObserver((mutations) => {
        if (hasReturnedToOrigin) {
          observer.disconnect();
          return;
        }

        for (const mutation of mutations) {
          // Check for class attribute changes (when .selected is added)
          if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
            const target = mutation.target;
            // Only trigger for actual buttons/account elements, not any element
            const isButton = target.tagName === 'BUTTON' ||
              target.classList.contains('account-button') ||
              target.classList.contains('account-item');

            if (isButton && target.classList.contains('selected')) {
              console.log('[content.js] Account button selected:', target.textContent?.trim());
              persistSelectedAccount(target.textContent);
              scheduleReturnToOrigin(500);
              observer.disconnect();
              return;
            }
          }
        }
      });

      observer.observe(accountsContainer, {
        attributes: true,
        attributeFilter: ['class'],
        subtree: true
      });

      console.log('[content.js] MutationObserver started watching for account selection');
    });
  }

  // Start watching when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupAccountSelectionWatcher);
  } else {
    setupAccountSelectionWatcher();
  }
}



(function () {
  let pasteEnabled = false;

  function onPaste(e) {
    if (!pasteEnabled) return;

    console.log("✅ Paste detected anywhere on page");

    const text = e.clipboardData && e.clipboardData.getData("text");
    console.log("Clipboard content:", text);
  }

  window.enablePasteCapture = function () {
    pasteEnabled = true;
    console.log("🟢 Paste capture ENABLED");
  };

  window.disablePasteCapture = function () {
    pasteEnabled = false;
    console.log("🔴 Paste capture DISABLED");
  };

  // IMPORTANT: use capture phase
  document.addEventListener("paste", onPaste, true);
})();



(function () {
  'use strict';



  let iframeContainer = null;
  let isVisible = false;

  // Check if this is the top-level frame
  const isTopFrame = (window === window.top);

  // Simple toast notification function (only in top frame)
  function showToast(message, duration) {
    if (!isTopFrame) return; // Only show toast in top frame

    duration = duration || 2000;

    // Create toast element
    const toast = document.createElement('div');
    toast.className = 'avrl-toast';
    toast.textContent = message;

    // Add to page
    document.body.appendChild(toast);

    // Remove after duration
    setTimeout(() => {
      toast.style.animation = 'avrlToastSlideUp 0.3s ease-out reverse';
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    }, duration);
  }

  function isExtensionContextInvalidatedError(errorLike) {
    const message = typeof errorLike === 'string'
      ? errorLike
      : (errorLike?.message || '');
    return message.toLowerCase().includes('extension context invalidated');
  }

  function showContextInvalidatedToast() {
    showToast('Context Invalidated please reload the page', 4000);
  }

  function safeRuntimeSendMessage(payload, callback) {
    try {
      chrome.runtime.sendMessage(payload, (response) => {
        const runtimeError = chrome.runtime?.lastError;
        if (runtimeError && isExtensionContextInvalidatedError(runtimeError)) {
          showContextInvalidatedToast();
        }
        if (typeof callback === 'function') {
          callback(response, runtimeError || null);
        }
      });
    } catch (error) {
      if (isExtensionContextInvalidatedError(error)) {
        showContextInvalidatedToast();
        if (typeof callback === 'function') {
          callback(undefined, error);
        }
        return;
      }
      throw error;
    }
  }

  window.addEventListener('error', (event) => {
    if (isExtensionContextInvalidatedError(event?.error || event?.message)) {
      showContextInvalidatedToast();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (isExtensionContextInvalidatedError(event?.reason)) {
      showContextInvalidatedToast();
    }
  });
  // window.addEventListener("message", (event) => {
  //   if (event.source !== window) return;
  //   if (!event.data || event.data.type !== "WRITE_TO_GLASS_STORAGE") return;

  //   const { key, value } = event.data;

  //   console.log("[Bridge] Writing to chrome.storage:", key, value);

  //   chrome.storage.local.set({ [key]: value }, () => {
  //     console.log("[Bridge] Stored successfully");
  //   });


  // });


  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (!event.data || !event.data.type) return;

    const { type, key, value, keys } = event.data;

    if (type === "WRITE_TO_GLASS_STORAGE") {
      console.log("[Bridge] Writing to chrome.storage:", key, value);

      chrome.storage.local.set({ [key]: value }, () => {
        console.log("[Bridge] Stored successfully");
      });
    }

    if (type === "DELETE_TO_GLASS_STORAGE") {
      console.log("[Bridge] Writing to chrome.storage:", key);
      const deleteKeys = Array.isArray(keys)
        ? keys
        : key
          ? [key]
          : [];

      if (!deleteKeys.length) {
        console.warn("[Bridge] No keys provided for deletion");
        return;
      }

      console.log("[Bridge] Deleting from chrome.storage:", deleteKeys);

      chrome.storage.local.remove(deleteKeys, () => {
        console.log("[Bridge] Deleted successfully");
      });
    }
  });





  // Create the iframe container (only in top frame)
  function createIframeContainer() {
    console.log(document)
    console.log('[content.js] createIframeContainer called. isTopFrame:', isTopFrame);
    if (!isTopFrame) {
      console.info('[content.js] Skipping iframe creation - not in top frame');
      return null;
    }

    if (iframeContainer) {
      console.log('[content.js] Returning existing iframe container');
      return iframeContainer;
    }

    console.log('[content.js] Creating new iframe container');

    const container = document.createElement('div');
    container.id = 'avrl-glass-iframe-container';
    container.className = 'avrl-glass-hidden';


    const iframe = document.createElement('iframe');
    iframe.id = 'avrl-glass-iframe';
    iframe.src = chrome.runtime.getURL('content/iframe-content.html');
    iframe.allow = 'clipboard-read; clipboard-write';

    // Assemble container
    // container.appendChild(closeBtn);
    container.appendChild(iframe);

    // Add to body
    document.body.appendChild(container);

    iframeContainer = container;
    console.log('[content.js] Iframe container created and appended to body');
    return container;
  }

  // Toggle iframe visibility
  function toggleIframe() {
    console.log('[content.js] toggleIframe called. Current isVisible state:', isVisible);
    const container = createIframeContainer();

    if (!container) {
      console.error('[content.js] toggleIframe failed: container is null (likely not top frame)');
      return false;
    }

    if (isVisible) {
      // Hide
      console.log('[content.js] Hiding iframe');
      container.classList.remove('avrl-glass-visible');
      container.classList.add('avrl-glass-hidden');
      isVisible = false;
    } else {
      // Show
      console.log('[content.js] Showing iframe');
      container.classList.remove('avrl-glass-hidden');
      container.classList.add('avrl-glass-visible');
      isVisible = true;
    }

    console.log('[content.js] toggleIframe finished. New isVisible:', isVisible);
    console.log('[content.js] Container classes:', container.className);
    return isVisible;
  }

  // EXPORT to window for Test Bridge access
  window.toggleIframe = toggleIframe;

  // Listen for messages from popup or background
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log(request);
    if (request.action === 'toggleIframe') {
      if (!isTopFrame) {
        sendResponse({ visible: false, ignored: true, reason: 'not_top_frame' });
        return true;
      }



      if (document.querySelectorAll("#avrl-glass-iframe").length > 1) {
        document.querySelectorAll("#avrl-glass-iframe")[0].remove();
      }


      chrome.storage.local.get(['glass_active_account'], function (result) {
        console.log(result);
        if (result && result.glass_active_account) {
          var visible = toggleIframe();
          const iframe = document.getElementById('avrl-glass-iframe');
          const postConfigLoaded = () => {
            if (!iframe?.contentWindow) return;
            iframe.contentWindow.postMessage({
              source: 'avrl-glass-content-script',
              action: 'check-config-loaded'
            }, '*');
          };

          if (iframe) {
            if (iframe.contentWindow) {
              postConfigLoaded();
            } else {
              iframe.addEventListener('load', postConfigLoaded, { once: true });
            }
          }

          sendResponse({ visible: visible });

        } else {

          showToast('Config not found Please select an account', 3000);
          // Use background script to open login page and store current tab ID
          safeRuntimeSendMessage({
            action: 'open-login-page',
            url: 'https://glass.1avrl.com/render_page_to_user'
          }, (response) => {
            if (response && response.success) {
              console.log('[content.js] Login page opened, origin tab stored:', response.originTabId);
            }
          });

          return;
        }
      });


    } else if (request.action === 'getState') {
      sendResponse({ visible: isVisible });
    } else if (request.action === 'get-selected-text-direct') {
      sendResponse({ text: getSelectedTextEverywhere().toString().trim() });
    } else if (request.action === 'clear-selection-direct') {
      if (window.location.protocol === 'chrome-extension:') {
        sendResponse({ success: true, ignored: true, reason: 'extension_frame' });
        return true;
      }
      clearCurrentPageSelection();
      sendResponse({ success: true });
    }
    return true; // Keep message channel open for async response
  });

  // Glass mode state
  let isGlassMode = false;

  // Walkthrough mode state
  let isWalkthroughActive = false;

  // Toggle glass mode
  function toggleGlassMode() {
    const container = iframeContainer;
    if (!container) {
      console.log('[content.js] toggleGlassMode called but container not found');
      return;
    }

    isGlassMode = !isGlassMode;
    console.log('[content.js] Toggling glass mode to:', isGlassMode);

    if (isGlassMode) {
      container.classList.add('avrl-glass-mode');
      console.log('[content.js] Added avrl-glass-mode class to container');

      // Notify iframe about glass mode
      const iframe = document.getElementById('avrl-glass-iframe');
      if (iframe && iframe.contentWindow) {
        console.log('[content.js] Sending glass-mode message to iframe');
        iframe.contentWindow.postMessage({
          source: 'avrl-glass-content-script',
          action: 'glass-mode',
          enabled: true
        }, '*');
      } else {
        console.log('[content.js] Iframe not found or contentWindow not available');
      }
    } else {
      container.classList.remove('avrl-glass-mode');
      console.log('[content.js] Removed avrl-glass-mode class from container');

      // Notify iframe about glass mode off
      const iframe = document.getElementById('avrl-glass-iframe');
      if (iframe && iframe.contentWindow) {
        console.log('[content.js] Sending glass-mode OFF message to iframe');
        iframe.contentWindow.postMessage({
          source: 'avrl-glass-content-script',
          action: 'glass-mode',
          enabled: false
        }, '*');
      }
    }
  }

  // Keyboard shortcut listener
  document.addEventListener('keydown', (event) => {
    if (event.altKey && !event.shiftKey && !event.ctrlKey && event.key.toLowerCase() === 't') {


      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['glass_active_account'], function (result) {
          console.log(result);
          if (result && result.glass_active_account) {

            if (document.querySelectorAll("#avrl-glass-iframe").length > 1) {
              document.querySelectorAll("#avrl-glass-iframe")[0].remove();
            }

            document.getElementById('avrl-glass-iframe').contentWindow.postMessage({
              source: 'avrl-glass-content-script',
              action: 'check-config-loaded'
            }, '*');

            toggleIframe();
            event.preventDefault();
            event.stopPropagation();
          } else {
            event.preventDefault();
            event.stopPropagation();
            showToast('Config not found Please select an account', 3000);
            // Use background script to open login page and store current tab ID
            chrome.runtime.sendMessage({
              action: 'open-login-page',
              url: 'https://glass.1avrl.com/render_page_to_user'
            }, (response) => {
              if (response && response.success) {
                console.log('[content.js] Login page opened, origin tab stored:', response.originTabId);
              }
            });
            return;
          }
        });

      }

    }

    // Alt + G: Toggle glass mode (when panel is visible, works globally)
    if (event.altKey && !event.shiftKey && !event.ctrlKey && event.key.toLowerCase() === 'g' && isVisible) {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['glass_active_account'], function (result) {
          console.log(result);
          if (result && result.glass_active_account) {
            toggleGlassMode();
            event.preventDefault();
            event.stopPropagation();
          } else {
            showToast('Config not found Please select an account', 3000);

            event.preventDefault();
            event.stopPropagation();
            return;
          }
        });

      }

    }

    // Alt + W: Toggle walkthrough mode (when panel is visible, works globally)
    if (event.altKey && !event.shiftKey && !event.ctrlKey && event.key.toLowerCase() === 'w' && isVisible) {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['glass_active_account'], function (result) {
          console.log(result);
          if (result && result.glass_active_account) {
            const iframe = document.getElementById('avrl-glass-iframe');
            if (iframe && iframe.contentWindow) {
              iframe.contentWindow.postMessage({
                source: 'avrl-glass-content-script',
                action: 'toggle-walkthrough'
              }, '*');
            }
            event.preventDefault();
            event.stopPropagation();
          } else {
            showToast('Config not found Please select an account', 3000);


            event.preventDefault();
            event.stopPropagation();
            return;
          }
        });

      }


    }

    // Enter: Fill field with selected text (when walkthrough is active)
    if (event.key === 'Enter' && isWalkthroughActive && !event.altKey && !event.shiftKey && !event.ctrlKey) {
      const selectedText = getSelectedTextEverywhere().toString().trim();
      const iframe = document.getElementById('avrl-glass-iframe');
      if (iframe && iframe.contentWindow) {
        // Send message even if no text selected (to allow skipping)
        iframe.contentWindow.postMessage({
          source: 'avrl-glass-content-script',
          action: 'walkthrough-fill',
          text: selectedText || '' // Send empty string if no text
        }, '*');
        event.preventDefault();
        event.stopPropagation();
      }
    }

    // Escape: Exit walkthrough mode (when walkthrough is active)
    if (event.key === 'Escape' && isWalkthroughActive) {
      const iframe = document.getElementById('avrl-glass-iframe');
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({
          source: 'avrl-glass-content-script',
          action: 'walkthrough-stop'
        }, '*');
      }
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);  // Use capture phase to catch before input fields

  // Initialize on page load
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      createIframeContainer();
    });
  } else {
    createIframeContainer();
  }

  // Listen for messages from the iframe asking for selected text
  // Function to display rate graph modal on guest page
  // --- Guest page tooltip helpers and shared range bar builder ---
  let guestTooltip = null;
  function ensureGuestTooltip() {
    if (guestTooltip && guestTooltip.isConnected) return guestTooltip;
    guestTooltip = document.createElement('div');
    guestTooltip.id = 'avrl-guest-tooltip';
    document.body.appendChild(guestTooltip);
    return guestTooltip;
  }

  function removeGuestTooltip() {
    const tooltip = document.getElementById('avrl-guest-tooltip');
    if (tooltip) tooltip.remove();
    guestTooltip = null;
  }

  function showGuestTooltipForEvent(event, content, modalContent) {
    const tip = ensureGuestTooltip();
    tip.innerHTML = content;
    tip.style.opacity = '1';
    // Position below modalContent center if provided, else under cursor
    if (modalContent) {
      const rect = modalContent.getBoundingClientRect();
      tip.style.left = '50%';
      tip.style.transform = 'translateX(-50%)';
      tip.style.top = (rect.bottom + 10) + 'px';
    } else if (event) {
      tip.style.left = (event.clientX + 10) + 'px';
      tip.style.top = (event.clientY + 10) + 'px';
      tip.style.transform = 'translateX(0)';
    }
  }

  function hideGuestTooltip() {
    const tip = ensureGuestTooltip();
    tip.style.opacity = '0';
  }

  function escapeTooltipValue(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatWincacheCurrency(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 'N/A';
    return '$' + num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatWincacheStop(stop) {
    if (!stop) return 'N/A';
    return [
      stop.city,
      stop.state,
      stop.postal_code
    ].filter(Boolean).join(', ') || 'N/A';
  }

  function getWincacheWeekColor(weekBucket) {
    const colors = {
      1: '#16263a',
      2: '#243b5a',
      3: '#315072',
      4: '#3e6489',
      5: '#527da3',
      6: '#6996bc',
      7: '#86b4d6',
      8: '#a8d2ef'
    };
    return colors[Number(weekBucket)] || '#243b5a';
  }

  function buildWincacheTooltipCardHtml(record) {
    const card = record?.tooltip_card;
    if (!card) return '';

    const header = escapeTooltipValue(card.header || 'WinCache');
    const headerMeta = escapeTooltipValue(card.header_meta || 'DAT Contribution');
    const origin = escapeTooltipValue(card.origin || 'N/A');
    const destination = escapeTooltipValue(card.destination || 'N/A');
    const pickupDate = escapeTooltipValue(card.pickup_date || 'N/A');
    const totalCost = escapeTooltipValue(card.total_cost || 'N/A');
    const linehaulCost = escapeTooltipValue(card.linehaul_cost || 'N/A');
    const fscCost = escapeTooltipValue(card.fsc_cost || 'N/A');

    return `
      <div class="wincache-tooltip-card">
        <div class="wincache-tooltip-header">${header}<span class="wincache-tooltip-header-meta">[${headerMeta}]</span></div>
        <div class="wincache-tooltip-item">
          <div class="wincache-tooltip-icon wincache-tooltip-icon-route" aria-hidden="true">
            <span class="wincache-tooltip-icon-svg">${buildWincachePinIconSvg()}</span>
          </div>
          <div class="wincache-tooltip-copy">
            <div class="wincache-tooltip-value">${origin}</div>
          </div>
        </div>
        <div class="wincache-tooltip-item">
          <div class="wincache-tooltip-icon" aria-hidden="true">
            <span class="wincache-tooltip-icon-svg">${buildWincachePinIconSvg()}</span>
          </div>
          <div class="wincache-tooltip-copy">
            <div class="wincache-tooltip-value">${destination}</div>
          </div>
        </div>
        <div class="wincache-tooltip-item">
          <div class="wincache-tooltip-icon" aria-hidden="true">
            <span class="wincache-tooltip-icon-svg">${buildWincacheCalendarIconSvg()}</span>
          </div>
          <div class="wincache-tooltip-copy">
            <div class="wincache-tooltip-label wincache-tooltip-inline-label">Pickup: <span class="wincache-tooltip-inline-value">${pickupDate}</span></div>
          </div>
        </div>
        <div class="wincache-tooltip-item">
          <div class="wincache-tooltip-icon" aria-hidden="true">
            <span class="wincache-tooltip-money">$</span>
          </div>
          <div class="wincache-tooltip-copy">
            <div class="wincache-tooltip-cost-row">
              <span class="wincache-tooltip-cost-label">Broker Cost:</span>
              <span class="wincache-tooltip-accent wincache-tooltip-mono wincache-tooltip-cost-value">${totalCost}</span>
              <span class="wincache-tooltip-bracket-tag">[All-In]</span>
            </div>
            <div class="wincache-tooltip-cost-row">
              <span class="wincache-tooltip-cost-label">Linehaul:</span>
              <span class="wincache-tooltip-mono wincache-tooltip-cost-value">${linehaulCost}</span>
            </div>
            <div class="wincache-tooltip-cost-row">
              <span class="wincache-tooltip-cost-label">FSC:</span>
              <span class="wincache-tooltip-mono wincache-tooltip-cost-value">${fscCost}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function buildWincachePinIconSvg() {
    return `
      <svg viewBox="0 0 24 24" class="wincache-tooltip-svg" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 21s-5-4.35-5-9a5 5 0 1 1 10 0c0 4.65-5 9-5 9Z"></path>
        <circle cx="12" cy="12" r="1.8"></circle>
      </svg>
    `;
  }

  function buildWincacheCalendarIconSvg() {
    return `
      <svg viewBox="0 0 24 24" class="wincache-tooltip-svg" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="6" width="16" height="14" rx="2"></rect>
        <path d="M8 4v4M16 4v4M4 10h16"></path>
      </svg>
    `;
  }

  function buildWincacheTooltipHtml(record) {
    if (record?.tooltip_card) {
      return buildWincacheTooltipCardHtml(record);
    }

    if (Array.isArray(record?.display_rows) && record.display_rows.length) {
      return `
        <table class="wincache-tooltip-table">
          <tbody>
            ${record.display_rows.map((row) => `
              <tr>
                <th>${escapeTooltipValue(row.label)}</th>
                <td>${escapeTooltipValue(row.value || 'N/A')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }

    const stops = Array.isArray(record.stops_info) ? record.stops_info : [];
    const rateFields = new Set([
      'allin_amount_broker',
      'allin_amount_shipper',
      'linehaul_amount_broker',
      'linehaul_amount_shipper',
      'fsc_amount_broker',
      'fsc_amount_shipper'
    ]);
    const hiddenFields = new Set([
      'stops_info',
      'wincache_record_id',
      'system_name',
      'pickup_date',
      'equipment_type',
      'shipper_name',
      'shipper',
      'shipperName',
      'shipper_code',
      'allin_amount_currency_broker',
      'allin_amount_currency_shipper',
      'linehaul_amount_currency_broker',
      'linehaul_amount_currency_shipper',
      'fsc_amount_currency_broker',
      'fsc_amount_currency_shipper'
    ]);
    const labelize = (key) => key
      .replace(/_/g, ' ')
      .replace(/\b\w/g, char => char.toUpperCase())
      .replace(/\bFsc\b/g, 'FSC')
      .replace(/\bId\b/g, 'ID');
    const formatValue = (key, value) => {
      if (rateFields.has(key)) return formatWincacheCurrency(value);
      return value;
    };
    const rows = [
      ['Origin', formatWincacheStop(stops[0])],
      ['Destination', formatWincacheStop(stops[stops.length - 1])],
      ['Pickup Date', record.pickup_date],
      ['Shipper', record.shipper_name || record.shipper || record.shipperName || record.shipper_code],
      ['Broker Cost [All-In]', formatWincacheCurrency(record.allin_amount_broker)],
      ['Shipper Cost [All-In]', formatWincacheCurrency(record.allin_amount_shipper)],
      ['Broker Cost [Linehaul]', formatWincacheCurrency(record.linehaul_amount_broker)],
      ['Shipper Cost [Linehaul]', formatWincacheCurrency(record.linehaul_amount_shipper)],
      ['Broker Cost [FSC]', formatWincacheCurrency(record.fsc_amount_broker)],
      ['Shipper Cost [FSC]', formatWincacheCurrency(record.fsc_amount_shipper)]
    ].filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== 'N/A');

    Object.entries(record || {}).forEach(([key, value]) => {
      if (hiddenFields.has(key) || rateFields.has(key)) return;
      if (rows.some(([label]) => label.toLowerCase() === labelize(key).toLowerCase())) return;
      rows.push([labelize(key), formatValue(key, value)]);
    });

    return `
      <table class="wincache-tooltip-table">
        <tbody>
          ${rows.map(([label, value]) => `
            <tr>
              <th>${escapeTooltipValue(label)}</th>
              <td>${escapeTooltipValue(value || 'N/A')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function showWincacheTooltipForDot(dot, record) {
    const tip = ensureGuestTooltip();
    const dotRect = dot.getBoundingClientRect();
    const modalRect = document.querySelector('.rate-graph-modal-content')?.getBoundingClientRect() || {
      left: 8,
      right: window.innerWidth - 8,
      top: 8,
      bottom: window.innerHeight - 8
    };
    tip.className = 'avrl-wincache-tooltip';
    tip.innerHTML = buildWincacheTooltipHtml(record);
    tip.style.opacity = '1';
    tip.style.transform = 'none';

    const tooltipWidth = tip.offsetWidth || 300;
    const tooltipHeight = tip.offsetHeight || 120;
    const gap = 7;
    const left = Math.max(modalRect.left + 8, Math.min(
      dotRect.left + (dotRect.width / 2) - (tooltipWidth / 2),
      modalRect.right - tooltipWidth - 8
    ));
    const top = Math.max(8, dotRect.top - tooltipHeight - gap);

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function buildWincacheClusterTooltipHtml(records) {
    const amounts = records
      .map((record) => getWincacheGraphAmount(record))
      .filter((amount) => Number.isFinite(amount) && amount > 0);
    const pickupDates = records
      .map((record) => record?.pickup_date)
      .filter(Boolean)
      .sort();
    const minAmount = Math.min(...amounts);
    const maxAmount = Math.max(...amounts);
    const avgAmount = amounts.reduce((sum, amount) => sum + amount, 0) / Math.max(1, amounts.length);
    const dateRange = pickupDates.length
      ? `${pickupDates[0]}${pickupDates[pickupDates.length - 1] !== pickupDates[0] ? ` - ${pickupDates[pickupDates.length - 1]}` : ''}`
      : 'N/A';

    return `
      <div class="wincache-tooltip-card wincache-cluster-tooltip-card">
        <div class="wincache-tooltip-header">WinCache Cluster<span class="wincache-tooltip-header-meta">[${records.length} records]</span></div>
        <div class="wincache-tooltip-cluster-row">
          <span>Broker Cost Range:</span>
          <strong>${escapeTooltipValue(formatWincacheCurrency(minAmount))} - ${escapeTooltipValue(formatWincacheCurrency(maxAmount))}</strong>
        </div>
        <div class="wincache-tooltip-cluster-row">
          <span>Avg Broker Cost:</span>
          <strong>${escapeTooltipValue(formatWincacheCurrency(avgAmount))}</strong>
        </div>
        <div class="wincache-tooltip-cluster-row">
          <span>Pickup Range:</span>
          <strong>${escapeTooltipValue(dateRange)}</strong>
        </div>
      </div>
    `;
  }

  function showWincacheClusterTooltipForBar(bar, records) {
    const tip = ensureGuestTooltip();
    const barRect = bar.getBoundingClientRect();
    const modalRect = document.querySelector('.rate-graph-modal-content')?.getBoundingClientRect() || {
      left: 8,
      right: window.innerWidth - 8,
      top: 8,
      bottom: window.innerHeight - 8
    };
    tip.className = 'avrl-wincache-tooltip';
    tip.innerHTML = buildWincacheClusterTooltipHtml(records);
    tip.style.opacity = '1';
    tip.style.transform = 'none';

    const tooltipWidth = tip.offsetWidth || 300;
    const tooltipHeight = tip.offsetHeight || 120;
    const gap = 7;
    const left = Math.max(modalRect.left + 8, Math.min(
      barRect.left + (barRect.width / 2) - (tooltipWidth / 2),
      modalRect.right - tooltipWidth - 8
    ));
    const top = Math.max(8, barRect.top - tooltipHeight - gap);

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function buildGraphMarkerTooltipHtml(title, value, color) {
    return `
      <div class="avrl-graph-marker-tooltip-card" style="--marker-color: ${color || '#045d69'};">
        <div class="avrl-graph-marker-tooltip-header">${escapeTooltipValue(title || 'Rate Marker')}</div>
        <div class="avrl-graph-marker-tooltip-value">${escapeTooltipValue(
          `$${Number(value).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          })}`
        )}</div>
      </div>
    `;
  }

  function formatGraphBadgeValue(value) {
    return `$${Number(value).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function getNiceAxisStep(rawStep) {
    if (!Number.isFinite(rawStep) || rawStep <= 0) return 100;
    const exponent = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const fraction = rawStep / exponent;
    if (fraction <= 1) return exponent;
    if (fraction <= 2) return 2 * exponent;
    if (fraction <= 2.5) return 2.5 * exponent;
    if (fraction <= 5) return 5 * exponent;
    return 10 * exponent;
  }

  function getAxisStepCandidates(rawStep) {
    const niceStep = getNiceAxisStep(rawStep);
    const baseSteps = [50, 100, 250, 500, 1000, 2000, 5000, 10000];
    const candidates = new Set(baseSteps);
    candidates.add(niceStep);
    candidates.add(getNiceAxisStep(niceStep * 2));
    candidates.add(getNiceAxisStep(niceStep / 2));
    return Array.from(candidates)
      .filter((step) => Number.isFinite(step) && step >= 50)
      .sort((a, b) => a - b);
  }

  function estimateAxisLabelFootprintPx(axisMin, axisMax, labelStep, options = {}) {
    const fontPx = options.labelFontPx || 13;
    const angleDeg = Math.abs(options.labelRotationDeg ?? 30);
    const gapPx = options.labelGapPx || 10;
    const sampleValues = [axisMin, axisMax, axisMin + labelStep, axisMax - labelStep]
      .filter((value) => Number.isFinite(value));
    const maxChars = Math.max(
      4,
      ...sampleValues.map((value) => `$${Math.round(value).toLocaleString('en-US')}`.length)
    );
    const textWidth = maxChars * fontPx * 0.62;
    const textHeight = fontPx * 1.25;
    const angle = angleDeg * Math.PI / 180;
    return (textWidth * Math.cos(angle)) + (textHeight * Math.sin(angle)) + gapPx;
  }

  function getAdaptiveAxisScale(rawMin, rawMax, width, options = {}) {
    const minLabelPx = options.minLabelPx || 90;
    const minLabels = options.minLabels || 4;
    const maxLabels = options.maxLabels || 20;
    const padRatio = options.padRatio || 0.08;
    const safeWidth = Math.max(320, Number(width) || 0);
    const safeMin = Number.isFinite(rawMin) ? rawMin : 0;
    const safeMax = Number.isFinite(rawMax) ? rawMax : safeMin + 100;
    const spread = Math.max(50, safeMax - safeMin);
    const initialLabelFootprint = Math.max(
      minLabelPx,
      estimateAxisLabelFootprintPx(safeMin, safeMax, getNiceAxisStep(spread / 6), options)
    );
    const targetLabelCount = Math.max(minLabels, Math.min(maxLabels, Math.round(safeWidth / initialLabelFootprint)));
    const candidates = getAxisStepCandidates(spread / Math.max(1, targetLabelCount - 1));
    let bestScale = null;

    for (const labelStep of candidates) {
      const pad = Math.max(spread * padRatio, labelStep * 0.2);
      const axisMin = Math.max(0, Math.floor((safeMin - pad) / labelStep) * labelStep);
      const axisMax = Math.ceil((safeMax + pad) / labelStep) * labelStep;
      const labelCount = Math.round((axisMax - axisMin) / labelStep) + 1;
      const pxPerMajor = safeWidth / Math.max(1, labelCount - 1);
      const requiredPx = Math.max(
        minLabelPx,
        estimateAxisLabelFootprintPx(axisMin, axisMax, labelStep, options)
      );
      const fits = labelCount <= maxLabels && pxPerMajor >= requiredPx;

      if (!bestScale || Math.abs(labelCount - targetLabelCount) < Math.abs(bestScale.labelCount - targetLabelCount)) {
        bestScale = { axisMin, axisMax, labelStep, labelCount, pxPerMajor, requiredPx };
      }

      if (fits && labelCount >= minLabels) {
        bestScale = { axisMin, axisMax, labelStep, labelCount, pxPerMajor, requiredPx };
        break;
      }
    }

    const axisMin = bestScale.axisMin;
    const axisMax = bestScale.axisMax;
    const labelStep = bestScale.labelStep;
    const labelCount = bestScale.labelCount;
    const range = Math.max(1, axisMax - axisMin);
    const candidateMinorStep = labelStep >= 500 ? labelStep / 5 : labelStep / 2;
    const minorStep = bestScale.pxPerMajor >= bestScale.requiredPx * 1.35 && candidateMinorStep >= 50
      ? candidateMinorStep
      : null;

    return {
      minValue: axisMin,
      maxValue: axisMax,
      range,
      labelStep,
      minorStep
    };
  }

  function getGraphMeasureWidth(container, modalContent, fallbackWidth = 860) {
    const candidates = [
      container?.clientWidth,
      container?.getBoundingClientRect?.().width,
      container?.parentElement?.clientWidth,
      container?.parentElement?.getBoundingClientRect?.().width,
      modalContent?.clientWidth,
      modalContent?.getBoundingClientRect?.().width
    ];
    const measured = candidates.find((value) => Number.isFinite(value) && value > 420);
    return measured || fallbackWidth;
  }

  function getPremiumSegmentLabel(paTotal, widthPercent, graphWidth) {
    const widthPx = Math.max(0, (Number(widthPercent) || 0) * (Number(graphWidth) || 0) / 100);
    const fullValue = `$${Number(paTotal || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const roundedValue = `$${Number(paTotal || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

    if (widthPx >= 150) {
      return `
        <span class="avrl-bar-seg-label">Premium Augments</span>
        <span class="avrl-bar-seg-value">${fullValue}</span>
      `;
    }

    if (widthPx >= 90) {
      return `
        <span class="avrl-bar-seg-label">PA</span>
        <span class="avrl-bar-seg-value">${fullValue}</span>
      `;
    }

    if (widthPx >= 52) {
      return `<span class="avrl-bar-seg-inline">PA ${roundedValue}</span>`;
    }

    if (widthPx < 28) {
      return '';
    }

    return `<span class="avrl-bar-seg-inline">PA</span>`;
  }

  function getDatMarkerShortLabel(label) {
    const normalized = String(label || '').toLowerCase();
    if (normalized === 'l') return 'DAT-LO';
    if (normalized === 'r') return 'DAT-AVG';
    if (normalized === 'h') return 'DAT-HI';
    if (normalized.includes('low')) return 'DAT-LO';
    if (normalized.includes('rate') || normalized.includes('avg') || normalized.includes('average')) return 'DAT-AVG';
    if (normalized.includes('high')) return 'DAT-HI';
    return label;
  }

  function normalizeRateMode(bidType) {
    const normalized = String(bidType || '').toLowerCase().replace(/[\s_\[\]]+/g, '');
    return normalized.includes('linehaul') ? 'line-haul' : 'all-in';
  }

  function formatRateModeLabel(mode) {
    return mode === 'line-haul' ? 'LineHaul' : 'All-In';
  }

  function toNumericAmount(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (typeof value === 'string') {
      const cleaned = value.replace(/[^0-9.-]/g, '');
      const parsed = parseFloat(cleaned);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  const DEFAULT_RATE_MODE_MOVE_CONFIG = {
    bidSub: true,
    baseRate: false,
    datLow: true,
    datRate: true,
    datHigh: true,
    wincache: true
  };

  const DEFAULT_LINEHAUL_INPUT_CONFIG = {
    bidSub: false,
    datLow: false,
    datRate: false,
    datHigh: false,
    baseRate: false,
    wincache: false
  };

  function getRateModeMoveConfig(rateData) {
    return {
      ...DEFAULT_RATE_MODE_MOVE_CONFIG,
      ...(rateData?.rateModeMoveConfig || rateData?.rate_mode_move_config || {})
    };
  }

  function getLinehaulInputConfig(rateData) {
    return {
      ...DEFAULT_LINEHAUL_INPUT_CONFIG,
      ...(rateData?.linehaulInputConfig || rateData?.linehaul_input_config || {})
    };
  }

  function getRateModeDelta(originalRateMode, selectedRateMode, fuel) {
    if (originalRateMode === selectedRateMode) return 0;
    if (originalRateMode === 'all-in' && selectedRateMode === 'line-haul') return -fuel;
    if (originalRateMode === 'line-haul' && selectedRateMode === 'all-in') return fuel;
    return 0;
  }

  function getFieldSourceRateMode(rateData, originalRateMode, fieldName) {
    if (fieldName === 'bidSub') return originalRateMode;
    return 'all-in';
  }

  function getAdjustedModeValue(value, delta, shouldMove) {
    const numericValue = toNumericAmount(value);
    if (!shouldMove || !Number.isFinite(numericValue)) return numericValue;
    return Math.max(0, numericValue + delta);
  }

  function getFieldModeValues(value, sourceMode, fuel) {
    const numericValue = toNumericAmount(value);
    if (!Number.isFinite(numericValue)) {
      return { allIn: numericValue, linehaul: numericValue };
    }

    if (!fuel) {
      return { allIn: numericValue, linehaul: numericValue };
    }

    if (sourceMode === 'line-haul') {
      return {
        allIn: numericValue + fuel,
        linehaul: numericValue
      };
    }

    return {
      allIn: numericValue,
      linehaul: Math.max(0, numericValue - fuel)
    };
  }

  function getRateModeValue(value, sourceMode, selectedRateMode, fuel, shouldMove) {
    const numericValue = toNumericAmount(value);
    if (!shouldMove) return numericValue;

    const modeValues = getFieldModeValues(numericValue, sourceMode, fuel);
    const selectedValue = selectedRateMode === 'line-haul' ? modeValues.linehaul : modeValues.allIn;
    return Number.isFinite(selectedValue) ? selectedValue : numericValue;
  }

  function shouldMoveRateModeField(fieldName, originalRateMode, moveConfig, linehaulInputConfig) {
    if (moveConfig?.[fieldName] === true) return true;
    return originalRateMode === 'line-haul' && linehaulInputConfig?.[fieldName] === true;
  }

  function getRateDataFuel(rateData) {
    return toNumericAmount(rateData?.fuel_rate ?? rateData?.fuelRate ?? rateData?.fuel_surcharge);
  }

  function getWincacheGraphAmount(record) {
    const graphAmount = Number(record?.__graph_wincache_amount_broker);
    if (Number.isFinite(graphAmount) && graphAmount > 0) return graphAmount;
    const legacyGraphAmount = Number(record?.__graph_allin_amount_broker);
    if (Number.isFinite(legacyGraphAmount) && legacyGraphAmount > 0) return legacyGraphAmount;
    return Number(record?.allin_amount_broker);
  }

  function getWincacheAmountForRateMode(record, selectedRateMode) {
    const allInAmount = Number(record?.allin_amount_broker);
    const linehaulAmount = Number(record?.linehaul_amount_broker);

    if (selectedRateMode === 'line-haul') {
      if (Number.isFinite(linehaulAmount) && linehaulAmount > 0) return linehaulAmount;
      return null;
    }

    if (Number.isFinite(allInAmount) && allInAmount > 0) return allInAmount;
    return null;
  }

  function getModeAdjustedWincacheRecords(records, selectedRateMode, shouldMove) {
    if (!Array.isArray(records)) return records;
    if (!shouldMove) return records;
    return records.map((record) => {
      const selectedAmount = getWincacheAmountForRateMode(record, selectedRateMode);
      const nextRecord = { ...record };
      delete nextRecord.__graph_wincache_amount_broker;
      delete nextRecord.__graph_allin_amount_broker;
      if (Number.isFinite(selectedAmount) && selectedAmount > 0) {
        nextRecord.__graph_wincache_amount_broker = selectedAmount;
      }
      return nextRecord;
    });
  }

  function getInitialLinehaulAdjustedRateData(rateData, originalRateMode) {
    return {
      ...rateData,
      baseRate: toNumericAmount(rateData.baseRate ?? rateData.base_rate),
      avrlRate: toNumericAmount(rateData.avrlRate ?? rateData.avrl_rate),
      datLow: toNumericAmount(rateData.datLow),
      datRate: toNumericAmount(rateData.datRate),
      datHigh: toNumericAmount(rateData.datHigh),
      base_rate: toNumericAmount(rateData.base_rate ?? rateData.baseRate),
      avrl_rate: toNumericAmount(rateData.avrl_rate ?? rateData.avrlRate),
      linehaulInputConfig: getLinehaulInputConfig(rateData)
    };
  }

  function getModeAdjustedRateData(rateData, originalRateMode, selectedRateMode, moveConfig = getRateModeMoveConfig(rateData)) {
    const fuel = getRateDataFuel(rateData);
    const originalBaseRate = toNumericAmount(rateData.baseRate);
    const originalAvrlRate = toNumericAmount(
      rateData.avrlRate != null ? rateData.avrlRate : (originalBaseRate + toNumericAmount(rateData.paTotal))
    );
    const linehaulInputConfig = getLinehaulInputConfig(rateData);
    const getFieldValue = (fieldName, value) => {
      const sourceMode = getFieldSourceRateMode(rateData, originalRateMode, fieldName);
      return getRateModeValue(
        value,
        sourceMode,
        selectedRateMode,
        fuel,
        shouldMoveRateModeField(fieldName, originalRateMode, moveConfig, linehaulInputConfig)
      );
    };
    const adjustedBaseRate = getFieldValue('baseRate', originalBaseRate);
    const adjustedAvrlRate = getFieldValue('bidSub', originalAvrlRate);
    const adjustedWincacheRecords = getModeAdjustedWincacheRecords(
      rateData.wincacheRecords,
      selectedRateMode,
      moveConfig.wincache
    );
    const adjustedWincacheData = getModeAdjustedWincacheRecords(
      rateData.wincacheData,
      selectedRateMode,
      moveConfig.wincache
    );

    return {
      ...rateData,
      baseRate: adjustedBaseRate,
      avrlRate: adjustedAvrlRate,
      datLow: getFieldValue('datLow', rateData.datLow),
      datRate: getFieldValue('datRate', rateData.datRate),
      datHigh: getFieldValue('datHigh', rateData.datHigh),
      base_rate: adjustedBaseRate,
      avrl_rate: adjustedAvrlRate,
      bid_type: formatRateModeLabel(selectedRateMode),
      rateModeMoveConfig: moveConfig,
      ...(Array.isArray(adjustedWincacheRecords) ? { wincacheRecords: adjustedWincacheRecords } : {}),
      ...(Array.isArray(adjustedWincacheData) ? { wincacheData: adjustedWincacheData } : {})
    };
  }

  function showGraphMarkerTooltip(anchorEl, options) {
    const tip = ensureGuestTooltip();
    const markerRect = anchorEl.getBoundingClientRect();
    const modalRect = document.querySelector('.rate-graph-modal-content')?.getBoundingClientRect() || {
      left: 8,
      right: window.innerWidth - 8,
      top: 8,
      bottom: window.innerHeight - 8
    };

    tip.className = 'avrl-graph-marker-tooltip';
    tip.innerHTML = buildGraphMarkerTooltipHtml(options?.title, options?.value, options?.color);
    tip.style.opacity = '1';
    tip.style.transform = 'none';

    const tooltipWidth = tip.offsetWidth || 130;
    const tooltipHeight = tip.offsetHeight || 58;
    const gap = 7;
    const left = Math.max(modalRect.left + 8, Math.min(
      markerRect.left + (markerRect.width / 2) - (tooltipWidth / 2),
      modalRect.right - tooltipWidth - 8
    ));
    const top = Math.max(8, markerRect.top - tooltipHeight - gap);

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function getWincacheRecords(rateData) {
    const records = rateData.wincacheRecords || rateData.wincacheData || [];
    return Array.isArray(records) ? records : [];
  }

  function normalizeWincacheWeekTag(value) {
    const tag = String(value || '').trim();
    if (!tag) return '';
    if (/^w/i.test(tag)) return tag.toUpperCase();
    const numeric = Number(tag);
    return Number.isFinite(numeric) ? `W0-${numeric}` : tag.toUpperCase();
  }

  function getSelectedWincacheWeekTags(selectedWeekTags) {
    if (Array.isArray(selectedWeekTags)) {
      return selectedWeekTags
        .map(normalizeWincacheWeekTag)
        .filter(Boolean);
    }

    const singleWeekTag = normalizeWincacheWeekTag(selectedWeekTags);
    return singleWeekTag ? [singleWeekTag] : [];
  }

  function getSelectedWincacheWeekBuckets(selectedWeekBuckets) {
    return getSelectedWincacheWeekTags(selectedWeekBuckets);
  }

  function parseWincacheDisplayWeekRange(rangeText, baseYear) {
    const normalizedRange = String(rangeText || '')
      .trim()
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ');
    const match = normalizedRange.match(/^([A-Za-z]{3})\s+(\d{1,2})-([A-Za-z]{3})?\s*(\d{1,2})$/);
    if (!match) return null;

    const startMonth = match[1];
    const startDay = match[2];
    const endMonth = match[3] || startMonth;
    const endDay = match[4];
    let start = new Date(`${startMonth} ${startDay}, ${baseYear} 00:00:00`);
    let end = new Date(`${endMonth} ${endDay}, ${baseYear} 23:59:59`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    if (end.getTime() < start.getTime()) {
      end = new Date(`${endMonth} ${endDay}, ${baseYear + 1} 23:59:59`);
    }
    return { start: start.getTime(), end: end.getTime() };
  }

  function getWincacheRecordWeekTagFromAnalytics(record, rateData) {
    const pickupDate = record?.pickup_date ? new Date(`${record.pickup_date}T00:00:00`) : null;
    if (!pickupDate || Number.isNaN(pickupDate.getTime())) return '';
    const options = getWincacheFilterBuckets(rateData);
    for (const option of options) {
      const parsedRange = parseWincacheDisplayWeekRange(option.title, pickupDate.getFullYear());
      if (!parsedRange) continue;
      if (pickupDate.getTime() >= parsedRange.start && pickupDate.getTime() <= parsedRange.end) {
        return option.tag;
      }
    }
    return '';
  }

  function getWincacheRecordWeekTag(record, rateData = null) {
    const explicitTag = normalizeWincacheWeekTag(record?.week_tag || record?.weekTag || record?.week_bucket_tag);
    if (explicitTag) return explicitTag;
    const apiWeekOptions = rateData?.wincacheWeekFilterOptions
      || rateData?.wincacheAnalytics?.week_filter
      || rateData?.analytics?.week_filter;
    const hasApiWeekBuckets = Array.isArray(apiWeekOptions) && apiWeekOptions.length > 0;
    const analyticsTag = rateData ? getWincacheRecordWeekTagFromAnalytics(record, rateData) : '';
    if (analyticsTag) return analyticsTag;
    if (hasApiWeekBuckets) return '';
    const pickupDate = record?.pickup_date ? new Date(`${record.pickup_date}T00:00:00`) : null;
    if (pickupDate && !Number.isNaN(pickupDate.getTime())) {
      const currentWeekStart = getWeekStartDate(new Date());
      const pickupWeekStart = getWeekStartDate(pickupDate);
      const diffWeeks = Math.floor((currentWeekStart.getTime() - pickupWeekStart.getTime()) / (7 * 86400000));
      if (diffWeeks >= 0) return diffWeeks === 0 ? 'W0' : `W0-${diffWeeks}`;
    }
    const bucket = Number(record?.week_bucket);
    if (!Number.isFinite(bucket) || bucket <= 0) return '';
    return bucket === 1 ? 'W0' : `W0-${bucket - 1}`;
  }

  function getWeekStartDate(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = d.getDay();
    const diffToMonday = (day + 6) % 7;
    d.setDate(d.getDate() - diffToMonday);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function getRenderableWincacheRecords(rateData, selectedWeekBuckets = null) {
    const selectedTags = getSelectedWincacheWeekTags(selectedWeekBuckets);
    const hasExplicitSelection = Array.isArray(selectedWeekBuckets)
      || Boolean(normalizeWincacheWeekTag(selectedWeekBuckets));
    return getWincacheRecords(rateData)
      .map((record, index) => ({
        record,
        index,
        amount: getWincacheGraphAmount(record),
        weekBucket: Number(record?.week_bucket),
        weekTag: getWincacheRecordWeekTag(record, rateData)
      }))
      .filter(item => Number.isFinite(item.amount) && item.amount > 0)
      .filter((item) => {
        if (!hasExplicitSelection) return true;
        if (!selectedTags.length) return false;
        return item.weekTag && selectedTags.includes(item.weekTag);
      });
  }

  function getWincacheFilterBuckets(rateData) {
    const options = rateData?.wincacheWeekFilterOptions
      || rateData?.wincacheAnalytics?.week_filter
      || rateData?.analytics?.week_filter;
    if (Array.isArray(options) && options.length) {
      return options
        .map((option, index) => ({
          tag: normalizeWincacheWeekTag(option.week_tag || option.tag || option.value || option.weekBucket || option.week_bucket),
          label: option.display_week || option.label || option.week_label || `Week ${index + 1}`,
          title: option.display_week_range || option.title || '',
          count: Number(option.count) || 0,
          sortIndex: index
        }))
        .filter((option) => option.tag);
    }

    return [1, 2, 3, 4, 5, 6, 7].map((weekBucket) => ({
      tag: weekBucket === 1 ? 'W0' : `W0-${weekBucket - 1}`,
      label: `Week ${weekBucket}`,
      title: '',
      count: 0,
      sortIndex: weekBucket - 1
    }));
  }

  function getDefaultWincacheWeekTags(rateData) {
    return getWincacheFilterBuckets(rateData).slice(0, 4).map((bucket) => bucket.tag);
  }

  function getWincacheFilterCounts(rateData) {
    const records = getRenderableWincacheRecords(rateData, null);
    const exactCounts = new Map();

    records.forEach((item) => {
      if (!item.weekTag) return;
      exactCounts.set(item.weekTag, (exactCounts.get(item.weekTag) || 0) + 1);
    });

    const bucketCounts = {};
    getWincacheFilterBuckets(rateData).forEach((option) => {
      bucketCounts[option.tag] = Number.isFinite(option.count)
        ? option.count
        : (exactCounts.get(option.tag) || 0);
    });

    return {
      all: getWincacheFilterBuckets(rateData).reduce((sum, option) => sum + (bucketCounts[option.tag] || 0), 0) || records.length,
      buckets: bucketCounts
    };
  }

  function formatWincacheWeekFilterLabel(weekBucket) {
    return String(weekBucket || 'All');
  }

  function getResolvedWincacheDollarWidth(scaleMetrics, options = {}) {
    const {
      dollarWidth = null
    } = options;
    if (Number.isFinite(dollarWidth) && dollarWidth > 0) {
      return dollarWidth;
    }

    const maxAutoDollarWidth = Number.isFinite(options?.maxDollarWidth) && options.maxDollarWidth > 0
      ? options.maxDollarWidth
      : 25;
    const axisStep = Number(scaleMetrics?.labelStep);
    if (Number.isFinite(axisStep) && axisStep > 0) {
      return Math.max(12, Math.min(axisStep * 0.18, axisStep * 0.45, maxAutoDollarWidth));
    }

    const range = Math.max(1, Number(scaleMetrics?.range) || 1);
    return Math.max(12, Math.min(range * 0.03, maxAutoDollarWidth));
  }

  function getWincacheBarConfig(scaleMetrics, options = {}) {
    const graphWidth = Math.max(320, Number(scaleMetrics?.graphWidth) || 0);
    const minValue = Number(scaleMetrics?.minValue) || 0;
    const maxValue = Number(scaleMetrics?.maxValue) || (minValue + (Number(scaleMetrics?.range) || 1));
    const range = Math.max(1, maxValue - minValue);
    const resolvedDollarWidth = getResolvedWincacheDollarWidth(scaleMetrics, options);
    const rawPixelWidth = (resolvedDollarWidth / range) * graphWidth;
    const hasExplicitDollarWidth = Number.isFinite(options?.dollarWidth) && options.dollarWidth > 0;
    const minPixelWidth = Number.isFinite(options?.minPixelWidth) && options.minPixelWidth > 0
      ? options.minPixelWidth
      : 3;
    const pixelWidth = hasExplicitDollarWidth
      ? Math.max(minPixelWidth, rawPixelWidth)
      : Math.max(minPixelWidth, Math.min(rawPixelWidth, 18));
    const pxPerDollar = graphWidth / range;

    console.log('[WinCache bar scale]', {
      graphWidth,
      minValue,
      maxValue,
      range,
      labelStep: scaleMetrics?.labelStep,
      resolvedDollarWidth,
      rawPixelWidth,
      pixelWidth,
      minPixelWidth,
      pxPerDollar,
      reversedDollarWidthFromPixel: pixelWidth / pxPerDollar,
      hasExplicitDollarWidth
    });

    return {
      resolvedDollarWidth,
      pixelWidth,
      rawPixelWidth,
      minPixelWidth,
      color: options.color || 'rgba(34, 94, 45, 0.20)',
      height: Number.isFinite(options.height) ? options.height : 196,
      enableClusterTooltip: options.enableClusterTooltip !== false,
      enableKeyboardNudge: options.enableKeyboardNudge === true,
      selectedColor: options.selectedColor || 'rgba(40, 133, 55, 0.42)'
    };
  }

  function attachWincacheKeyboardNudge(container, bars, config = {}) {
    if (typeof container?._wincacheNudgeCleanup === 'function') {
      container._wincacheNudgeCleanup();
      delete container._wincacheNudgeCleanup;
    }

    if (!config.enableKeyboardNudge || !Array.isArray(bars) || bars.length === 0) {
      return;
    }

    const orderedBars = bars
      .slice()
      .sort((a, b) => (Number.parseFloat(a.dataset.leftPct) || 0) - (Number.parseFloat(b.dataset.leftPct) || 0));
    let selectedBar = null;
    const showNavigationLimitToast = (message) => {
      if (typeof showToast === 'function') {
        showToast(message, 1800);
        return;
      }
      console.info(message);
    };

    const setSelectedBar = (bar) => {
      if (selectedBar === bar) return;
      if (selectedBar) {
        selectedBar.classList.remove('is-selected');
        if (selectedBar.dataset.baseHeightPx) {
          selectedBar.style.height = `${selectedBar.dataset.baseHeightPx}px`;
        }
      }
      selectedBar = bar || null;
      container._wincacheSelectedBar = selectedBar;
      if (selectedBar) {
        selectedBar.classList.add('is-selected');
        selectedBar.style.setProperty('--wincache-selected-color', config.selectedColor || 'rgba(40, 133, 55, 0.42)');
        const baseHeightPx = Number.parseFloat(selectedBar.dataset.baseHeightPx) || selectedBar.getBoundingClientRect().height || 0;
        if (baseHeightPx > 0) {
          selectedBar.style.height = `${baseHeightPx + 15}px`;
        }
        if (selectedBar._wincacheRecord) {
          showWincacheTooltipForDot(selectedBar, selectedBar._wincacheRecord);
        }
      } else {
        hideGuestTooltip();
      }
    };

    const handleKeydown = (event) => {
      if (!selectedBar) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

      event.preventDefault();
      event.stopPropagation();

      const currentIndex = orderedBars.indexOf(selectedBar);
      if (currentIndex === -1) return;
      if (event.key === 'ArrowLeft' && currentIndex > 0) {
        setSelectedBar(orderedBars[currentIndex - 1]);
        orderedBars[currentIndex - 1].focus();
      } else if (event.key === 'ArrowRight' && currentIndex < orderedBars.length - 1) {
        setSelectedBar(orderedBars[currentIndex + 1]);
        orderedBars[currentIndex + 1].focus();
      } else if (event.key === 'ArrowLeft') {
        showNavigationLimitToast('No data to the left');
      } else if (event.key === 'ArrowRight') {
        showNavigationLimitToast('No data to the right');
      }
    };

    const handleContainerPointerDown = (event) => {
      if (!event.target.closest('.avrl-wincache-bar')) {
        setSelectedBar(null);
      }
    };
    const handleDocumentPointerDown = (event) => {
      if (!container.contains(event.target)) {
        setSelectedBar(null);
      }
    };

    bars.forEach((bar) => {
      bar.addEventListener('click', () => {
        setSelectedBar(bar);
        bar.focus();
      });
    });

    document.addEventListener('keydown', handleKeydown, true);
    document.addEventListener('mousedown', handleDocumentPointerDown, true);
    container.addEventListener('mousedown', handleContainerPointerDown, true);

    container._wincacheNudgeCleanup = () => {
      document.removeEventListener('keydown', handleKeydown, true);
      document.removeEventListener('mousedown', handleDocumentPointerDown, true);
      container.removeEventListener('mousedown', handleContainerPointerDown, true);
      bars.forEach((bar) => bar.classList.remove('is-selected'));
      selectedBar = null;
      container._wincacheSelectedBar = null;
    };
  }

  function renderWincacheMarkers(container, rateData, scaleMetrics) {
    const selectedWeekBuckets = getSelectedWincacheWeekBuckets(rateData?.wincacheWeekFilter);
    container.dataset.wincacheWeekFilter = selectedWeekBuckets.join(',');
    const records = getRenderableWincacheRecords(rateData, selectedWeekBuckets);
    const barOptions = rateData?.wincacheBarConfig || {};
    attachWincacheKeyboardNudge(container, [], {
      enableKeyboardNudge: barOptions.enableKeyboardNudge === true
    });
    const graphWidth = Math.max(
      320,
      Number(scaleMetrics?.graphWidth) ||
      container.clientWidth ||
      container.getBoundingClientRect().width
    );
    if (!records.length) return;

    const config = getWincacheBarConfig({
      ...scaleMetrics,
      graphWidth
    }, barOptions);
    const clusterHalfWidth = Math.max(0, Number(config.resolvedDollarWidth) || 0) / 2;
    const getClusterRecordsForAmount = (amount) => {
      if (!Number.isFinite(amount) || clusterHalfWidth <= 0) return [];
      return records
        .filter((candidate) => Number.isFinite(candidate.amount) && Math.abs(candidate.amount - amount) <= clusterHalfWidth)
        .map((candidate) => candidate.record);
    };
    const barBottom = Number(scaleMetrics.axisY) || 24;
    const barHeight = Math.max(72, Number(config.height) || 0);
    const renderedBars = [];
    records.forEach(item => {
      const pct = Math.max(0, Math.min(100, ((item.amount - scaleMetrics.minValue) / scaleMetrics.range) * 100));

      const bar = document.createElement('div');
      bar.className = 'avrl-wincache-bar avrl-graph-marker-hit';
      bar.style.left = `${pct}%`;
      bar.style.bottom = `${barBottom}px`;
      bar.style.width = `${config.pixelWidth}px`;
      bar.style.height = `${barHeight}px`;
      bar.dataset.baseHeightPx = String(barHeight);
      bar.style.background = config.color;
      bar.dataset.leftPct = pct.toFixed(4);
      bar.dataset.amount = String(item.amount);
      bar.dataset.weekBucket = String(item.record?.week_bucket || '');
      bar.dataset.dollarWidth = String(config.resolvedDollarWidth);
      bar.dataset.rawPixelWidth = String(config.rawPixelWidth);
      bar.dataset.minPixelWidth = String(config.minPixelWidth);
      bar._wincacheRecord = item.record;
      bar.setAttribute(
        'aria-label',
        `Historical all-in broker rate ${formatWincacheCurrency(item.amount)}`
      );
      bar.setAttribute('role', 'button');
      bar.tabIndex = 0;

      const showHoverTooltip = () => {
        const selectedBar = container._wincacheSelectedBar;
        if (selectedBar && selectedBar !== bar) return;
        const clusterRecords = getClusterRecordsForAmount(item.amount);
        if (config.enableClusterTooltip && clusterRecords.length > 1) {
          showWincacheClusterTooltipForBar(bar, clusterRecords);
          return;
        }
        showWincacheTooltipForDot(bar, item.record);
      };
      const showIndividualTooltip = () => {
        showWincacheTooltipForDot(bar, item.record);
      };
      const hideTooltipIfNotSelected = () => {
        if (container._wincacheSelectedBar) return;
        hideGuestTooltip();
      };

      bar.addEventListener('mouseenter', showHoverTooltip);
      bar.addEventListener('focus', showIndividualTooltip);
      bar.addEventListener('mouseleave', hideTooltipIfNotSelected);
      bar.addEventListener('blur', hideTooltipIfNotSelected);

      container.appendChild(bar);
      renderedBars.push(bar);
    });

    attachWincacheKeyboardNudge(container, renderedBars, config);
  }

  function buildContributionDataLabel(rateData, selectedWeekBuckets, onChange) {
    const label = document.createElement('div');
    label.className = 'avrl-wincache-label';
    const swatch = document.createElement('span');
    swatch.className = 'avrl-wincache-filter-swatch';
    label.appendChild(swatch);

    const title = document.createElement('span');
    title.className = 'avrl-wincache-filter-title';
    title.textContent = 'WinCache';
    label.appendChild(title);

    const counts = getWincacheFilterCounts(rateData);
    if (!counts.all) {
      return label;
    }

    const buckets = getWincacheFilterBuckets(rateData);
    const normalizeSelection = (value) => {
      const bucketTags = buckets.map((bucket) => bucket.tag);
      if (value == null) return getDefaultWincacheWeekTags(rateData);
      const selected = getSelectedWincacheWeekTags(value);
      return Array.from(new Set(selected))
        .filter((weekTag) => bucketTags.includes(weekTag))
        .sort((a, b) => bucketTags.indexOf(a) - bucketTags.indexOf(b));
    };
    const getSelectedCount = (weekBuckets) => {
      const selected = normalizeSelection(weekBuckets);
      return selected.reduce((sum, weekTag) => sum + (counts.buckets[weekTag] || 0), 0);
    };
    let currentSelectedBuckets = normalizeSelection(selectedWeekBuckets);

    const controls = document.createElement('div');
    controls.className = 'avrl-wincache-filter-group';

    const allOption = document.createElement('button');
    allOption.type = 'button';
    allOption.className = 'avrl-wincache-filter-option';
    allOption.dataset.weekTag = 'all';
    allOption.textContent = 'All';
    controls.appendChild(allOption);

    buckets.forEach((bucket) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'avrl-wincache-filter-option';
      option.dataset.weekTag = bucket.tag;
      if (bucket.title) option.title = bucket.title;
      option.textContent = formatWincacheWeekFilterLabel(bucket.label);
      controls.appendChild(option);
    });

    const countLabel = document.createElement('span');
    countLabel.className = 'avrl-wincache-filter-count';
    countLabel.textContent = `Count: ${getSelectedCount(currentSelectedBuckets)}`;

    const syncButtons = () => {
      controls.querySelectorAll('.avrl-wincache-filter-option').forEach((button) => {
        if (button.dataset.weekTag === 'all') {
          const isAllSelected = currentSelectedBuckets.length === buckets.length;
          button.classList.toggle('is-active', isAllSelected);
          button.setAttribute('aria-pressed', String(isAllSelected));
          return;
        }
        const weekTag = normalizeWincacheWeekTag(button.dataset.weekTag);
        const isSelected = currentSelectedBuckets.includes(weekTag);
        button.classList.toggle('is-active', isSelected);
        button.setAttribute('aria-pressed', String(isSelected));
      });
      countLabel.textContent = `Count: ${getSelectedCount(currentSelectedBuckets)}`;
    };
    syncButtons();

    controls.addEventListener('click', (event) => {
      const button = event.target.closest('.avrl-wincache-filter-option');
      if (!button || typeof onChange !== 'function') return;

      if (button.dataset.weekTag === 'all') {
        currentSelectedBuckets = currentSelectedBuckets.length === buckets.length
          ? []
          : buckets.map((bucket) => bucket.tag);
        syncButtons();
        onChange(currentSelectedBuckets.slice());
        return;
      }

      const weekBucket = normalizeWincacheWeekTag(button.dataset.weekTag);
      const selected = new Set(currentSelectedBuckets);
      if (selected.has(weekBucket)) {
        selected.delete(weekBucket);
      } else {
        selected.add(weekBucket);
      }

      const bucketTags = buckets.map((bucket) => bucket.tag);
      currentSelectedBuckets = Array.from(selected)
        .filter((bucket) => bucketTags.includes(bucket))
        .sort((a, b) => bucketTags.indexOf(a) - bucketTags.indexOf(b));
      syncButtons();
      onChange(currentSelectedBuckets.slice());
    });

    label.appendChild(controls);
    label.appendChild(countLabel);
    return label;
  }

  function buildLaneLabel(routeLabel) {
    if (!routeLabel) return null;
    const label = document.createElement('div');
    label.className = 'avrl-lane-label';
    label.textContent = routeLabel;
    return label;
  }

  function isMissingContributionValue(value) {
    const num = Number(value);
    return value == null || value === '' || Number.isNaN(num) || num === -999999 || num === -9999999;
  }

  function mergeMarkersByValue(markers, keyFn) {
    const merged = new Map();
    markers.forEach((marker) => {
      if (!marker || !Number.isFinite(marker.v) || marker.v === -999999) return;
      const key = typeof keyFn === 'function'
        ? String(keyFn(marker))
        : marker.v.toFixed(2);
      if (!merged.has(key)) {
        merged.set(key, Object.assign({}, marker, { labels: [marker.label], titles: [marker.title] }));
        return;
      }
      const existing = merged.get(key);
      if (!existing.labels.includes(marker.label)) existing.labels.push(marker.label);
      if (!existing.titles.includes(marker.title)) existing.titles.push(marker.title);
    });

    return Array.from(merged.values()).map((marker) => Object.assign({}, marker, {
      label: marker.labels.join(','),
      title: marker.titles.join(' / '),
      isMerged: marker.labels.length > 1
    }));
  }

  function applyVerticalBadgeOffsets(entries, container, _rowStepPx = 22, rowGapPx = 8) {
    if (!Array.isArray(entries) || entries.length < 2 || !container) return;

    const containerWidth = Math.max(
      320,
      container.clientWidth || container.getBoundingClientRect().width || 0
    );

    const sortable = entries
      .filter((entry) => entry?.pill && Number.isFinite(entry.anchorPct))
      .map((entry) => {
        const pillRect = entry.pill.getBoundingClientRect();
        return {
          ...entry,
          width: Math.max(1, Number(entry.estimatedWidth) || pillRect.width || entry.pill.offsetWidth || 1),
          height: Math.max(1, pillRect.height || entry.pill.offsetHeight || 1),
          anchorX: (entry.anchorPct / 100) * containerWidth,
          baseBottom: Number.parseFloat(entry.pill.style.bottom) || 0
        };
      })
      .sort((a, b) => {
        if (Number.isFinite(a.datOrder) && Number.isFinite(b.datOrder)) {
          return a.datOrder - b.datOrder;
        }
        if (Number.isFinite(a.anchorValue) && Number.isFinite(b.anchorValue)) {
          return a.anchorValue - b.anchorValue;
        }
        return a.anchorX - b.anchorX;
      });

    if (sortable.length < 2) return;

    const rows = [];
    const rowHeights = [];
    sortable.forEach((item) => {
      let rowIndex = 0;
      for (; rowIndex < rows.length; rowIndex += 1) {
        const last = rows[rowIndex];
        const useValueCollision = Number.isFinite(last.anchorValue)
          && Number.isFinite(item.anchorValue)
          && Number.isFinite(last.datOrder)
          && Number.isFinite(item.datOrder)
          && Number.isFinite(last.collisionValueThreshold)
          && Number.isFinite(item.collisionValueThreshold);
        const lastCollisionWidth = last.width * (Number.isFinite(last.collisionWidthFactor) ? last.collisionWidthFactor : 1);
        const itemCollisionWidth = item.width * (Number.isFinite(item.collisionWidthFactor) ? item.collisionWidthFactor : 1);
        const minDistance = ((lastCollisionWidth + itemCollisionWidth) / 2) + rowGapPx;
        const minValueDistance = Math.max(last.collisionValueThreshold || 0, item.collisionValueThreshold || 0);
        const hasEnoughDistance = useValueCollision
          ? (item.anchorValue - last.anchorValue) >= minValueDistance
          : (item.anchorX - last.anchorX) >= minDistance;
        if (hasEnoughDistance) {
          rows[rowIndex] = item;
          break;
        }
      }
      if (rowIndex === rows.length) {
        rows.push(item);
      }
      item.rowIndex = rowIndex;
      rowHeights[rowIndex] = Math.max(rowHeights[rowIndex] || 0, item.height);
    });

    const rowOffsets = [];
    let accumulatedOffset = 0;
    rowHeights.forEach((height, rowIndex) => {
      rowOffsets[rowIndex] = accumulatedOffset;
      accumulatedOffset += (height || 0) + rowGapPx;
    });

    sortable.forEach((item) => {
      const verticalOffset = rowOffsets[item.rowIndex] || 0;
      item.pill.style.bottom = `${item.baseBottom + verticalOffset}px`;
      const zIndexPriority = Number.isFinite(item.zIndexPriority) ? item.zIndexPriority : 0;
      item.pill.style.setProperty('z-index', `${7 + item.rowIndex + zIndexPriority}`, zIndexPriority ? 'important' : '');
      if (item.line) {
        const baseLineHeight = Number.parseFloat(item.line.dataset.baseHeightPx || item.line.style.height) || 0;
        if (!item.line.dataset.baseHeightPx && baseLineHeight > 0) {
          item.line.dataset.baseHeightPx = String(baseLineHeight);
        }
        if (baseLineHeight > 0) {
          item.line.style.height = `${baseLineHeight + verticalOffset}px`;
        }
      }
    });
  }

  function estimateMainDatBadgeWidth(shortLabels, value) {
    const labelText = Array.isArray(shortLabels) ? shortLabels.join('/') : String(shortLabels || '');
    const valueText = formatGraphBadgeValue(value);
    const charWidthPx = 7.4;
    const horizontalPaddingPx = 22;
    const minWidthPx = 68;
    const labelWidthPx = labelText.length * charWidthPx;
    const valueWidthPx = valueText.length * charWidthPx;
    return Math.max(minWidthPx, Math.ceil(Math.max(labelWidthPx, valueWidthPx) + horizontalPaddingPx));
  }

  function getMainDatCollisionValueThreshold(labelStep) {
    const step = Number(labelStep);
    if (!Number.isFinite(step) || step <= 0) return 10;
    return Math.max(8, Math.round(step * 0.2));
  }

  function getDatOnlyCollisionThreshold(datValues) {
    const vals = (Array.isArray(datValues) ? datValues : [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b);

    if (vals.length < 2) return 10;

    let minGap = Infinity;
    for (let index = 1; index < vals.length; index += 1) {
      minGap = Math.min(minGap, vals[index] - vals[index - 1]);
    }

    if (!Number.isFinite(minGap) || minGap <= 0) return 10;
    return Math.max(8, Math.round(minGap * 0.9));
  }


  function attachGraphMarkerTooltip(targetEl, title, value, color) {
    const showTooltip = () => showGraphMarkerTooltip(targetEl, { title, value, color });
    targetEl.addEventListener('mouseenter', showTooltip);
    targetEl.addEventListener('focus', showTooltip);
    targetEl.addEventListener('mouseleave', hideGuestTooltip);
    targetEl.addEventListener('blur', hideGuestTooltip);
  }

  const GUEST_GRAPH_LAYOUT = {
    axisHeight: 2,
    axisBottom: 24,
    tickMax: 8,
    labelBottom: 0,
    barGap: 14,
    barHeight: 12,
    contributionPillY: 56,
    datPillY: 94,
    wincacheDotY: 134,
    bidSubPillY: 192
  };

  function getGuestGraphRange(rateData, graphData) {
    const wincacheRecords = getRenderableWincacheRecords(rateData, null);
    const vals = [rateData.datLow, rateData.datRate, rateData.datHigh, rateData.baseRate, rateData.avrlRate]
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0);
    const baseRate = Number(rateData.baseRate);
    const avrlRate = Number(rateData.avrlRate);
    const paTotal = rateData.paTotal != null
      ? Number(rateData.paTotal)
      : Math.max(0, avrlRate - baseRate);
    const compositionFloor = Math.max(0, baseRate - paTotal);
    const compositionAllIn = baseRate + Math.max(0, paTotal);
    if (Number.isFinite(compositionFloor) && compositionFloor > 0) vals.push(compositionFloor);
    if (Number.isFinite(compositionAllIn) && compositionAllIn > 0) vals.push(compositionAllIn);

    wincacheRecords.forEach((item) => {
      const allInBroker = Number(item?.amount);
      if (Number.isFinite(allInBroker) && allInBroker > 0) vals.push(allInBroker);
    });

    Object.values(graphData || {}).forEach((item) => {
      const value = Number(item?.value);
      if (Number.isFinite(value) && value !== -999999 && value > 0) vals.push(value);
    });

    if (rateData.avrlRate != null) vals.push(Number(rateData.avrlRate));

    const vmin = Math.min(...vals);
    const vmax = Math.max(...vals);
    const spread = Math.max(100, vmax - vmin);
    const padding = Math.ceil(spread * 0.4 / 50) * 50;
    const minValue = Math.floor((vmin - padding) / 50) * 50;
    const maxValue = Math.ceil((vmax + padding) / 50) * 50;

    return {
      minValue,
      maxValue,
      range: Math.max(1, maxValue - minValue)
    };
  }

  function appendGuestGridAndAxis(container, minValue, maxValue, range) {
    const layout = GUEST_GRAPH_LAYOUT;
    const barBottom = layout.axisBottom + layout.barGap;
    const horizontalGuides = [
      layout.contributionPillY + 10,
      layout.datPillY + 10,
      layout.wincacheDotY + 10,
      layout.bidSubPillY + 8
    ];

    horizontalGuides.forEach((bottom) => {
      const guide = document.createElement('div');
      guide.className = 'avrl-grid-line avrl-grid-line-h';
      guide.style.bottom = `${bottom}px`;
      container.appendChild(guide);
    });

    const axis = document.createElement('div');
    axis.className = 'avrl-axis';
    axis.style.bottom = `${layout.axisBottom}px`;
    axis.style.height = `${layout.axisHeight}px`;
    container.appendChild(axis);

    const labelsHost = document.createElement('div');
    labelsHost.className = 'avrl-labels-host';
    labelsHost.style.bottom = `${layout.labelBottom}px`;
    labelsHost.style.height = '60px';

    for (let v = Math.floor(minValue / 50) * 50; v <= Math.ceil(maxValue / 50) * 50; v += 50) {
      const pct = ((v - minValue) / range) * 100;
      const tickH = (v % 200 === 0) ? layout.tickMax : (v % 100 === 0 ? 5 : 3);
      const tick = document.createElement('div');
      tick.className = 'avrl-tick';
      tick.style.left = `${pct}%`;
      tick.style.bottom = `${layout.axisBottom}px`;
      tick.style.height = `${tickH}px`;
      container.appendChild(tick);

      if (v % 200 !== 0) continue;

      const guide = document.createElement('div');
      guide.className = 'avrl-grid-line avrl-grid-line-v';
      guide.style.left = `${pct}%`;
      container.appendChild(guide);

      const lbl = document.createElement('div');
      lbl.textContent = `$${Number(v).toLocaleString('en-US')}`;
      lbl.className = 'avrl-lbl';
      lbl.style.left = `${pct}%`;
      lbl.style.bottom = `${layout.labelBottom}px`;
      labelsHost.appendChild(lbl);
    }

    container.appendChild(labelsHost);

    return { barBottom };
  }

  function appendGuestStackedBar(container, rateData, minValue, range, barBottom) {
    const baseRate = Number(rateData.baseRate) || 0;
    const paTotal = rateData.paTotal != null
      ? Number(rateData.paTotal)
      : (rateData.premiums || []).reduce((sum, premium) => sum + (+premium.amount || 0), 0);
    const compositionEnd = baseRate + Math.max(0, paTotal);

    const bar = document.createElement('div');
    bar.className = 'avrl-bar';
    bar.style.bottom = `${barBottom}px`;
    bar.style.height = `${GUEST_GRAPH_LAYOUT.barHeight}px`;

    const baseW = Math.max(0, Math.min(100, ((baseRate - minValue) / range) * 100));
    const compositionW = Math.max(0, Math.min(100, ((compositionEnd - minValue) / range) * 100));
    const hasPremiumSegment = compositionEnd > baseRate;
    const actualPremW = hasPremiumSegment ? Math.max(0, compositionW - baseW) : 0;
    const baseSeg = document.createElement('div');
    baseSeg.className = 'avrl-base-seg avrl-graph-marker-hit';
    baseSeg.style.width = `${baseW}%`;
    bar.appendChild(baseSeg);

    baseSeg.addEventListener('mouseenter', (e) => {
      showRateTooltip(e, 'Base Rate Transformations', rateData.base_rate_transformation);
    });
    baseSeg.addEventListener('mousemove', (e) => positionRateTooltip(e, document.getElementById('rate-info-tooltip')));
    baseSeg.addEventListener('mouseleave', hideRateTooltip);

    if (hasPremiumSegment) {
      const premLeft = baseW;
      const premSeg = document.createElement('div');
      premSeg.className = 'avrl-pa-seg avrl-graph-marker-hit';
      premSeg.style.left = `${premLeft}%`;
      premSeg.style.width = `${actualPremW}%`;
      premSeg.dataset.actualWidth = `${actualPremW.toFixed(2)}%`;
      bar.appendChild(premSeg);
      premSeg.addEventListener('mouseenter', (e) => {
        showPremiumTooltip(e, rateData.premiums, paTotal);
      });
      premSeg.addEventListener('mousemove', (e) => positionRateTooltip(e, document.getElementById('rate-info-tooltip')));
      premSeg.addEventListener('mouseleave', hideRateTooltip);
    }

    container.appendChild(bar);
  }

  function renderGuestMarkerBand(container, markers, bandConfig, minValue, range) {
    mergeMarkersByValue(markers, bandConfig.keyFn).forEach((marker) => {
      if (!marker.v || marker.v === -999999) return;
      const pct = ((marker.v - minValue) / range) * 100;
      const line = document.createElement('div');
      line.className = 'avrl-marker-line avrl-graph-marker-hit';
      line.style.left = `${pct}%`;
      line.style.bottom = `${GUEST_GRAPH_LAYOUT.axisBottom}px`;
      line.style.height = `${bandConfig.lineHeight}px`;

      const pill = document.createElement('div');
      pill.textContent = marker.label;
      pill.className = `${bandConfig.pillClass} avrl-graph-marker-hit`;
      if (marker.isMerged && bandConfig.mergedClass) pill.classList.add(bandConfig.mergedClass);

      const tooltipText = `${marker.title}: $${Number(marker.v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      pill.setAttribute('title', tooltipText);
      line.setAttribute('title', tooltipText);

      pill.style.left = `${pct}%`;
      pill.style.bottom = `${bandConfig.pillBottom}px`;
      pill.style.background = marker.color;
      pill.style.color = '#111';
      pill.style.border = `1px solid ${marker.color}`;

      container.appendChild(line);
      container.appendChild(pill);
    });
  }

  function renderGuestBidSub(container, bidSub, minValue, range) {
    if (bidSub == null || !Number.isFinite(bidSub)) return;
    const pct = ((bidSub - minValue) / range) * 100;
    const line = document.createElement('div');
    line.className = 'avrl-marker-line avrl-graph-marker-hit';
    line.style.left = `${pct}%`;
    line.style.bottom = `${GUEST_GRAPH_LAYOUT.axisBottom}px`;
    line.style.height = `${GUEST_GRAPH_LAYOUT.bidSubPillY - GUEST_GRAPH_LAYOUT.axisBottom - 3}px`;

    const pill = document.createElement('div');
    pill.textContent = 'Bid Sub';
    pill.className = 'avrl-marker-pill avrl-graph-marker-hit';

    const bidTooltip = `Bid Submission: $${Number(bidSub).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    pill.setAttribute('title', bidTooltip);
    line.setAttribute('title', bidTooltip);

    pill.style.left = `${pct}%`;
    pill.style.bottom = `${GUEST_GRAPH_LAYOUT.bidSubPillY}px`;
    pill.style.color = '#111';
    pill.style.background = '#f7a8be';
    pill.style.border = '1px solid #e91e63';
    pill.style.zIndex = '4';

    container.appendChild(line);
    container.appendChild(pill);
  }

  function collectMainGraphRangeValues(rateData) {
    if (!rateData) return [];
    const fp = rateData.respPkt || rateData;
    const datLow = +rateData.datLow || 0;
    const datHigh = +rateData.datHigh || 0;
    const datRate = +rateData.datRate || 0;
    const graphData = rateData.dat_contribution?.show_in_graph || {};
    const datContributionLow = +(graphData.dat_contribution_low?.value ?? rateData.dat_contribution_low ?? fp["dat.rateview.yourRate.low_all_in_rate"] ?? 0);
    const datContributionHigh = +(graphData.dat_contribution_high?.value ?? rateData.dat_contribution_high ?? fp["dat.rateview.yourRate.high_all_in_rate"] ?? 0);
    const datContributionAvg = +(graphData.dat_contribution_avg?.value ?? rateData.dat_contribution_avg ?? fp["dat.rateview.yourRate.avg_all_in_rate"] ?? 0);
    const baseRate = +rateData.baseRate || 0;
    const avrlRate = +rateData.avrlRate || 0;
    const paTotal = rateData.paTotal != null
      ? +rateData.paTotal
      : (rateData.premiums || []).reduce((s, p) => s + (+p.amount || 0), 0);
    const values = [datLow, datRate, datHigh, baseRate, avrlRate];
    const compositionFloor = Math.max(0, baseRate - paTotal);
    const compositionAllIn = baseRate + Math.max(0, paTotal);

    if (Number.isFinite(compositionFloor) && compositionFloor > 0) values.push(compositionFloor);
    if (Number.isFinite(compositionAllIn) && compositionAllIn > 0) values.push(compositionAllIn);

    getWincacheRecords(rateData).forEach(record => {
      const allInBroker = getWincacheGraphAmount(record);
      if (Number.isFinite(allInBroker) && allInBroker > 0) values.push(allInBroker);
    });

    Object.values(graphData).forEach(item => {
      if (item.value && item.value !== -999999) values.push(item.value);
    });
    if (Object.keys(graphData).length === 0) {
      values.push(datContributionLow, datContributionHigh, datContributionAvg);
    }

    return values
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0);
  }

  function getStableMainGraphAxisScale(rateData, originalRateMode, moveConfig, container, modalContent) {
    const graphMeasureWidth = getGraphMeasureWidth(container, modalContent);
    const values = [];
    ['all-in', 'line-haul'].forEach((mode) => {
      const adjustedData = getModeAdjustedRateData(rateData, originalRateMode, mode, moveConfig);
      values.push(...collectMainGraphRangeValues(adjustedData));
    });

    const vmin = Math.min(...values);
    const vmax = Math.max(...values);
    return getAdaptiveAxisScale(
      Number.isFinite(vmin) ? vmin : 0,
      Number.isFinite(vmax) ? vmax : 100,
      graphMeasureWidth,
      { minLabelPx: 36, minLabels: 4, maxLabels: 20, padRatio: 0.08, labelFontPx: 13, labelRotationDeg: 30, labelGapPx: 8 }
    );
  }


  function createRangeBar(container, rateData, modalContent) {
    if (!container || !rateData) return;
    container.innerHTML = '';

    // ---- Data
    const fp = rateData.respPkt || rateData;
    const datLow = +rateData.datLow || 0;
    const datHigh = +rateData.datHigh || 0;
    const datRate = +rateData.datRate || 0;

    // ---- DAT Contribution (Simplified logic for graph markers)
    const graphData = rateData.dat_contribution?.show_in_graph || {};
    const datContributionLow = +(graphData.dat_contribution_low?.value ?? rateData.dat_contribution_low ?? fp["dat.rateview.yourRate.low_all_in_rate"] ?? 0);
    const datContributionHigh = +(graphData.dat_contribution_high?.value ?? rateData.dat_contribution_high ?? fp["dat.rateview.yourRate.high_all_in_rate"] ?? 0);
    const datContributionAvg = +(graphData.dat_contribution_avg?.value ?? rateData.dat_contribution_avg ?? fp["dat.rateview.yourRate.avg_all_in_rate"] ?? 0);

    const contribLowColor = graphData.dat_contribution_low?.color || '#4caf50';
    const contribAvgColor = graphData.dat_contribution_avg?.color || '#03a9f4';
    const contribHighColor = graphData.dat_contribution_high?.color || '#ff9800';

    const baseRate = +rateData.baseRate || 0;
    const avrlRate = +rateData.avrlRate || 0;
    const bidSub = rateData.avrlRate != null ? +rateData.avrlRate : null;
    const paTotal = rateData.paTotal != null
      ? +rateData.paTotal
      : (rateData.premiums || []).reduce((s, p) => s + (+p.amount || 0), 0);

    const vals = collectMainGraphRangeValues(rateData);
    if (bidSub != null) vals.push(bidSub);
    const vmin = Math.min(...vals.filter(v => v > 0));
    const vmax = Math.max(...vals);
    const graphMeasureWidth = getGraphMeasureWidth(container, modalContent);
    const axisScale = rateData.graphAxisScale || getAdaptiveAxisScale(
      vmin,
      vmax,
      graphMeasureWidth,
      { minLabelPx: 36, minLabels: 4, maxLabels: 20, padRatio: 0.08, labelFontPx: 13, labelRotationDeg: 30, labelGapPx: 8 }
    );
    const minValue = axisScale.minValue;
    const maxValue = axisScale.maxValue;
    const range = axisScale.range;

    const AXIS_H = 2;
    const AXIS_Y = 24;
    const TICK_MAX = 8;
    const LABEL_Y = 0;
    const BAR_GAP = 14;
    const BAR_H = 64;
    const BAR_Y = AXIS_Y + BAR_GAP;
    const CONTRIB_PILL_Y = 100;
    const DAT_PILL_Y = 142;
    const WINCACHE_DOT_Y = 214;
    const BIDSUB_PILL_Y = 254;
    const DAT_LINE_H = DAT_PILL_Y - AXIS_Y;
    const CONTRIB_LINE_H = CONTRIB_PILL_Y - AXIS_Y;
    const BIDSUB_H = BIDSUB_PILL_Y - AXIS_Y - 3;
    const axis = document.createElement('div');
    axis.className = 'avrl-axis';
    axis.style.bottom = `${AXIS_Y}px`;
    axis.style.height = `${AXIS_H}px`;
    container.appendChild(axis);

    const labelsHost = document.createElement('div');
    labelsHost.className = 'avrl-labels-host';
    labelsHost.style.bottom = `${LABEL_Y}px`;
    labelsHost.style.height = `60px`;

    const majorCount = Math.round((maxValue - minValue) / axisScale.labelStep);
    const minorPerMajor = axisScale.minorStep ? Math.max(2, Math.round(axisScale.labelStep / axisScale.minorStep)) : 1;

    for (let i = 0; i <= majorCount; i += 1) {
      const majorValue = minValue + (i * axisScale.labelStep);
      const majorPct = ((majorValue - minValue) / range) * 100;

      const majorTick = document.createElement('div');
      majorTick.className = 'avrl-tick';
      majorTick.style.left = `${majorPct}%`;
      majorTick.style.bottom = `${AXIS_Y}px`;
      majorTick.style.height = `${TICK_MAX}px`;
      container.appendChild(majorTick);

      const lbl = document.createElement('div');
      lbl.textContent = `$${Number(majorValue).toLocaleString('en-US')}`;
      lbl.className = 'avrl-lbl';
      lbl.style.left = `${majorPct}%`;
      lbl.style.bottom = `${LABEL_Y}px`;
      labelsHost.appendChild(lbl);

      if (!axisScale.minorStep || i === majorCount) continue;

      for (let j = 1; j < minorPerMajor; j += 1) {
        const minorValue = majorValue + (j * axisScale.minorStep);
        if (minorValue >= maxValue) break;
        const minorPct = ((minorValue - minValue) / range) * 100;
        const minorTick = document.createElement('div');
        minorTick.className = 'avrl-tick';
        minorTick.style.left = `${minorPct}%`;
        minorTick.style.bottom = `${AXIS_Y}px`;
        minorTick.style.height = '4px';
        container.appendChild(minorTick);
      }
    }
    container.appendChild(labelsHost);

    const bar = document.createElement('div');
    bar.className = 'avrl-bar';
    bar.style.bottom = `${BAR_Y}px`;
    bar.style.height = `${BAR_H}px`;
    const compositionEnd = baseRate + Math.max(0, paTotal);
    const baseW = Math.max(0, Math.min(100, ((baseRate - minValue) / range) * 100));
    const compositionW = Math.max(0, Math.min(100, ((compositionEnd - minValue) / range) * 100));
    bar.style.width = `${Math.max(0, Math.min(100, compositionW))}%`;
    const hasPremiumSegment = compositionEnd > baseRate;
    const actualPremW = hasPremiumSegment ? Math.max(0, compositionW - baseW) : 0;
    const baseSegW = compositionW > 0 ? (baseW / compositionW) * 100 : 0;
    const premSegLeft = compositionW > 0 ? (baseW / compositionW) * 100 : 0;
    const premSegW = compositionW > 0 ? (actualPremW / compositionW) * 100 : 0;
    const baseSeg = document.createElement('div');
    baseSeg.className = 'avrl-base-seg avrl-graph-marker-hit';
    baseSeg.style.width = `${Math.max(0, Math.min(100, baseSegW))}%`;
    const baseSegContent = document.createElement('span');
    baseSegContent.className = 'avrl-bar-seg-content';
    baseSegContent.innerHTML = `
      <span class="avrl-bar-seg-label">Base Rate</span>
      <span class="avrl-bar-seg-value">$${Number(baseRate || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    `;
    baseSeg.appendChild(baseSegContent);
    bar.appendChild(baseSeg);

    baseSeg.addEventListener('mouseenter', (e) => {
      showRateTooltip(e, 'Base Rate Transformations', rateData.base_rate_transformation);
    });
    baseSeg.addEventListener('mousemove', (e) => positionRateTooltip(e, document.getElementById('rate-info-tooltip')));
    baseSeg.addEventListener('mouseleave', hideRateTooltip);

    if (hasPremiumSegment) {
      const premLeft = baseW;
      const premSeg = document.createElement('div');
      premSeg.className = 'avrl-pa-seg avrl-graph-marker-hit';
      if (actualPremW < 18) premSeg.classList.add('avrl-pa-seg-compact');
      premSeg.style.left = `${Math.max(0, Math.min(100, premSegLeft))}%`;
      premSeg.style.width = `${Math.max(0, Math.min(100, premSegW))}%`;
      premSeg.dataset.actualWidth = `${actualPremW.toFixed(2)}%`;
      const premSegContent = document.createElement('span');
      premSegContent.className = 'avrl-bar-seg-content';
      premSegContent.innerHTML = getPremiumSegmentLabel(paTotal, actualPremW, graphMeasureWidth);
      premSeg.appendChild(premSegContent);
      bar.appendChild(premSeg);

      premSeg.addEventListener('mouseenter', (e) => {
        showPremiumTooltip(e, rateData.premiums, paTotal);
      });
      premSeg.addEventListener('mousemove', (e) => positionRateTooltip(e, document.getElementById('rate-info-tooltip')));
      premSeg.addEventListener('mouseleave', hideRateTooltip);
    }
    container.appendChild(bar);

    // ---- DAT markers (rise from axis baseline)
    const dats = mergeMarkersByValue([
      { v: datLow, label: 'L', shortLabel: 'Lo', color: '#4caf50', title: 'DAT Low' },
      { v: datRate, label: 'R', shortLabel: 'Avg', color: '#00bcd4', title: 'DAT Rate' },
      { v: datHigh, label: 'H', shortLabel: 'Hi', color: '#ff9800', title: 'DAT High' },
    ], (marker) => Number(marker.v).toFixed(2));
    const datOnlyCollisionThreshold = getDatOnlyCollisionThreshold([datLow, datRate, datHigh]);
    const datBadgeEntries = [];
    dats.forEach(m => {
      if (!m.v) return;
      const pct = ((m.v - minValue) / range) * 100;
      const line = document.createElement('div');
      line.className = 'avrl-marker-line avrl-graph-marker-hit';
      line.style.left = `${pct}%`;
      line.style.bottom = `${AXIS_Y}px`;
      line.style.height = `${DAT_LINE_H}px`;

      const pill = document.createElement('div');
      pill.className = 'avrl-marker-square avrl-graph-marker-hit';
      if (m.isMerged) pill.classList.add('avrl-marker-square-merged');
      const shortLabels = (m.labels || [m.label]).map(getDatMarkerShortLabel);
      pill.innerHTML = `
        <span class="avrl-marker-badge-label">${escapeTooltipValue(shortLabels.join('/'))}</span>
        <span class="avrl-marker-badge-value">${escapeTooltipValue(formatGraphBadgeValue(m.v))}</span>
      `;

      const tooltipText = `${m.title}: $${Number(m.v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      pill.setAttribute('title', tooltipText);
      line.setAttribute('title', tooltipText);

      pill.style.left = `${pct}%`;
      pill.style.bottom = `${DAT_PILL_Y}px`;
      pill.removeAttribute('title');
      line.removeAttribute('title');
      pill.addEventListener('mouseenter', () => pill.classList.add('is-hovered'));
      pill.addEventListener('mouseleave', () => pill.classList.remove('is-hovered'));
      pill.addEventListener('focus', () => pill.classList.add('is-hovered'));
      pill.addEventListener('blur', () => pill.classList.remove('is-hovered'));

      container.appendChild(line);
      container.appendChild(pill);
      datBadgeEntries.push({
        pill,
        line,
        anchorPct: pct,
        anchorValue: Number(m.v),
        datOrder: Number(m.v),
        zIndexPriority: shortLabels.some((label) => String(label).toLowerCase().includes('avg')) ? 30 : 0,
        estimatedWidth: estimateMainDatBadgeWidth(shortLabels, m.v),
        collisionWidthFactor: 0.76,
        collisionValueThreshold: datOnlyCollisionThreshold
      });
    });
    applyVerticalBadgeOffsets(datBadgeEntries, container, 24, 16);

    if (bidSub != null && isFinite(bidSub)) {
      const pct = ((bidSub - minValue) / range) * 100;
      const bLine = document.createElement('div');
      bLine.className = 'avrl-marker-line avrl-graph-marker-hit';
      bLine.style.left = `${pct}%`;
      bLine.style.bottom = `${AXIS_Y}px`;
      bLine.style.height = `${BIDSUB_PILL_Y - AXIS_Y + 1}px`;

      const bPill = document.createElement('div');
      bPill.className = 'avrl-marker-pill avrl-graph-marker-hit';
      const bidTypeText = String(rateData.bid_type || 'All-In').replace(/line-?haul/i, 'LineHaul');
      bPill.innerHTML = `
        <span class="avrl-marker-badge-label">Bid Sub</span>
        <span class="avrl-marker-badge-value">${escapeTooltipValue(formatGraphBadgeValue(bidSub))}</span>
        <span class="avrl-marker-badge-meta">[${escapeTooltipValue(bidTypeText)}]</span>
      `;

      const bidTooltip = `Bid Submission: $${Number(bidSub).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      bPill.setAttribute('title', bidTooltip);
      bLine.setAttribute('title', bidTooltip);

      bPill.style.left = `${pct}%`;
      bPill.style.bottom = `${BIDSUB_PILL_Y}px`;
      bPill.style.zIndex = '4';
      bPill.removeAttribute('title');
      bLine.removeAttribute('title');

      container.appendChild(bLine);
      container.appendChild(bPill);
    }

    renderWincacheMarkers(container, rateData, {
      minValue,
      maxValue,
      range,
      labelStep: axisScale.labelStep,
      graphWidth: graphMeasureWidth,
      axisY: AXIS_Y,
      bidSubPillY: BIDSUB_PILL_Y,
      wincacheDotY: WINCACHE_DOT_Y,
      wincacheLineY: DAT_PILL_Y + 36
    });
  }



  function populateReasonList(listEl, rateData) {
    listEl.innerHTML = '';

    const paData = {
      premiums: rateData.premiums || [],
      totalPA: rateData.paTotal || 0
    };

    // ---- Premium section (matches your logic)
    if (paData.premiums.length > 0) {
      const headerLi = document.createElement('li');
      headerLi.className = 'num';
      headerLi.textContent = 'Premium Augments Applied:';
      listEl.appendChild(headerLi);

      paData.premiums.forEach(p => {
        const li = document.createElement('li');
        li.className = 'num';
        li.textContent = `${p.code}: ${p.description} (${p.amount})`;
        listEl.appendChild(li);
      });

      if (paData.totalPA > 0) {
        const totalLi = document.createElement('li');
        totalLi.className = 'num';
        totalLi.innerHTML = `<strong>Total PA: $${paData.totalPA.toFixed(2)}</strong>`;
        listEl.appendChild(totalLi);
      }
    }

    // ---- Parse reason_str
    if (!rateData.reason_str) return;

    const reasons = rateData.reason_str
      .split(';')
      .map(r => r.trim())
      .filter(r =>
        r &&
        !r.includes('Setting the BidSub mechanism') &&
        !r.includes('Bid Submitted (-1)')
      );

    reasons.forEach(r => {
      const li = document.createElement('li');
      li.className = 'num';
      li.textContent = r;
      listEl.appendChild(li);
    });
  }


  // --- Tooltip directly below hover ---
  function positionTooltipBelow(event, html) {
    const tip = ensureGuestTooltip();
    tip.innerHTML = html;
    tip.className = ''; // Reset class if needed
    tip.style.opacity = '1';
    tip.style.left = event.clientX + 'px';
    tip.style.top = event.clientY + 25 + 'px'; // directly below
    tip.style.transform = 'translateX(-50%)';
  }



  // --- Tooltip functions for rate graph ---
  function positionRateTooltip(event, tooltip) {
    if (!tooltip) return;
    const left = event.clientX + 10 + 'px';
    const top = event.clientY + 10 + 'px';
    tooltip.style.left = left;
    tooltip.style.top = top;
    console.log('positionRateTooltip:', { left, top, clientX: event.clientX, clientY: event.clientY });
  }

  function showRateTooltip(event, label, transformations) {
    const tooltip = document.getElementById('rate-info-tooltip');
    const title = document.getElementById('rate-info-title');
    const content = document.getElementById('rate-info-content');
    console.log('showRateTooltip called', { tooltip, title, content, transformations });
    if (!tooltip || !content) return;

    clearTimeout(window.tooltipHideTimer);

    const mono = "font-family:'Consolas','Menlo','Courier New',monospace;";
    const fmt = (n) => (typeof n === 'number' && isFinite(n)) ? n.toFixed(2) : '';
    const signed = (n) => {
      if (!(typeof n === 'number' && isFinite(n))) return '';
      const s = n >= 0 ? '+' : '−';
      return `${s}${Math.abs(n).toFixed(2)}`;
    };

    title.textContent = 'Base Rate Transformations';

    let html = `
      <table class="rate-info-table">
        <colgroup>
          <col class="w-60">
          <col class="w-20">
          <col class="w-20">
        </colgroup>
        <tbody>
    `;

    if (Array.isArray(transformations) && transformations.length) {
      transformations.forEach((t) => {
        const isNaive = t.label === 'Naive Base Rate';
        const isTotal = t.label === 'Base Rate';
        const deltaColor = (t.delta ?? 0) >= 0 ? '#388e3c' : '#d32f2f';
        const deltaFormatted = signed(t.delta);

        // --- TOTAL ROW ---
        if (isTotal) {
          html += `
            <tr class="total-row">
              <td>${t.label}</td>
              <td></td>
              <td class="right mono bold">
                ${fmt(t.value)}
              </td>
            </tr>`;
          return;
        }

        // --- NAIVE BASE RATE ROW ---
        if (isNaive) {
          html += `
            <tr>
              <td>${t.label}</td>
              <td class="right mono">${fmt(t.value)}</td>
              <td></td>
            </tr>`;
          return;
        }

        // --- NORMAL TRANSFORMATION ROWS ---
        html += `
          <tr>
            <td class="label-cell">
              <span title="${t.label}">${t.label}</span>
            </td>
            <td></td>
            <td class="right mono" style="color:${deltaColor};">
              ${deltaFormatted}
            </td>
          </tr>`;
      });
    } else {
      html += `<tr><td colspan="3" style="padding:4px;">No base rate transformations found.</td></tr>`;
    }

    html += `</tbody></table>`;
    content.innerHTML = html;

    positionRateTooltip(event, tooltip);
    tooltip.classList.add('show');
    tooltip.style.opacity = '1';

    console.log('Tooltip positioned and opacity set:', {
      position: { left: tooltip.style.left, top: tooltip.style.top },
      opacity: tooltip.style.opacity,
      zIndex: window.getComputedStyle(tooltip).zIndex,
      display: window.getComputedStyle(tooltip).display
    });
  }

  function showPremiumTooltip(event, premiums, total) {
    const tooltip = document.getElementById('rate-info-tooltip');
    const title = document.getElementById('rate-info-title');
    const content = document.getElementById('rate-info-content');
    console.log('showPremiumTooltip called', { tooltip, title, content, premiums, total });
    if (!tooltip || !content) return;

    clearTimeout(window.tooltipHideTimer);

    title.textContent = 'Premium Augments';

    let html = `<table class="premium-tooltip-table">`;

    if (premiums?.length) {
      premiums.forEach((p, idx) => {
        const desc = `${p.code}: ${p.description || ''}`.trim();

        // truncate long descriptions but show full on hover
        const shortDesc =
          desc.length > 35
            ? `<span title="${desc}" class="desc-cell">${desc}</span>`
            : desc;

        html += `
          <tr>
            <td class="desc-cell">
              ${shortDesc}
            </td>
            <td class="num-cell">
              $${Number(p.amount || 0).toFixed(2)}
            </td>
          </tr>
        `;
      });

      // Total row at the end
      html += `
        <tr class="total-row">
          <td class="total-label">Total</td>
          <td class="total-num">
            $${Number(total || 0).toFixed(2)}
          </td>
        </tr>
      `;
    } else {
      html += `<tr><td colspan="2" style="padding:4px;">No premium augments found.</td></tr>`;
    }

    html += `</table>`;
    content.innerHTML = html;

    positionRateTooltip(event, tooltip);
    tooltip.classList.add('show');
    tooltip.style.opacity = '1';

    console.log('Premium tooltip positioned and opacity set:', {
      position: { left: tooltip.style.left, top: tooltip.style.top },
      opacity: tooltip.style.opacity,
      zIndex: window.getComputedStyle(tooltip).zIndex
    });
  }

  function hideRateTooltip() {
    const tooltip = document.getElementById('rate-info-tooltip');
    if (!tooltip) return;

    window.tooltipHideTimer = setTimeout(() => {
      tooltip.classList.remove('show');
      tooltip.style.opacity = '0';
    }, 100);
  }


  function createRateInfoHover(container, rateData) {
    if (!container || !rateData) return;

    // Info icon
    const infoIcon = createInfoIcon();
    container.appendChild(infoIcon);

    // Overlay
    const overlay = document.createElement('div');
    overlay.className = 'rate-modal-overlay';

    // Modal
    const modal = document.createElement('div');
    modal.className = 'rate-modal';

    const header = document.createElement('div');
    header.className = 'rate-modal-header';
    header.textContent = 'All-in Rate Breakdown';

    const body = document.createElement('div');
    body.className = 'rate-modal-body';

    const list = document.createElement('ol');
    body.appendChild(list);

    modal.appendChild(header);
    modal.appendChild(body);
    overlay.appendChild(modal);

    document.body.appendChild(overlay);

    populateReasonList(list, rateData);

    let hideTimer = null;
    const showModal = () => {
      clearTimeout(hideTimer);
      overlay.style.display = 'block';
    };
    const scheduleHideModal = () => {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (!modal.matches(':hover') && !infoIcon.matches(':hover')) {
          overlay.style.display = 'none';
        }
      }, 500);
    };

    infoIcon.addEventListener('mouseenter', function () {
      showModal();
    });
    infoIcon.addEventListener('mouseleave', function () {
      scheduleHideModal();
    });

    modal.addEventListener('mouseenter', function () {
      showModal();
    });
    modal.addEventListener('mouseleave', function () {
      scheduleHideModal();
    });

    modal.addEventListener('contextmenu', function (event) {
      event.stopPropagation();
    }, true);
  }


  function populateReasonList(listEl, rateData) {
    listEl.innerHTML = '';

    const paData = {
      premiums: rateData.premiums || [],
      totalPA: rateData.paTotal || 0
    };

    // ---- Premium section (matches your logic)
    if (paData.premiums.length > 0) {
      const headerLi = document.createElement('li');
      headerLi.className = 'num';
      headerLi.textContent = 'Premium Augments Applied:';
      listEl.appendChild(headerLi);
      const premium_list = document.createElement("ul")
      paData.premiums.forEach(p => {
        const li = document.createElement('li');
        li.className = 'num';
        li.textContent = `${p.code}: ${p.description} (${p.amount})`;
        premium_list.appendChild(li);
      });

      if (paData.totalPA > 0) {
        const totalLi = document.createElement('li');
        totalLi.className = 'num';
        totalLi.innerHTML = `<strong>Total PA: $${paData.totalPA.toFixed(2)}</strong>`;
        premium_list.appendChild(totalLi);
      }
      listEl.appendChild(premium_list);
    }

    // ---- Parse reason_str
    if (!rateData.reason_str) return;

    const reasons = rateData.reason_str
      .split(';')
      .map(r => r.trim())
      .filter(r =>
        r &&
        !r.includes('Setting the BidSub mechanism') &&
        !r.includes('Bid Submitted (-1)')
      );

    reasons.forEach(r => {
      const li = document.createElement('li');
      li.className = 'num';
      li.textContent = r;
      listEl.appendChild(li);
    });
  }





  // --- end helpers ---
  function showRateGraphModal(rateData) {
    if (!isTopFrame || !rateData) return;

    // Define graphData early to ensure it's in scope for the whole function
    const graphData = rateData.dat_contribution?.show_in_graph || {};

    // Create modal overlay
    const modalOverlay = document.createElement('div');
    modalOverlay.id = 'avrl-rate-graph-modal';
    let modalClosed = false;


    // Create modal content
    const modalContent = document.createElement('div');
    modalContent.className = 'rate-graph-modal-content';

    // Create close button
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = '×';
    closeBtn.className = 'rate-graph-close-btn';
    const closeRateGraphModal = function () {
      if (modalClosed) return;
      modalClosed = true;
      if (modalOverlay.parentNode) {
        modalOverlay.parentNode.removeChild(modalOverlay);
      }
      document.removeEventListener('keydown', escHandler);
      removeGuestTooltip();
      const rateTooltip = document.getElementById('rate-info-tooltip');
      if (rateTooltip) rateTooltip.remove();
    };
    closeBtn.onclick = closeRateGraphModal;

    // Create header
    const header = document.createElement('div');
    header.className = 'rate-graph-header';
    const title = document.createElement('h3');
    title.textContent = 'Rate Breakdown';
    title.className = 'rate-graph-title';
    header.appendChild(title);

    // Create graph container - same style as iframe but bigger
    const graphContainer = document.createElement('div');
    graphContainer.id = 'guest-rate-graph';
    graphContainer.className = 'rate-graph-container';

    // Original Header (Restored)
    const graphTitle = document.createElement('div');
    graphTitle.textContent = 'AVRL Glass Composition: Base Rate + Premium Augments';
    graphTitle.className = 'rate-graph-main-title';
    graphContainer.appendChild(graphTitle);

    // Top Info Block (AVRL-Glass Rate + Bid Type)
    const originalRateMode = normalizeRateMode(rateData.bid_type);
    const graphSourceRateData = getInitialLinehaulAdjustedRateData(rateData, originalRateMode);
    let selectedRateMode = originalRateMode;
    let selectedWincacheWeekBuckets = null;
    var header_temp = document.createElement('div');
    header_temp.id = 'avrl-rate-header_main';
    const headerLeft = document.createElement('div');
    headerLeft.className = 'avrl-rate-header-left';
    const topInfo = document.createElement('div');
    topInfo.id = 'avrl-rate-header';
    topInfo.className = 'rate-graph-top-info';

    const rateLabelSmall = document.createElement('div');
    rateLabelSmall.className = 'rate-graph-label-small';
    rateLabelSmall.textContent = 'AVRL-Glass Rate:';

    const glassRateValueEl = document.createElement('div');
    glassRateValueEl.id = 'glass-rate-value';
    glassRateValueEl.title = 'Click to copy';

    const bidTypeDisplayEl = document.createElement('div');
    bidTypeDisplayEl.className = 'rate-graph-bid-type';

    topInfo.appendChild(rateLabelSmall);
    topInfo.appendChild(glassRateValueEl);
    topInfo.appendChild(bidTypeDisplayEl);
    createRateInfoHover(topInfo, rateData);
    headerLeft.appendChild(topInfo);

    const rateModeToggle = document.createElement('div');
    rateModeToggle.className = 'avrl-rate-mode-toggle';
    rateModeToggle.innerHTML = `
      <button type="button" class="avrl-rate-mode-btn" data-mode="all-in">All-In</button>
      <button type="button" class="avrl-rate-mode-btn" data-mode="line-haul">LineHaul</button>
    `;
    headerLeft.appendChild(rateModeToggle);

    const laneLabel = buildLaneLabel(rateData.lane_label);
    if (laneLabel) {
      headerLeft.appendChild(laneLabel);
    }
    const contributionLabel = buildContributionDataLabel(graphSourceRateData, selectedWincacheWeekBuckets, (nextWeekBuckets) => {
      selectedWincacheWeekBuckets = getSelectedWincacheWeekTags(nextWeekBuckets);
      renderHeaderAndGraphForMode();
    });
    contributionLabel.classList.add('avrl-wincache-label-header');
    header_temp.appendChild(headerLeft);

    var fuel_base_container = document.createElement('div');
    fuel_base_container.id = 'base-fuel-stack';

    // Helper function for US currency formatting
    const formatUSD = (value) => {
      const num = parseFloat(value);
      if (isNaN(num)) return value;
      return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    fuel_base_container.className = 'stack-container';

    const createStackItem = (label, value, color) => {
      const item = document.createElement('div');
      item.className = 'stack-item';
      const l = document.createElement('span');
      l.className = 'stack-item-label';
      l.textContent = label;
      const v = document.createElement('strong');
      v.className = 'stack-item-value';
      v.style.color = color || '#111';
      v.textContent = value;
      item.appendChild(l);
      item.appendChild(v);
      return item;
    };

    // BidSub/BaseRate Ratio
    // Color Reference:
    // - Loss (<0%):           #e53935 (Red)
    // - Low (0.1-4.9%):       #F9A825 (Muted Amber)
    // - Acceptable (5-9.9%):  #61e529 (Light Green)
    // - In Line (10-14.9%):   #24ae24 (Green)
    // - High (15-25%):        #137413 (Dark Green)
    // - Very High (>25%):     #1B5E20 (Dark Forest Green)
    const RATIO_THRESHOLDS = {
      loss: { min: -Infinity, max: 0, class: 'ratio-loss', color: '#e53935' },  // <0%: Red (Loss)
      low: { min: 0, max: 5, class: 'ratio-low', color: '#F9A825' },  // 0-5%: Muted Amber (Low)
      acceptable: { min: 5, max: 10, class: 'ratio-acceptable', color: '#61e529' },  // 5-10%: Light Green (Acceptable)
      inline: { min: 10, max: 15, class: 'ratio-inline', color: '#24ae24' },  // 10-15%: Green (In line with AVG)
      high: { min: 15, max: 25, class: 'ratio-high', color: '#137413' },  // 15-25%: Dark Green (High)
      veryhigh: { min: 25, max: Infinity, class: 'ratio-veryhigh', color: '#1B5E20' }   // >25%: Dark Forest Green (Very High)
    };

    function getRatioColorAndText(bidSubmitted, baseRate, paTotal) {
      if (!bidSubmitted || !baseRate || baseRate === 0) {
        return { text: '--', color: '#666', class: '' };
      }

      const percentDiff = ((paTotal) / (baseRate + paTotal)) * 100;
      const percentDiffFormatted = percentDiff.toFixed(1);
      const displayText = percentDiff >= 0 ? `+${percentDiffFormatted}%` : `${percentDiffFormatted}%`;

      // Use actual value (not absolute) to detect loss
      let color = '#ff9800'; // default
      let cssClass = '';
      for (const [key, threshold] of Object.entries(RATIO_THRESHOLDS)) {
        if (percentDiff >= threshold.min && percentDiff < threshold.max) {
          color = threshold.color;
          cssClass = threshold.class;
          break;
        }
      }

      return { text: displayText, color: color, class: cssClass };
    }

    header_temp.appendChild(fuel_base_container);

    graphContainer.appendChild(header_temp);
    graphContainer.appendChild(contributionLabel);

    glassRateValueEl.addEventListener('click', () => {
      const text = (glassRateValueEl.textContent || '').trim();
      const copyValue = text.replace(/[$,\s]/g, '');
      navigator.clipboard.writeText(copyValue).then(() => {
        if (typeof showToast === 'function') {
          showToast(`Rate copied: ${copyValue}`);
        } else {
          const t = document.createElement('div');
          t.textContent = `Rate copied: ${copyValue}`;
          t.className = 'avrl-toast';
          document.body.appendChild(t);
          setTimeout(() => t.remove(), 2000);
        }
      });
    });

    // Create range bar container and delegate rendering to createRangeBar
    const rangeBarContainer = document.createElement('div');
    rangeBarContainer.className = 'range-bar-container';
    graphContainer.appendChild(rangeBarContainer);
    const rateModeMoveConfig = getRateModeMoveConfig(graphSourceRateData);
    let stableGraphAxisScale = null;

    const getDisplayRateData = () => ({
      ...getModeAdjustedRateData(graphSourceRateData, originalRateMode, selectedRateMode, rateModeMoveConfig),
      graphAxisScale: stableGraphAxisScale,
      wincacheWeekFilter: Array.isArray(selectedWincacheWeekBuckets)
        ? selectedWincacheWeekBuckets.slice()
        : getDefaultWincacheWeekTags(graphSourceRateData)
    });

    const renderHeaderAndGraphForMode = () => {
      if (!stableGraphAxisScale) {
        stableGraphAxisScale = getStableMainGraphAxisScale(
          graphSourceRateData,
          originalRateMode,
          rateModeMoveConfig,
          rangeBarContainer,
          modalContent
        );
      }
      const displayRateData = getDisplayRateData();
      glassRateValueEl.textContent = formatUSD(displayRateData.avrlRate);
      bidTypeDisplayEl.textContent = `[${formatRateModeLabel(selectedRateMode)}]`;

      Array.from(rateModeToggle.querySelectorAll('.avrl-rate-mode-btn')).forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.mode === selectedRateMode);
      });

      fuel_base_container.innerHTML = '';
      fuel_base_container.appendChild(createStackItem('BASE:', formatUSD(displayRateData.baseRate)));
      fuel_base_container.appendChild(createStackItem('FUEL:', formatUSD(rateData.fuel_rate)));
      const ratioInfo = getRatioColorAndText(displayRateData.avrlRate, displayRateData.baseRate, rateData.paTotal);
      fuel_base_container.appendChild(createStackItem('MARGIN %:', ratioInfo.text, ratioInfo.color));

      rangeBarContainer.innerHTML = '';
      createRangeBar(rangeBarContainer, displayRateData, modalContent);

      rangeBarContainer.onmousemove = null;
      rangeBarContainer.onmouseleave = null;
    };

    rateModeToggle.addEventListener('click', (event) => {
      const btn = event.target.closest('.avrl-rate-mode-btn');
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      const nextMode = btn.dataset.mode;
      if (!nextMode || nextMode === selectedRateMode) return;
      selectedRateMode = nextMode;
      renderHeaderAndGraphForMode();
    });

    renderHeaderAndGraphForMode();

    // Bottom Info Block (DAT Details)
    // Extract values safely assuming they might be passed in rateData directly or nested
    const fp = rateData.respPkt || rateData;

    // Helper to safe access (handles flat dot-keys and nested objects)
    const getVal = (k) => {
      if (!fp) return rateData[k];
      if (fp[k] !== undefined) return fp[k];
      // Try nested path
      const nested = k.split('.').reduce((obj, key) => (obj && obj[key] !== undefined) ? obj[key] : undefined, fp);
      if (nested !== undefined) return nested;
      return rateData[k];
    };

    // Specific keys from user request
    const originName = getVal('dat.rateview.escalation.origin.name') || rateData.datoriginname || 'N/A';
    const destName = getVal('dat.rateview.escalation.destination.name') || rateData.datdesname || 'N/A';
    const originType = getVal('dat.rateview.escalation.origin.type') || rateData.datorigin || 'N/A';
    const destType = getVal('dat.rateview.escalation.destination.type') || rateData.datdestination || 'N/A';
    const timeframe = getVal('dat.rateview.escalation.timeframe') || rateData.dattimeframe || 'N/A';

    const datInfo = document.createElement('div');
    datInfo.className = 'avrl-dat-info';

    const createDatItem = (label, value) => {
      const item = document.createElement('div');
      item.title = `${label} ${value}`; // Full text on hover
      item.className = 'avrl-dat-item';
      const labelSpan = document.createElement('span');
      labelSpan.textContent = label;
      labelSpan.className = 'avrl-dat-label';
      const valueStrong = document.createElement('strong');
      valueStrong.textContent = value;
      valueStrong.className = 'avrl-dat-value';
      item.appendChild(labelSpan);
      item.appendChild(valueStrong);
      return item;
    };

    datInfo.appendChild(createDatItem('ORIGIN TYPE:', `${originType}`));
    datInfo.appendChild(createDatItem('ORIGIN NAME:', originName));
    datInfo.appendChild(createDatItem('DEST TYPE:', `${destType}`));
    datInfo.appendChild(createDatItem('DEST NAME:', destName));
    datInfo.appendChild(createDatItem('TIMEFRAME:', `${timeframe}`));
    graphContainer.appendChild(datInfo);

    // Extract dynamic contribution data
    const showData_raw = rateData.dat_contribution?.show_data || {};

    // Values for legend and cards (with back compat fallback)
    const contributionLow = graphData.dat_contribution_low?.value ?? (getVal('dat.rateview.yourRate.low_all_in_rate') || rateData.dat_contribution_low);
    const contributionAvg = graphData.dat_contribution_avg?.value ?? (getVal('dat.rateview.yourRate.avg_all_in_rate') || rateData.dat_contribution_avg);
    const contributionHigh = graphData.dat_contribution_high?.value ?? (getVal('dat.rateview.yourRate.high_all_in_rate') || rateData.dat_contribution_high);

    const tempContribAvg = contributionAvg;

    // DAT Contribution Info Card (show_data) - AT THE BOTTOM
    if (rateData.dat_contribution?.show_data || !isMissingContributionValue(tempContribAvg)) {
      const contributionInfo = document.createElement('div');
      contributionInfo.className = 'avrl-contribution-info';

      const createContribItem = (label, value, description) => {
        const item = document.createElement('div');
        item.className = 'avrl-contribution-item';
        if (description) item.setAttribute('title', description);
        const l = document.createElement('span');
        l.textContent = label;
        l.className = 'avrl-contribution-label';
        const v = document.createElement('strong');
        v.textContent = value;
        v.className = 'avrl-contribution-value';
        item.appendChild(l);
        item.appendChild(v);
        return item;
      };

      if (rateData.dat_contribution?.show_data) {
        Object.entries(rateData.dat_contribution.show_data).forEach(([key, data]) => {
          if (isMissingContributionValue(data?.value)) return;
          const normalizedKey = String(key || '').toLowerCase();
          const normalizedLabel = String(data?.label || '').toLowerCase();
          if (
            normalizedKey.includes('count_ratio') ||
            normalizedKey.includes('cost_ratio') ||
            normalizedLabel.includes('count ratio') ||
            normalizedLabel.includes('cost ratio')
          ) {
            return;
          }
          contributionInfo.appendChild(createContribItem(data.label.toUpperCase() + ':', data.value, data.description));
        });
      } else {
        const tempReports = showData_raw.dat_yourrate_reports?.value ?? (getVal('dat.rateview.yourRate.reports') || rateData.dat_yourrate_reports);
        const tempCountRatio = showData_raw.dat_yourrate_contribution_count_ratio?.value ?? (getVal('dat.rateview.yourRate.contribution_count_ratio') || rateData.dat_yourrate_contribution_count_ratio);
        const tempCostRatio = showData_raw.dat_yourrate_contribution_cost_ratio?.value ?? (getVal('dat.rateview.yourRate.contribution_cost_ratio') || rateData.dat_yourrate_contribution_cost_ratio);
        const tempCompanies = showData_raw.dat_yourrate_companies?.value ?? rateData.dat_yourrate_companies;

        if (!isMissingContributionValue(tempReports)) contributionInfo.appendChild(createContribItem('DAT CONTRIBUTION REPORTS:', tempReports));
        if (!isMissingContributionValue(tempCompanies)) contributionInfo.appendChild(createContribItem('DAT CONTRIBUTION COMPANIES:', tempCompanies));
      }

      if (contributionInfo.children.length) {
        if (contributionInfo.children.length <= 2) {
          contributionInfo.classList.add('avrl-contribution-info-centered');
        }
        graphContainer.appendChild(contributionInfo);
      }
    }










    rangeBarContainer.onmousemove = null;
    rangeBarContainer.onmouseleave = null;


    const legend = document.createElement('div');
    legend.className = 'avrl-benchmark-panels';

    const legendItems = [
      { label: 'DAT Low', value: rateData.datLow, color: '#4caf50', desc: 'DAT Lower Limit' },
      { label: 'DAT Rate', value: rateData.datRate, color: '#00bcd4', desc: 'DAT Rate' },
      { label: 'DAT High', value: rateData.datHigh, color: '#ff9800', desc: 'DAT Upper Limit' },
    ];

    // Add each premium augment to legend
    // if (rateData.premiums && rateData.premiums.length > 0) {
    //   rateData.premiums.forEach((premium, idx) => {
    //     legendItems.push({
    //       label: premium.code + ' Premium',
    //       value: premium.amount,
    //       color: premiumColors[idx % premiumColors.length],
    //       desc: premium.description
    //     });
    //   });



    // Add DAT benchmarks
    legendItems.push(
      { label: 'Base Rate', value: rateData.baseRate, color: '#2196f3', desc: 'Base Rate' },
      { label: 'Total Premium Augments', value: rateData.paTotal, color: '#9c27b0', desc: 'Total Premium' }
    );

    // Add Bid Sub if available
    if (rateData.avrlRate != null && isFinite(rateData.avrlRate)) {
      legendItems.push(
        { label: 'Bid Sub', value: rateData.avrlRate, color: '#e91e63', desc: 'Bid Submission' }
      );
    }

    // Add DAT Contribution rate fields to legend (represented on graph)
    if (Object.keys(graphData).length > 0) {
      Object.entries(graphData).forEach(([key, item]) => {
        if (!isMissingContributionValue(item.value)) {
          legendItems.push({
            label: item.label,
            value: item.value,
            color: item.color,
            desc: item.description || ''
          });
        }
      });
    } else if (!isMissingContributionValue(contributionAvg)) {
      // Backwards compatibility
      if (!isMissingContributionValue(contributionLow)) {
          legendItems.push({ label: 'DAT Low [Your Rate]', value: contributionLow, color: '#66bb6a', desc: 'Your Rate Lower Limit' });
      }
      if (!isMissingContributionValue(contributionAvg)) {
          legendItems.push({ label: 'DAT Rate [Your Rate]', value: contributionAvg, color: '#29b6f6', desc: 'Your Rate' });
      }
      if (!isMissingContributionValue(contributionHigh)) {
          legendItems.push({ label: 'DAT High [Your Rate]', value: contributionHigh, color: '#ffa726', desc: 'Your Rate Upper Limit' });
      }
    }



    //     legendItems.forEach(function (item) {
    //       const itemDiv = document.createElement('div');
    //       itemDiv.style.cssText = `
    //         display: flex !important;
    //         align-items: center !important;
    //         gap: 10px !important;
    //         padding: 10px !important;
    //         background: rgba(0, 188, 212, 0.05) !important;
    //         border-radius: 6px !important;
    //       `;

    //       const colorBox = document.createElement('div');
    //       colorBox.style.cssText = `
    //         width: 30px !important;
    //         height: 30px !important;
    //         border-radius: 4px !important;
    //         background: ${item.color} !important;
    //         flex-shrink: 0 !important;
    //       `;

    //       const info = document.createElement('div');
    //  info.innerHTML = `
    //   <strong style="display: block; font-size: 14px; color: #263238; margin-bottom: 2px;">
    //     ${item.label}: $${Number(item.value).toLocaleString('en-US', {
    //         minimumFractionDigits: 2,
    //         maximumFractionDigits: 2
    //     })}
    //   </strong>
    //   <span style="font-size: 12px; color: #666;">${item.desc}</span>
    // `;


    //       itemDiv.appendChild(colorBox);
    //       itemDiv.appendChild(info);
    //       legend.appendChild(itemDiv);
    //     });


    const formatLegendValue = (item) => {
      if (item.isCount || item.isRatio) return item.value;
      return `$${Number(item.value).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`;
    };

    const createBenchmarkRow = (item, shape) => {
      const row = document.createElement('div');
      row.className = 'avrl-benchmark-row';

      const bullet = document.createElement('div');
      bullet.className = 'avrl-benchmark-bullet';
      bullet.style.background = item.color;
      bullet.style.borderRadius = shape === 'circle' ? '50%' : '4px';

      const content = document.createElement('div');
      content.className = 'avrl-benchmark-row-content';
      content.innerHTML = `
        <strong>${formatLegendValue(item)}</strong>
        <span>${item.desc}</span>
      `;

      row.appendChild(bullet);
      row.appendChild(content);
      return row;
    };

    const createBenchmarkPanel = (titleText, items, shape) => {
      const panel = document.createElement('div');
      panel.className = 'avrl-benchmark-panel';
      const title = document.createElement('div');
      title.className = 'avrl-benchmark-panel-title';
      title.textContent = titleText;
      panel.appendChild(title);
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'avrl-benchmark-empty';
        empty.textContent = 'Not returned for this lane';
        panel.appendChild(empty);
        return panel;
      }
      items.forEach((item) => panel.appendChild(createBenchmarkRow(item, shape)));
      return panel;
    };

    const marketItems = [];
    const yourRateItems = [];
    const componentItems = [];
    const extraItems = [];

    legendItems.forEach((item) => {
      const normalizedLabel = (item.label || '').toLowerCase();
      if (normalizedLabel === 'dat high') marketItems[0] = item;
      else if (normalizedLabel === 'dat rate') marketItems[1] = item;
      else if (normalizedLabel === 'dat low') marketItems[2] = item;
      else if (normalizedLabel === 'dat high [your rate]') yourRateItems[0] = item;
      else if (normalizedLabel === 'dat rate [your rate]') yourRateItems[1] = item;
      else if (normalizedLabel === 'dat low [your rate]') yourRateItems[2] = item;
      else if (normalizedLabel === 'bid sub') componentItems[0] = item;
      else if (normalizedLabel === 'total premium augments' || normalizedLabel.includes('total premium')) componentItems[1] = item;
      else if (normalizedLabel === 'base rate') componentItems[2] = item;
      else extraItems.push(item);
    });

    legend.appendChild(createBenchmarkPanel('Market Rate Benchmarks', marketItems.filter(Boolean), 'square'));
    legend.appendChild(createBenchmarkPanel('Your Rate Benchmarks', yourRateItems.filter(Boolean), 'circle'));
    legend.appendChild(createBenchmarkPanel('Rate Components', componentItems.filter(Boolean).concat(extraItems), 'square'));

    // Assemble modal
    modalContent.appendChild(closeBtn);
    modalContent.appendChild(header);
    modalContent.appendChild(graphContainer);
    modalOverlay.appendChild(modalContent);

    // Create tooltip container
    const rateTooltip = document.createElement('div');
    rateTooltip.id = 'rate-info-tooltip';

    const rateTooltipTitle = document.createElement('div');
    rateTooltipTitle.id = 'rate-info-title';

    const rateTooltipContent = document.createElement('div');
    rateTooltipContent.id = 'rate-info-content';

    rateTooltip.appendChild(rateTooltipTitle);
    rateTooltip.appendChild(rateTooltipContent);

    // Add to page
    document.body.appendChild(modalOverlay);

    // Append tooltip as sibling of modal (outside modal's stacking context)
    document.body.appendChild(rateTooltip);

    // Close on ESC key
    const escHandler = function (e) {
      if (e.key === 'Escape') {
        closeRateGraphModal();
      }
    };
    document.addEventListener('keydown', escHandler);

    // Close on overlay click
    modalOverlay.addEventListener('click', function (e) {
      if (e.target === modalOverlay) {
        closeRateGraphModal();
      }
    });

    showToast('Rate graph opened in main page', 2000);
  }
  function showErrorModal(message) {
    // Remove existing modal if present
    const existing = document.getElementById('avrl-error-modal');
    if (existing) existing.remove();

    // Overlay
    const overlay = document.createElement('div');
    overlay.id = 'avrl-error-modal';
    overlay.className = 'avrl-error-modal-overlay';

    // Modal box
    const modal = document.createElement('div');
    modal.className = 'avrl-error-modal';

    // Title
    const title = document.createElement('h3');
    title.textContent = 'Error';
    title.className = 'avrl-error-modal-title';

    // Message
    const msg = document.createElement('p');
    msg.textContent = message;
    msg.className = 'avrl-error-modal-msg';

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close';
    closeBtn.className = 'avrl-error-modal-btn';

    closeBtn.onclick = () => overlay.remove();
    overlay.onclick = (e) => {
      if (e.target === overlay) overlay.remove();
    };

    modal.appendChild(title);
    modal.appendChild(msg);
    modal.appendChild(closeBtn);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }



  const SELECTION_DEBUG = true;

  function logSelection(stage, data = {}) {
    if (!SELECTION_DEBUG) return;
    console.debug("[SELECTION DEBUG]", stage, data);
  }

  function getSelectionFromWindow(win, path = "window") {
    let text = "";

    try {
      // 1️⃣ DOM selection in this window
      const sel = win.getSelection?.();
      logSelection("CHECK_DOM_SELECTION", {
        path,
        collapsed: sel?.isCollapsed
      });

      if (sel && !sel.isCollapsed) {
        text = sel.toString().trim();
        if (text) {
          logSelection("FOUND_DOM_SELECTION", { path, text });
          return text;
        }
      }

      // 2️⃣ INPUT / TEXTAREA in this window
      const doc = win.document;
      const active = doc.activeElement;

      if (
        active &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA") &&
        typeof active.selectionStart === "number"
      ) {
        text = active.value
          .substring(active.selectionStart, active.selectionEnd)
          .trim();

        if (text) {
          logSelection("FOUND_INPUT_SELECTION", {
            path,
            tag: active.tagName,
            text
          });
          return text;
        }
      }

      // 3️⃣ Recurse into same-origin frames / iframes
      const frames = doc.querySelectorAll("iframe, frame");
      logSelection("CHECK_CHILD_FRAMES", {
        path,
        count: frames.length
      });

      for (const frame of frames) {
        try {
          const childWin = frame.contentWindow;
          if (!childWin) continue;

          text = getSelectionFromWindow(
            childWin,
            `${path} → ${frame.tagName}(${frame.src || "inline"})`
          );
          if (text) return text;
        } catch {
          logSelection("FRAME_BLOCKED", {
            path,
            src: frame.src || "(no src)",
            reason: "cross-origin"
          });
        }
      }
    } catch (e) {
      logSelection("WINDOW_ERROR", { path, error: e.message });
    }

    return "";
  }

  function getSelectedTextEverywhere() {
    return getSelectionFromWindow(window);
  }

  function clearSelectionFromWindow(targetWindow = window) {
    try {
      const selection = targetWindow.getSelection ? targetWindow.getSelection() : null;
      if (selection) {
        if (selection.empty) {
          selection.empty();
        } else if (selection.removeAllRanges) {
          selection.removeAllRanges();
        }
      } else if (targetWindow.document?.selection) {
        targetWindow.document.selection.empty();
      }

      const frames = targetWindow.document?.querySelectorAll?.('iframe, frame') || [];
      frames.forEach((frame) => {
        try {
          if (frame.id === 'avrl-glass-iframe') return;
          if (frame.contentWindow) {
            clearSelectionFromWindow(frame.contentWindow);
          }
        } catch {
          // Cross-origin frames are cleared by their own injected content script.
        }
      });
    } catch {
      // Some pages/frames block selection access; ignore and continue.
    }
  }

  function clearCurrentPageSelection() {
    clearSelectionFromWindow(window);

    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      try {
        document.activeElement.setSelectionRange(
          document.activeElement.selectionEnd,
          document.activeElement.selectionEnd
        );
      } catch {
        // Ignore input types that do not support selection ranges.
      }
    }
  }

  function postSelectedTextToGlass(selectedText) {
    const iframe = document.getElementById('avrl-glass-iframe');
    if (iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage({
        source: 'avrl-glass-content-script',
        action: 'selected-text-response',
        text: selectedText || ''
      }, '*');
    }
  }

  let lastSelectionUpdateText = '';
  let lastSelectionUpdateAt = 0;
  let selectionUpdateTimer = null;

  function reportCurrentSelectionToBackground() {
    clearTimeout(selectionUpdateTimer);
    selectionUpdateTimer = setTimeout(() => {
      const selectedText = getSelectedTextEverywhere().toString().trim();
      if (!selectedText) return;

      const now = Date.now();
      if (selectedText === lastSelectionUpdateText && now - lastSelectionUpdateAt < 500) return;
      lastSelectionUpdateText = selectedText;
      lastSelectionUpdateAt = now;
      logSelection("SEND_SELECTION_TO_BACKGROUND", { text: selectedText });
      safeRuntimeSendMessage({
        action: 'avrl.selection.update',
        text: selectedText
      });
    }, 120);
  }

  document.addEventListener('selectionchange', reportCurrentSelectionToBackground, true);
  document.addEventListener('mouseup', reportCurrentSelectionToBackground, true);
  document.addEventListener('keyup', reportCurrentSelectionToBackground, true);



  window.addEventListener('message', function (event) {
    console.log(event.data)
    if (event.data && event.data.source === 'avrl-glass-bridge') {
      if (event.data.action === 'get-selected-text') {
        console.log("get-selected-text")
        safeRuntimeSendMessage({
          action: 'get-selected-text-from-active-tab'
        }, (response) => {
          const selectedText = (response?.text || getSelectedTextEverywhere() || '').toString().trim();
          console.log(selectedText)
          postSelectedTextToGlass(selectedText);
        });
      } else if (event.data.action === 'clear-selection') {
        clearCurrentPageSelection();
        lastSelectionUpdateText = '';
        lastSelectionUpdateAt = 0;
        safeRuntimeSendMessage({ action: 'clear-selection-from-active-tab' });
      } else if (event.data.action === 'keyboard-shortcut') {
        // Handle keyboard shortcuts forwarded from iframe
        const key = event.data.key;
        if (event.data.altKey) {
          if (key === 't') {
            toggleIframe();
          } else if (key === 'g' && isVisible) {
            toggleGlassMode();
          }
        }
      } else if (event.data.action === 'show-toast') {
        // Handle toast notification from iframe
        const message = event.data.message;
        const duration = event.data.duration || 2000;
        showToast(message, duration);
      } else if (event.data.action === 'set-iframe-width') {
        // Handle dynamic iframe width from config
        const width = event.data.width || '30%';
        const container = iframeContainer;
        if (container) {
          // container.style.setProperty('width', width, 'important');
          console.log('[content.js] Set iframe width to:', width);
        }
      } else if (event.data.action === 'walkthrough-state') {
        // Update walkthrough state for global shortcuts
        isWalkthroughActive = event.data.active;
      } else if (event.data.action === 'show-rate-graph') {
        console.log(event.data.rateData)
        showRateGraphModal(event.data.rateData);
        console.log('[content.js] Walkthrough state:', isWalkthroughActive);
      } else if (event.data.action === 'show-error-modal') {
        // Display rate graph modal on guest page
        showErrorModal(event.data.message);
        console.log('[content.js] Walkthrough state:', isWalkthroughActive);
      } else if (event.data.action === 'reload_main_page') {
        window.location.reload();
      } else if (event.data.action === 'open-login-page') {
        // Send message to background script to open login page and store current tab ID
        const loginUrl = event.data.url || 'https://glass.1avrl.com/render_page_to_user';
        safeRuntimeSendMessage({
          action: 'open-login-page',
          url: loginUrl
        }, (response, runtimeError) => {
          if (response && response.success) {
            console.log('[content.js] Login page opened, origin tab stored:', response.originTabId);
          } else if (runtimeError) {
            console.error('[content.js] Failed to open login page:', runtimeError.message || runtimeError);
          } else {
            console.error('[content.js] Failed to open login page');
          }
        });
      }
      else if (event.data.action === 'hide_iframe') {
        toggleIframe();

      } else if (event.data.action === 'enable_paste_capture_flag') {
        console.log("sfdfffffffffffffffffffffff")
        console.log(event.data.message);
        if (event.data.message) {
          enablePasteCapture();
        } else {
          disablePasteCapture();
        }

      }
    }
  });
})();


// ==============================================================================
// TEST BRIDGE - DOM-based communication for testing
// ==============================================================================
// Content scripts and page scripts have SEPARATE window objects (isolated worlds)
// But they SHARE the DOM! So we use DOM events to communicate.

// (function () {
//   console.log('[AVRL-Glass Test Bridge] Initializing...');

//   // Function to create and inject the test bridge
//   function createTestBridge() {
//     // Check if bridge already exists
//     if (document.getElementById('__avrl-glass-test-bridge__')) {
//       console.log('[AVRL-Glass Test Bridge] Bridge already exists');
//       return;
//     }
//     console.log(document.body)
//     console.log('[AVRL-Glass Test Bridge] Creating bridge element...');

//     // Create a hidden element to use as event bridge
//     const testBridge = document.createElement('div');
//     testBridge.id = '__avrl-glass-test-bridge__';

//     // Append to body
//     document.body.appendChild(testBridge);

//     console.log('[AVRL-Glass Test Bridge] Bridge element created and appended to body');

//     // Listen for test commands via custom events
//     testBridge.addEventListener('avrl-test-command', (event) => {
//       const { action, data } = event.detail || {};
//       console.log('[AVRL-Glass Test Bridge] Received command:', action, data);

//       let result = { success: false, error: 'Unknown action' };

//       try {
//         switch (action) {
//           case 'trigger-popup':
//             // Execute the EXACT same logic as Alt+T or clicking popup
//             if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
//               chrome.storage.local.get(['glass_active_account'], function (result) {
//                 console.log('[Test Bridge] Storage result:', result);

//                 if (result && result.glass_active_account) {
//                   // Account configured - toggle iframe
//                   console.log('[Test Bridge] Account found, toggling iframe');

//                   if (document.querySelectorAll("#avrl-glass-iframe").length > 1) {
//                     document.querySelectorAll("#avrl-glass-iframe")[0].remove();
//                   }

//                   const iframe = document.getElementById('avrl-glass-iframe');
//                   if (iframe) {
//                     iframe.contentWindow.postMessage({
//                       source: 'avrl-glass-content-script',
//                       action: 'check-config-loaded'
//                     }, '*');
//                   }

//                   // Call toggleIframe function
//                   if (typeof toggleIframe === 'function') {
//                     toggleIframe();
//                   } else {
//                     console.warn('[Test Bridge] toggleIframe function not found');
//                   }

//                 } else {
//                   // No account - open login page
//                   console.log('[Test Bridge] No account found, opening login page');

//                   if (typeof showToast === 'function') {
//                     showToast('Config not found Please select an account', 3000);
//                   }

//                   // Use background script to open login page and store current tab ID
//                   safeRuntimeSendMessage({
//                     action: 'open-login-page',
//                     url: 'https://glass.1avrl.com/render_page_to_user'
//                   }, (response) => {
//                     if (response && response.success) {
//                       console.log('[Test Bridge] Login page opened, origin tab stored:', response.originTabId);
//                     }
//                   });
//                 }
//               });

//               result = { success: true, action: 'trigger-popup', triggered: true };
//             } else {
//               result = { success: false, error: 'Chrome storage not available' };
//             }
//             break;

//           case 'get-iframe-info':
//             const iframe = document.getElementById('avrl-glass-iframe');
//             if (iframe) {
//               result = {
//                 success: true,
//                 action: 'get-iframe-info',
//                 iframe: {
//                   id: iframe.id,
//                   src: iframe.src,
//                   visible: iframe.offsetParent !== null,
//                   width: iframe.offsetWidth,
//                   height: iframe.offsetHeight
//                 }
//               };
//             } else {
//               result = { success: false, action: 'get-iframe-info', error: 'Iframe not found' };
//             }
//             break;

//           case 'is-iframe-visible':
//             const iframeCheck = document.getElementById('avrl-glass-iframe');
//             result = {
//               success: true,
//               action: 'is-iframe-visible',
//               visible: iframeCheck && iframeCheck.offsetParent !== null
//             };
//             break;

//           case 'ping':
//             result = {
//               success: true,
//               action: 'ping',
//               message: 'pong',
//               timestamp: Date.now()
//             };
//             break;

//           case 'clear-account':
//             // Clear stored account to test "no account" scenario
//             chrome.storage.local.remove(['glass_active_account'], () => {
//               console.log('[Test Bridge] Account cleared');
//             });
//             result = {
//               success: true,
//               action: 'clear-account',
//               cleared: true
//             };
//             break;

//           default:
//             result = { success: false, error: `Unknown action: ${action}` };
//         }
//       } catch (error) {
//         result = { success: false, error: error.message };
//       }

//       // Store result in a data attribute for the page to read
//       testBridge.setAttribute('data-test-result', JSON.stringify(result));

//       // Dispatch response event
//       const responseEvent = new CustomEvent('avrl-test-response', {
//         detail: result
//       });
//       testBridge.dispatchEvent(responseEvent);

//       console.log('[AVRL-Glass Test Bridge] Response sent:', result);
//     });

//     // Mark bridge as ready
//     testBridge.setAttribute('data-ready', 'true');

//     console.log('[AVRL-Glass Test Bridge] Ready! Extension can now be controlled via DOM events.');
//     console.log('[AVRL-Glass Test Bridge] Available actions: trigger-popup, get-iframe-info, is-iframe-visible, ping, clear-account');
//   }

//   // Wait for DOM to be ready before creating bridge
//   if (document.body) {
//     // DOM already ready
//     createTestBridge();
//   } else if (document.readyState === 'loading') {
//     // DOM not ready yet, wait for DOMContentLoaded
//     console.log('[AVRL-Glass Test Bridge] Waiting for DOMContentLoaded...');
//     document.addEventListener('DOMContentLoaded', createTestBridge);
//   } else {
//     // DOM is interactive or complete
//     createTestBridge();
//   }

// })();
