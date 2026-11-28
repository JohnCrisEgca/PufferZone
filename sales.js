/* Manager-only Sales & Customers page. Customers are sent back to the dashboard. */
(function () {
  var user = Auth.current();
  if (!user) return;
  if (!Auth.isAdmin()) { window.location.replace("dashboard.html"); return; }

  function $(id) { return document.getElementById(id); }
  var money = Store.money;
  var esc = App.esc;
  var EMPTY = '<li class="empty" style="display:block;border:0;background:none">';

  function fmtDate(ms) {
    if (!ms) return "";
    try { return new Date(ms).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }); }
    catch (e) { return new Date(ms).toLocaleString(); }
  }

  if (App.remote) {
    $("salesNotice").innerHTML = "Live from the shop database: every customer account, order and payment from <strong>all devices</strong>.";
    $("salesNotice").classList.add("good");
  }

  function render() {
  var r = Orders.report();
  var users = Auth.listUsers();

  $("sEarned").textContent = money(r.earned);
  $("sPieces").textContent = r.soldPieces;
  $("sOrders").textContent = r.soldOrders;
  $("sReserved").textContent = money(r.reservedUnpaid);
  $("sPending").textContent = money(r.pendingTotal);

  $("buyerList").innerHTML = r.customers.length ? r.customers.map(function (c, i) {
    return "<li><div class=\"grow\"><div class=\"name\">" + (i + 1) + ". " + esc(c.username) + "</div>" +
      '<div class="sub">' + esc(c.email) + " &middot; " + c.orders + (c.orders === 1 ? " order" : " orders") +
      " &middot; " + c.pieces + " pcs &middot; last " + esc(fmtDate(c.lastAt)) + "</div></div>" +
      '<strong class="spent">' + esc(money(c.spent)) + "</strong></li>";
  }).join("") : EMPTY + "No paid orders yet.</li>";

  var max = Math.max.apply(null, r.byFlavour.map(function (f) { return f.pieces; }).concat([1]));
  $("flavourBars").innerHTML = r.byFlavour.length ? r.byFlavour.map(function (f) {
    return '<div class="bar-row"><div class="bar-top"><span>' + esc(f.name) + "</span><span>" + f.pieces +
      ' pcs</span></div><div class="bar-track"><div class="bar-fill" style="width:' +
      Math.round(f.pieces / max * 100) + '%"></div></div></div>';
  }).join("") : '<p class="empty">Nothing sold yet.</p>';

  $("salesList").innerHTML = r.sales.length ? r.sales.map(function (o) {
    return "<li><div class=\"grow\"><div class=\"name\">" + esc(Orders.itemsText(o)) + "</div>" +
      '<div class="sub">' + esc(o.username) + " &middot; " + Orders.typeText[o.type] + " &middot; " +
      esc(fmtDate(o.paidAt || o.decidedAt || o.createdAt)) + "</div></div>" +
      '<strong class="spent">' + esc(money(o.total)) + "</strong></li>";
  }).join("") : EMPTY + "No sales yet.</li>";

  // buyers per username, so the users list can show who has bought
  var spent = {};
  r.customers.forEach(function (c) { spent[c.username] = c.spent; });
  $("userCount").textContent = "(" + users.length + ")";
  $("userList").innerHTML = users.length ? users.map(function (u) {
    return "<li><div class=\"grow\"><div class=\"name\">" + esc(u.username) +
      (u.role === "admin" ? ' <span class="role-badge">Manager</span>' : "") + "</div>" +
      '<div class="sub">' + esc(u.email) + (u.createdAt ? " &middot; joined " + esc(fmtDate(u.createdAt)) : "") + "</div></div>" +
      '<strong class="spent">' + (spent[u.username] ? esc(money(spent[u.username])) : "&mdash;") + "</strong></li>";
  }).join("") : EMPTY + "No users yet.</li>";

  $("salesMain").hidden = false;
  }

  // ----- export & backup (the file is made in the browser; nothing is uploaded anywhere) -----
  function fileDate() {
    var d = new Date(), p = function (n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var href = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(href); }, 1000);
  }

  $("exportCsv").addEventListener("click", function () {
    var list = Orders.everyone().slice().reverse(); // oldest first, like a ledger
    // the BOM makes Excel read the peso sign and Filipino names correctly
    download("smokezone-orders-" + fileDate() + ".csv", "\ufeff" + Orders.toCsv(list), "text/csv;charset=utf-8");
    $("exportStatus").textContent = list.length + (list.length === 1 ? " order" : " orders") + " downloaded.";
  });

  $("exportJson").addEventListener("click", function () {
    var data = {
      app: "SmokeZone Puffers",
      exportedAt: new Date().toISOString(),
      note: "Backup of shop records. Payment proof screenshots stay in the database (only their file names are listed).",
      pairDiscount: Orders.pairDiscount(),
      paymentInstructions: Store.payInfo(),
      products: Store.all(),
      orders: Orders.everyone(),
      users: Auth.listUsers().map(function (u) { return { username: u.username, email: u.email, role: u.role, createdAt: u.createdAt }; })
    };
    download("smokezone-backup-" + fileDate() + ".json", JSON.stringify(data, null, 2), "application/json");
    $("exportStatus").textContent = "Backup downloaded. Keep it somewhere safe.";
  });

  // shows the shared data once it has loaded, and again every time it refreshes
  App.ready(render);
})();
