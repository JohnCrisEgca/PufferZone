(function () {
  var user = Auth.current();
  if (!user) return;
  var isAdmin = user.role === "admin" || user.role === "staff"; // "desk": Manager or staff

  function $(id) { return document.getElementById(id); }
  var listEl = $("orderList");
  var errEl = $("pageError");
  var filterEl = $("statusFilter");

  function chatUrl() {
    return (window.PZ_CONFIG && PZ_CONFIG.managerChatUrl) || "";
  }

  $("pageTitle").textContent = isAdmin ? "Orders" : "My Orders";
  $("pageSub").textContent = isAdmin
    ? "Confirm an order to take it out of stock."
    : "Your buy and reservation requests.";

  // Be honest about what this demo can and cannot do.
  $("orderNotice").innerHTML = App.remote
    ? (isAdmin
        ? "Orders from every customer appear here. Confirm an order to take it out of stock."
        : "Your orders are sent to the shop. The Manager will confirm them here.")
    : isAdmin
    ? "Demo mode: you only see orders placed <strong>on this device</strong>. Orders from customers' phones will show here once the site is connected to a shared database."
    : (chatUrl()
        ? "Tap <strong>Send to manager</strong> on a pending order so the Manager receives it."
        : "Demo mode: orders are saved on this device only and have <strong>not</strong> been sent to the shop yet.");

  function fmtDate(ms) {
    try {
      return new Date(ms).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
    } catch (e) {
      return new Date(ms).toLocaleString();
    }
  }

  function showError(msg) {
    errEl.textContent = msg;
    errEl.hidden = !msg;
  }

  function showOk(msg) {
    var el = $("pageOk");
    el.textContent = msg;
    el.hidden = !msg;
  }

  function telHref(p) { return "tel:" + String(p).replace(/[^0-9+]/g, ""); }

  function render() {
    if (isAdmin) App.renderTabs(); // keeps the waiting-orders count on the Orders tab up to date
    else App.markSeen();   // the customer is looking at their orders, so nothing is "new" any more
    var st = filterEl.value;
    var all = isAdmin ? Orders.everyone() : Orders.mine(user.username);
    if (!isAdmin) {
      var payEl = $("payNotice");
      if (!payEl) {
        payEl = document.createElement("div");
        payEl.id = "payNotice";
        $("orderNotice").insertAdjacentElement("afterend", payEl);
      }
      var open = all.some(function (o) { return o.status === "pending" || (o.status === "confirmed" && o.type === "reserve" && !o.paidAt); });
      payEl.innerHTML = open ? App.payHtml() : "";
    }
    var items = all.filter(function (o) { return !st || o.status === st; });

    $("count").textContent = items.length + (items.length === 1 ? " order" : " orders");
    $("empty").hidden = items.length > 0;
    $("empty").textContent = all.length ? "No orders match this filter." : (isAdmin ? "No orders yet." : "You have no orders yet.");

    listEl.innerHTML = items.map(function (o) {
      var pending = o.status === "pending";
      var actions = "";
      if (pending && isAdmin) {
        actions = '<button class="btn-small good" type="button" data-act="confirm">Confirm</button>' +
                  '<button class="btn-small danger" type="button" data-act="cancel">Cancel</button>';
      } else if (isAdmin && o.type === "reserve" && o.status === "confirmed" && !o.paidAt) {
        actions = '<button class="btn-small good" type="button" data-act="bought">Mark as bought</button>';
      } else if (pending) {
        actions = (chatUrl() && !App.remote ? '<button class="btn-small good" type="button" data-act="send">Send to manager</button>' : "") +
                  '<button class="btn-small danger" type="button" data-act="cancel">Cancel order</button>';
      }
      // payment proof: the customer sends it, the Manager looks at it
      if (isAdmin && o.payProof) {
        actions = '<button class="btn-small" type="button" data-act="viewproof">View payment proof</button>' + actions;
      } else if (!isAdmin && o.status !== "cancelled" && !o.paidAt) {
        actions = '<button class="btn-small" type="button" data-act="proof">' + (o.proofAt ? "Replace payment proof" : "Send payment proof") + "</button>" + actions;
      }
      if (o.status !== "cancelled") {
        actions += '<a class="btn-small" href="receipt.html?id=' + encodeURIComponent(o.id) + '">Receipt</a>';
      }
      var label = Orders.orderLabel(o);
      var contact = (isAdmin
        ? (o.phone ? '<br />Mobile: <a href="' + App.esc(telHref(o.phone)) + '">' + App.esc(o.phone) + "</a>" : "")
        : "") +
        (o.fulfilment === "delivery" && o.address ? "<br />Deliver to: " + App.esc(o.address) : "");
      return '<li class="order" data-id="' + App.esc(o.id) + '">' +
        (o.items[0] && o.items[0].image ? '<img src="' + App.esc(o.items[0].image) + '" alt="" />' : "<div></div>") +
        '<div>' + (label ? '<div class="o-no">' + App.esc(label) + "</div>" : "") +
          '<div class="o-title">' + o.items.map(function (it) { return it.qty + " x " + App.esc(it.name); }).join("<br />") + "</div>" +
          '<div class="o-meta">' + (isAdmin ? "By " + App.esc(o.username) + " &middot; " : "") + App.esc(fmtDate(o.createdAt)) +
          contact + (o.note ? "<br />Note: " + App.esc(o.note) : "") + "</div></div>" +
        '<div class="o-total">' + App.esc(Store.money(o.total)) +
          (o.discount ? '<div class="o-saved">pair deal &minus;' + App.esc(Store.money(o.discount)) + "</div>" : "") + "</div>" +
        '<div class="o-bottom">' +
          '<span class="badge type-' + o.type + '">' + Orders.typeText[o.type] + "</span>" +
          '<span class="badge">' + (o.fulfilment === "delivery" ? "Delivery" : "Pick-up") + "</span>" +
          '<span class="badge ' + o.status + '">' + Orders.statusText[o.status] + "</span>" +
          (o.paidAt ? '<span class="badge in">Paid</span>' : "") +
          (o.proofAt && !o.paidAt ? '<span class="badge low">Proof sent</span>' : "") +
          '<span class="grow"></span>' + actions +
        "</div></li>";
    }).join("");
  }

  listEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    var row = e.target.closest(".order");
    if (!btn || !row) return;
    var id = row.getAttribute("data-id");
    var act = btn.getAttribute("data-act");
    showError("");
    showOk("");

    var job;
    if (act === "proof") {
      proofFor = id;
      fileEl.click();
      return;
    } else if (act === "viewproof") {
      var po = Orders.everyone().filter(function (x) { return x.id === id; })[0];
      if (!po) return;
      btn.disabled = true;
      openProof(po).then(function () { btn.disabled = false; }, function (err) { btn.disabled = false; showError(err.message); });
      return;
    } else if (act === "confirm") {
      job = Orders.confirm(id);
    } else if (act === "bought") {
      if (!confirm("Customer picked up and paid for this reservation?")) return;
      job = Orders.markBought(id);
    } else if (act === "cancel") {
      if (!confirm("Cancel this order?")) return;
      job = Orders.cancel(id, user);
    } else if (act === "send") {
      var o = Orders.mine(user.username).filter(function (x) { return x.id === id; })[0];
      if (o) {
        try { navigator.clipboard.writeText(Orders.summary(o)); } catch (err) {}
        window.open(chatUrl(), "_blank", "noopener");
      }
      return;
    }
    btn.disabled = true;
    job.then(render, function (err) { showError(err.message); render(); });
  });

  // ----- payment proof: customer picks a screenshot, Manager views it -----
  var fileEl = $("proofFile");
  var proofDlg = $("proofDialog");
  var proofFor = "";
  var proofLink = "";

  fileEl.addEventListener("change", function () {
    var file = fileEl.files && fileEl.files[0];
    fileEl.value = "";
    var id = proofFor;
    proofFor = "";
    if (!file || !id) return;
    showError("");
    showOk("Sending your payment proof...");
    Store.resizeImage(file, 1100, 0.8).then(function (blob) {
      return Orders.attachProof(id, blob);
    }).then(function () {
      showOk("Payment proof sent! The shop will check it and confirm your payment.");
      render();
    }, function (err) { showOk(""); showError(err.message); });
  });

  function openProof(o) {
    return Orders.proofUrl(o).then(function (href) {
      if (proofLink && /^blob:/.test(proofLink)) URL.revokeObjectURL(proofLink);
      proofLink = href;
      $("proofTitle").textContent = (Orders.orderLabel(o) ? Orders.orderLabel(o) + " - " : "") + o.username;
      $("proofImg").src = href;
      if (proofDlg.showModal) proofDlg.showModal(); else proofDlg.setAttribute("open", "");
    });
  }
  $("proofClose").addEventListener("click", function () { proofDlg.close(); });
  proofDlg.addEventListener("close", function () {
    $("proofImg").removeAttribute("src");
    if (proofLink && /^blob:/.test(proofLink)) URL.revokeObjectURL(proofLink);
    proofLink = "";
  });

  filterEl.addEventListener("change", render);
  App.ready(render); // once the shared data has loaded, and again every time it refreshes
})();
