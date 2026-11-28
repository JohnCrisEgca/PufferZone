(function () {
  var root = document.documentElement;

  // A password-reset email may land here: pass the secret link on to the reset page.
  if (/type=recovery/.test(window.location.hash)) {
    window.location.replace("reset.html" + window.location.hash);
    return;
  }

  // Already signed in? Go straight to the dashboard.
  if (typeof Auth !== "undefined" && Auth.current()) {
    window.location.replace("dashboard.html");
    return;
  }

  // ----- Theme toggle (remembered between visits) -----
  try {
    var saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  } catch (e) {}

  var themeBtn = document.getElementById("themeToggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
    });
  }

  // ----- Show / hide password (works for every .eye button) -----
  var eyes = document.querySelectorAll(".eye[data-target]");
  Array.prototype.forEach.call(eyes, function (eye) {
    eye.addEventListener("click", function () {
      var input = document.getElementById(eye.getAttribute("data-target"));
      if (!input) return;
      var show = input.type === "password";
      input.type = show ? "text" : "password";
      eye.classList.toggle("showing", show);
      eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });

  var errorBox = document.getElementById("formError");
  var successBox = document.getElementById("formSuccess");

  function showError(msg) {
    if (successBox) successBox.hidden = true;
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }
  function showSuccess(msg) {
    errorBox.hidden = true;
    successBox.textContent = msg;
    successBox.hidden = false;
  }
  function setBusy(form, busy) {
    var btn = form.querySelector(".login-btn");
    if (btn) btn.disabled = busy;
  }

  // In database mode people log in with their email (the username is only a display name).
  if (typeof PZ !== "undefined" && PZ.remote) {
    var idBox = document.getElementById("username");
    if (idBox) { idBox.placeholder = "Email"; idBox.type = "email"; idBox.autocomplete = "email"; }
  }

  // ----- Login form -----
  var loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", function (event) {
      event.preventDefault();
      errorBox.hidden = true;

      var username = document.getElementById("username").value.trim();
      var password = document.getElementById("password").value;
      var remember = document.getElementById("remember").checked;

      if (!username || !password) {
        showError(PZ.remote ? "Please enter your email and password." : "Please enter your username/email and password.");
        return;
      }

      setBusy(loginForm, true);
      Auth.login(username, password, remember)
        .then(function () { window.location.href = "dashboard.html"; })
        .catch(function (err) {
          setBusy(loginForm, false);
          showError(err.message || "Something went wrong. Please try again.");
        });
    });
  }

  // ----- Register form -----
  var registerForm = document.getElementById("registerForm");
  if (registerForm) {
    registerForm.addEventListener("submit", function (event) {
      event.preventDefault();
      errorBox.hidden = true;
      successBox.hidden = true;

      var username = document.getElementById("regUsername").value.trim();
      var email = document.getElementById("regEmail").value.trim();
      var password = document.getElementById("regPassword").value;
      var confirm = document.getElementById("regConfirm").value;
      var agreed = document.getElementById("regAgree").checked;

      if (!username || !email || !password || !confirm) {
        showError("Please fill in all fields.");
        return;
      }
      if (username.length < 3) {
        showError("Username must be at least 3 characters.");
        return;
      }
      if (PZ.remote && !/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
        showError("Username can only use letters, numbers, dots, dashes and underscores (3-30 characters).");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showError("Please enter a valid email address.");
        return;
      }
      var weak = Auth.passwordProblem(password);
      if (weak) {
        showError(weak);
        return;
      }
      if (password !== confirm) {
        showError("Passwords do not match.");
        return;
      }
      if (!agreed) {
        showError("Please confirm that you are of legal age.");
        return;
      }

      setBusy(registerForm, true);
      Auth.register({ username: username, email: email, password: password })
        .then(function (r) {
          var confirmFirst = r && r.needsConfirm;
          showSuccess(confirmFirst
            ? "Account created! Please check your email to confirm it, then log in."
            : "Account created! Taking you to the login page...");
          setTimeout(function () { window.location.href = "index.html"; }, confirmFirst ? 4000 : 1200);
        })
        .catch(function (err) {
          setBusy(registerForm, false);
          showError(err.message || "Something went wrong. Please try again.");
        });
    });
  }
})();
