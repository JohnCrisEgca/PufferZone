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
 * DATABASE MODE (PZ.remote, see db.js): orders are saved in Supabase. The database works
 * out the price and checks stock itself (supabase/schema.sql, place_order), and only the
 * Manager can confirm, mark as bought, or see every order.
 *
 * DEMO: orders are saved in this browser only (localStorage). An order placed on
 * a customer's phone is not visible on the Manager's phone until the site is
 * connected to a shared database. Replace the functions below when that happens.
 */
var Orders = (function () {
  var KEY = "pz_orders_v1";

  function P(fn) {
    try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); }
  }

  var cache = [];          // database mode: the orders this user may see
  var discountFromDb = null;

  function fromRow(r) {
    return {
      id: r.id, createdAt: Date.parse(r.created_at) || 0, type: r.type, status: r.status,
      username: r.username, email: r.email,
      items: (r.items || []).map(function (it) {
        return { productId: it.productId, name: it.name, image: it.image || "", unitPrice: Number(it.unitPrice) || 0, qty: Number(it.qty) || 0 };
      }),
      pieces: Number(r.pieces) || 0, subtotal: Number(r.subtotal) || 0, discount: Number(r.discount) || 0,
      total: Number(r.total) || 0, note: r.note || "",
      orderNo: Number(r.order_no) || 0, fulfilment: r.fulfilment === "delivery" ? "delivery" : "pickup",
      phone: r.phone || "", address: r.address || "", payProof: r.pay_proof || "",
      proofAt: r.proof_at ? Date.parse(r.proof_at) : undefined,
      decidedAt: r.decided_at ? Date.parse(r.decided_at) : undefined,
      paidAt: r.paid_at ? Date.parse(r.paid_at) : undefined
    };
  }

  function put(row) {
    var o = fromRow(row);
    var found = false;
    cache = cache.map(function (x) { if (x.id === o.id) { found = true; return o; } return x; });
    if (!found) cache.push(o);
    return o;
  }

  PZ.addLoader(function () {
    if (!PZ.remote || !PZ.session()) return Promise.resolve();
    return Promise.all([
      PZ.api.get("orders", "select=*&order=created_at.desc&limit=5000"),
      PZ.api.get("settings", "select=key,value&key=eq.pair_discount")
    ]).then(function (r) {
      cache = (r[0] || []).map(fromRow);
      var d = r[1] && r[1][0] ? Number(r[1][0].value) : NaN;
      discountFromDb = d >= 0 ? d : null;
    });
  });

  function uid() {
    return "o" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  // Philippine mobile number -> 09XXXXXXXXX, or "" when it is not valid.
  function cleanPhone(text) {
    var p = String(text || "").replace(/[\s().-]/g, "");
    if (/^\+?63/.test(p)) p = "0" + p.replace(/^\+?63/, "");
    return /^09[0-9]{9}$/.test(p) ? p : "";
  }

  // "SZ-0007" (empty for very old orders that have no number)
  function orderLabel(o) {
    return o && o.orderNo ? "SZ-" + ("0000" + o.orderNo).slice(-Math.max(4, String(o.orderNo).length)) : "";
  }

  // details: { fulfilment: "pickup" | "delivery", phone, address } -> checked copy, or throws a friendly error
  function checkDetails(details) {
    details = details || {};
    var f = details.fulfilment === "delivery" ? "delivery" : (details.fulfilment === "pickup" || !details.fulfilment ? "pickup" : "");
    if (!f) throw new Error("Please choose pick-up or delivery.");
    var phone = cleanPhone(details.phone);
    if (!phone) throw new Error("Please enter a valid mobile number, for example 0917 123 4567.");
    var address = String(details.address || "").trim().slice(0, 200);
    if (f === "delivery") {
      if (address.length < 10) throw new Error("Please enter your complete delivery address (house no., street, barangay, city).");
    } else {
      address = "";
    }
    return { fulfilment: f, phone: phone, address: address };
  }

  function pairDiscount() {
    if (PZ.remote && discountFromDb !== null) return discountFromDb;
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
    if (PZ.remote) return cache.map(function (o) { return Object.assign({}, o); });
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
  function localPlace(user, picks, type, note, details) {
    if (!user) throw new Error("Please log in first.");
    if (type !== "buy" && type !== "reserve") throw new Error("Unknown order type.");
    var det = checkDetails(details);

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
    var existing = all();
    var order = {
      id: uid(),
      orderNo: existing.reduce(function (m, x) { return Math.max(m, x.orderNo || 0); }, 0) + 1,
      fulfilment: det.fulfilment,
      phone: det.phone,
      address: det.address,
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
    existing.push(order);
    save(existing);
    return order;
  }

  function find(list, id) {
    return list.filter(function (o) { return o.id === id; })[0] || null;
  }

  // Manager: confirm a pending order. This is the ONLY place an order changes stock.
  function localConfirm(id) {
    if (typeof Auth === "undefined" || !Auth.isDesk()) throw new Error("Only the Manager or staff can confirm orders.");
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
  function localCancel(id, user) {
    var list = all();
    var o = find(list, id);
    if (!o) throw new Error("Order not found.");
    var isManager = typeof Auth !== "undefined" && Auth.isDesk();
    if (!isManager && (!user || o.username !== user.username)) throw new Error("You can only cancel your own orders.");
    if (o.status !== "pending") throw new Error("This order is already " + o.status + ".");
    o.status = "cancelled";
    o.decidedAt = Date.now();
    save(list);
    return o;
  }


  // ---- changes (all return a Promise) ----

  function place(user, picks, type, note, details) {
    if (!PZ.remote) return P(function () { return localPlace(user, picks, type, note, details); });
    return P(function () {
      if (!user) throw new Error("Please log in first.");
      if (type !== "buy" && type !== "reserve") throw new Error("Unknown order type.");
      var det = checkDetails(details);
      var items = [];
      (picks || []).forEach(function (pk) {
        var q = Math.floor(Number(pk.qty));
        if (!(q >= 1)) return;
        if (!pk.product) throw new Error("That product no longer exists.");
        items.push({ product_id: pk.product.id, qty: q });
      });
      if (!items.length) throw new Error("Please choose at least 1 flavour.");
      return PZ.api.rpc("place_order", {
        p_type: type, p_items: items, p_note: String(note || "").trim().slice(0, 200),
        p_fulfilment: det.fulfilment, p_phone: det.phone, p_address: det.address
      });
    }).then(function (row) { return put(row); }, function (err) {
      // stock may have changed while the customer was choosing: show the latest numbers
      Store.reload().catch(function () {});
      if (err && (err.code === "PGRST202" || /could not find the function/i.test(err.message || ""))) {
        throw new Error("The shop is being updated. Please try again in a few minutes.");
      }
      throw err;
    });
  }

  function confirm(id) {
    if (!PZ.remote) return P(function () { return localConfirm(id); });
    return P(function () {
      if (!Auth.isDesk()) throw new Error("Only the Manager or staff can confirm orders.");
      return PZ.api.rpc("confirm_order", { p_id: id });
    }).then(function (row) {
      var o = put(row);
      return Store.reload().then(function () { return o; });
    }, function (err) { Store.reload().catch(function () {}); throw err; });
  }

  function cancel(id, user) {
    if (!PZ.remote) return P(function () { return localCancel(id, user); });
    return P(function () { return PZ.api.rpc("cancel_order", { p_id: id }); }).then(function (row) { return put(row); });
  }

  function markBought(id) {
    if (!PZ.remote) return P(function () { return localMarkBought(id); });
    return P(function () {
      if (!Auth.isDesk()) throw new Error("Only the Manager or staff can do this.");
      return PZ.api.rpc("mark_bought", { p_id: id });
    }).then(function (row) { return put(row); });
  }

  // Manager: a confirmed reservation was picked up and paid. Only then does it count as earnings.
  function localMarkBought(id) {
    if (typeof Auth === "undefined" || !Auth.isDesk()) throw new Error("Only the Manager or staff can do this.");
    var list = all();
    var o = find(list, id);
    if (!o) throw new Error("Order not found.");
    if (o.type !== "reserve" || o.status !== "confirmed") throw new Error("Only a confirmed reservation can be marked as bought.");
    if (o.paidAt) throw new Error("Already marked as bought.");
    o.paidAt = Date.now();
    save(list);
    return o;
  }

  // ---- payment proof (a screenshot of the payment) ----

  function readAsDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error("Could not read the photo.")); };
      fr.readAsDataURL(blob);
    });
  }

  // Customer: attach a screenshot (a Blob) to one of their own open orders.
  function attachProof(id, blob) {
    if (!PZ.remote) {
      return readAsDataUrl(blob).then(function (data) {
        var list = all();
        var o = find(list, id);
        if (!o) throw new Error("Order not found.");
        if (o.status === "cancelled") throw new Error("This order was cancelled.");
        if (o.paidAt) throw new Error("This order is already paid.");
        o.payProof = data;
        o.proofAt = Date.now();
        save(list);
        return o;
      });
    }
    return P(function () {
      var s = PZ.session();
      var path = s.user.id + "/" + id + "-" + Date.now().toString(36) + ".jpg";
      return PZ.api.upload("payment-proofs", path, blob).then(function () {
        return PZ.api.rpc("attach_proof", { p_id: id, p_path: path });
      });
    }).then(function (row) { return put(row); });
  }

  // Resolves to a web address you can show in an <img> (a temporary link for private files).
  function proofUrl(o) {
    if (!o || !o.payProof) return Promise.reject(new Error("No payment proof yet."));
    if (!PZ.remote) return Promise.resolve(o.payProof);
    return PZ.api.download("payment-proofs", o.payProof).then(function (blob) { return URL.createObjectURL(blob); });
  }

  // ---- exports (Manager) ----

  function csvCell(v) {
    var t = v === undefined || v === null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;      // stops spreadsheet formulas from running
    return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  function stamp(ms) {
    if (!ms) return "";
    var d = new Date(ms), p = function (n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  // All orders as CSV text (opens in Excel / Google Sheets).
  function toCsv(list) {
    var head = ["Order no", "Ordered", "Customer", "Email", "Mobile", "Type", "Pick-up / Delivery", "Address", "Items", "Pieces",
                "Subtotal", "Pair discount", "Total", "Status", "Counted as earned", "Paid / picked up", "Payment proof sent", "Note"];
    var rows = [head].concat(list.map(function (o) {
      return [orderLabel(o), stamp(o.createdAt), o.username, o.email, o.phone || "", TYPE_TEXT[o.type], o.fulfilment === "delivery" ? "Delivery" : "Pick-up",
              o.address || "", itemsText(o), o.pieces, o.subtotal, o.discount, o.total, STATUS_TEXT[o.status],
              isEarned(o) ? "Yes" : "No", stamp(o.paidAt), o.payProof ? "Yes" : "No", o.note || ""];
    }));
    return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n");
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
    attachProof: attachProof,
    proofUrl: proofUrl,
    toCsv: toCsv,
    cleanPhone: cleanPhone,
    orderLabel: orderLabel,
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
