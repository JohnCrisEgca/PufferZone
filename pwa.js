/* Makes the website installable as an app (free, no store needed) and adds an
   "Install app" button. Works on Android (Chrome) and iPhone (Safari). */
(function () {
  "use strict";

  // 1) Register the service worker (needed for Android to offer a real install).
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }

  // 2) Already running as an installed app? Then there is nothing to offer.
  function isStandalone() {
    try {
      return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    } catch (e) { return false; }
  }
  if (isStandalone()) return;

  var ua = navigator.userAgent || "";
  var isIOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var isAndroid = /android/i.test(ua);
  var deferred = null;

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
  });
  window.addEventListener("appinstalled", function () {
    var box = document.getElementById("pzInstall");
    if (box) box.remove();
  });

  var css = document.createElement("style");
  css.textContent =
    "#pzInstall{margin:14px auto 4px;max-width:420px;text-align:center}" +
    "#pzInstall button.pz-btn{font:inherit;font-weight:700;font-size:.95rem;cursor:pointer;color:#fff;border:0;border-radius:999px;padding:11px 22px;background:linear-gradient(135deg,#ff2e93,#8a4bff);box-shadow:0 6px 18px rgba(138,75,255,.35)}" +
    "#pzInstall .pz-help{margin-top:12px;padding:14px 16px;border-radius:16px;text-align:left;font-size:.9rem;line-height:1.5;border:1px solid rgba(138,75,255,.45);color:#f4f3ff;background:rgba(30,22,60,.92)}" +
    "html[data-theme=\"light\"] #pzInstall .pz-help{color:#241a4d;background:rgba(255,255,255,.95)}" +
    "#pzInstall .pz-help ol{margin:8px 0 0 20px;padding:0}" +
    "#pzInstall .pz-help[hidden]{display:none}";
  document.head.appendChild(css);

  function steps() {
    if (isIOS) {
      return "<strong>Sa iPhone (gamitin ang Safari):</strong><ol>" +
        "<li>Pindutin ang <b>Share</b> button (parisukat na may arrow paitaas).</li>" +
        "<li>Piliin ang <b>Add to Home Screen</b>.</li>" +
        "<li>Pindutin ang <b>Add</b>.</li></ol>";
    }
    return "<strong>Sa Android (gamitin ang Chrome):</strong><ol>" +
      "<li>Pindutin ang <b>&#8942;</b> menu sa taas-kanan.</li>" +
      "<li>Piliin ang <b>Install app</b> o <b>Add to Home screen</b>.</li>" +
      "<li>Pindutin ang <b>Install</b>.</li></ol>";
  }

  function build() {
    if (document.getElementById("pzInstall")) return true;
    var anchor = document.getElementById("legalLinks") || document.querySelector(".owner-line") || document.querySelector(".legal-links");
    if (!anchor) return false;
    var box = document.createElement("div");
    box.id = "pzInstall";
    box.innerHTML = '<button type="button" class="pz-btn">📲 I-install ang app</button><div class="pz-help" hidden></div>';
    anchor.parentNode.insertBefore(box, anchor);
    var btn = box.querySelector("button");
    var help = box.querySelector(".pz-help");
    btn.addEventListener("click", function () {
      if (deferred) {
        var d = deferred;
        deferred = null;
        d.prompt();
        d.userChoice.then(function (c) { if (c && c.outcome === "accepted") box.remove(); }).catch(function () {});
        return;
      }
      help.innerHTML = steps();
      help.hidden = !help.hidden;
    });
    return true;
  }

  function start() {
    if (!(isIOS || isAndroid)) {
      // On a computer the browser has its own install icon in the address bar; keep the page clean.
      window.addEventListener("beforeinstallprompt", function () { build(); });
      return;
    }
    if (!build()) setTimeout(build, 900);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
