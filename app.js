/* Shared code for the signed-in pages: theme toggle, logout, role-based tabs, helpers. */
var App = (function () {
  var root = document.documentElement;
  var user = typeof Auth !== "undefined" ? Auth.current() : null;
  var isAdmin = !!user && user.role === "admin";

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
    var pending = isAdmin && typeof Orders !== "undefined" ? Orders.pendingCount() : 0;
    var tabs = isAdmin
      ? [["dashboard.html", "Dashboard"], ["products.html", "Products"],
         ["orders.html", "Orders" + (pending ? ' <span class="tab-count">' + pending + "</span>" : "")],
         ["sales.html", "Sales"]]
      : [["dashboard.html", "Dashboard"], ["products.html", "Shop"], ["orders.html", "My Orders"]];

    tabsEl.innerHTML = tabs.map(function (t) {
      return '<a href="' + t[0] + '"' + (t[0] === page ? ' class="active" aria-current="page"' : "") + ">" +
        (t[1].indexOf("<") === -1 ? esc(t[1]) : t[1].replace("&", "&amp;")) + "</a>";
    }).join("");
  }
  renderTabs(); // right away (without the waiting-orders count) ...
  PZ.ready(renderTabs); // ... and again once the shared data has loaded
  PZ.onData(renderTabs);

  // Small "Manager" badge in the top bar
  var actions = document.querySelector(".top-actions");
  if (actions && isAdmin) {
    var badge = document.createElement("span");
    badge.className = "role-badge";
    badge.textContent = "Manager";
    actions.insertBefore(badge, actions.firstChild);
  }

  // Plain-English line about where the data lives (used in notices).
  var remote = !!(typeof PZ !== "undefined" && PZ.remote);

  return { esc: esc, statusText: STATUS_TEXT, user: user, isAdmin: isAdmin, remote: remote, renderTabs: renderTabs,
           // run code once the shared data is loaded, and again every time it refreshes
           ready: function (fn) { PZ.ready(fn); PZ.onData(fn); } };
})();
