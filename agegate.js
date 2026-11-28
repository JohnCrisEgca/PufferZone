/* 18+ notice shown once per device on the public pages. */
(function () {
  var KEY = "pz_age_ok";
  try { if (localStorage.getItem(KEY) === "1") return; } catch (e) {}

  var box = document.createElement("div");
  box.id = "ageGate";
  box.className = "age-gate";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "ageTitle");
  box.innerHTML =
    '<div class="age-card">' +
    '<img src="assets/logo.jpg" alt="" width="84" height="84" />' +
    '<h2 id="ageTitle">Are you 18 or older?</h2>' +
    '<p>SmokeZone Puffers sells vape products to <strong>adults only</strong>. Vape products contain nicotine, which is addictive.</p>' +
    '<div class="age-actions">' +
    '<button type="button" class="age-yes" id="ageYes">Yes, I am 18+</button>' +
    '<button type="button" class="age-no" id="ageNo">No</button>' +
    '</div></div>';
  document.body.appendChild(box);
  document.body.style.overflow = "hidden";
  document.getElementById("ageYes").focus();

  document.getElementById("ageYes").addEventListener("click", function () {
    try { localStorage.setItem(KEY, "1"); } catch (e) {}
    document.body.style.overflow = "";
    box.parentNode.removeChild(box);
  });
  document.getElementById("ageNo").addEventListener("click", function () {
    box.querySelector(".age-card").innerHTML =
      '<h2>Sorry</h2><p>You must be 18 years old or above to use this website.</p>';
  });
})();
