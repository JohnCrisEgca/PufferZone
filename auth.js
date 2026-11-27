/*
 * DEMO authentication - runs only in the visitor's own browser.
 *
 * Accounts, sessions and roles are kept in localStorage/sessionStorage, so:
 *   - an account created on one phone/computer does NOT exist on another device
 *   - the "Manager" role is only a screen-level switch on THIS device; it is not
 *     real security, because anyone can edit their own browser's storage
 *
 * It is fine for trying out the design. Before real customers or real stock
 * data go through this site, replace register()/login()/current()/logout() and
 * the manager functions with a real backend (Supabase, Firebase, your own
 * server, etc.) where the role is checked on the server.
 *
 * Roles: "customer" (default for every new account) and "admin" (the Manager).
 * An account becomes Manager by entering the Manager passcode (see config.js).
 */
var Auth = (function () {
  var USERS_KEY = "pz_users";
  var SESSION_KEY = "pz_session";
  var TRIES_KEY = "pz_mgr_tries";
  var MAX_TRIES = 5;
  var COOLDOWN_MS = 5 * 60 * 1000;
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
      // every new account is a customer; only the Manager passcode can change that
      list.push({ username: username, email: email, salt: salt, hash: hash, role: "customer", createdAt: Date.now() });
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

  // The signed-in user, with their current role read from the account record.
  function current() {
    var s = read(localStorage, SESSION_KEY, null) || read(sessionStorage, SESSION_KEY, null);
    if (!s) return null;
    var rec = users().filter(function (u) { return u.username === s.username; })[0];
    return {
      username: s.username,
      email: s.email,
      role: rec && rec.role === "admin" ? "admin" : "customer",
      at: s.at
    };
  }

  function isAdmin() {
    var u = current();
    return !!u && u.role === "admin";
  }

  function setRole(role) {
    var s = current();
    if (!s) throw new Error("Please log in first.");
    var list = users();
    var rec = list.filter(function (u) { return u.username === s.username; })[0];
    if (!rec) throw new Error("Account not found on this device.");
    rec.role = role;
    saveUsers(list);
  }

  // Passcodes are typed in many ways: ignore case, dashes and spaces.
  function normalizeCode(code) {
    return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function minutesLeft(tries) {
    return Math.max(1, Math.ceil((tries.until - Date.now()) / 60000));
  }

  // Turn the signed-in account into the Manager by entering the Manager passcode.
  function unlockManager(code) {
    if (!current()) return Promise.reject(new Error("Please log in first."));
    var cfg = window.PZ_CONFIG || {};
    if (!cfg.managerSalt || !cfg.managerHash) {
      return Promise.reject(new Error("Manager access is not set up for this site."));
    }

    var tries = read(localStorage, TRIES_KEY, { count: 0, until: 0 });
    if (tries.until && tries.until > Date.now()) {
      return Promise.reject(new Error("Too many wrong tries. Please wait " + minutesLeft(tries) + " minute(s)."));
    }

    var clean = normalizeCode(code);
    if (!clean) return Promise.reject(new Error("Please enter the Manager passcode."));

    return hashPassword(clean, cfg.managerSalt).then(function (hash) {
      if (hash !== cfg.managerHash) {
        tries.count = (tries.count || 0) + 1;
        if (tries.count >= MAX_TRIES) { tries.until = Date.now() + COOLDOWN_MS; tries.count = 0; }
        try { localStorage.setItem(TRIES_KEY, JSON.stringify(tries)); } catch (e) {}
        throw new Error("Wrong Manager passcode.");
      }
      try { localStorage.removeItem(TRIES_KEY); } catch (e) {}
      setRole("admin");
      return true;
    });
  }

  // Switch this account back to a customer on this device.
  function lockManager() {
    if (current()) setRole("customer");
  }

  // Manager only: the accounts saved on this device. Passwords (salt/hash) are never returned.
  function listUsers() {
    if (!isAdmin()) throw new Error("Only the Manager can see the users list.");
    return users().map(function (u) {
      return { username: u.username, email: u.email, role: u.role === "admin" ? "admin" : "customer", createdAt: u.createdAt || 0 };
    }).sort(function (a, b) { return b.createdAt - a.createdAt; });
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
    isAdmin: isAdmin,
    listUsers: listUsers,
    unlockManager: unlockManager,
    lockManager: lockManager,
    logout: logout,
    requireLogin: requireLogin
  };
})();
