/*
 * DEMO authentication - runs only in the visitor's own browser.
 *
 * Accounts and sessions are kept in localStorage/sessionStorage, so:
 *   - an account created on one phone/computer does NOT exist on another device
 *   - anyone who can open the site can open the dashboard files directly
 *
 * It is fine for trying out the design. Before real customers or real stock
 * data go through this site, replace register()/login()/current()/logout()
 * with a real backend (Firebase Auth, Supabase, your own server, etc.).
 */
var Auth = (function () {
  var USERS_KEY = "pz_users";
  var SESSION_KEY = "pz_session";
  var enc = new TextEncoder();

  function read(storage, key, fallback) {
    try {
      var v = storage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function toHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
  }

  function newSalt() {
    var a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return toHex(a);
  }

  // Passwords are never stored as plain text: PBKDF2-SHA256 with a random salt.
  function hashPassword(password, saltHex) {
    if (!window.crypto || !crypto.subtle) {
      return Promise.reject(new Error("This page must be opened over HTTPS to protect passwords."));
    }
    var salt = new Uint8Array(saltHex.match(/.{2}/g).map(function (h) { return parseInt(h, 16); }));
    return crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
      .then(function (key) {
        return crypto.subtle.deriveBits(
          { name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" }, key, 256);
      })
      .then(toHex);
  }

  function users() { return read(localStorage, USERS_KEY, []); }

  function saveUsers(list) {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(list));
    } catch (e) {
      throw new Error("Could not save your account. Please turn off private browsing and try again.");
    }
  }

  function register(data) {
    var username = (data.username || "").trim();
    var email = (data.email || "").trim();
    var list = users();
    var uLow = username.toLowerCase();
    var eLow = email.toLowerCase();

    var taken = list.some(function (u) {
      return u.username.toLowerCase() === uLow || u.email.toLowerCase() === eLow;
    });
    if (taken) return Promise.reject(new Error("That username or email is already registered."));

    var salt = newSalt();
    return hashPassword(data.password, salt).then(function (hash) {
      list.push({ username: username, email: email, salt: salt, hash: hash, createdAt: Date.now() });
      saveUsers(list);
      return { username: username, email: email };
    });
  }

  function login(identifier, password, remember) {
    var id = (identifier || "").trim().toLowerCase();
    var user = users().filter(function (u) {
      return u.username.toLowerCase() === id || u.email.toLowerCase() === id;
    })[0];
    var fail = new Error("Invalid username/email or password.");
    if (!user) return Promise.reject(fail);

    return hashPassword(password, user.salt).then(function (hash) {
      if (hash !== user.hash) throw fail;
      var session = JSON.stringify({ username: user.username, email: user.email, at: Date.now() });
      try {
        localStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem(SESSION_KEY);
        (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, session);
      } catch (e) {
        throw new Error("Could not start your session. Please turn off private browsing and try again.");
      }
      return { username: user.username, email: user.email };
    });
  }

  function current() {
    return read(localStorage, SESSION_KEY, null) || read(sessionStorage, SESSION_KEY, null);
  }

  function logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  // Call at the top of pages that need a signed-in user.
  function requireLogin() {
    var user = current();
    if (!user) {
      window.location.replace("index.html");
      return null;
    }
    return user;
  }

  return {
    register: register,
    login: login,
    current: current,
    logout: logout,
    requireLogin: requireLogin
  };
})();
