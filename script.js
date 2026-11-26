(function () {
  var root = document.documentElement;

  // ----- Theme toggle (remembered between visits) -----
  try {
    var saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  } catch (e) {}

  document.getElementById("themeToggle").addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) {}
  });

  // ----- Show / hide password -----
  var pw = document.getElementById("password");
  var eye = document.getElementById("togglePassword");
  eye.addEventListener("click", function () {
    var show = pw.type === "password";
    pw.type = show ? "text" : "password";
    eye.classList.toggle("showing", show);
    eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  // ----- Form submit -----
  var form = document.getElementById("loginForm");
  var errorBox = document.getElementById("formError");

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    errorBox.hidden = true;

    var username = document.getElementById("username").value.trim();
    var password = pw.value;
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
})();
