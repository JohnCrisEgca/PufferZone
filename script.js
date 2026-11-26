(function () {
  var root = document.documentElement;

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
        showError("Please enter your username/email and password.");
        return;
      }

      // TODO: connect this to your website's login system.
      // Example (replace the URL with your own backend endpoint):
      //
      // fetch("/api/login", {
      //   method: "POST",
      //   headers: { "Content-Type": "application/json" },
      //   body: JSON.stringify({ username: username, password: password, remember: remember })
      // })
      //   .then(function (res) { return res.json(); })
      //   .then(function (data) {
      //     if (data.success) window.location.href = "/dashboard";
      //     else showError(data.message || "Invalid username or password.");
      //   })
      //   .catch(function () { showError("Something went wrong. Please try again."); });

      console.log("Login submitted for:", username, "(remember:", remember + ")");
      showError("Login form works, but it is not connected to a backend yet.");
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
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showError("Please enter a valid email address.");
        return;
      }
      if (password.length < 8) {
        showError("Password must be at least 8 characters.");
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

      // TODO: connect this to your website's registration system.
      // Example (replace the URL with your own backend endpoint):
      //
      // fetch("/api/register", {
      //   method: "POST",
      //   headers: { "Content-Type": "application/json" },
      //   body: JSON.stringify({ username: username, email: email, password: password })
      // })
      //   .then(function (res) { return res.json(); })
      //   .then(function (data) {
      //     if (data.success) window.location.href = "index.html";
      //     else showError(data.message || "Could not create your account.");
      //   })
      //   .catch(function () { showError("Something went wrong. Please try again."); });

      console.log("Register submitted for:", username, email);
      showSuccess("Form works, but it is not connected to a backend yet, so no account was created.");
    });
  }
})();
