/* Shared code for the signed-in pages: theme toggle, logout, role-based tabs, helpers. */
var App = (function () {
  var root = document.documentElement;
  var user = typeof Auth !== "undefined" ? Auth.current() : null;
  var isAdmin = !!user && user.role === "admin";
  var isStaff = !!user && user.role === "staff";
  var isDesk = isAdmin || isStaff; // Manager or staff: they work with the shop's orders and stock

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

  var logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      Auth.logout();
      window.location.href = "index.html";
    });
  }

  // Escape text before putting it into innerHTML.
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var STATUS_TEXT = { in: "In stock", low: "Low stock", out: "Sold out" };

  // ----- Tabs: the Manager and customers see different pages -----
  var tabsEl = document.getElementById("tabs");
  function renderTabs() {
    if (!tabsEl || !user) return;
    var page = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    var pending = isDesk && typeof Orders !== "undefined" ? Orders.pendingCount() : 0;
    var unseen = isDesk ? 0 : unseenOrders().length;
    var ordersTab = ["orders.html", "Orders" + (pending ? ' <span class="tab-count">' + pending + "</span>" : "")];
    var tabs = isStaff
      ? [["dashboard.html", "Dashboard"], ["products.html", "Products"], ordersTab]
      : isAdmin
      ? [["dashboard.html", "Dashboard"], ["products.html", "Products"], ordersTab, ["sales.html", "Sales"]]
      : [["dashboard.html", "Dashboard"], ["products.html", "Shop"],
         ["orders.html", "My Orders" + (unseen ? ' <span class="tab-count">' + unseen + "</span>" : "")]];

    tabsEl.innerHTML = tabs.map(function (t) {
      return '<a href="' + t[0] + '"' + (t[0] === page ? ' class="active" aria-current="page"' : "") + ">" +
        (t[1].indexOf("<") === -1 ? esc(t[1]) : t[1].replace("&", "&amp;")) + "</a>";
    }).join("");
  }

  // ----- Customer notifications: your order was confirmed / cancelled / paid -----
  // "Seen" is remembered on this device. A phone that never saw the order before only
  // announces changes from the last 24 hours, so old orders do not flood the screen.
  var seenKey = user && !isDesk ? "pz_seen_" + String(user.username).toLowerCase() : "";
  var pageName = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();

  function readSeen() {
    try { return JSON.parse(localStorage.getItem(seenKey) || "null"); } catch (e) { return null; }
  }
  function statusKey(o) { return o.status === "confirmed" && o.paidAt ? "paid" : o.status; }

  function unseenOrders() {
    if (!seenKey || typeof Orders === "undefined") return [];
    var seen = readSeen();
    var hasBaseline = !!seen;
    seen = seen || {};
    var cutoff = Date.now() - 86400000;
    return Orders.mine(user.username).filter(function (o) {
      var k = statusKey(o);
      if (k === "pending" || seen[o.id] === k) return false;
      if (!hasBaseline && Math.max(o.paidAt || 0, o.decidedAt || 0) < cutoff) return false;
      return true;
    });
  }

  function markSeen() {
    if (!seenKey || typeof Orders === "undefined") return;
    var map = {};
    Orders.mine(user.username).forEach(function (o) { map[o.id] = statusKey(o); });
    try { localStorage.setItem(seenKey, JSON.stringify(map)); } catch (e) {}
    refreshUi();
  }

  var NOTICE_TEXT = {
    confirmed: function (o) { return (o.type === "reserve" ? "Your reservation is confirmed: " : "Your order is confirmed: "); },
    paid: function () { return "Payment received. Thank you! "; },
    cancelled: function (o) { return (o.type === "reserve" ? "Your reservation was cancelled: " : "Your order was cancelled: "); }
  };

  function renderNotices() {
    var main = document.querySelector("main");
    if (!main || !seenKey) return;
    var bar = document.getElementById("noticeBar");
    var list = pageName === "orders.html" ? [] : unseenOrders();
    if (!list.length) { if (bar) bar.parentNode.removeChild(bar); return; }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "noticeBar";
      bar.className = "notice-bar";
      bar.setAttribute("role", "status");
      bar.addEventListener("click", function (e) { if (e.target.closest("[data-dismiss]")) markSeen(); });
      main.insertBefore(bar, main.firstChild);
    }
    bar.innerHTML = '<div class="nb-lines">' + list.slice(0, 3).map(function (o) {
      var k = statusKey(o);
      return '<div class="nb-line ' + k + '">' + esc((NOTICE_TEXT[k] || function () { return ""; })(o) + Orders.itemsText(o)) + "</div>";
    }).join("") + (list.length > 3 ? '<div class="nb-line">+ ' + (list.length - 3) + " more</div>" : "") +
      '<a href="orders.html">View my orders</a></div>' +
      '<button type="button" data-dismiss aria-label="Dismiss">&times;</button>';
  }

  function refreshUi() { renderTabs(); renderNotices(); }

  renderTabs(); // right away (without the counts) ...
  PZ.ready(refreshUi); // ... and again once the shared data has loaded
  PZ.onData(refreshUi);

  // Small "Manager" badge in the top bar
  var actions = document.querySelector(".top-actions");
  if (actions && isDesk) {
    var badge = document.createElement("span");
    badge.className = "role-badge";
    badge.textContent = isStaff ? "Staff" : "Manager";
    actions.insertBefore(badge, actions.firstChild);
  }

  // Links to the information pages at the bottom of every signed-in page
  (function () {
    var main = document.querySelector("main");
    if (!main || document.getElementById("legalLinks")) return;
    var p = document.createElement("p");
    p.id = "legalLinks";
    p.className = "demo-note";
    p.innerHTML = '<a href="about.html">About &amp; FAQ</a> &bull; <a href="terms.html">Terms</a> &bull; <a href="privacy.html">Privacy</a>' +
      (window.PZ_CONFIG && PZ_CONFIG.managerChatUrl
        ? ' &bull; <a href="' + esc(PZ_CONFIG.managerChatUrl) + '" target="_blank" rel="noopener">Contact us</a>' : "");
    main.appendChild(p);
  })();

  // "How to pay" box (text written by the Manager). Empty string when nothing is set.
  function payHtml() {
    var text = typeof Store !== "undefined" ? Store.payInfo() : "";
    if (!text) return "";
    return '<div class="pay-box"><strong>How to pay</strong><div class="pay-text">' + esc(text) + "</div></div>";
  }

  // Plain-English line about where the data lives (used in notices).
  var remote = !!(typeof PZ !== "undefined" && PZ.remote);

  return { esc: esc, statusText: STATUS_TEXT, user: user, isAdmin: isAdmin, isStaff: isStaff, isDesk: isDesk, remote: remote, renderTabs: renderTabs, markSeen: markSeen, payHtml: payHtml,
           // run code once the shared data is loaded, and again every time it refreshes
           ready: function (fn) { PZ.ready(fn); PZ.onData(fn); } };
})();
