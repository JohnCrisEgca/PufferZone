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
 *
 * DATABASE MODE (PZ.remote, see db.js): accounts live in Supabase Auth, the role
 * is stored in the database (public.profiles) and can only be set by the shop
 * owner in the Supabase dashboard. The passcode is not used in that mode.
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
    if (PZ.remote) return remoteRegister(data);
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
    if (PZ.remote) return remoteLogin(identifier, password, remember);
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
    if (PZ.remote) return remoteCurrent();
    var s = read(localStorage, SESSION_KEY, null) || read(sessionStorage, SESSION_KEY, null);
    if (!s) return null;
    var rec = users().filter(function (u) { return u.username === s.username; })[0];
    return {
      username: s.username,
      email: s.email,
      role: normRole(rec && rec.role),
      at: s.at
    };
  }

  function normRole(r) { return r === "admin" || r === "staff" ? r : "customer"; }

  // staff = the order desk: orders and restocking, but no prices, sales or users
  function isStaff() {
    var u = current();
    return !!u && u.role === "staff";
  }
  // Manager or staff
  function isDesk() {
    var u = current();
    return !!u && (u.role === "admin" || u.role === "staff");
  }

  function isAdmin() {
    var u = current();
    return !!u && u.role === "admin";
  }

  function setRole(role) {
    if (PZ.remote) throw new Error("The Manager role is set by the shop owner in the database.");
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
    if (PZ.remote) return Promise.reject(new Error("The Manager role is set by the shop owner in the database."));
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
    if (!PZ.remote && current()) setRole("customer");
  }

  // Manager only: the accounts saved on this device. Passwords (salt/hash) are never returned.
  function listUsers() {
    if (!isAdmin()) throw new Error("Only the Manager can see the users list.");
    if (PZ.remote) return remoteUsers.slice();
    return users().map(function (u) {
      return { username: u.username, email: u.email, role: normRole(u.role), createdAt: u.createdAt || 0 };
    }).sort(function (a, b) { return b.createdAt - a.createdAt; });
  }

  function logout() {
    if (PZ.remote) {
      PZ.auth.signOut();
      PZ.clearSession();
      return;
    }
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  // ---------------- Database mode (Supabase) ----------------

  var remoteUsers = [];   // Manager only: every profile, loaded from the database

  function friendly(err) {
    var m = String((err && err.message) || "");
    if (/already registered|already been registered|user_already_exists/i.test(m + (err.code || ""))) return new Error("That email is already registered.");
    if (/invalid login credentials|invalid_credentials/i.test(m + (err.code || ""))) return new Error("Invalid email or password.");
    if (/email not confirmed|email_not_confirmed/i.test(m + (err.code || ""))) return new Error("Please confirm your email first (check your inbox), then log in.");
    if (/database error saving new user/i.test(m)) return new Error("That username or email is already registered.");
    if (/password/i.test(m) && /(short|least|weak|characters)/i.test(m)) return new Error("Password must be at least 8 characters.");
    if (/rate limit|too many/i.test(m)) return new Error("Too many tries. Please wait a few minutes and try again.");
    return err;
  }

  function remoteRegister(data) {
    var username = (data.username || "").trim();
    var email = (data.email || "").trim();
    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
      return Promise.reject(new Error("Username must be 3-30 letters, numbers, dots, dashes or underscores."));
    }
    var weak = passwordProblem(data.password);
    if (weak) return Promise.reject(new Error(weak));
    return PZ.api.rpcPublic("username_available", { p_username: username }).then(function (free) {
      if (free === false) throw new Error("That username is already taken.");
      return PZ.auth.signUp(email, data.password, username);
    }).then(function (res) {
      // With "Confirm email" turned on in Supabase there is no session until the email is confirmed.
      return { username: username, email: email, needsConfirm: !(res && res.access_token) };
    }).catch(function (err) { throw friendly(err); });
  }

  function remoteLogin(identifier, password, remember) {
    var email = (identifier || "").trim();
    if (email.indexOf("@") === -1) {
      return Promise.reject(new Error("Please log in with your email address."));
    }
    var s;
    return PZ.auth.signIn(email, password).then(function (res) {
      s = res;
      return PZ.auth.profile(res.user.id, res.access_token);
    }).then(function (profile) {
      if (!profile) throw new Error("Account not found.");
      s.profile = profile;
      s.user = { id: s.user.id, email: s.user.email };
      PZ.saveSession(s, !!remember);
      return { username: profile.username, email: profile.email };
    }).catch(function (err) { throw friendly(err); });
  }

  function remoteCurrent() {
    var s = PZ.session();
    if (!s || !s.profile) return null;
    return {
      username: s.profile.username,
      email: s.profile.email || (s.user && s.user.email) || "",
      role: normRole(s.profile.role),
      at: s.expires_at
    };
  }

  // Manager: every account, newest first (the database only allows this for the Manager).
  PZ.addLoader(function () {
    if (!PZ.remote || !PZ.session() || !isAdmin()) { remoteUsers = []; return Promise.resolve(); }
    return PZ.api.get("profiles", "select=username,email,role,created_at&order=created_at.desc&limit=5000").then(function (rows) {
      remoteUsers = (rows || []).map(function (u) {
        return { username: u.username, email: u.email, role: normRole(u.role),
                 createdAt: u.created_at ? Date.parse(u.created_at) : 0 };
      });
    });
  });

  // ---- Forgot / reset password (database mode only: it needs email) ----
  function resetUrl() {
    return window.location.href.replace(/[^\/]*([?#].*)?$/, "") + "reset.html";
  }

  function requestReset(email) {
    email = (email || "").trim();
    if (!PZ.remote) return Promise.reject(new Error("Password reset works once the shop database is connected."));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error("Please enter a valid email address."));
    return PZ.auth.recover(email, resetUrl()).catch(function (err) {
      throw friendly(err);
    });
  }

  function passwordProblem(pw) {
    pw = String(pw || "");
    if (pw.length < 8) return "Password must be at least 8 characters.";
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password needs at least one letter and one number.";
    return "";
  }

  function resetPassword(token, password) {
    var bad = passwordProblem(password);
    if (bad) return Promise.reject(new Error(bad));
    if (!PZ.remote) return Promise.reject(new Error("Password reset works once the shop database is connected."));
    return PZ.auth.updatePassword(token, password).then(function () {
      PZ.clearSession();
    }, function (err) {
      if (/same.*password|different from the old/i.test(err.message)) throw new Error("Please choose a password you have not used before.");
      if (/expired|invalid|jwt/i.test(err.message)) throw new Error("This reset link has expired. Please ask for a new one.");
      throw friendly(err);
    });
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
    isStaff: isStaff,
    isDesk: isDesk,
    listUsers: listUsers,
    requestReset: requestReset,
    resetPassword: resetPassword,
    passwordProblem: passwordProblem,
    unlockManager: unlockManager,
    lockManager: lockManager,
    logout: logout,
    requireLogin: requireLogin
  };
})();
