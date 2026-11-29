(function () {
  var user = Auth.current();
  if (!user) return;
  var isAdmin = user.role === "admin";
  var isDesk = isAdmin || user.role === "staff"; // staff see orders and restocking, not prices, sales or payment settings

  function $(id) { return document.getElementById(id); }
  function show(id, on) { $(id).hidden = !on; }

  $("userName").textContent = user.username;
  $("today").textContent = new Date().toLocaleDateString("en-PH", {
    weekday: "long", year: "numeric", month: "long", day: "numeric"
  });

  // ----- Coming Soon poster: tap to enlarge -----
  var box = $("lightbox");
  function openBox() {
    if (typeof box.showModal === "function") box.showModal(); else box.setAttribute("open", "");
  }
  function closeBox() {
    if (typeof box.close === "function") box.close(); else box.removeAttribute("open");
  }
  $("comingBtn").addEventListener("click", openBox);
  $("lightboxClose").addEventListener("click", closeBox);
  $("lightboxScroll").addEventListener("click", function (e) { if (e.target === this) closeBox(); });

  function thumb(p) {
    return p.image ? '<img class="thumb" src="' + App.esc(p.image) + '" alt="" />' : "";
  }

  // ----- Manager view -----
  function renderAdmin() {
    (isAdmin ? ["pendingPanel", "restockPanel", "categoryPanel", "payPanel"] : ["pendingPanel", "restockPanel"]).forEach(function (id) { show(id, true); });
    var pt = $("payText");
    if (isAdmin && !payDirty && document.activeElement !== pt) pt.value = Store.payInfo();
    var items = Store.all();

    // Orders waiting
    var pending = Orders.everyone().filter(function (o) { return o.status === "pending"; });
    $("pendingList").innerHTML = pending.length ? pending.slice(0, 3).map(function (o) {
      return '<li><div class="grow"><div class="name">' + App.esc(Orders.itemsText(o)) + "</div>" +
        '<div class="sub">' + App.esc(o.username) + " &middot; " + App.esc(Store.money(o.total)) + "</div></div>" +
        '<span class="badge type-' + o.type + '">' + Orders.typeText[o.type] + "</span></li>";
    }).join("") : '<li class="empty" style="display:block;border:0;background:none">No orders waiting.</li>';

    // Restock list: sold out first, then lowest stock
    var needs = items.filter(function (p) { return Store.status(p) !== "in"; })
      .sort(function (a, b) { return a.stock - b.stock; });

    $("restockList").innerHTML = needs.length ? needs.map(function (p) {
      var s = Store.status(p);
      return '<li>' + thumb(p) +
        '<div class="grow"><div class="name">' + App.esc(p.name) + "</div>" +
        '<div class="sub">' + p.stock + " left &middot; reorder at " + p.reorder + "</div></div>" +
        '<span class="badge ' + s + '">' + App.statusText[s] + "</span>" +
        '<button class="btn-small" type="button" data-restock="' + App.esc(p.id) + '">+10</button>' +
        "</li>";
    }).join("") : '<li class="empty" style="display:block;border:0;background:none">Everything is well stocked.</li>';

    // Stock by category
    var cats = {};
    items.forEach(function (p) { cats[p.category] = (cats[p.category] || 0) + p.stock; });
    var names = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; });
    var max = Math.max.apply(null, names.map(function (n) { return cats[n]; }).concat([1]));

    $("categoryBars").innerHTML = names.length ? names.map(function (n) {
      return '<div class="bar-row"><div class="bar-top"><span>' + App.esc(n) + "</span><span>" +
        cats[n] + ' units</span></div><div class="bar-track"><div class="bar-fill" style="width:' +
        Math.round((cats[n] / max) * 100) + '%"></div></div></div>';
    }).join("") : '<p class="empty">No products yet.</p>';
  }

  var payDirty = false;
  $("payText").addEventListener("input", function () { payDirty = true; $("payStatus").textContent = ""; });
  $("paySave").addEventListener("click", function () {
    var btn = this;
    btn.disabled = true;
    $("payStatus").textContent = "Saving...";
    Store.setPayInfo($("payText").value).then(function (v) {
      payDirty = false;
      $("payText").value = v;
      $("payStatus").textContent = v ? "Saved. Customers will see it." : "Saved (nothing will be shown).";
      btn.disabled = false;
    }, function (err) {
      $("payStatus").textContent = err.message;
      btn.disabled = false;
    });
  });

  // ----- Customer view -----
  function renderCustomer() {
    var pay = App.payHtml();
    $("howToPayPanel").innerHTML = pay;
    show("howToPayPanel", !!pay);
    show("availablePanel", true);
    show("myOrdersPanel", true);

    var promo = Orders.promoHtml();
    if (promo) { $("dashPromo").innerHTML = promo; $("dashPromo").hidden = false; }

    var avail = Store.all().filter(function (p) { return p.stock > 0; });
    $("availableList").innerHTML = avail.length ? avail.map(function (p) {
      return '<li>' + thumb(p) + '<div class="grow"><div class="name">' + App.esc(p.name) + "</div>" +
        '<div class="sub">' + App.esc(Store.money(p.price)) + " &middot; " + p.stock + " available</div></div>" +
        '<a class="btn-small" href="products.html">Buy / Reserve</a></li>';
    }).join("") : '<li class="empty" style="display:block;border:0;background:none">Everything is sold out right now. Check back soon!</li>';

    var mine = Orders.mine(user.username).slice(0, 3);
    $("myOrdersList").innerHTML = mine.length ? mine.map(function (o) {
      return '<li><div class="grow"><div class="name">' + App.esc(Orders.itemsText(o)) + "</div>" +
        '<div class="sub">' + Orders.typeText[o.type] + " &middot; " + App.esc(Store.money(o.total)) + "</div></div>" +
        '<span class="badge ' + o.status + '">' + Orders.statusText[o.status] + "</span></li>";
    }).join("") : '<li class="empty" style="display:block;border:0;background:none">You have no orders yet.</li>';
  }

  // ----- Footer: Manager unlock / lock -----
  function renderFooter() {
    var html = App.remote
      ? "Connected to the shop database. Products, stock and orders are the same on every device.<br />"
      : "Products, stock and orders are saved in this browser only (demo).<br />";
    if (App.remote) {
      // the Manager role is set in the database, so there is nothing to unlock or reset here
    } else if (isAdmin) {
      html += '<button class="link-btn" id="lockLink" type="button">Lock Manager access on this device</button>' +
        ' &middot; <button class="link-btn" id="resetData" type="button">Reset to starting products</button>';
    } else {
      html += '<button class="link-btn" id="managerLink" type="button">Manager? Unlock Manager access</button>';
    }
    var chat = (window.PZ_CONFIG && PZ_CONFIG.managerChatUrl) || "";
    if (chat && !isDesk) {
      html += '<a class="link-btn" id="chatLink" href="' + App.esc(chat) + '" target="_blank" rel="noopener">Message the shop on Messenger</a><br />';
    }
    $("footerNote").innerHTML = html;

    var lock = $("lockLink");
    if (lock) lock.addEventListener("click", function () { Auth.lockManager(); window.location.reload(); });

    var reset = $("resetData");
    if (reset) reset.addEventListener("click", function () {
      if (confirm("Replace all products with the starting list? Your changes will be lost.")) {
        Store.reset();
        window.location.reload();
      }
    });

    var open = $("managerLink");
    if (open) open.addEventListener("click", function () {
      $("mgrError").hidden = true;
      $("mgrCode").value = "";
      var d = $("managerDialog");
      if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
      $("mgrCode").focus();
    });
  }

  // Manager dialog
  var mgrDialog = $("managerDialog");
  $("mgrCancel").addEventListener("click", function () {
    if (typeof mgrDialog.close === "function") mgrDialog.close(); else mgrDialog.removeAttribute("open");
  });
  $("managerForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = this.querySelector("button[type=submit]");
    btn.disabled = true;
    Auth.unlockManager($("mgrCode").value)
      .then(function () { window.location.reload(); })
      .catch(function (err) {
        btn.disabled = false;
        $("mgrError").textContent = err.message || "Something went wrong.";
        $("mgrError").hidden = false;
      });
  });

  // Manager: quick +10 restock
  $("restockList").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-restock]");
    if (!btn || !isDesk) return;
    btn.disabled = true;
    Store.adjustStock(btn.getAttribute("data-restock"), 10).then(renderAdmin, function (err) {
      btn.disabled = false;
      alert(err.message);
    });
  });

  renderFooter();
  // shows the shared data once it has loaded, and again every time it refreshes
  App.ready(function () { if (isDesk) renderAdmin(); else renderCustomer(); });
})();
