(function () {
  var user = Auth.current();
  if (!user) return;
  var isAdmin = user.role === "admin";

  function $(id) { return document.getElementById(id); }

  var listEl = $("productList");
  var emptyEl = $("empty");
  var countEl = $("count");
  var searchEl = $("search");
  var catFilter = $("categoryFilter");
  var statusFilter = $("statusFilter");

  var dialog = $("productDialog");
  var form = $("productForm");
  var dialogTitle = $("dialogTitle");
  var dialogError = $("dialogError");
  var editingId = null;

  function openModal(d) {
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
  }
  function closeModal(d) {
    if (typeof d.close === "function") d.close(); else d.removeAttribute("open");
  }

  // ---------- Filters ----------
  if (isAdmin) {
    $("addBtn").hidden = false;
    var params = new URLSearchParams(window.location.search);
    if (["in", "low", "out"].indexOf(params.get("status")) !== -1) statusFilter.value = params.get("status");
  } else {
    // Customers only care whether a flavour is available or sold out.
    statusFilter.innerHTML = '<option value="">All flavours</option>' +
      '<option value="avail">Available now</option><option value="out">Sold out</option>';
  }

  function hue(text) {
    var h = 0;
    for (var i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
    return h;
  }

  function fillCategories() {
    var cats = {};
    Store.all().forEach(function (p) { cats[p.category] = true; });
    var names = Object.keys(cats).sort();

    var current = catFilter.value;
    catFilter.innerHTML = '<option value="">All categories</option>' + names.map(function (n) {
      return '<option value="' + App.esc(n) + '">' + App.esc(n) + "</option>";
    }).join("");
    if (names.indexOf(current) !== -1) catFilter.value = current;

    $("categoryList").innerHTML = names.map(function (n) {
      return '<option value="' + App.esc(n) + '"></option>';
    }).join("");
  }

  function matches(p) {
    var q = searchEl.value.trim().toLowerCase();
    var cat = catFilter.value;
    var st = statusFilter.value;
    if (cat && p.category !== cat) return false;
    if (st === "avail") { if (p.stock <= 0) return false; }
    else if (st && Store.status(p) !== st) return false;
    if (q && (p.name + " " + p.category + " " + p.sku).toLowerCase().indexOf(q) === -1) return false;
    return true;
  }

  function iconHtml(p) {
    return p.image
      ? '<div class="p-icon has-img"><img src="' + App.esc(p.image) + '" alt="" loading="lazy" /></div>'
      : '<div class="p-icon" style="--h:' + hue(p.category) + '">' + App.esc(p.name.charAt(0).toUpperCase()) + "</div>";
  }

  // ---------- Manager card: edit stock, edit, delete ----------
  function adminCard(p) {
    var s = Store.status(p);
    return '<li class="product' + (s === "out" ? " soldout" : "") + '" data-id="' + App.esc(p.id) + '">' + iconHtml(p) +
      '<div class="p-main"><h3>' + App.esc(p.name) + "</h3>" +
      '<p class="p-meta">' + App.esc(p.category) + " &middot; " + App.esc(p.sku) + "</p>" +
      '<p class="p-price">' + App.esc(Store.money(p.price)) + "</p></div>" +
      '<div class="p-bottom">' +
        '<div class="qty">' +
          '<button type="button" data-act="dec" aria-label="Decrease stock">&minus;</button>' +
          '<span class="num">' + p.stock + "</span>" +
          '<button type="button" data-act="inc" aria-label="Increase stock">+</button>' +
        "</div>" +
        (s === "out" ? "" : '<span class="badge ' + s + '">' + App.statusText[s] + "</span>") +
        '<div class="p-actions">' +
          '<button class="btn-small" type="button" data-act="edit">Edit</button>' +
          '<button class="btn-small danger" type="button" data-act="del">Delete</button>' +
        "</div>" +
      "</div>" +
      (s === "out" ? '<div class="sold-banner">SOLD OUT</div>' : "") +
      "</li>";
  }

  // ---------- Customer card: Buy / Reserve only (no stock controls) ----------
  function shopCard(p) {
    var sold = p.stock <= 0;
    var s = Store.status(p);
    var availText = s === "low" ? "Only " + p.stock + " left!" : p.stock + " available";
    return '<li class="product' + (sold ? " soldout" : "") + '" data-id="' + App.esc(p.id) + '">' + iconHtml(p) +
      '<div class="p-main"><h3>' + App.esc(p.name) + "</h3>" +
      '<p class="p-meta">' + App.esc(p.category) + "</p>" +
      '<p class="p-price">' + App.esc(Store.money(p.price)) + "</p></div>" +
      (sold ? '<div class="sold-banner">SOLD OUT</div>' :
        '<div class="p-bottom">' +
          '<span class="avail">' + App.esc(availText) + "</span>" +
          '<div class="buy-actions">' +
            '<button class="btn-reserve" type="button" data-act="reserve">Reserve</button>' +
            '<button class="btn-buy" type="button" data-act="buy">Buy</button>' +
          "</div>" +
        "</div>") +
      "</li>";
  }

  function render() {
    var items = Store.all().filter(matches);
    countEl.textContent = items.length + (items.length === 1 ? " product" : " products");
    emptyEl.hidden = items.length > 0;
    listEl.innerHTML = items.map(isAdmin ? adminCard : shopCard).join("");
  }

  // ---------- Manager actions ----------
  function openDialog(product) {
    editingId = product ? product.id : null;
    dialogTitle.textContent = product ? "Edit Product" : "Add Product";
    dialogError.hidden = true;
    $("fName").value = product ? product.name : "";
    $("fCategory").value = product ? product.category : "";
    $("fPrice").value = product ? product.price : "";
    $("fStock").value = product ? product.stock : "";
    $("fReorder").value = product ? product.reorder : 10;
    $("fSku").value = product ? product.sku : "";
    openModal(dialog);
    $("fName").focus();
  }

  function showDialogError(msg) {
    dialogError.textContent = msg;
    dialogError.hidden = false;
  }

  // ---------- Customer: Buy / Reserve dialog ----------
  var orderDlg = $("orderDialog");
  var orderBody = $("orderBody");
  var state = null; // { product, type, qty }

  function chatUrl() {
    return (window.PZ_CONFIG && PZ_CONFIG.managerChatUrl) || "";
  }

  function renderOrderForm(error) {
    var p = state.product;
    var label = Orders.typeText[state.type];
    var blurb = state.type === "buy"
      ? "Send a request to buy this flavour. The Manager will confirm your order."
      : "Ask the Manager to reserve this flavour for you. The Manager will confirm your reservation.";

    orderBody.innerHTML =
      "<h2>" + label + "</h2>" +
      '<div class="order-summary">' +
        (p.image ? '<img src="' + App.esc(p.image) + '" alt="" />' : "") +
        '<div><div class="t">' + App.esc(p.name) + '</div><div class="s">' + App.esc(Store.money(p.price)) +
        " each &middot; " + p.stock + " available</div></div></div>" +
      '<p class="notice">' + blurb + "</p>" +
      '<label>Quantity</label>' +
      '<div class="stepper">' +
        '<button type="button" id="qMinus" aria-label="Less">&minus;</button>' +
        '<span class="num" id="qNum">' + state.qty + "</span>" +
        '<button type="button" id="qPlus" aria-label="More">+</button>' +
      "</div>" +
      '<label>Note for the Manager (optional)' +
        '<input type="text" id="oNote" maxlength="200" autocomplete="off" placeholder="e.g. pick-up time" />' +
      "</label>" +
      '<p class="order-total" id="oTotal">Total: ' + App.esc(Store.money(p.price * state.qty)) + "</p>" +
      '<p class="error" id="oError" role="alert"' + (error ? "" : " hidden") + ">" + App.esc(error || "") + "</p>" +
      '<div class="modal-actions">' +
        '<button class="btn-small" type="button" id="oCancel">Cancel</button>' +
        '<button class="btn-primary" type="button" id="oConfirm">Confirm ' + label + "</button>" +
      "</div>";

    $("qMinus").addEventListener("click", function () { setQty(state.qty - 1); });
    $("qPlus").addEventListener("click", function () { setQty(state.qty + 1); });
    $("oCancel").addEventListener("click", function () { closeModal(orderDlg); });
    $("oConfirm").addEventListener("click", confirmOrder);
  }

  function setQty(n) {
    state.qty = Math.max(1, Math.min(state.product.stock, n));
    $("qNum").textContent = state.qty;
    $("oTotal").textContent = "Total: " + Store.money(state.product.price * state.qty);
  }

  function openOrder(id, type) {
    var p = Store.get(id);
    if (!p || p.stock <= 0) { render(); return; }
    state = { product: p, type: type, qty: 1 };
    renderOrderForm();
    openModal(orderDlg);
  }

  function confirmOrder() {
    var note = $("oNote").value;
    var fresh = Store.get(state.product.id);
    var order;
    try {
      order = Orders.place(user, fresh, state.qty, state.type, note);
    } catch (err) {
      state.product = fresh || state.product;
      if (fresh) state.qty = Math.max(1, Math.min(fresh.stock, state.qty));
      renderOrderForm(err.message);
      render();
      return;
    }
    renderOrderDone(order);
    render();
  }

  function renderOrderDone(order) {
    var url = chatUrl();
    var channel = url
      ? '<p class="notice">Last step: tap <strong>Send to manager</strong> so the Manager receives your ' +
        Orders.typeText[order.type].toLowerCase() + ' request. Your order text is copied &mdash; paste it in the chat.</p>'
      : '<p class="notice">Demo mode: this order is saved on this device only. It has <strong>not</strong> been sent to the shop yet.</p>';

    orderBody.innerHTML =
      "<h2>" + (order.type === "buy" ? "Order saved" : "Reservation saved") + "</h2>" +
      '<p class="order-total">' + order.qty + " x " + App.esc(order.productName) + "<br />" +
        App.esc(Store.money(order.total)) + " &middot; Pending</p>" +
      channel +
      '<p class="notice good" id="sentMsg" hidden>Order text copied. Paste it in the chat.</p>' +
      '<div class="modal-actions stack">' +
        (url ? '<button class="btn-primary" type="button" id="sendBtn">Send to manager</button>' : "") +
        '<a class="btn-small" href="orders.html" style="text-align:center;line-height:46px;text-decoration:none">View my orders</a>' +
        '<button class="btn-small" type="button" id="doneBtn">Close</button>' +
      "</div>";

    $("doneBtn").addEventListener("click", function () { closeModal(orderDlg); });
    var send = $("sendBtn");
    if (send) send.addEventListener("click", function () {
      try { navigator.clipboard.writeText(Orders.summary(order)); } catch (e) {}
      $("sentMsg").hidden = false;
      window.open(url, "_blank", "noopener");
    });
  }

  // ---------- Events ----------
  listEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    var row = e.target.closest(".product");
    if (!btn || !row) return;
    var id = row.getAttribute("data-id");
    var act = btn.getAttribute("data-act");

    if (!isAdmin) {
      if (act === "buy" || act === "reserve") openOrder(id, act);
      return; // customers have no other controls
    }

    try {
      if (act === "inc") Store.adjustStock(id, 1);
      else if (act === "dec") Store.adjustStock(id, -1);
      else if (act === "edit") {
        var p = Store.get(id);
        if (p) openDialog(p);
        return;
      } else if (act === "del") {
        var target = Store.get(id);
        if (target && confirm('Delete "' + target.name + '"?')) Store.remove(id);
        else return;
        fillCategories();
      }
    } catch (err) { alert(err.message); return; }
    render();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("fName").value.trim();
    var price = $("fPrice").value;
    var stock = $("fStock").value;

    if (!name) { showDialogError("Please enter a product name."); return; }
    if (price === "" || Number(price) < 0) { showDialogError("Please enter a valid price."); return; }
    if (stock === "" || Number(stock) < 0) { showDialogError("Please enter the stock quantity."); return; }

    var data = {
      name: name,
      category: $("fCategory").value,
      price: price,
      stock: stock,
      reorder: $("fReorder").value,
      sku: $("fSku").value
    };

    try {
      if (editingId) Store.update(editingId, data);
      else Store.add(data);
    } catch (err) { showDialogError(err.message); return; }

    closeModal(dialog);
    fillCategories();
    render();
  });

  $("addBtn").addEventListener("click", function () { openDialog(null); });
  $("cancelBtn").addEventListener("click", function () { closeModal(dialog); });
  searchEl.addEventListener("input", render);
  catFilter.addEventListener("change", render);
  statusFilter.addEventListener("change", render);

  fillCategories();
  render();
})();
