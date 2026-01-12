// login.js - Login Page Script
var login_obj = function () {
    var show_loading = function () {
        document.querySelector('#loading-container').classList.remove('hide');
    };

    var hide_loading = function () {
        document.querySelector('#loading-container').classList.add('hide');
    };

    var show_error = function (message) {
         document.querySelector('#login-error').style.display = "flex";
        document.querySelector('#login-error').textContent = message;
    };

    var clear_error = function () {
          document.querySelector('#login-error').style.display = "none";
        document.querySelector('#login-error').textContent = '';
    };

    var login_supergen_user = function () {
        clear_error();
        let username_input = document.querySelector('#username').value.trim();
        let password = document.querySelector('#password').value.trim();

        if (username_input == "" || password == "") {
            show_error("Please fill all fields");
            return;
        }

        // Parse client_name and username
        let parts = username_input.split("/");
        if (parts.length !== 2) {
            show_error("Invalid username format. Use: client_name/username");
            return;
        }

        let client_name = parts[0];
        let username = parts[1];

        let login_data = {
            "action": "consumer_login",
            "client_name": client_name,
            "username": username,
            "password": password,
            "shared_login": true,
            "tzo": new Date().getTimezoneOffset()
        };

        show_loading();

        api_call_obj.make_post_call(
            `https://studio.avrlgeneration.com/so`,
            {},
            login_data,
            function (resp) {
                hide_loading();
                if (resp['status'] == 'failed') {
                    show_error(resp['message']);
                } else {
                    // Store credentials ONLY in chrome.storage.local
                    chrome.storage.local.set({
                        'avrlinternal_consumer_creds': resp['cookie_stub_data'],
                        'avrlglass_client_name': client_name
                    }, function() {
                        setTimeout(function() {
                            load_client_html(client_name);
                        }, 500);
                    });
                }
            },
            function (resp) {
                hide_loading();
                show_error(resp['message'] || 'Login failed');
            }
        );
    };

    var load_client_html = function(client_name) {
        // Redirect to iframe-content.html (storage bridge) with client parameter
        // This bridge will load the GCS content and handle postMessage communication
        window.location.href = chrome.runtime.getURL('/content/iframe-content.html?client=' + client_name);
    };

    var init = function () {
        // Check if already logged in using chrome.storage.local
        if (typeof chrome !== 'undefined' && chrome.storage) {
            chrome.storage.local.get(['avrlinternal_consumer_creds', 'avrlglass_client_name'], function(result) {
                if (result.avrlinternal_consumer_creds && result.avrlglass_client_name) {
                    // Already logged in, redirect to client page
                    load_client_html(result.avrlglass_client_name);
                }
            });
        }

        document.querySelector('#login-btn').addEventListener('click', login_supergen_user);
        
        // Allow Enter key to submit
        document.querySelector('#password').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                login_supergen_user();
            }
        });
    };

    return {
        init: init
    };
}();

var api_call_obj = function () {
    var make_post_call = function (url, headers = {}, data, handler_fn, handle_failure = function (err) { console.log(err) }) {
        var xhr = new XMLHttpRequest();
        var jdata = JSON.stringify(data);
        xhr.open("POST", url);
        xhr.setRequestHeader("Content-type", "application/JSON");
        Object.keys(headers).forEach(function (header) {
            xhr.setRequestHeader(header, headers[header]);
        });
        xhr.onreadystatechange = function () {
            if (xhr.status == 200 && xhr.readyState == 4) {
                var jresp = JSON.parse(xhr.responseText);
                handler_fn(jresp);
            } else if (xhr.status == 0 || xhr.status == 500) {
                handle_failure({ status: 'failed', message: 'Processing Error' });
            } else if (xhr.status == 401 || xhr.status == 400) {
                try {
                    var jresp = JSON.parse(xhr.responseText);
                    handle_failure(jresp);
                } catch (e) {
                    handle_failure({ status: 'failed', message: 'Authentication Error' });
                }
            }
        };
        xhr.send(jdata);
    };

    return {
        make_post_call: make_post_call
    }
}();

window.onload = function () {
    login_obj.init();
};

