/* Forgot-password and reset-password pages. */
(function () {
  var root = document.documentElement;
  try {
    var saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  } catch (e) {}
  var themeBtn = document.getElementById("themeToggle");
  if (themeBtn) themeBtn.addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) {}
  });
  Array.prototype.forEach.call(document.querySelectorAll(".eye[data-target]"), function (eye) {
    eye.addEventListener("click", function () {
      var input = document.getElementById(eye.getAttribute("data-target"));
      var show = input.type === "password";
      input.type = show ? "text" : "password";
      eye.classList.toggle("showing", show);
      eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });

  var errorBox = document.getElementById("formError");
  var okBox = document.getElementById("formSuccess");
  function fail(msg) { okBox.hidden = true; errorBox.textContent = msg; errorBox.hidden = false; }
  function done(msg) { errorBox.hidden = true; okBox.textContent = msg; okBox.hidden = false; }
  function busy(form, on) { var b = form.querySelector(".login-btn"); if (b) b.disabled = on; }

  // ----- Forgot password -----
  var forgot = document.getElementById("forgotForm");
  if (forgot) {
    forgot.addEventListener("submit", function (e) {
      e.preventDefault();
      errorBox.hidden = true;
      busy(forgot, true);
      Auth.requestReset(document.getElementById("fEmail").value).then(function () {
        busy(forgot, false);
        done("If that email has an account, a reset link is on its way. Open the email and tap the link.");
      }, function (err) {
        busy(forgot, false);
        fail(err.message || "Something went wrong. Please try again.");
      });
    });
  }

  // ----- Reset password (the link in the email brings a temporary token in the address) -----
  var reset = document.getElementById("resetForm");
  if (reset) {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    var token = params.get("access_token");
    var problem = params.get("error_description") || "";
    var linkError = document.getElementById("linkError");
    try { window.history.replaceState(null, "", window.location.pathname); } catch (e) {}

    if (!token) {
      linkError.textContent = /expired|invalid/i.test(problem) || params.get("error")
        ? "This reset link has expired or was already used. Please ask for a new one."
        : "This reset link is not valid. Please ask for a new one.";
      linkError.hidden = false;
      var back = document.getElementById("backLink");
      back.href = "forgot.html";
      back.innerHTML = "Get a new reset link &rarr;";
    } else {
      reset.hidden = false;
      reset.addEventListener("submit", function (e) {
        e.preventDefault();
        errorBox.hidden = true;
        var p1 = document.getElementById("newPass").value;
        var p2 = document.getElementById("newPass2").value;
        if (p1 !== p2) { fail("Passwords do not match."); return; }
        busy(reset, true);
        Auth.resetPassword(token, p1).then(function () {
          done("Password changed! Taking you to the login page...");
          setTimeout(function () { window.location.href = "index.html"; }, 1800);
        }, function (err) {
          busy(reset, false);
          fail(err.message || "Something went wrong. Please try again.");
        });
      });
    }
  }
})();
