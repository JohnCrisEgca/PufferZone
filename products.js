(function () {
  var user = Auth.current();
  if (!user) return;
  var isAdmin = user.role === "admin";
  var isStaff = user.role === "staff";
  var isDesk = isAdmin || isStaff; // Manager or staff: stock controls (only the Manager edits products)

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
  if (isAdmin) $("addBtn").hidden = false;
  if (isDesk) {
    var params = new URLSearchParams(window.location.search);
    if (["in", "low", "out"].indexOf(params.get("status")) !== -1) statusFilter.value = params.get("status");
  } else {
    // Customers only care whether a flavour is available or sold out.
    statusFilter.innerHTML = '<option value="">All flavours</option>' +
      '<option value="avail">Available now</option><option value="out">Sold out</option>';
  }

  function showPromo() {
    var promoEl = $("promo");
    var promo = isDesk ? "" : Orders.promoHtml();
    if (promoEl && promo) { promoEl.innerHTML = promo; promoEl.hidden = false; }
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
    if (q && (p.name + " " + p.category + " " + p.sku + " " + p.puffs + " " + p.nicotine + " " + p.description).toLowerCase().indexOf(q) === -1) return false;
    return true;
  }

  function sorted(items) {
    var how = $("sortBy").value;
    var list = items.slice();
    if (how === "name") list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    else if (how === "low") list.sort(function (a, b) { return a.price - b.price || a.name.localeCompare(b.name); });
    else if (how === "high") list.sort(function (a, b) { return b.price - a.price || a.name.localeCompare(b.name); });
    else if (how === "avail") list.sort(function (a, b) { return (b.stock > 0) - (a.stock > 0); });
    return list;
  }

  // Quick category buttons (only when there is more than one category)
  function renderChips() {
    var box = $("catChips");
    var counts = {};
    Store.all().forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });
    var names = Object.keys(counts).sort();
    if (names.length < 2) { box.hidden = true; box.innerHTML = ""; return; }
    var cur = catFilter.value;
    box.innerHTML = [""].concat(names).map(function (n) {
      return '<button type="button" class="chip-btn' + (cur === n ? " on" : "") + '" data-cat="' + App.esc(n) + '"' +
        ' aria-pressed="' + (cur === n) + '">' + App.esc(n || "All") + "</button>";
    }).join("");
    box.hidden = false;
  }

  function detailsHtml(p) {
    var bits = [p.puffs, p.nicotine ? p.nicotine + " nicotine" : ""].filter(Boolean).map(App.esc);
    return (bits.length ? '<p class="p-spec">' + bits.join(" &middot; ") + "</p>" : "") +
           (p.description ? '<p class="p-desc">' + App.esc(p.description) + "</p>" : "");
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
      '<p class="p-meta">' + App.esc(p.category) + " &middot; " + App.esc(p.sku) + "</p>" + detailsHtml(p) +
      '<p class="p-price">' + App.esc(Store.money(p.price)) + "</p></div>" +
      '<div class="p-bottom">' +
        '<div class="qty">' +
          '<button type="button" data-act="dec" aria-label="Decrease stock">&minus;</button>' +
          '<span class="num">' + p.stock + "</span>" +
          '<button type="button" data-act="inc" aria-label="Increase stock">+</button>' +
        "</div>" +
        (s === "out" ? "" : '<span class="badge ' + s + '">' + App.statusText[s] + "</span>") +
        (isAdmin ? '<div class="p-actions">' +
          '<button class="btn-small" type="button" data-act="edit">Edit</button>' +
          '<button class="btn-small danger" type="button" data-act="del">Delete</button>' +
        "</div>" : "") +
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
      '<p class="p-meta">' + App.esc(p.category) + "</p>" + detailsHtml(p) +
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

  var REASON = { restock: "Restock", adjust: "Adjusted", order: "Order confirmed", edit: "Edited", "new product": "New product", deleted: "Deleted" };

  function renderHistory() {
    var panel = $("historyPanel");
    if (!isDesk || !App.remote) return;
    var rows = Store.history();
    panel.hidden = false;
    $("historyList").innerHTML = rows.length ? rows.slice(0, 30).map(function (h) {
      var when = "";
      try { when = new Date(h.at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }); } catch (e) {}
      return "<li><div class=\"grow\"><div class=\"name\">" + App.esc(h.name) + "</div>" +
        '<div class="sub">' + App.esc(REASON[h.reason] || h.reason) + (h.by ? " &middot; " + App.esc(h.by) : "") +
        " &middot; " + App.esc(when) + " &middot; now " + h.after + "</div></div>" +
        '<strong class="stock-delta ' + (h.change > 0 ? "up" : "down") + '">' + (h.change > 0 ? "+" : "") + h.change + "</strong></li>";
    }).join("") : '<li class="empty" style="display:block;border:0;background:none">No stock changes recorded yet.</li>';
  }

  function render() {
    var items = sorted(Store.all().filter(matches));
    countEl.textContent = items.length + (items.length === 1 ? " product" : " products");
    emptyEl.hidden = items.length > 0;
    listEl.innerHTML = items.map(isDesk ? adminCard : shopCard).join("");
    renderChips();
    renderHistory();
  }

  $("catChips").addEventListener("click", function (e) {
    var b = e.target.closest("[data-cat]");
    if (!b) return;
    catFilter.value = b.getAttribute("data-cat");
    render();
  });
  $("sortBy").addEventListener("change", render);

  // ---------- Manager: flavour photo ----------
  var photoBlob = null;     // a new photo chosen in this dialog (already resized)
  var photoClear = false;   // the Manager removed the current photo
  var previewUrl = "";

  function setPreview(src) {
    var box = $("fPhotoPreview");
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ""; }
    box.innerHTML = src ? '<img src="' + App.esc(src) + '" alt="" />' : "<span>No photo</span>";
    $("fPhotoClear").hidden = !src;
  }

  // Shrinks a phone photo (often 3-6 MB) to a small JPEG before saving it.
  $("fPhotoPick").addEventListener("click", function () { $("fPhoto").click(); });

  $("fPhoto").addEventListener("change", function () {
    var file = this.files && this.files[0];
    this.value = "";
    if (!file) return;
    dialogError.hidden = true;
    Store.resizeImage(file, App.remote ? 900 : 480, 0.85).then(function (blob) {
      photoBlob = blob;
      photoClear = false;
      setPreview("");
      previewUrl = URL.createObjectURL(blob);
      $("fPhotoPreview").innerHTML = '<img src="' + previewUrl + '" alt="" />';
      $("fPhotoClear").hidden = false;
    }, function (err) { showDialogError(err.message); });
  });

  $("fPhotoClear").addEventListener("click", function () {
    photoBlob = null;
    photoClear = true;
    setPreview("");
  });

  // ---------- Manager actions ----------
  function openDialog(product) {
    photoBlob = null;
    photoClear = false;
    setPreview(product && product.image ? product.image : "");
    editingId = product ? product.id : null;
    dialogTitle.textContent = product ? "Edit Product" : "Add Product";
    dialogError.hidden = true;
    $("fName").value = product ? product.name : "";
    $("fCategory").value = product ? product.category : "";
    $("fPrice").value = product ? product.price : "";
    $("fStock").value = product ? product.stock : "";
    $("fReorder").value = product ? product.reorder : 10;
    $("fSku").value = product ? product.sku : "";
    $("fPuffs").value = product ? product.puffs : "";
    $("fNicotine").value = product ? product.nicotine : "";
    $("fDesc").value = product ? product.description : "";
    openModal(dialog);
    $("fName").focus();
  }

  function showDialogError(msg) {
    dialogError.textContent = msg;
    dialogError.hidden = false;
  }

  // ---------- Customer: Buy / Reserve dialog (one or more flavours) ----------
  var orderDlg = $("orderDialog");
  var orderBody = $("orderBody");
  var state = null; // { type, qtys: { productId: qty }, note, fulfilment, phone, address, done }

  // The phone number and address are remembered on this device so the next order is quicker.
  var contactKey = "pz_contact_" + String(user.username).toLowerCase();
  function savedContact() {
    try { return JSON.parse(localStorage.getItem(contactKey) || "null") || {}; } catch (e) { return {}; }
  }
  function saveContact(c) {
    try { localStorage.setItem(contactKey, JSON.stringify(c)); } catch (e) {}
  }

  function chatUrl() {
    return (window.PZ_CONFIG && PZ_CONFIG.managerChatUrl) || "";
  }

  function availableProducts() {
    return Store.all().filter(function (p) { return p.stock > 0; });
  }

  function lines() {
    return availableProducts().map(function (p) {
      return { productId: p.id, qty: state.qtys[p.id] || 0, unitPrice: p.price };
    });
  }

  function renderOrderForm(error) {
    var label = Orders.typeText[state.type];
    var blurb = state.type === "buy"
      ? "Send a request to buy. The Manager will confirm your order."
      : "Ask the Manager to reserve these for you. The Manager will confirm your reservation.";
    var promo = Orders.promoHtml();

    var rows = availableProducts().map(function (p) {
      var q = Math.min(state.qtys[p.id] || 0, p.stock);
      state.qtys[p.id] = q;
      return '<div class="pick" data-id="' + App.esc(p.id) + '">' +
        (p.image ? '<img src="' + App.esc(p.image) + '" alt="" />' : "") +
        '<div class="pick-info"><div class="t">' + App.esc(p.name) + '</div>' +
          '<div class="s">' + App.esc(Store.money(p.price)) + " &middot; " + p.stock + " available</div></div>" +
        '<div class="stepper">' +
          '<button type="button" data-step="-1" aria-label="Less ' + App.esc(p.name) + '">&minus;</button>' +
          '<span class="num">' + q + "</span>" +
          '<button type="button" data-step="1" aria-label="More ' + App.esc(p.name) + '">+</button>' +
        "</div></div>";
    }).join("");

    orderBody.innerHTML =
      "<h2>" + label + "</h2>" +
      (promo ? '<p class="promo">' + promo + "</p>" : "") +
      '<p class="notice">' + blurb + "</p>" +
      '<div class="picks">' + (rows || '<p class="empty">Everything is sold out right now.</p>') + "</div>" +
      '<fieldset class="fulfil"><legend>How do you want to get it?</legend>' +
        '<label class="chip"><input type="radio" name="oFul" value="pickup"' + (state.fulfilment === "pickup" ? " checked" : "") + ' /><span>Pick-up</span></label>' +
        '<label class="chip"><input type="radio" name="oFul" value="delivery"' + (state.fulfilment === "delivery" ? " checked" : "") + ' /><span>Delivery</span></label>' +
      "</fieldset>" +
      '<label>Mobile number' +
        '<input type="tel" id="oPhone" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="09XX XXX XXXX" />' +
      "</label>" +
      '<label id="oAddressRow"' + (state.fulfilment === "delivery" ? "" : " hidden") + ">Delivery address" +
        '<textarea id="oAddress" rows="2" maxlength="200" autocomplete="street-address" placeholder="House no., street, barangay, city"></textarea>' +
      "</label>" +
      '<p class="q-hint" id="oFulHint">' + (state.fulfilment === "delivery"
        ? "The shop will tell you the delivery fee (if any) before you pay."
        : "The shop will tell you when and where to pick it up.") + "</p>" +
      '<label>Note for the Manager (optional)' +
        '<input type="text" id="oNote" maxlength="200" autocomplete="off" placeholder="e.g. pick-up time" />' +
      "</label>" +
      '<div class="quote" id="oQuote"></div>' +
      '<p class="error" id="oError" role="alert"' + (error ? "" : " hidden") + ">" + App.esc(error || "") + "</p>" +
      '<div class="modal-actions">' +
        '<button class="btn-small" type="button" id="oCancel">Cancel</button>' +
        '<button class="btn-primary" type="button" id="oConfirm">Confirm ' + label + "</button>" +
      "</div>";

    $("oNote").value = state.note || "";
    $("oPhone").value = state.phone || "";
    $("oAddress").value = state.address || "";
    updateQuote();
  }

  // Live total: pieces, the pair deal, and a hint on how to get it.
  function updateQuote() {
    var q = Orders.quote(lines());
    var d = Orders.pairDiscount();
    var html = "";

    if (q.pieces === 0) {
      html = '<p class="q-hint">Tap + to choose your flavour.</p>';
    } else {
      html += '<div class="q-row"><span>' + q.pieces + (q.pieces === 1 ? " piece" : " pieces") + "</span><span>" +
        App.esc(Store.money(q.subtotal)) + "</span></div>";
      if (q.discount > 0) {
        html += '<div class="q-row deal"><span>Pair deal' + (q.pairs > 1 ? " x" + q.pairs : "") +
          '</span><span>&minus;' + App.esc(Store.money(q.discount)) + "</span></div>";
      }
      html += '<div class="q-total"><span>Total</span><span>' + App.esc(Store.money(q.total)) + "</span></div>";

      var othersAvailable = availableProducts().length > 1;
      if (d > 0 && othersAvailable && q.pairs * 2 < q.pieces) {
        html += '<p class="q-hint">Add a different flavour to save ' + App.esc(Store.money(d)) + "!</p>";
      }
    }
    $("oQuote").innerHTML = html;

    var confirmBtn = $("oConfirm");
    if (confirmBtn) confirmBtn.disabled = q.pieces === 0;
  }

  function openOrder(id, type) {
    var p = Store.get(id);
    if (!p || p.stock <= 0) { render(); return; }
    var saved = savedContact();
    state = { type: type, qtys: {}, note: "", fulfilment: saved.fulfilment === "delivery" ? "delivery" : "pickup",
              phone: saved.phone || "", address: saved.address || "", done: null };
    state.qtys[id] = 1;
    renderOrderForm();
    openModal(orderDlg);
  }

  function readFields() {
    state.note = $("oNote").value;
    state.phone = $("oPhone").value;
    state.address = $("oAddress").value;
    var r = orderBody.querySelector('input[name="oFul"]:checked');
    state.fulfilment = r ? r.value : "pickup";
  }

  function confirmOrder() {
    readFields();
    var picks = [];
    availableProducts().forEach(function (p) {
      var q = state.qtys[p.id] || 0;
      if (q > 0) picks.push({ product: p, qty: q });
    });

    var btn = $("oConfirm");
    if (btn) btn.disabled = true;
    var details = { fulfilment: state.fulfilment, phone: state.phone, address: state.address };
    Orders.place(user, picks, state.type, state.note, details).then(function (order) {
      saveContact({ fulfilment: details.fulfilment, phone: order.phone || details.phone, address: details.address || savedContact().address || "" });
      state.done = order;
      renderOrderDone(order);
      render();
    }, function (err) {
      renderOrderForm(err.message);
      render();
    });
  }

  function renderOrderDone(order) {
    var url = App.remote ? "" : chatUrl();
    var channel = App.remote
      ? '<p class="notice good">Sent to the shop! The Manager will confirm your ' + Orders.typeText[order.type].toLowerCase() +
        ' on the My Orders page.</p>'
      : url
      ? '<p class="notice">Last step: tap <strong>Send to manager</strong> so the Manager receives your ' +
        Orders.typeText[order.type].toLowerCase() + ' request. Your order text is copied &mdash; paste it in the chat.</p>'
      : '<p class="notice">Demo mode: this order is saved on this device only. It has <strong>not</strong> been sent to the shop yet.</p>';

    var lineHtml = order.items.map(function (it) {
      return "<div>" + it.qty + " x " + App.esc(it.name) + "</div>";
    }).join("");

    orderBody.innerHTML =
      "<h2>" + (order.type === "buy" ? "Order saved" : "Reservation saved") + "</h2>" +
      (Orders.orderLabel(order) ? '<p class="order-no">Order no. <strong>' + App.esc(Orders.orderLabel(order)) + "</strong></p>" : "") +
      '<div class="order-total">' + lineHtml +
        (order.discount ? '<div class="q-row deal"><span>Pair deal</span><span>&minus;' + App.esc(Store.money(order.discount)) + "</span></div>" : "") +
        '<div class="q-total"><span>Total</span><span>' + App.esc(Store.money(order.total)) + "</span></div>" +
        '<div class="o-meta">Pending &middot; ' + (order.fulfilment === "delivery" ? "Delivery" : "Pick-up") + "</div></div>" +
      channel + App.payHtml() +
      '<p class="notice good" id="sentMsg" hidden>Order text copied. Paste it in the chat.</p>' +
      '<div class="modal-actions stack">' +
        (url ? '<button class="btn-primary" type="button" id="sendBtn">Send to manager</button>' : "") +
        '<a class="btn-small" href="orders.html" style="text-align:center;line-height:46px;text-decoration:none">View my orders / send payment proof</a>' +
        (App.remote && chatUrl() ? '<a class="btn-small" id="chatLink" href="' + App.esc(chatUrl()) +
          '" target="_blank" rel="noopener" style="text-align:center;line-height:46px;text-decoration:none">Message the shop on Messenger</a>' : "") +
        '<button class="btn-small" type="button" id="doneBtn">Close</button>' +
      "</div>";
  }

  // One listener for everything inside the dialog (it is re-drawn often).
  orderBody.addEventListener("click", function (e) {
    var t = e.target.closest("button");
    if (!t || !state) return;

    if (t.hasAttribute("data-step")) {
      var row = t.closest(".pick");
      var p = Store.get(row.getAttribute("data-id"));
      if (!p) return;
      var next = (state.qtys[p.id] || 0) + Number(t.getAttribute("data-step"));
      state.qtys[p.id] = Math.max(0, Math.min(p.stock, next));
      row.querySelector(".num").textContent = state.qtys[p.id];
      var err = $("oError");
      if (err) err.hidden = true;
      updateQuote();
    } else if (t.id === "oCancel" || t.id === "doneBtn") {
      closeModal(orderDlg);
    } else if (t.id === "oConfirm") {
      confirmOrder();
    } else if (t.id === "sendBtn" && state.done) {
      try { navigator.clipboard.writeText(Orders.summary(state.done)); } catch (e2) {}
      $("sentMsg").hidden = false;
      window.open(chatUrl(), "_blank", "noopener");
    }
  });

  orderBody.addEventListener("change", function (e) {
    if (e.target.name !== "oFul" || !state) return;
    var delivery = e.target.value === "delivery";
    state.fulfilment = e.target.value;
    $("oAddressRow").hidden = !delivery;
    $("oFulHint").textContent = delivery
      ? "The shop will tell you the delivery fee (if any) before you pay."
      : "The shop will tell you when and where to pick it up.";
    var err = $("oError"); if (err) err.hidden = true;
  });

  // ---------- Events ----------
  listEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    var row = e.target.closest(".product");
    if (!btn || !row) return;
    var id = row.getAttribute("data-id");
    var act = btn.getAttribute("data-act");

    if (!isDesk) {
      if (act === "buy" || act === "reserve") openOrder(id, act);
      return; // customers have no other controls
    }

    var job;
    if (!isAdmin && act !== "inc" && act !== "dec") return; // staff can only change the stock numbers
    if (act === "inc") job = Store.adjustStock(id, 1);
    else if (act === "dec") job = Store.adjustStock(id, -1);
    else if (act === "edit") {
      var p = Store.get(id);
      if (p) openDialog(p);
      return;
    } else if (act === "del") {
      var target = Store.get(id);
      if (!(target && confirm('Delete "' + target.name + '"?'))) return;
      job = Store.remove(id).then(fillCategories);
    } else return;

    btn.disabled = true;
    job.then(render, function (err) { alert(err.message); render(); });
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
      sku: $("fSku").value,
      puffs: $("fPuffs").value,
      nicotine: $("fNicotine").value,
      description: $("fDesc").value
    };

    var saveBtn = form.querySelector("button[type=submit]");
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = photoBlob ? "Uploading..." : "Saving..."; }
    var upload = photoBlob ? Store.saveImage(photoBlob) : Promise.resolve(null);
    upload.then(function (imageUrl) {
      if (imageUrl) data.image = imageUrl;
      else if (photoClear) data.image = "";
      return editingId ? Store.update(editingId, data) : Store.add(data);
    }).then(function () {
      if (saveBtn) saveBtn.textContent = "Save";
      if (saveBtn) saveBtn.disabled = false;
      closeModal(dialog);
      fillCategories();
      render();
    }, function (err) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = "Save"; }
      showDialogError(err.message);
    });
  });

  $("addBtn").addEventListener("click", function () { openDialog(null); });
  $("cancelBtn").addEventListener("click", function () { closeModal(dialog); });
  searchEl.addEventListener("input", render);
  catFilter.addEventListener("change", render);
  statusFilter.addEventListener("change", render);

  // shows the shared data once it has loaded, and again every time it refreshes
  App.ready(function () { fillCategories(); showPromo(); render(); });
})();
