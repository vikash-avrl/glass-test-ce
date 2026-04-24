
window.isLoadingGlass = false;

function isExtensionContextInvalidatedError(errorLike) {
    const message = typeof errorLike === 'string'
        ? errorLike
        : (errorLike?.message || '');
    return message.toLowerCase().includes('extension context invalidated');
}

function postContextInvalidatedToast() {
    window.parent.postMessage({
        source: 'avrl-glass-bridge',
        action: 'show-toast',
        message: 'Context Invalidated please reload the page',
        duration: 4000
    }, '*');
}

function safeBridgeRuntimeSendMessage(payload, callback) {
    try {
        chrome.runtime.sendMessage(payload, function (response) {
            const runtimeError = chrome.runtime?.lastError;
            if (runtimeError && isExtensionContextInvalidatedError(runtimeError)) {
                postContextInvalidatedToast();
            }
            if (typeof callback === 'function') {
                callback(response, runtimeError || null);
            }
        });
    } catch (error) {
        if (isExtensionContextInvalidatedError(error)) {
            postContextInvalidatedToast();
            if (typeof callback === 'function') {
                callback(undefined, error);
            }
            return;
        }
        throw error;
    }
}

async function loadIframeOrToast(url, iframeEl) {
    console.log("[iframe-bridge] loadIframeOrToast called with url:", url);
    try {
        const res = await fetch(url, {
            method: "GET",
            credentials: "include"
        });

        // ✅ Success → load iframe
        if (res.status === 200) {
            console.log("[iframe-bridge] Fetch successful, setting iframe src");
            iframeEl.src = url;
            iframeEl.setAttribute("config", "true");
            // Note: isLoadingGlass stays true until iframe fully loads or user closes panel
            return;
        }

        // ❌ Failed - reset loading flag
        window.isLoadingGlass = false;
        console.log("[iframe-bridge] Load failed, reset isLoadingGlass to false");

        // ❌ Other errors
        let msg = "Failed to load page";
        try {
            const data = await res.json();
            msg = data.message || data.error || msg;
        } catch { }

        console.log(msg);

        window.parent.postMessage({
            source: 'avrl-glass-bridge',
            action: 'show-toast',
            message: `${msg}`,
            duration: 3000
        }, '*');


        window.parent.postMessage({
            source: 'avrl-glass-bridge',
            action: 'hide_iframe'
        }, '*');
        if (res.status == 401) {
            console.log("reload_main_page")
            window.parent.postMessage({
                source: 'avrl-glass-bridge',
                action: 'open-login-page',
                url: 'https://glass.1avrl.com/render_page_to_user'
            }, '*');
        }

    } catch (err) {
        // ❌ Network error - reset loading flag
        window.isLoadingGlass = false;
        console.log("[iframe-bridge] Network error, reset isLoadingGlass to false");
        console.log(err);
        console.log("Network error. Please try again.");
    }
}




(function () {
    'use strict';

    const urlParams = new URLSearchParams(window.location.search);
    const clientName = urlParams.get('client') || 'avrl-internal';





    const iframe = document.getElementById('client-iframe');
    const loading = document.getElementById('loading');
    const errorDiv = document.getElementById('error');

    let clientConfig = null;
    let masterHtmlurl = null;
    // isLoadingGlass is now window.isLoadingGlass (global)

    function loadMasterAndConfig(bearerToken, callback) {
        const xhr = new XMLHttpRequest();
        // Single API call with client_name to get both HTML URL and config
        xhr.open('GET', `${configApiBaseUrl}/master?client_name=${encodeURIComponent(clientName)}`, true);
        xhr.setRequestHeader('Authorization', 'Bearer ' + bearerToken);
        xhr.onreadystatechange = function () {
            if (xhr.readyState === 4) {
                if (xhr.status === 200) {
                    try {
                        const response = JSON.parse(xhr.responseText);

                        // Extract HTML URL (could be 'html_url' or 'signed_url' for backward compatibility)
                        if (response.html_url || response.signed_url) {
                            masterHtmlurl = response.html_url || response.signed_url;
                        } else {
                            callback(new Error('No html_url or signed_url in response'));
                            return;
                        }

                        // Extract config (if provided by backend)
                        if (response.config) {
                            clientConfig = response.config;
                        }

                        callback(null, { html_url: masterHtmlurl, config: clientConfig });
                    } catch (e) {
                        callback(new Error('Failed to parse API response: ' + e.message));
                    }
                } else if (xhr.status === 401) {
                    // Authentication failed - clear storage and redirect to login
                    try {
                        const response = JSON.parse(xhr.responseText || '{}');
                        if (response.error === 'Authentication failed') {
                            chrome.storage.local.clear(function () {
                                window.location.href = chrome.runtime.getURL('login.html');
                            });
                            return;
                        }
                    } catch (e) {
                        // Not JSON response
                    }
                    callback(new Error('Authentication failed (Status: 401)'));
                } else {
                    callback(new Error('Failed to load master (Status: ' + xhr.status + ')'));
                }
            }
        };
        xhr.onerror = function () {
            callback(new Error('Network error while loading master'));
        };
        xhr.send();
    }


    // if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    //     chrome.storage.local.get(['glass_active_account'], function (result) {
    //         if (result && result.glass_active_account) {
    //             iframe.setAttribute("config", true);
    //             loadIframeOrToast("https://glass.1avrl.com/glass_template", iframe);

    //         } else {
    //             iframe.setAttribute("config", false);
    //         }

    //         loadIframeOrToast("https://glass.1avrl.com/glass_template", iframe);
    //     });

    // }




    iframe.onload = function () {
        loading.style.display = 'none';

        // Apply iframe width from config if specified
        if (clientConfig && clientConfig.iframe_width) {
            window.parent.postMessage({
                source: 'avrl-glass-bridge',
                action: 'set-iframe-width',
                width: 30
            }, '*');
        }
    };

    // Notify parent that bridge is ready (load only happens when user triggers via Alt+T or popup)
    window.parent.postMessage({
        source: 'avrl-glass-bridge',
        action: 'bridge-ready'
    }, '*');

    console.log("[iframe-bridge] Bridge ready, waiting for check-config-loaded message");

    iframe.onerror = function () {
        loading.style.display = 'none';
        errorDiv.style.display = 'flex';
        errorDiv.textContent = 'Failed to load application interface';
    };

    // Storage Bridge - Handle postMessage from GCS content
    window.addEventListener('message', function (event) {
        // Security: Verify message source
        if (!event.data || !event.data.action || event.data.source !== 'avrl-glass-client') {
            return;
        }
        console.log(event.data)
        const { action, requestId, data } = event.data;

        // Handle different storage operations
        switch (action) {
            case 'request.config':

                // chrome.storage.local.get("glass_active_account", function(result) {

                //     var test = {"display_account_name":result["glass_active_account"],""}
                //         iframe.contentWindow.postMessage({
                //             source: 'avrl-glass-bridge',
                //             action: 'config.loaded',
                //             requestId: requestId,
                //             config: test
                //         }, '*');
                //     });


                chrome.storage.local.get(
                    [
                        "glass_active_account",
                        "glass_active_user_session_key",
                        "glass_active_user"
                    ],
                    function (result) {
                        console.log(result.glass_active_account);
                        console.log(result.glass_active_user_session_key);
                        console.log(result.glass_active_user);

                        iframe.contentWindow.postMessage({
                            source: 'avrl-glass-bridge',
                            action: 'config.loaded',
                            requestId: requestId,
                            config: {
                                "accounts": [], "display_account_name": result["glass_active_account"], "glass_active_user_session_key": result["glass_active_user_session_key"], "glass_active_user": result["glass_active_user"]
                            }
                        }, '*');
                    }
                );



                break;

            case 'storage.get':
                chrome.storage.local.get(data.keys, function (result) {
                    iframe.contentWindow.postMessage({
                        source: 'avrl-glass-bridge',
                        action: 'storage.get.response',
                        requestId: requestId,
                        data: result
                    }, '*');
                });
                break;

            case 'storage.set':
                chrome.storage.local.set(data.items, function () {
                    iframe.contentWindow.postMessage({
                        source: 'avrl-glass-bridge',
                        action: 'storage.set.response',
                        requestId: requestId,
                        success: true
                    }, '*');
                });
                break;

            case 'storage.remove':
                chrome.storage.local.remove(data.keys, function () {
                    iframe.contentWindow.postMessage({
                        source: 'avrl-glass-bridge',
                        action: 'storage.remove.response',
                        requestId: requestId,
                        success: true
                    }, '*');
                });
                break;

            case 'api.fetch':
                safeBridgeRuntimeSendMessage({
                    action: 'api.fetch',
                    apiRequest: data.apiRequest
                }, function (response, runtimeError) {
                    iframe.contentWindow.postMessage({
                        source: 'avrl-glass-bridge',
                        action: 'api.fetch.response',
                        requestId: requestId,
                        data: runtimeError
                            ? { success: false, error: runtimeError.message || 'Extension context invalidated' }
                            : response
                    }, '*');
                });
                break;

            case 'open-login-page':
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'open-login-page'
                }, '*');
                break;




            case 'redirect':
                // Handle redirects (e.g., to login page)
                if (data.url === 'login.html') {
                    window.location.href = chrome.runtime.getURL('login.html');
                }
                break;

            case 'get-selected-text':
                // Forward request to parent window (content script)
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'get-selected-text'
                }, '*');
                break;

            case 'clear-selection':
                // Forward request to parent window (content script)
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'clear-selection'
                }, '*');
                break;

            case 'keyboard-shortcut':
                // Forward keyboard shortcut to parent window (content script)
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'keyboard-shortcut',
                    key: event.data.key,
                    altKey: event.data.altKey
                }, '*');
                break;

            case 'show-toast':
                // message and duration are directly on event.data, not in data object
                const message = event.data.message;
                const duration = event.data.duration || 2000;
                console.log(event.data.message)
                console.log(event.data)
                console.log('Toast message:', message, 'duration:', duration, "data:", event.data);

                if (message) {
                    window.parent.postMessage({
                        source: 'avrl-glass-bridge',
                        action: 'show-toast',
                        message: message,
                        duration: duration
                    }, '*');
                } else {
                    console.warn('show-toast called without message');
                }
                break;

            case 'show-rate-graph':
                // Forward rate graph data to parent window (content script) for display
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'show-rate-graph',
                    rateData: event.data.rateData
                }, '*');
                break;


            case "show-error-rate-fetch":
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'show-error-modal',
                    message: event.data.message
                }, '*');
                break;

            case "reload_main_page":
                console.log("reload_main_page")
                console.log(event.data)
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'reload_main_page',
                }, '*');
                break;

            case "open-login-page":
                console.log("open-login-page")
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'open-login-page',
                    url: event.data.url || 'https://glass.1avrl.com/render_page_to_user'
                }, '*');
                break;


            case "enable_paste_capture_flag":
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'enable_paste_capture_flag',
                    message: event.data.message
                }, '*');
                break;


            default:
                console.warn('Unknown storage action:', action);
        }
    });

    // Also listen for messages from parent (content script)
    window.addEventListener('message', function (event) {
        if (event.data && event.data.source === 'avrl-glass-content-script') {
            if (event.data.action === 'selected-text-response') {
                // Forward to client iframe
                iframe.contentWindow.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'selected-text-response',
                    text: event.data.text
                }, '*');
            } else if (event.data.action === 'glass-mode') {
                // Apply glass mode to this iframe-content.html
                console.log('[iframe-bridge.js] Received glass-mode message:', event.data.enabled);
                if (event.data.enabled) {
                    console.log('[iframe-bridge.js] Adding glass-mode to iframe-content.html');
                    document.body.classList.add('glass-mode');
                    document.documentElement.classList.add('glass-mode');
                } else {
                    console.log('[iframe-bridge.js] Removing glass-mode from iframe-content.html');
                    document.body.classList.remove('glass-mode');
                    document.documentElement.classList.remove('glass-mode');
                }

                // Forward glass mode state to client iframe
                console.log('[iframe-bridge.js] Forwarding glass-mode to master.html iframe');
                iframe.contentWindow.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'glass-mode',
                    enabled: event.data.enabled
                }, '*');
            } else if (event.data.action === 'toggle-walkthrough') {
                // Forward walkthrough toggle to client iframe
                iframe.contentWindow.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'toggle-walkthrough'
                }, '*');
            } else if (event.data.action === 'check-config-loaded') {
                console.log("[iframe-bridge] check-config-loaded received, config attr:", document.getElementById("client-iframe").getAttribute("config"), "isLoadingGlass:", window.isLoadingGlass);
                const configAttr = document.getElementById("client-iframe").getAttribute("config");
                if ((configAttr == "false" || configAttr == null) && !window.isLoadingGlass) {
                    console.log("[iframe-bridge] Loading glass template from check-config-loaded");
                    window.isLoadingGlass = true;
                    // loadIframeOrToast("https://glass.1avrl.com/glass_template", document.getElementById("client-iframe"));
                    loadIframeOrToast("C:\\Users\\vikas\\OneDrive\\Desktop\\avrlglassgit\\test_suite_for_glass\\chrome-extension\\template\\template0.html", document.getElementById("client-iframe"));
                } else {
                    console.log("[iframe-bridge] Config already loaded or loading in progress")
                }

            } else if (event.data.action === 'walkthrough-fill') {
                // Forward text to fill in walkthrough mode
                iframe.contentWindow.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'walkthrough-fill',
                    text: event.data.text
                }, '*');
            } else if (event.data.action === 'walkthrough-stop') {
                // Forward walkthrough stop to client iframe
                iframe.contentWindow.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'walkthrough-stop'
                }, '*');
            }
        }
    });

    // Also listen for messages from client iframe (master.html)
    window.addEventListener('message', function (event) {
        if (event.data && event.data.source === 'avrl-glass-client') {
            if (event.data.action === 'walkthrough-state') {
                // Forward walkthrough state to parent (content script)
                window.parent.postMessage({
                    source: 'avrl-glass-bridge',
                    action: 'walkthrough-state',
                    active: event.data.active
                }, '*');
            }
        }
    });
})();
