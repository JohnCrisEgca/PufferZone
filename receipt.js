/* Printable order receipt. Customers see their own orders; the Manager can open any order. */
(function () {
  var user = Auth.current();
  if (!user) return;

  function $(id) { return document.getElementById(id); }
  var esc = App.esc, money = Store.money;
  var id = new URLSearchParams(window.location.search).get("id") || "";

  function fmtDate(ms) {
    try { return new Date(ms).toLocaleString("en-PH", { dateStyle: "long", timeStyle: "short" }); }
    catch (e) { return new Date(ms).toLocaleString(); }
  }

  function fail(msg) {
    $("pageError").textContent = msg;
    $("pageError").hidden = false;
    $("receipt").hidden = true;
    $("rActions").hidden = false;
    $("printBtn").hidden = true;
  }

  function render() {
    var list = Auth.isAdmin() ? Orders.everyone() : Orders.mine(user.username);
    var o = list.filter(function (x) { return x.id === id; })[0];
    if (!o) { fail("We could not find this order. It may belong to another account."); return; }
    $("pageError").hidden = true;

    var label = Orders.orderLabel(o);
    document.title = (label ? "Receipt " + label : "Receipt") + " | SmokeZone Puffers";
    $("rNo").textContent = label ? "No. " + label : "";
    $("rDate").textContent = fmtDate(o.createdAt);
    $("rCustomer").textContent = o.username;
    $("rPhone").textContent = o.phone || "-";
    $("rType").textContent = Orders.typeText[o.type];
    $("rFulLabel").textContent = o.fulfilment === "delivery" ? "Delivery to" : "Pick-up";
    $("rFul").textContent = o.fulfilment === "delivery" ? (o.address || "-") : "At the shop";

    var st = o.status === "cancelled" ? "cancelled" : o.paidAt ? "paid" : o.status;
    var stText = { pending: "Pending - waiting for the shop to confirm", confirmed: "Confirmed", paid: "Paid", cancelled: "Cancelled" };
    var statusEl = $("rStatus");
    statusEl.className = "r-status " + st;
    statusEl.textContent = stText[st];

    $("rItems").innerHTML = o.items.map(function (it) {
      return "<tr><td>" + esc(it.name) + '</td><td class="n">' + it.qty + '</td><td class="n">' + esc(money(it.unitPrice)) +
        '</td><td class="n">' + esc(money(it.unitPrice * it.qty)) + "</td></tr>";
    }).join("");
    $("rTotals").innerHTML =
      '<tr><td colspan="3" class="n">Subtotal</td><td class="n">' + esc(money(o.subtotal)) + "</td></tr>" +
      (o.discount ? '<tr><td colspan="3" class="n">Pair deal</td><td class="n">&minus;' + esc(money(o.discount)) + "</td></tr>" : "") +
      '<tr class="grand"><td colspan="3" class="n">Total</td><td class="n">' + esc(money(o.total)) + "</td></tr>";

    $("rNote").hidden = !o.note;
    $("rNote").textContent = o.note ? "Note: " + o.note : "";
    $("rPay").innerHTML = !o.paidAt && o.status !== "cancelled" ? App.payHtml() : "";

    $("receipt").hidden = false;
    $("rActions").hidden = false;
  }

  $("printBtn").addEventListener("click", function () { window.print(); });
  App.ready(render);
})();
