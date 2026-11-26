/*
 * Customer orders: "buy" or "reserve" requests for available flavours.
 *
 * A customer's request NEVER changes stock. Only the Manager can confirm an
 * order, and confirming it takes the quantity out of stock.
 *
 * DEMO: orders are saved in this browser only (localStorage). An order placed on
 * a customer's phone is not visible on the Manager's phone until the site is
 * connected to a shared database. Replace the functions below when that happens.
 */
var Orders = (function () {
  var KEY = "pz_orders_v1";

  function uid() {
    return "o" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function all() {
    try {
      var raw = localStorage.getItem(KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function save(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) {
      throw new Error("Could not save the order. Please turn off private browsing and try again.");
    }
    return list;
  }

  function newestFirst(list) {
    return list.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
  }

  function everyone() { return newestFirst(all()); }

  function mine(username) {
    return newestFirst(all().filter(function (o) { return o.username === username; }));
  }

  function pendingCount() {
    return all().filter(function (o) { return o.status === "pending"; }).length;
  }

  // type: "buy" | "reserve"
  function place(user, product, qty, type, note) {
    if (!user) throw new Error("Please log in first.");
    if (type !== "buy" && type !== "reserve") throw new Error("Unknown order type.");
    qty = Math.floor(Number(qty));
    if (!product) throw new Error("That product no longer exists.");
    if (product.stock <= 0) throw new Error("Sorry, this flavour is sold out.");
    if (!(qty >= 1)) throw new Error("Please choose at least 1.");
    if (qty > product.stock) throw new Error("Only " + product.stock + " available right now.");

    var order = {
      id: uid(),
      createdAt: Date.now(),
      type: type,
      status: "pending",
      username: user.username,
      email: user.email,
      productId: product.id,
      productName: product.name,
      image: product.image || "",
      unitPrice: product.price,
      qty: qty,
      total: product.price * qty,
      note: String(note || "").trim().slice(0, 200)
    };
    var list = all();
    list.push(order);
    save(list);
    return order;
  }

  function find(list, id) {
    return list.filter(function (o) { return o.id === id; })[0] || null;
  }

  // Manager: confirm a pending order. This is the ONLY place an order changes stock.
  function confirm(id) {
    if (typeof Auth === "undefined" || !Auth.isAdmin()) throw new Error("Only the Manager can confirm orders.");
    var list = all();
    var o = find(list, id);
    if (!o) throw new Error("Order not found.");
    if (o.status !== "pending") throw new Error("This order is already " + o.status + ".");
    var p = Store.get(o.productId);
    if (!p) throw new Error("That product no longer exists.");
    if (p.stock < o.qty) throw new Error("Not enough stock: only " + p.stock + " left, order needs " + o.qty + ".");
    Store.adjustStock(o.productId, -o.qty);
    o.status = "confirmed";
    o.decidedAt = Date.now();
    save(list);
    return o;
  }

  // Manager can cancel any pending order; a customer can cancel their own pending order.
  function cancel(id, user) {
    var list = all();
    var o = find(list, id);
    if (!o) throw new Error("Order not found.");
    var isManager = typeof Auth !== "undefined" && Auth.isAdmin();
    if (!isManager && (!user || o.username !== user.username)) throw new Error("You can only cancel your own orders.");
    if (o.status !== "pending") throw new Error("This order is already " + o.status + ".");
    o.status = "cancelled";
    o.decidedAt = Date.now();
    save(list);
    return o;
  }

  var TYPE_TEXT = { buy: "Buy", reserve: "Reserve" };
  var STATUS_TEXT = { pending: "Pending", confirmed: "Confirmed", cancelled: "Cancelled" };

  // Plain text to send to the Manager (Messenger / SMS).
  function summary(o) {
    return "Hi! I would like to " + (o.type === "buy" ? "BUY" : "RESERVE") + ": " +
      o.qty + " x " + o.productName + " (" + Store.money(o.total) + ")" +
      (o.note ? ". Note: " + o.note : "") +
      ". Username: " + o.username + ". Order ID: " + o.id;
  }

  return {
    everyone: everyone,
    mine: mine,
    pendingCount: pendingCount,
    place: place,
    confirm: confirm,
    cancel: cancel,
    summary: summary,
    typeText: TYPE_TEXT,
    statusText: STATUS_TEXT
  };
})();
