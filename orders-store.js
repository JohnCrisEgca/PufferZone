/*
 * Customer orders: "buy" or "reserve" requests for available flavours.
 * One order can hold several flavours.
 *
 * PRICE RULE
 *   - Each flavour costs its own price (P300).
 *   - Every PAIR of two DIFFERENT flavours takes pairDiscount (P100) off,
 *     so 2 different flavours = P500, and 1 flavour = P300.
 *   - Two of the SAME flavour are not a pair (P600).
 *   - More pieces: as many different-flavour pairs as possible get the deal,
 *     the rest are full price (3 different = P800, 4 different = P1000).
 *
 * A customer's request NEVER changes stock. Only the Manager can confirm an
 * order, and confirming it takes the quantities out of stock.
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

  function pairDiscount() {
    var d = window.PZ_CONFIG ? Number(PZ_CONFIG.pairDiscount) : NaN;
    return d >= 0 ? d : 100;
  }

  // lines: [{ productId, qty, unitPrice }]  (one line per flavour)
  function quote(lines) {
    var pieces = 0, subtotal = 0, most = 0;
    lines.forEach(function (l) {
      var q = Math.max(0, Math.floor(Number(l.qty) || 0));
      pieces += q;
      subtotal += q * (Number(l.unitPrice) || 0);
      if (q > most) most = q;
    });
    // most pairs of two DIFFERENT flavours that can be made from these pieces
    var pairs = Math.min(Math.floor(pieces / 2), pieces - most);
    var discount = Math.min(pairs * pairDiscount(), subtotal);
    return { pieces: pieces, subtotal: subtotal, pairs: pairs, discount: discount, total: subtotal - discount };
  }

  // Orders saved before multi-flavour support had a single product on the order itself.
  function normalize(o) {
    if (!o.items) {
      o.items = [{ productId: o.productId, name: o.productName, image: o.image || "", unitPrice: o.unitPrice, qty: o.qty }];
      o.pieces = o.qty;
      o.subtotal = o.total;
      o.discount = 0;
    }
    return o;
  }

  function all() {
    try {
      var raw = localStorage.getItem(KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.map(normalize) : [];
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

  // picks: [{ product, qty }]   type: "buy" | "reserve"
  function place(user, picks, type, note) {
    if (!user) throw new Error("Please log in first.");
    if (type !== "buy" && type !== "reserve") throw new Error("Unknown order type.");

    var items = [];
    (picks || []).forEach(function (pk) {
      var q = Math.floor(Number(pk.qty));
      if (!(q >= 1)) return; // flavours left at 0 are simply not in the order
      var p = pk.product;
      if (!p) throw new Error("That product no longer exists.");
      if (p.stock <= 0) throw new Error(p.name + " is sold out.");
      if (q > p.stock) throw new Error("Only " + p.stock + " of " + p.name + " available right now.");
      items.push({ productId: p.id, name: p.name, image: p.image || "", unitPrice: p.price, qty: q });
    });
    if (!items.length) throw new Error("Please choose at least 1 flavour.");

    var qt = quote(items);
    var order = {
      id: uid(),
      createdAt: Date.now(),
      type: type,
      status: "pending",
      username: user.username,
      email: user.email,
      items: items,
      pieces: qt.pieces,
      subtotal: qt.subtotal,
      discount: qt.discount,
      total: qt.total,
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

    // check EVERY flavour first, so a half-confirmed order can never happen
    o.items.forEach(function (it) {
      var p = Store.get(it.productId);
      if (!p) throw new Error(it.name + " no longer exists.");
      if (p.stock < it.qty) throw new Error("Not enough stock for " + it.name + ": only " + p.stock + " left, order needs " + it.qty + ".");
    });
    o.items.forEach(function (it) { Store.adjustStock(it.productId, -it.qty); });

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

  // Manager: a confirmed reservation was picked up and paid. Only then does it count as earnings.
  function markBought(id) {
    if (typeof Auth === "undefined" || !Auth.isAdmin()) throw new Error("Only the Manager can do this.");
    var list = all();
    var o = find(list, id);
    if (!o) throw new Error("Order not found.");
    if (o.type !== "reserve" || o.status !== "confirmed") throw new Error("Only a confirmed reservation can be marked as bought.");
    if (o.paidAt) throw new Error("Already marked as bought.");
    o.paidAt = Date.now();
    save(list);
    return o;
  }

  // Money counts as earned when: a confirmed BUY order, or a confirmed RESERVE the Manager marked as bought.
  function isEarned(o) {
    return o.status === "confirmed" && (o.type === "buy" || !!o.paidAt);
  }

  // Manager only: totals for the Sales page.
  function report() {
    if (typeof Auth === "undefined" || !Auth.isAdmin()) throw new Error("Only the Manager can see sales.");
    var orders = all();
    var r = { earned: 0, soldOrders: 0, soldPieces: 0, reservedUnpaid: 0, reservedCount: 0,
              pendingTotal: 0, pendingCount: 0, byFlavour: [], customers: [], sales: [] };
    var fl = {}, cu = {};

    orders.forEach(function (o) {
      if (o.status === "pending") { r.pendingTotal += o.total; r.pendingCount++; }
      if (o.status === "confirmed" && o.type === "reserve" && !o.paidAt) { r.reservedUnpaid += o.total; r.reservedCount++; }
      if (!isEarned(o)) return;

      r.earned += o.total;
      r.soldOrders++;
      r.soldPieces += o.pieces;
      r.sales.push(o);
      o.items.forEach(function (it) {
        var f = fl[it.name] || (fl[it.name] = { name: it.name, pieces: 0 });
        f.pieces += it.qty;
      });
      var c = cu[o.username] || (cu[o.username] = { username: o.username, email: o.email, orders: 0, pieces: 0, spent: 0, lastAt: 0 });
      c.orders++; c.pieces += o.pieces; c.spent += o.total;
      c.lastAt = Math.max(c.lastAt, o.paidAt || o.decidedAt || o.createdAt);
    });

    r.byFlavour = Object.keys(fl).map(function (k) { return fl[k]; }).sort(function (a, b) { return b.pieces - a.pieces; });
    r.customers = Object.keys(cu).map(function (k) { return cu[k]; }).sort(function (a, b) { return b.spent - a.spent; });
    r.sales.sort(function (a, b) { return (b.paidAt || b.decidedAt || b.createdAt) - (a.paidAt || a.decidedAt || a.createdAt); });
    return r;
  }

  var TYPE_TEXT = { buy: "Buy", reserve: "Reserve" };
  var STATUS_TEXT = { pending: "Pending", confirmed: "Confirmed", cancelled: "Cancelled" };

  // "1 x Black Wave - Blackcurrant, 1 x Taro Ice Cream - Taro"
  function itemsText(o) {
    return o.items.map(function (it) { return it.qty + " x " + it.name; }).join(", ");
  }

  // Plain text to send to the Manager (Messenger / SMS).
  function summary(o) {
    return "Hi! I would like to " + (o.type === "buy" ? "BUY" : "RESERVE") + ": " +
      itemsText(o) + " (" + Store.money(o.total) + (o.discount ? ", pair deal applied" : "") + ")" +
      (o.note ? ". Note: " + o.note : "") +
      ". Username: " + o.username + ". Order ID: " + o.id;
  }

  // Short promo line shown to customers, built from the real prices.
  function promoHtml() {
    var d = pairDiscount();
    var items = Store.all();
    if (!items.length || d <= 0) return "";
    var first = items[0].price;
    var same = items.every(function (p) { return p.price === first; });
    var m = Store.money;
    return same
      ? "<strong>" + m(first) + "</strong> each &middot; any <strong>2 different flavours = " + m(first * 2 - d) + "</strong>"
      : "Save <strong>" + m(d) + "</strong> on every pair of different flavours";
  }

  return {
    everyone: everyone,
    mine: mine,
    pendingCount: pendingCount,
    quote: quote,
    pairDiscount: pairDiscount,
    place: place,
    confirm: confirm,
    cancel: cancel,
    markBought: markBought,
    report: report,
    itemsText: itemsText,
    summary: summary,
    promoHtml: promoHtml,
    typeText: TYPE_TEXT,
    statusText: STATUS_TEXT
  };
})();
