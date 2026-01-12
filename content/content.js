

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


// Watch for account selection on render_page_to_user page
if (window.location.href.includes("glass.1avrl.com/render_page_to_user")) {

  let hasReturnedToOrigin = false; // Prevent multiple returns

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

      chrome.runtime.sendMessage({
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
                if (alreadySelected.textContent?.trim()) {
          chrome.storage.local.set({"glass_active_account": alreadySelected.textContent?.trim()});
          if (document.querySelector("H1") && document.querySelector("H1").textContent.replace("AVRL-Glass for","").trim()) {
            chrome.storage.local.set({"glass_active_user":document.querySelector("H1").textContent.replace("AVRL-Glass for","").trim()
            })
          }
        }
        setTimeout(returnToOriginTab, 500);
        return;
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
                       if (target.textContent?.trim()) {
                chrome.storage.local.set({"glass_active_account": target.textContent?.trim()});
                if (document.querySelector("H1") && document.querySelector("H1").textContent.replace("AVRL-Glass for","").trim()) {
                  chrome.storage.local.set({"glass_active_user":document.querySelector("H1").textContent.replace("AVRL-Glass for","").trim()
          })
                }
              }
              setTimeout(returnToOriginTab, 500);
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
    toast.style.cssText = `
      all: initial !important;
      position: fixed !important;
      bottom: 20px !important;
      left: 50% !important;
      transform: translateX(-50%) !important;
      background: rgba(38, 50, 56, 0.95) !important;
      color: white !important;
      padding: 12px 24px !important;
      border-radius: 6px !important;
      font-size: 14px !important;
      font-weight: 500 !important;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3) !important;
      z-index: 2147483646 !important;
      font-family: 'Montserrat', Arial, sans-serif !important;
      animation: avrlToastSlideUp 0.3s ease-out !important;
      margin: 0 !important;
      border: none !important;
      outline: none !important;
      text-align: center !important;
      line-height: 1.4 !important;
      letter-spacing: normal !important;
      word-spacing: normal !important;
      direction: ltr !important;
      display: block !important;
      width: auto !important;
      height: auto !important;
      max-width: 500px !important;
      pointer-events: auto !important;
    `;
    toast.textContent = message;

    // Add animation keyframes if not already added
    if (!document.getElementById('avrl-toast-styles')) {
      const style = document.createElement('style');
      style.id = 'avrl-toast-styles';
      style.textContent = `
        @keyframes avrlToastSlideUp {
          from {
            opacity: 0;
            transform: translate(-50%, 20px);
          }
          to {
            opacity: 1;
            transform: translate(-50%, 0);
          }
        }
      `;
      document.head.appendChild(style);
    }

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
    console.log('[content.js] createIframeContainer called. isTopFrame:', isTopFrame);
    if (!isTopFrame) {
      console.warn('[content.js] Skipping iframe creation - not in top frame');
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



      if (document.querySelectorAll("#avrl-glass-iframe").length > 1) {
        document.querySelectorAll("#avrl-glass-iframe")[0].remove();
      }


      chrome.storage.local.get(['glass_active_account'], function (result) {
        console.log(result);
        if (result && result.glass_active_account) {

          document.getElementById('avrl-glass-iframe').contentWindow.postMessage({
            source: 'avrl-glass-content-script',
            action: 'check-config-loaded'
          }, '*');

          var visible = toggleIframe();
          sendResponse({ visible: visible });

        } else {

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


    } else if (request.action === 'getState') {
      sendResponse({ visible: isVisible });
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
    if (guestTooltip) return guestTooltip;
    guestTooltip = document.createElement('div');
    guestTooltip.id = 'avrl-guest-tooltip';
    guestTooltip.style.cssText = `
      position: fixed !important;
      background: linear-gradient(135deg, #263238 0%, #37474f 100%) !important;
      color: white !important;
      padding: 10px 14px !important;
      border-radius: 8px !important;
      font-size: 11px !important;
      pointer-events: none !important;
      z-index: 2147483647 !important;
      white-space: nowrap !important;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4), 0 2px 6px rgba(0, 0, 0, 0.2) !important;
      opacity: 0 !important;
      transition: opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
      border: 1px solid rgba(255, 255, 255, 0.1) !important;
    `;
    document.body.appendChild(guestTooltip);
    return guestTooltip;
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


  function createRangeBar(container, rateData, modalContent) {

    console.log(rateData);
    if (!container || !rateData) return;
    container.innerHTML = '';

    // ---- Data
    const datLow = +rateData.datLow || 0;
    const datHigh = +rateData.datHigh || 0;
    const datRate = +rateData.datRate || 0;
    const baseRate = +rateData.baseRate || 0;
    const avrlRate = +rateData.avrlRate || 0;
    const bidSub = rateData.avrlRate != null ? +rateData.avrlRate : null;
    const paTotal = rateData.paTotal != null
      ? +rateData.paTotal
      : (rateData.premiums || []).reduce((s, p) => s + (+p.amount || 0), 0);

    // ---- Smart range (pad so all markers fit)
    const vals = [datLow, datRate, datHigh, baseRate, avrlRate];
    if (bidSub != null) vals.push(bidSub);
    const vmin = Math.min(...vals);
    const vmax = Math.max(...vals);
    const spread = Math.max(100, vmax - vmin);
    const padding = Math.ceil(spread * 0.4 / 25) * 25;   // 40% pad to avoid crowding
    const minValue = Math.floor((vmin - padding) / 25) * 25;
    const maxValue = Math.ceil((vmax + padding) / 25) * 25;
    const range = Math.max(1, maxValue - minValue);

    // ---- Vertical layout constants (keep everything aligned)
    const AXIS_H = 2;     // axis line thickness
    const AXIS_Y = 22;    // baseline (distance from container bottom)
    const TICK_MAX = 8;     // tallest tick height
    const LABEL_Y = 0;     // label baseline
    const BAR_GAP = 14;    // distance axis -> bottom of stacked bar
    const BAR_H = 12;    // stacked bar height
    const BAR_Y = AXIS_Y + BAR_GAP;        // bottom of stacked bar
    const DAT_LINE_H = BAR_GAP + BAR_H + 6;     // rise from axis through bar
    const DAT_PILL_Y = BAR_Y + BAR_H + 6;       // pill baseline above bar
    const BIDSUB_H = DAT_LINE_H + 15;         // taller than DAT to stand out
    const BIDSUB_PILL_Y = AXIS_Y + BIDSUB_H + 3;

    // ---- Axis (no arrows)
    const axis = document.createElement('div');
    axis.style.cssText = `
    position:absolute; left:0; right:0; bottom:${AXIS_Y}px;
    height:${AXIS_H}px; background:#ccc; border:none; box-shadow:none;
  `;
    container.appendChild(axis);

    // ---- Ticks every 25; labels every 100
    const labelsHost = document.createElement('div');
    //   labelsHost.style.cssText = `
    //   position:absolute; left:0; right:0; bottom:${LABEL_Y}px; height:20px;
    //   font-size:11px; color:#555; font-weight:500;
    // `;

    labelsHost.style.cssText = `
  position:absolute;
  left:0; right:0;
  bottom:${LABEL_Y}px;
  height:60px;                 /* ⬅️ more space */
  overflow:visible;            /* ⬅️ allow rotation */
  font-size:11px;
  color:#555;
  font-weight:500;
`;

    for (let v = Math.floor(minValue / 25) * 25; v <= Math.ceil(maxValue / 25) * 25; v += 25) {
      const pct = ((v - minValue) / range) * 100;
      const tickH = (v % 200 === 0) ? TICK_MAX : (v % 100 === 0 ? 5 : 3);
      const tick = document.createElement('div');
      tick.style.cssText = `
      position:absolute; left:${pct}%; bottom:${AXIS_Y}px;
      width:1px; height:${tickH}px; background:#777; transform:translateX(-50%);
      z-index:2;
    `;
      container.appendChild(tick);

      if (v % 200 === 0) {
        const lbl = document.createElement('div');
        lbl.textContent = `$${Number(v).toLocaleString('en-US')}`;

        lbl.style.cssText = `
  position:absolute;
  left:${pct}%;
  bottom:${LABEL_Y}px;
  white-space:nowrap;
  font-size:13px;              /* ⬅️ bigger */
  font-weight:600;
  font-family:'Consolas','Menlo','Courier New',monospace;
  transform: translateX(-12%) rotate(30deg);
`;


        labelsHost.appendChild(lbl);
      }
    }
    container.appendChild(labelsHost);

    // ---- Stacked bar (flat ends)
    const bar = document.createElement('div');
    bar.style.cssText = `
    position:absolute; left:0; right:0; bottom:${BAR_Y}px; height:${BAR_H}px;
    background:#eee; border-radius:0; overflow:hidden; z-index:2;
  `;
    // Base (blue) from min to base
    const baseW = Math.max(0, ((baseRate - minValue) / range) * 100);
    const baseSeg = document.createElement('div');
    baseSeg.style.cssText = `
    position:absolute; left:0; width:${baseW}%; bottom:0; top:0;
    background:#2196f3; border-radius:0; cursor:pointer; pointer-events:auto;
  `;
    bar.appendChild(baseSeg);

    // Add hover tooltip for base segment
    baseSeg.addEventListener('mouseenter', (e) => {
      console.log('Base segment hovered', rateData.base_rate_transformation);
      showRateTooltip(e, 'Base Rate Transformations', rateData.base_rate_transformation);
    });
    baseSeg.addEventListener('mouseleave', hideRateTooltip);

    // Premium (purple) from base to avrl
    if (avrlRate > baseRate) {
      const premLeft = ((baseRate - minValue) / range) * 100;
      const premW = ((avrlRate - baseRate) / range) * 100;
      const premSeg = document.createElement('div');
      premSeg.style.cssText = `
      position:absolute; left:${premLeft}%; width:${premW}%; bottom:0; top:0;
      background:#9c27b0; border-radius:0; cursor:pointer; pointer-events:auto;
    `;
      bar.appendChild(premSeg);

      // Add hover tooltip for premium segment
      premSeg.addEventListener('mouseenter', (e) => {
        console.log('Premium segment hovered', rateData.premiums);
        showPremiumTooltip(e, rateData.premiums, paTotal);
      });
      premSeg.addEventListener('mouseleave', hideRateTooltip);
    }
    container.appendChild(bar);

    // ---- DAT markers (rise from axis baseline)
    const dats = [
      { v: datLow, label: 'L', color: '#4caf50', title: 'DAT Low' },
      { v: datRate, label: 'A', color: '#03a9f4', title: 'DAT Average' },
      { v: datHigh, label: 'H', color: '#ff9800', title: 'DAT High' },
    ];
    dats.forEach(m => {
      const pct = ((m.v - minValue) / range) * 100;
      const line = document.createElement('div');
      line.style.cssText = `
      position:absolute; left:${pct}%; bottom:${AXIS_Y}px;
      width:2px; height:${DAT_LINE_H}px; background:${m.color};
      transform:translateX(-50%); z-index:3; cursor:pointer;
    `;
      const pill = document.createElement('div');
      pill.textContent = m.label;

      // Set title attribute for native tooltip
      const tooltipText = `${m.title}: $${Number(m.v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      pill.setAttribute('title', tooltipText);
      line.setAttribute('title', tooltipText);

      pill.style.cssText = `
      position:absolute; left:${pct}%; bottom:${DAT_PILL_Y}px;
      transform:translateX(-50%);
      background:#fff; color:${m.color}; border:1px solid ${m.color};
      border-radius:4px; padding:1px 5px; font-size:10px; font-weight:600; z-index:3;
      cursor:pointer; transition:all 0.2s ease;
    `;

      // Add scale effect on hover
      pill.addEventListener('mouseenter', () => {
        pill.style.transform = 'translateX(-50%) scale(1.1)';
      });
      pill.addEventListener('mouseleave', () => {
        pill.style.transform = 'translateX(-50%)';
      });

      container.appendChild(line);
      container.appendChild(pill);
    });

    // ---- Bid/Sub marker (also from axis baseline, taller)
    if (bidSub != null && isFinite(bidSub)) {
      const pct = ((bidSub - minValue) / range) * 100;
      const bLine = document.createElement('div');
      bLine.style.cssText = `
      position:absolute; left:${pct}%; bottom:${AXIS_Y}px;
      width:2px; height:${BIDSUB_H}px; background:#e91e63;
      transform:translateX(-50%); z-index:4; cursor:pointer;
    `;
      const bPill = document.createElement('div');
      bPill.textContent = 'Bid Sub';

      // Set title attribute for native tooltip
      const bidTooltip = `Bid Submission: $${Number(bidSub).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      bPill.setAttribute('title', bidTooltip);
      bLine.setAttribute('title', bidTooltip);

      bPill.style.cssText = `
      position:absolute; left:${pct}%; bottom:${BIDSUB_PILL_Y}px;
      transform:translateX(-50%);
      background:#fff; color:#e91e63; border:1px solid #e91e63;
      border-radius:4px; padding:1px 5px; font-size:10px; font-weight:600; z-index:4;
      cursor:pointer; transition:all 0.2s ease;
    `;

      // Add scale effect on hover
      bPill.addEventListener('mouseenter', () => {
        bPill.style.transform = 'translateX(-50%) scale(1.1)';
      });
      bPill.addEventListener('mouseleave', () => {
        bPill.style.transform = 'translateX(-50%)';
      });

      container.appendChild(bLine);
      container.appendChild(bPill);
    }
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
    tip.style.opacity = '1';
    tip.style.whiteSpace = 'normal';
    tip.style.width = '220px';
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
      <table style="width:100%;font-size:11px;border-collapse:collapse;line-height:1.45;">
        <colgroup>
          <col style="width:60%;">
          <col style="width:20%;">
          <col style="width:20%;">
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
            <tr style="border-top:2px solid #000;font-weight:600;">
              <td style="padding:4px 6px;">${t.label}</td>
              <td></td>
              <td style="text-align:right;padding:4px 6px;${mono};font-weight:700;">
                ${fmt(t.value)}
              </td>
            </tr>`;
          return;
        }

        // --- NAIVE BASE RATE ROW ---
        if (isNaive) {
          html += `
            <tr>
              <td style="padding:4px 6px;">${t.label}</td>
              <td style="text-align:right;padding:4px 6px;${mono};">${fmt(t.value)}</td>
              <td></td>
            </tr>`;
          return;
        }

        // --- NORMAL TRANSFORMATION ROWS ---
        html += `
          <tr>
            <td style="
              padding:4px 6px;
              color:#333;
              white-space:nowrap;
              overflow:hidden;
              text-overflow:ellipsis;
              max-width:160px;
            ">
              <span title="${t.label}">${t.label}</span>
            </td>
            <td></td>
            <td style="text-align:right;padding:4px 6px;${mono};color:${deltaColor};">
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
    tooltip.style.opacity = '1';  // Set opacity directly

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

    let html = `<table style="width:auto;font-size:11px;border-collapse:collapse;table-layout:auto;">`;

    if (premiums?.length) {
      premiums.forEach((p, idx) => {
        const desc = `${p.code}: ${p.description || ''}`.trim();

        // truncate long descriptions but show full on hover
        const shortDesc =
          desc.length > 35
            ? `<span title="${desc}" style="display:inline-block;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${desc}</span>`
            : desc;

        html += `
          <tr style="border-top:${idx === 0 ? 'none' : '1px solid #eee'};">
            <td style="
              padding:4px 6px;
              white-space:nowrap;
              overflow:hidden;
              text-overflow:ellipsis;
              max-width:180px;
              color:#333;
            ">
              ${shortDesc}
            </td>
            <td class="rate-num" style="
              text-align:right;
              padding:4px 6px;
              font-family:'Consolas','Menlo','Courier New',monospace;
              letter-spacing:0.3px;
              color:#111;
            ">
              $${p.amount.toFixed(2)}
            </td>
          </tr>
        `;
      });

      // Total row at the end
      html += `
        <tr style="border-top:1px solid #ccc;">
          <td style="padding:6px 6px;font-weight:600;color:#000;">Total</td>
          <td class="rate-num" style="
            text-align:right;
            padding:6px 6px;
            font-weight:600;
            font-family:'Consolas','Menlo','Courier New',monospace;
            color:#000;
          ">
            $${total.toFixed(2)}
          </td>
        </tr>
      `;
    } else {
      html += `<tr><td colspan="2" style="padding:4px;">No premium augments found.</td></tr>`;
    }

    html += `</table>`;
    content.innerHTML = html;

    positionRateTooltip(event, tooltip);
    tooltip.style.opacity = '1';  // Set opacity directly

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
      tooltip.style.opacity = '0';  // Set opacity directly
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

    infoIcon.addEventListener('mouseenter', function () {
      overlay.style.display = 'block';
    });
    infoIcon.addEventListener('mouseleave', function () {
      setTimeout(function () {
        if (!modal.matches(':hover') && !infoIcon.matches(':hover')) {
          overlay.style.display = 'none';
        }
      }, 100);
    });


    overlay.addEventListener('mouseenter', function () {
      overlay.style.display = 'block';
    });
    overlay.addEventListener('mouseleave', function () {
      overlay.style.display = 'none';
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

    // Create modal overlay
    const modalOverlay = document.createElement('div');
    modalOverlay.id = 'avrl-rate-graph-modal';


    // Create modal content
    const modalContent = document.createElement('div');
    modalContent.style.cssText = `
      background: white !important;
      border-radius: 12px !important;
      padding: 30px !important;
      max-width: 900px !important;
      width: 90% !important;
      max-height: 90vh !important;
      overflow-y: hidden !important;
      overflow-x: hidden !important;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3) !important;
      position: relative !important;
    `;

    // Create close button
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = '×';
    closeBtn.style.cssText = `
      position: absolute !important;
      top: 15px !important;
      right: 15px !important;
      background: none !important;
      border: none !important;
      font-size: 32px !important;
      cursor: pointer !important;
      color: #666 !important;
      line-height: 1 !important;
      padding: 0 !important;
      width: 32px !important;
      height: 32px !important;
    `;
    closeBtn.onclick = function () {
      document.body.removeChild(modalOverlay);
      const tooltip = document.getElementById('avrl-guest-tooltip');
      if (tooltip) tooltip.remove();
      const rateTooltip = document.getElementById('rate-info-tooltip');
      if (rateTooltip) rateTooltip.remove();
    };

    // Create header
    const header = document.createElement('div');
    header.style.cssText = `
      margin-bottom: 5px !important;
      padding-bottom: 5px !important;
      border-bottom: 2px solid #045d69 !important;
    `;
    const title = document.createElement('h3');
    title.textContent = 'Rate Breakdown';
    title.style.cssText = `
      font-size: 20px !important;
      color: #045d69 !important;
      margin: 0 !important;
      font-weight: 700 !important;
    `;
    header.appendChild(title);

    // Create graph container - same style as iframe but bigger
    const graphContainer = document.createElement('div');
    graphContainer.id = 'guest-rate-graph';
    graphContainer.style.cssText = `
      margin: 30px 0 !important;
      padding: 30px !important;
      background: #f9f9f9 !important;
      border-radius: 8px !important;
      overflow-x: hidden !important;
      width: 100% !important;
      box-sizing: border-box !important;
    `;

    // Original Header (Restored)
    const graphTitle = document.createElement('div');
    graphTitle.textContent = 'AVRL Glass Composition: Base Rate + Premium Augments';
    graphTitle.style.cssText = `
      font-size: 23px !important;
      font-weight: 600 !important;
      margin-bottom: 20px !important;
      color: #333 !important;
      text-align: center !important;
    `;
    graphContainer.appendChild(graphTitle);

    // Top Info Block (AVRL-Glass Rate + Bid Type)
    const glassRateVal = rateData.avrlRate || (rateData.baseRate + (rateData.paTotal || 0));
    const bidTypeVal = rateData.bid_type || 'All-In'; // Default to All-In if not provided
    var header_temp = document.createElement('div');
    header_temp.id = 'avrl-rate-header_main';
    const topInfo = document.createElement('div');
    topInfo.id = 'avrl-rate-header';
    topInfo.style.cssText = `
      display: flex;
      justify-content: flex-start;
      align-items: center;
      margin-bottom: 15px;
      padding-bottom: 15px;
      border-bottom: 1px solid #eee;
      gap: 15px;
    `;

    // Style matching the screenshot + User request for color & interaction
    // Label: #03363d, Value: Monospace + pointer + copy event
    topInfo.innerHTML = `
      <div style="font-size: 11px; font-weight: 600; color: #03363d;">AVRL-Glass Rate:</div>
      <div id="glass-rate-value" title="Click to copy">$${Number(glassRateVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
      <div style="font-size: 14px; color: #757575;">[${bidTypeVal}]</div>
    `;
    createRateInfoHover(topInfo, rateData);
    header_temp.appendChild(topInfo);

    var fuel_base_container = document.createElement('div');
    fuel_base_container.id = 'base-fuel-stack';


    // Helper function for US currency formatting
    const formatUSD = (value) => {
      const num = parseFloat(value);
      if (isNaN(num)) return value;
      return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    var base_div = document.createElement('div');
    base_div.className = 'rate_item';

    var span1 = document.createElement('span');
    span1.textContent = 'BASE:';
    span1.className = "base-rate"
    base_div.appendChild(span1);
    var strong1 = document.createElement('strong');
    strong1.textContent = formatUSD(rateData.baseRate);
    strong1.className = "num"
    strong1.classList.add('value_info');
    base_div.appendChild(strong1);
    fuel_base_container.appendChild(base_div);


    var fuel_div = document.createElement('div');
    fuel_div.className = 'rate_item';

    var span2 = document.createElement('span');
    span2.className = "base-rate"
    span2.textContent = 'FUEL:';
    fuel_div.appendChild(span2);
    var strong2 = document.createElement('strong');
    strong2.textContent = formatUSD(rateData.fuel_rate);
    strong2.className = "num"
    strong2.classList.add('value_info');
    fuel_div.appendChild(strong2);
    fuel_base_container.appendChild(fuel_div);

    // BidSub/BaseRate Ratio
    // Color Reference:
    // - Loss (<0%):           #e53935 (Red)
    // - Low (0.1-4.9%):       #F9A825 (Muted Amber)
    // - Acceptable (5-9.9%):  #61e529 (Light Green)
    // - In Line (10-14.9%):   #24ae24 (Green)
    // - High (15-25%):        #137413 (Dark Green)
    // - Very High (>25%):     #1B5E20 (Dark Forest Green)
    const RATIO_THRESHOLDS = {
      loss:       { min: -Infinity, max: 0,    color: '#e53935' },  // <0%: Red (Loss)
      low:        { min: 0,         max: 5,    color: '#F9A825' },  // 0.1-4.9%: Muted Amber (Low)
      acceptable: { min: 5,         max: 10,   color: '#61e529' },  // 5-9.9%: Light Green (Acceptable)
      inline:     { min: 10,        max: 15,   color: '#24ae24' },  // 10-14.9%: Green (In line with AVG)
      high:       { min: 15,        max: 25,   color: '#137413' },  // 15-25%: Dark Green (High)
      veryhigh:   { min: 25,        max: Infinity, color: '#1B5E20' }  // >25%: Dark Forest Green (Very High)
    };

    function getRatioColorAndText(bidSubmitted, baseRate, paTotal) {
      if (!bidSubmitted || !baseRate || baseRate === 0) {
        return { text: '--', color: '#666' };
      }

      const percentDiff = ((paTotal) / (baseRate + paTotal)) * 100;
      const percentDiffFormatted = percentDiff.toFixed(1);
      const displayText = percentDiff >= 0 ? `+${percentDiffFormatted}%` : `${percentDiffFormatted}%`;

      // Use actual value (not absolute) to detect loss
      let color = '#ff9800'; // default
      for (const [key, threshold] of Object.entries(RATIO_THRESHOLDS)) {
        if (percentDiff >= threshold.min && percentDiff < threshold.max) {
          color = threshold.color;
          break;
        }
      }

      return { text: displayText, color: color };
    }

    const ratioInfo = getRatioColorAndText(rateData.avrlRate, rateData.baseRate);

    var ratio_div = document.createElement('div');
    ratio_div.className = 'rate_item';

    var span3 = document.createElement('span');
    span3.className = "base-rate";
    span3.textContent = 'Margin%:';
    ratio_div.appendChild(span3);
    var strong3 = document.createElement('strong');
    strong3.textContent = ratioInfo.text;
    strong3.className = "num";
    strong3.classList.add('value_info');
    strong3.style.color = ratioInfo.color;
    ratio_div.appendChild(strong3);
    fuel_base_container.appendChild(ratio_div);

    header_temp.appendChild(fuel_base_container);

    graphContainer.appendChild(header_temp);
    // Add click listener for copy
    setTimeout(() => {
      const valDiv = document.getElementById('glass-rate-value');
      if (valDiv) {
        valDiv.addEventListener('click', () => {
          const text = valDiv.textContent;
          navigator.clipboard.writeText(text).then(() => {
            // Use existing showToast if available, or fallback
            if (typeof showToast === 'function') {
              showToast(`Rate copied: ${text}`);
            } else {
              // Simple fallback toast
              const t = document.createElement('div');
              t.textContent = `Rate copied: ${text}`;
              t.style.cssText = `position:fixed;bottom:20px;right:20px;background:#333;color:#fff;padding:10px 20px;border-radius:4px;z-index:999999;`;
              document.body.appendChild(t);
              setTimeout(() => t.remove(), 2000);
            }
          });
        });
      }
    }, 0);

    // Create range bar container and delegate rendering to createRangeBar
    const rangeBarContainer = document.createElement('div');
    rangeBarContainer.style.cssText = `height:130px;position:relative;padding:10px 0 60px 0;margin-bottom:20px;overflow:visible;width:100%;cursor:pointer;zoom: 1.1;`;
    graphContainer.appendChild(rangeBarContainer);
    createRangeBar(rangeBarContainer, rateData, modalContent);

    // Bottom Info Block (DAT Details)
    // Extract values safely assuming they might be passed in rateData directly or nested
    // User mentioned: datoriginname: respPkt['...']
    // We'll assume rateData.respPkt exists OR these fields are merged into rateData.
    // Let's try to access from rateData assuming flattened or check respPkt.

    const fp = rateData.respPkt || rateData; // Fallback to rateData if flattened

    // Helper to safe access
    const getVal = (k) => fp[k] || rateData[k] || 'N/A';

    // Specific keys from user request
    const originName = fp['dat.rateview.escalation.origin.name'] || rateData.datoriginname || 'N/A';
    const destName = fp['dat.rateview.escalation.destination.name'] || rateData.datdesname || 'N/A';
    const originType = fp['dat.rateview.escalation.origin.type'] || rateData.datorigin || 'market_area';
    const destType = fp['dat.rateview.escalation.destination.type'] || rateData.datdestination || 'market_area';
    const timeframe = fp['dat.rateview.escalation.timeframe'] || rateData.dattimeframe || '15';

    // const datInfo = document.createElement('div');
    // datInfo.style.cssText = `
    //   display: grid;
    //   grid-template-columns: 1fr 1fr 1fr;
    //   gap: 15px;
    //   padding: 15px;
    //   background: #fff;
    //   border-radius: 6px;
    //   font-fami
    //   font-family: 'Consolas', 'Menlo', monospace;
    //   font-size: 11px;
    //   color: #555;
    // `;

    // datInfo.innerHTML = `
    //   <div>
    //     <div style="margin-bottom:4px;"><span style="font-weight:600; text-transform:uppercase;">ORIGIN-TYPE:</span> <strong>${originType}</strong></div>
    //     <div style="margin-bottom:4px;"><span style="font-weight:600; text-transform:uppercase;">DEST-TYPE:</span> <strong>${destType}</strong></div>

    //   </div>
    //   <div>
    //    <div><span style="font-weight:600; text-transform:uppercase;">ORIGIN-NAME:</span> <strong>${originName}</strong></div>
    //     <div><span style="font-weight:600; text-transform:uppercase;">DEST-NAME:</span> <strong>${destName}</strong></div>
    //   </div>
    //   <div style="text-align:right;">
    //      <div><span style="font-weight:600; text-transform:uppercase;">TIMEFRAME:</span> <strong>${timeframe}</strong> days</div>
    //   </div>
    // `;


    const datInfo = document.createElement('div');
    datInfo.style.cssText = `
      display: flex !important;
      flex-wrap: wrap !important;
      justify-content: flex-start !important;
      gap: 10px 20px !important;
      padding: 12px 15px !important;
      background: #fff !important;
      border-radius: 6px !important;
      font-family: 'Consolas', 'Menlo', monospace !important;
      color: #555 !important;
      width: 100% !important;
      box-sizing: border-box !important;
    `;

    // Calculate total content length to determine font size
    const allValues = [originType, originName, destType, destName, timeframe];
    const totalLength = allValues.join('').length;

    // Dynamic font size based on content length (less aggressive since we allow wrapping)
    let baseFontSize = 13;
    if (totalLength > 100) baseFontSize = 12;
    if (totalLength > 140) baseFontSize = 11;

    // Create individual items with label: value on same line
    const createDatItem = (label, value) => {
      const item = document.createElement('div');
      item.title = `${label} ${value}`; // Full text on hover
      item.style.cssText = `
        display: flex !important;
        align-items: center !important;
        gap: 4px !important;
        white-space: nowrap !important;
      `;

      const labelSpan = document.createElement('span');
      labelSpan.textContent = label;
      labelSpan.style.cssText = `
        font-size: ${baseFontSize - 1}px !important;
        font-weight: 600 !important;
        text-transform: uppercase !important;
        color: #666 !important;
      `;

      const valueStrong = document.createElement('strong');
      valueStrong.textContent = value;
      valueStrong.style.cssText = `
        font-size: ${baseFontSize}px !important;
        font-weight: 700 !important;
        color: #222 !important;
      `;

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


    // Add hover functionality for value indication
    const hoverLine = document.createElement('div');
    hoverLine.style.cssText = `
      position: absolute;
      bottom: ${22}px;
      width: 2px;
      background: transparent;
      border-left: 2px dotted #666;
      pointer-events: none;
      display: none;
      z-index: 10;
    `;
    rangeBarContainer.appendChild(hoverLine);

    const hoverValue = document.createElement('div');
    hoverValue.style.cssText = `
  position: absolute;
  background: #045d69;
  color: white;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 14px;                 /* ⬅️ bigger value */
  font-family: 'Consolas', 'Menlo', 'Courier New', monospace;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
  display: none;
  z-index: 11;
  transform: translate(-50%, -100%); /* ⬅️ stick close above cursor */
`;

    rangeBarContainer.appendChild(hoverValue);

    // Recalculate range values for hover
    const datLow = +rateData.datLow || 0;
    const datHigh = +rateData.datHigh || 0;
    const datRate = +rateData.datRate || 0;
    const baseRate = +rateData.baseRate || 0;
    const avrlRate = +rateData.avrlRate || 0;
    const bidSub = rateData.avrlRate != null ? +rateData.avrlRate : null;

    const vals = [datLow, datRate, datHigh, baseRate, avrlRate];
    if (bidSub != null) vals.push(bidSub);
    const vmin = Math.min(...vals);
    const vmax = Math.max(...vals);
    const spread = Math.max(100, vmax - vmin);
    const padding = Math.ceil(spread * 0.4 / 25) * 25;
    const minValue = Math.floor((vmin - padding) / 25) * 25;
    const maxValue = Math.ceil((vmax + padding) / 25) * 25;
    const range = Math.max(1, maxValue - minValue);
    const HOVER_AXIS_Y = 22;
    rangeBarContainer.addEventListener('mousemove', (e) => {
      const rect = rangeBarContainer.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (x < 0 || x > rect.width) return;

      const pct = (x / rect.width) * 100;
      const value = minValue + (pct / 100) * range;

      // vertical hover line: from axis up to cursor
      hoverLine.style.left = `${pct}%`;
      hoverLine.style.bottom = `${HOVER_AXIS_Y}px`;

      hoverLine.style.height = `${rect.height - y - HOVER_AXIS_Y}px`;

      hoverLine.style.display = 'block';

      // value pill: very close above cursor
      hoverValue.style.left = `${pct}%`;
      hoverValue.style.top = `${y - 6}px`;   // ⬅️ reduced gap
      hoverValue.textContent =
        `$${Number(value).toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })}`;
      hoverValue.style.display = 'block';
    });


    rangeBarContainer.addEventListener('mouseleave', () => {
      hoverLine.style.display = 'none';
      hoverValue.style.display = 'none';
    });


    const legend = document.createElement('div');
    legend.style.cssText = `
      display: grid !important;
      grid-template-columns: repeat(3, 1fr) !important;
      grid-template-rows: repeat(2, auto) !important;
      gap: 15px !important;
      margin-top: 20px !important;
    `;

    const legendItems = [
      { label: 'DAT Low', value: rateData.datLow, color: '#4caf50', desc: 'DAT Lower Limit' },

      { label: 'DAT Average', value: rateData.datRate, color: '#00bcd4', desc: 'DAT Average' },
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


    legendItems.forEach(function (item) {
      const itemDiv = document.createElement('div');

      // ----- GRID PLACEMENT LOGIC -----
      let gridPos = '';
      switch (item.label) {
        case 'DAT Low':
          gridPos = 'grid-column: 1; grid-row: 1;';
          break;
        case 'DAT Average':
          gridPos = 'grid-column: 2; grid-row: 1;';
          break;
        case 'DAT High':
          gridPos = 'grid-column: 3; grid-row: 1;';
          break;
        case 'Base Rate':
          gridPos = 'grid-column: 1; grid-row: 2;';
          break;
        case 'Total Premium Augments':
          gridPos = 'grid-column: 2; grid-row: 2;';
          break;
        case 'Bid Sub':
          gridPos = 'grid-column: 3; grid-row: 2;';
          break;
      }

      itemDiv.style.cssText = `
    display: flex !important;
    align-items: center !important;
    gap: 10px !important;
    padding: 10px !important;
    background: rgba(0, 188, 212, 0.05) !important;
    border-radius: 6px !important;
    ${gridPos}
  `;

      const colorBox = document.createElement('div');
      colorBox.style.cssText = `
    width: 30px !important;
    height: 30px !important;
    border-radius: 4px !important;
    background: ${item.color} !important;
    flex-shrink: 0 !important;
  `;

      const info = document.createElement('div');
      info.style.cssText = 'flex: 1; min-width: 0;';
      info.innerHTML = `
    <strong style="display: block; font-size: 12px; color: #263238; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
      ${item.label}: $${Number(item.value).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}
    </strong>
    <span style="font-size: 11px; color: #666;">${item.desc}</span>
  `;

      itemDiv.appendChild(colorBox);
      itemDiv.appendChild(info);
      legend.appendChild(itemDiv);
    });

    // Assemble modal
    modalContent.appendChild(closeBtn);
    modalContent.appendChild(header);
    modalContent.appendChild(graphContainer);
    modalContent.appendChild(legend);
    modalOverlay.appendChild(modalContent);

    // Create tooltip container
    const rateTooltip = document.createElement('div');
    rateTooltip.id = 'rate-info-tooltip';
    rateTooltip.style.cssText = `
      position: fixed !important;
      background: white !important;
      color: #333 !important;
      padding: 0 !important;
      border-radius: 8px !important;
      font-size: 12px !important;
      pointer-events: none !important;
      z-index: 2147483651 !important;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15), 0 2px 8px rgba(0, 0, 0, 0.1) !important;
      opacity: 0 !important;
      transition: opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
      border: 1px solid #e0e0e0 !important;
      max-width: 400px !important;
      font-family: 'Montserrat', Arial, sans-serif !important;
      display: block !important;
      visibility: visible !important;
      min-height: 50px !important;
      min-width: 100px !important;
      overflow: hidden !important;
    `;

    const rateTooltipTitle = document.createElement('div');
    rateTooltipTitle.id = 'rate-info-title';
    rateTooltipTitle.style.cssText = `
      font-weight: 600 !important;
      margin-bottom: 0 !important;
      font-size: 13px !important;
      background: #045d69 !important;
      color: white !important;
      padding: 12px 16px !important;
      border-radius: 8px 8px 0 0 !important;
    `;

    const rateTooltipContent = document.createElement('div');
    rateTooltipContent.id = 'rate-info-content';
    rateTooltipContent.style.cssText = `
      color: #333 !important;
      padding: 12px 16px !important;
      background: white !important;
    `;

    rateTooltip.appendChild(rateTooltipTitle);
    rateTooltip.appendChild(rateTooltipContent);

    // Style for show class
    const tooltipStyle = document.createElement('style');
    tooltipStyle.textContent = `
      #rate-info-tooltip.show {
        opacity: 1 !important;
      }
    `;
    document.head.appendChild(tooltipStyle);

    // Add to page
    document.body.appendChild(modalOverlay);

    // Append tooltip as sibling of modal (outside modal's stacking context)
    document.body.appendChild(rateTooltip);

    // Close on ESC key
    const escHandler = function (e) {
      if (e.key === 'Escape') {
        document.body.removeChild(modalOverlay);
        document.removeEventListener('keydown', escHandler);
        const tooltip = document.getElementById('avrl-guest-tooltip');
        if (tooltip) tooltip.remove();
        const rateTooltip = document.getElementById('rate-info-tooltip');
        if (rateTooltip) rateTooltip.remove();
      }
    };
    document.addEventListener('keydown', escHandler);

    // Close on overlay click
    modalOverlay.addEventListener('click', function (e) {
      if (e.target === modalOverlay) {
        document.body.removeChild(modalOverlay);
        document.removeEventListener('keydown', escHandler);
        const tooltip = document.getElementById('avrl-guest-tooltip');
        if (tooltip) tooltip.remove();
        const rateTooltip = document.getElementById('rate-info-tooltip');
        if (rateTooltip) rateTooltip.remove();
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
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 9999;
    `;

    // Modal box
    const modal = document.createElement('div');
    modal.style.cssText = `
        background: #fff;
        border-radius: 8px;
        width: 420px;
        max-width: 90%;
        padding: 24px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.2);
        text-align: center;
        font-family: Arial, sans-serif;
    `;

    // Title
    const title = document.createElement('h3');
    title.textContent = 'Error';
    title.style.cssText = `
        margin: 0 0 12px;
        color: #c62828;
        font-size: 18px;
    `;

    // Message
    const msg = document.createElement('p');
    msg.textContent = message;
    msg.style.cssText = `
        margin: 0 0 20px;
        color: #333;
        font-size: 14px;
        line-height: 1.4;
    `;

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close';
    closeBtn.style.cssText = `
        padding: 8px 16px;
        background: #c62828;
        color: #fff;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        font-size: 14px;
    `;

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



  window.addEventListener('message', function (event) {
    console.log(event.data)
    if (event.data && event.data.source === 'avrl-glass-bridge') {
      if (event.data.action === 'get-selected-text') {
        console.log("get-selected-text")
        const selectedText = getSelectedTextEverywhere().toString().trim();
        console.log(selectedText)
        // Find the iframe and send the selected text to it
        const iframe = document.getElementById('avrl-glass-iframe');
        if (iframe && iframe.contentWindow) {
          iframe.contentWindow.postMessage({
            source: 'avrl-glass-content-script',
            action: 'selected-text-response',
            text: selectedText
          }, '*');
        }
      } else if (event.data.action === 'clear-selection') {
        // Clear the text selection on the main page
        if (window.getSelection) {
          if (window.getSelection().empty) {  // Chrome
            window.getSelection().empty();
          } else if (window.getSelection().removeAllRanges) {  // Firefox
            window.getSelection().removeAllRanges();
          }
        } else if (document.selection) {  // IE
          document.selection.empty();
        }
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
        // const width = event.data.width || '30%';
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
        chrome.runtime.sendMessage({
          action: 'open-login-page',
          url: loginUrl
        }, (response) => {
          if (response && response.success) {
            console.log('[content.js] Login page opened, origin tab stored:', response.originTabId);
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

(function () {
  console.log('[AVRL-Glass Test Bridge] Initializing...');

  // Function to create and inject the test bridge
  function createTestBridge() {
    // Check if bridge already exists
    if (document.getElementById('__avrl-glass-test-bridge__')) {
      console.log('[AVRL-Glass Test Bridge] Bridge already exists');
      return;
    }

    console.log('[AVRL-Glass Test Bridge] Creating bridge element...');

    // Create a hidden element to use as event bridge
    const testBridge = document.createElement('div');
    testBridge.id = '__avrl-glass-test-bridge__';
    testBridge.style.display = 'none';

    // Append to body
    document.body.appendChild(testBridge);

    console.log('[AVRL-Glass Test Bridge] Bridge element created and appended to body');

    // Listen for test commands via custom events
    testBridge.addEventListener('avrl-test-command', (event) => {
      const { action, data } = event.detail || {};
      console.log('[AVRL-Glass Test Bridge] Received command:', action, data);

      let result = { success: false, error: 'Unknown action' };

      try {
        switch (action) {
          case 'trigger-popup':
            // Execute the EXACT same logic as Alt+T or clicking popup
            if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
              chrome.storage.local.get(['glass_active_account'], function (result) {
                console.log('[Test Bridge] Storage result:', result);

                if (result && result.glass_active_account) {
                  // Account configured - toggle iframe
                  console.log('[Test Bridge] Account found, toggling iframe');

                  if (document.querySelectorAll("#avrl-glass-iframe").length > 1) {
                    document.querySelectorAll("#avrl-glass-iframe")[0].remove();
                  }

                  const iframe = document.getElementById('avrl-glass-iframe');
                  if (iframe) {
                    iframe.contentWindow.postMessage({
                      source: 'avrl-glass-content-script',
                      action: 'check-config-loaded'
                    }, '*');
                  }

                  // Call toggleIframe function
                  if (typeof toggleIframe === 'function') {
                    toggleIframe();
                  } else {
                    console.warn('[Test Bridge] toggleIframe function not found');
                  }

                } else {
                  // No account - open login page
                  console.log('[Test Bridge] No account found, opening login page');

                  if (typeof showToast === 'function') {
                    showToast('Config not found Please select an account', 3000);
                  }

                  // Use background script to open login page and store current tab ID
                  chrome.runtime.sendMessage({
                    action: 'open-login-page',
                    url: 'https://glass.1avrl.com/render_page_to_user'
                  }, (response) => {
                    if (response && response.success) {
                      console.log('[Test Bridge] Login page opened, origin tab stored:', response.originTabId);
                    }
                  });
                }
              });

              result = { success: true, action: 'trigger-popup', triggered: true };
            } else {
              result = { success: false, error: 'Chrome storage not available' };
            }
            break;

          case 'get-iframe-info':
            const iframe = document.getElementById('avrl-glass-iframe');
            if (iframe) {
              result = {
                success: true,
                action: 'get-iframe-info',
                iframe: {
                  id: iframe.id,
                  src: iframe.src,
                  visible: iframe.offsetParent !== null,
                  width: iframe.offsetWidth,
                  height: iframe.offsetHeight
                }
              };
            } else {
              result = { success: false, action: 'get-iframe-info', error: 'Iframe not found' };
            }
            break;

          case 'is-iframe-visible':
            const iframeCheck = document.getElementById('avrl-glass-iframe');
            result = {
              success: true,
              action: 'is-iframe-visible',
              visible: iframeCheck && iframeCheck.offsetParent !== null
            };
            break;

          case 'ping':
            result = {
              success: true,
              action: 'ping',
              message: 'pong',
              timestamp: Date.now()
            };
            break;

          case 'clear-account':
            // Clear stored account to test "no account" scenario
            chrome.storage.local.remove(['glass_active_account'], () => {
              console.log('[Test Bridge] Account cleared');
            });
            result = {
              success: true,
              action: 'clear-account',
              cleared: true
            };
            break;

          default:
            result = { success: false, error: `Unknown action: ${action}` };
        }
      } catch (error) {
        result = { success: false, error: error.message };
      }

      // Store result in a data attribute for the page to read
      testBridge.setAttribute('data-test-result', JSON.stringify(result));

      // Dispatch response event
      const responseEvent = new CustomEvent('avrl-test-response', {
        detail: result
      });
      testBridge.dispatchEvent(responseEvent);

      console.log('[AVRL-Glass Test Bridge] Response sent:', result);
    });

    // Mark bridge as ready
    testBridge.setAttribute('data-ready', 'true');

    console.log('[AVRL-Glass Test Bridge] Ready! Extension can now be controlled via DOM events.');
    console.log('[AVRL-Glass Test Bridge] Available actions: trigger-popup, get-iframe-info, is-iframe-visible, ping, clear-account');
  }

  // Wait for DOM to be ready before creating bridge
  if (document.body) {
    // DOM already ready
    createTestBridge();
  } else if (document.readyState === 'loading') {
    // DOM not ready yet, wait for DOMContentLoaded
    console.log('[AVRL-Glass Test Bridge] Waiting for DOMContentLoaded...');
    document.addEventListener('DOMContentLoaded', createTestBridge);
  } else {
    // DOM is interactive or complete
    createTestBridge();
  }

})();
