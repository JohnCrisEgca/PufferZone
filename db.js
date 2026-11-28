/*
 * Connection to the shared shop database (Supabase).
 *
 * If supabaseUrl and supabaseKey are filled in config.js, the site is in
 * "database mode": accounts, products, stock and orders live in Supabase and are
 * the same on every device. If they are empty, the site stays in "demo mode"
 * (data saved only in the visitor's own browser).
 *
 * The supabaseKey is the public "anon" key. It is safe to keep in a website:
 * what each person may read or change is decided by the database rules in
 * supabase/schema.sql, not by this key.
 *
 * This file talks to Supabase with plain fetch(); no extra library is needed.
 */
var PZ = (function () {
  var cfg = window.PZ_CONFIG || {};
  var url = String(cfg.supabaseUrl || "").trim().replace(/\/+$/, "");
  var key = String(cfg.supabaseKey || "").trim();
  var remote = !!(url && key);

  var SKEY = "pz_sb_session";
  var loaders = [];
  var dataListeners = [];
  var pending = 0;           // writes in flight (polling waits for them)
  var refreshing = null;

  // ---------- session (kept in localStorage when "remember me", else sessionStorage) ----------
  function readSession() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
    if (s) { s.where = "local"; return s; }
    try { s = JSON.parse(sessionStorage.getItem(SKEY) || "null"); } catch (e) {}
    if (s) { s.where = "session"; return s; }
    return null;
  }

  var session = remote ? readSession() : null;

  function saveSession(s, remember) {
    var where = remember === undefined ? (session && session.where) || "local" : (remember ? "local" : "session");
    var copy = {
      access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at,
      user: s.user, profile: s.profile || null
    };
    try {
      localStorage.removeItem(SKEY);
      sessionStorage.removeItem(SKEY);
      (where === "local" ? localStorage : sessionStorage).setItem(SKEY, JSON.stringify(copy));
    } catch (e) {
      throw new Error("Could not start your session. Please turn off private browsing and try again.");
    }
    copy.where = where;
    session = copy;
  }

  function clearSession() {
    session = null;
    try { localStorage.removeItem(SKEY); sessionStorage.removeItem(SKEY); } catch (e) {}
  }

  // ---------- HTTP ----------
  function errorText(body, status) {
    if (body && typeof body === "object") {
      return body.message || body.msg || body.error_description || body.error || ("Request failed (" + status + ")");
    }
    return "Request failed (" + status + ")";
  }

  function http(path, opts, token) {
    opts = opts || {};
    var headers = { "apikey": key, "Content-Type": "application/json" };
    // The legacy anon key is a JWT and may be sent as a bearer token; the newer "publishable" key is not.
    if (token) headers["Authorization"] = "Bearer " + token;
    else if (/^eyJ/.test(key)) headers["Authorization"] = "Bearer " + key;
    if (opts.prefer) headers["Prefer"] = opts.prefer;
    return fetch(url + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
    }).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        if (text) { try { body = JSON.parse(text); } catch (e) { body = null; } }
        if (!res.ok) {
          var err = new Error(errorText(body, res.status));
          err.status = res.status;
          err.code = body && (body.error_code || body.code);
          throw err;
        }
        return body;
      });
    }, function () {
      throw new Error("Can't reach the shop database. Please check your internet connection and try again.");
    });
  }

  var refreshingToken = null;
  function refreshToken() {
    if (!session || !session.refresh_token) return Promise.reject(new Error("Please log in again."));
    if (refreshingToken) return refreshingToken;
    var old = session;
    refreshingToken = http("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: old.refresh_token } })
      .then(function (s) {
        s.user = s.user || old.user;
        s.profile = old.profile;
        saveSession(s);
        refreshingToken = null;
        return session;
      }, function (err) {
        refreshingToken = null;
        // only a real "refresh token rejected" ends the session, not a network blip
        if (err.status === 400 || err.status === 401 || err.status === 403) { clearSession(); }
        throw err;
      });
    return refreshingToken;
  }

  function freshToken() {
    if (!session) return Promise.reject(new Error("Please log in first."));
    var left = session.expires_at ? session.expires_at * 1000 - Date.now() : 0;
    if (left > 60000) return Promise.resolve(session.access_token);
    return refreshToken().then(function (s) { return s.access_token; });
  }

  // A request made as the signed-in user. One retry after a refresh if the token was rejected.
  function authed(path, opts) {
    return freshToken().then(function (token) {
      return http(path, opts, token).catch(function (err) {
        if (err.status !== 401) throw err;
        return refreshToken().then(function (s) { return http(path, opts, s.access_token); });
      });
    }).catch(function (err) {
      if (!session && !/reach/.test(err.message)) goLogin();
      throw err;
    });
  }

  function goLogin() {
    var page = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    if (page !== "index.html" && page !== "register.html" && page !== "") window.location.replace("index.html");
  }

  // Run a write; polling waits while it is in flight.
  function track(promise) {
    pending++;
    var done = function () { pending--; };
    promise.then(done, done);
    return promise;
  }

  var api = {
    get: function (table, query) { return authed("/rest/v1/" + table + (query ? "?" + query : "")); },
    insert: function (table, row) {
      return track(authed("/rest/v1/" + table, { method: "POST", body: row, prefer: "return=representation" }));
    },
    patch: function (table, query, row) {
      return track(authed("/rest/v1/" + table + "?" + query, { method: "PATCH", body: row, prefer: "return=representation" }));
    },
    remove: function (table, query) {
      return track(authed("/rest/v1/" + table + "?" + query, { method: "DELETE", prefer: "return=representation" }));
    },
    rpc: function (fn, args) {
      return track(authed("/rest/v1/rpc/" + fn, { method: "POST", body: args || {} }));
    },
    // Manager: upload a photo to Storage; resolves to the public web address of the file.
    upload: function (bucket, path, blob) {
      return track(freshToken().then(function (token) {
        return fetch(url + "/storage/v1/object/" + bucket + "/" + path, {
          method: "POST",
          headers: { "apikey": key, "Authorization": "Bearer " + token, "Content-Type": blob.type || "image/jpeg", "x-upsert": "false" },
          body: blob
        }).then(function (res) {
          return res.text().then(function (text) {
            var body = null;
            try { body = text ? JSON.parse(text) : null; } catch (e) {}
            if (!res.ok) {
              var m = (body && (body.message || body.error)) || "Upload failed (" + res.status + ")";
              if (/row-level security|unauthori[sz]ed|403/i.test(m + res.status)) {
                m = bucket === "product-images" ? "Only the Manager can upload photos." : "You are not allowed to upload this file.";
              }
              throw new Error(m);
            }
            return url + "/storage/v1/object/public/" + bucket + "/" + path;
          });
        }, function () {
          throw new Error("Can't reach the shop database. Please check your internet connection and try again.");
        });
      }));
    },
    // Read a file from a PRIVATE bucket as the signed-in user (resolves to a Blob).
    download: function (bucket, path) {
      return freshToken().then(function (token) {
        return fetch(url + "/storage/v1/object/authenticated/" + bucket + "/" + path, {
          headers: { "apikey": key, "Authorization": "Bearer " + token }
        }).then(function (res) {
          if (!res.ok) throw new Error("Could not open the file (" + res.status + ").");
          return res.blob();
        }, function () {
          throw new Error("Can't reach the shop database. Please check your internet connection and try again.");
        });
      });
    },
    // before login: no user token yet
    rpcPublic: function (fn, args) { return http("/rest/v1/rpc/" + fn, { method: "POST", body: args || {} }); }
  };

  // ---------- auth endpoints ----------
  var auth = {
    signUp: function (email, password, username) {
      return http("/auth/v1/signup", { method: "POST", body: { email: email, password: password, data: { username: username } } });
    },
    signIn: function (email, password) {
      return http("/auth/v1/token?grant_type=password", { method: "POST", body: { email: email, password: password } });
    },
    signOut: function () {
      if (!session) return Promise.resolve();
      var token = session.access_token;
      return http("/auth/v1/logout?scope=local", { method: "POST" }, token).catch(function () {});
    },
    // Sends the "reset your password" email (the answer is the same whether or not the email exists).
    recover: function (email, redirectTo) {
      return http("/auth/v1/recover?redirect_to=" + encodeURIComponent(redirectTo || ""), { method: "POST", body: { email: email } });
    },
    // Sets a new password using the temporary token from the reset email.
    updatePassword: function (token, password) {
      return http("/auth/v1/user", { method: "PUT", body: { password: password } }, token);
    },
    profile: function (uid, token) {
      return http("/rest/v1/profiles?select=username,email,role&id=eq." + encodeURIComponent(uid), {}, token)
        .then(function (rows) { return rows && rows[0] ? rows[0] : null; });
    }
  };

  // ---------- loading + refreshing the shared data ----------
  function addLoader(fn) { loaders.push(fn); }

  function loadAll() {
    return Promise.all(loaders.map(function (fn) { return fn(); }));
  }

  function notify() {
    dataListeners.forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } });
  }

  function showBanner(message, retry) {
    var bar = document.getElementById("pzBanner");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "pzBanner";
      bar.setAttribute("role", "alert");
      bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;padding:12px 14px;border-radius:14px;" +
        "background:#2a1020;color:#ffd9ea;border:1px solid #ff2e93;font:600 14px/1.4 system-ui,sans-serif;display:flex;gap:10px;align-items:center";
      document.body.appendChild(bar);
    }
    bar.innerHTML = "";
    var span = document.createElement("span");
    span.style.flex = "1";
    span.textContent = message;
    bar.appendChild(span);
    if (retry) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Try again";
      btn.style.cssText = "border:0;border-radius:10px;padding:8px 12px;font-weight:700;background:#ff2e93;color:#fff;cursor:pointer";
      btn.onclick = retry;
      bar.appendChild(btn);
    }
  }
  function hideBanner() {
    var bar = document.getElementById("pzBanner");
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
  }

  // Check who the session belongs to (the role comes from the database), then load the data.
  function start() {
    if (!remote || !session) return Promise.resolve();
    return freshToken().then(function (token) {
      return auth.profile(session.user.id, token);
    }).then(function (profile) {
      if (!profile) { clearSession(); goLogin(); throw new Error("Account not found."); }
      var before = session.profile && session.profile.role;
      session.profile = profile;
      saveSession(session);
      // role changed in the database (e.g. just made Manager): reload once so the right pages show
      if (before && before !== profile.role) { window.location.reload(); return new Promise(function () {}); }
      return loadAll();
    });
  }

  var waiting = [];
  var state = "idle"; // idle -> loading -> done

  function run() {
    state = "loading";
    hideBanner();
    start().then(function () {
      state = "done";
      hideBanner();
      schedulePolling();
      var list = waiting;
      waiting = [];
      list.forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } });
    }, function (err) {
      state = "idle";
      if (!session) return; // sent to the login page
      showBanner(err && err.message ? err.message : "Can't reach the shop database.", run);
    });
  }

  // Run fn once the session is checked and the shared data is loaded.
  function ready(fn) {
    if (state === "done") { fn(); return; }
    waiting.push(fn);
    if (state === "idle") run();
  }

  function refresh() {
    if (!remote || !session || pending > 0) return Promise.resolve();
    if (refreshing) return refreshing;
    refreshing = loadAll().then(function () { hideBanner(); notify(); }, function () {}).then(function () { refreshing = null; });
    return refreshing;
  }

  function schedulePolling() {
    if (!remote || !session) return;
    setInterval(function () { if (!document.hidden) refresh(); }, 20000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
  }

  return {
    remote: remote,
    api: api,
    auth: auth,
    session: function () { return session; },
    saveSession: saveSession,
    clearSession: clearSession,
    addLoader: addLoader,
    onData: function (fn) { dataListeners.push(fn); },
    notify: notify,
    ready: remote ? ready : function (fn) { fn(); },
    refresh: refresh,
    track: track
  };
})();
