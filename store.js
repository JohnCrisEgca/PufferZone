/*
 * Product & stock data. Saved in this browser only (localStorage) for now.
 * The first time the site opens it is filled with the 10 flavours below.
 * Edit prices and stock on the Products page, or replace this file's
 * functions with calls to your real database later.
 *
 * DATABASE MODE (PZ.remote, see db.js): products and stock live in Supabase, shared by
 * everyone. Reads below use a copy loaded when the page opens (and refreshed every few
 * seconds); every change is a Promise and is checked again by the database, which only
 * lets the Manager change products and stock.
 *
 * Every flavour is P300. Buying 2 DIFFERENT flavours is P500 (see orders-store.js).
 * NOTE: the stock of 10 for the available flavours is a placeholder - set the
 * real numbers on the Products page.
 */
var Store = (function () {
  // Bump this when the starting product list changes (old saved data is ignored).
  var KEY = "pz_products_v2";
  var OLD_KEYS = ["pz_products"];
  var PRICE_FLAG = "pz_price_300"; // one-time: old P350 placeholder -> P300

  var PHOTO_DIR = "assets/products/";

  // stock > 0 = available; stock 0 = SOLD OUT
  var FLAVOURS = [
    { name: "Cheer Blast - Lychee",        photo: "cheer-blast",      stock: 0 },
    { name: "Bacteria Monster - Yakult",   photo: "bacteria-monster", stock: 10 },
    { name: "Trouble Purple - Grapes",     photo: "trouble-purple",   stock: 0 },
    { name: "Yellow Summer - Mango",       photo: "yellow-summer",    stock: 0 },
    { name: "Very Baguio - Strawberry",    photo: "very-baguio",      stock: 0 },
    { name: "Taro Ice Cream - Taro",       photo: "taro-ice-cream",   stock: 10 },
    { name: "Green Tokyo - Matcha",        photo: "green-tokyo",      stock: 0 },
    { name: "Red Pulp - Watermelon",       photo: "red-pulp",         stock: 0 },
    { name: "Black Wave - Blackcurrant",   photo: "black-wave",       stock: 10 },
    { name: "Very More - Mixed Berries",   photo: "very-more",        stock: 0 }
  ];

  // Run a change and always hand back a Promise (errors become rejections).
  function P(fn) {
    try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); }
  }

  var cache = []; // database mode: the loaded products
  var detailsOk = true; // false until "update 4" has been run in the database (the new product columns do not exist yet)
  var historyCache = [];

  function fromRow(r) {
    return { id: r.id, sku: r.sku || "", name: r.name, category: r.category || "Other", price: Number(r.price) || 0,
             stock: Number(r.stock) || 0, reorder: Number(r.reorder) || 0, image: r.image || "",
             puffs: r.puffs || "", nicotine: r.nicotine || "", description: r.description || "" };
  }

  function put(row) {
    var item = fromRow(row);
    var found = false;
    cache = cache.map(function (p) { if (p.id === item.id) { found = true; return item; } return p; });
    if (!found) cache.push(item);
    return item;
  }

  function sortCache() {
    cache.sort(function (a, b) { return a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0; });
  }

  PZ.addLoader(function () {
    if (!PZ.remote || !PZ.session()) return Promise.resolve();
    return PZ.api.get("products", "select=*&order=sku.asc,created_at.asc").then(function (rows) {
      detailsOk = !rows || !rows.length || "description" in rows[0];
      cache = (rows || []).map(fromRow);
    });
  });

  // Stock history (Manager and staff). Optional: the shop keeps working if "update 4" has not been run yet.
  function loadHistory() {
    if (!PZ.remote || !PZ.session() || typeof Auth === "undefined" || !Auth.isDesk()) { historyCache = []; return Promise.resolve(); }
    return PZ.api.get("stock_log", "select=*&order=created_at.desc,id.desc&limit=60").then(function (rows) {
      historyCache = (rows || []).map(function (r) {
        return { id: r.id, productId: r.product_id, name: r.product_name, change: Number(r.change) || 0, after: Number(r.stock_after) || 0,
                 reason: r.reason || "", orderId: r.order_id || "", by: r.by_user || "", at: Date.parse(r.created_at) || 0 };
      });
    }, function () { historyCache = []; });
  }
  PZ.addLoader(loadHistory);

  function history() { return historyCache.slice(); }

  function uid() {
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // Only the Manager may change products or stock (screen-level check; see auth.js).
  function requireManager() {
    if (typeof Auth === "undefined" || !Auth.isAdmin()) {
      throw new Error("Only the Manager can change products and stock.");
    }
  }

  // Manager or staff may change stock numbers (restock); only the Manager changes products and prices.
  function requireDesk() {
    if (typeof Auth === "undefined" || !Auth.isDesk()) {
      throw new Error("Only the Manager or staff can change stock.");
    }
  }

  function seed() {
    return FLAVOURS.map(function (f, i) {
      return {
        id: uid() + i,
        sku: "PZ-" + ("000" + (i + 1)).slice(-3),
        name: f.name,
        category: "Disposables",
        price: 300,
        stock: f.stock,
        reorder: 3,
        image: PHOTO_DIR + f.photo + ".jpg"
      };
    });
  }

  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
    return list;
  }

  // Browsers that already saved the old P350 placeholder get P300, without
  // touching stock or any price the Manager set on purpose.
  function migrate(list) {
    try {
      if (!localStorage.getItem(PRICE_FLAG)) {
        list.forEach(function (p) { if (p.price === 350) p.price = 300; });
        save(list);
        localStorage.setItem(PRICE_FLAG, "1");
      }
    } catch (e) {}
    return list;
  }

  function all() {
    if (PZ.remote) return cache.map(function (p) { return Object.assign({}, p); });
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return migrate(JSON.parse(raw));
    } catch (e) {}
    try { OLD_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
    return save(seed());
  }

  function get(id) {
    return all().filter(function (p) { return p.id === id; })[0] || null;
  }

  function clean(p) {
    return {
      name: String(p.name || "").trim(),
      category: String(p.category || "").trim() || "Other",
      sku: String(p.sku || "").trim(),
      price: Math.max(0, Number(p.price) || 0),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      reorder: Math.max(0, Math.floor(Number(p.reorder) || 0)),
      image: String(p.image || ""),
      puffs: String(p.puffs || "").trim().slice(0, 40),
      nicotine: String(p.nicotine || "").trim().slice(0, 20),
      description: String(p.description || "").trim().slice(0, 300)
    };
  }

  function localAdd(p) {
    requireManager();
    var list = all();
    var item = clean(p);
    item.id = uid();
    if (!item.sku) item.sku = "PZ-" + ("000" + (list.length + 1)).slice(-3);
    list.push(item);
    save(list);
    return item;
  }

  function localUpdate(id, patch) {
    requireManager();
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var merged = clean(Object.assign({}, list[i], patch));
        merged.id = id;
        if (!merged.sku) merged.sku = list[i].sku;
        list[i] = merged;
        save(list);
        return merged;
      }
    }
    return null;
  }

  function localRemove(id) {
    requireManager();
    save(all().filter(function (p) { return p.id !== id; }));
  }

  function localAdjust(id, delta) {
    requireDesk();
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        list[i].stock = Math.max(0, list[i].stock + delta);
        save(list);
        return list[i];
      }
    }
    return null;
  }

  function dbRow(item) {
    var row = { sku: item.sku, name: item.name, category: item.category, price: item.price, stock: item.stock,
                reorder: item.reorder, image: item.image };
    if (detailsOk) { row.puffs = item.puffs; row.nicotine = item.nicotine; row.description = item.description; }
    return row;
  }

  // ---- changes (all return a Promise; only the Manager is allowed) ----

  function add(p) {
    if (!PZ.remote) return P(function () { return localAdd(p); });
    return P(requireManager).then(function () {
      var item = clean(p);
      if (!item.sku) item.sku = "PZ-" + ("000" + (cache.length + 1)).slice(-3);
      return PZ.api.insert("products", dbRow(item));
    }).then(function (rows) { var r = put(rows[0]); sortCache(); return r; });
  }

  function update(id, patch) {
    if (!PZ.remote) return P(function () { return localUpdate(id, patch); });
    return P(requireManager).then(function () {
      var cur = get(id);
      if (!cur) throw new Error("Product not found.");
      var merged = clean(Object.assign({}, cur, patch));
      if (!merged.sku) merged.sku = cur.sku;
      return PZ.api.patch("products", "id=eq." + encodeURIComponent(id), dbRow(merged));
    }).then(function (rows) {
      if (!rows || !rows[0]) throw new Error("Could not save. Only the Manager can change products.");
      return put(rows[0]);
    });
  }

  function remove(id) {
    if (!PZ.remote) return P(function () { return localRemove(id); });
    return P(requireManager).then(function () {
      return PZ.api.remove("products", "id=eq." + encodeURIComponent(id));
    }).then(function () { cache = cache.filter(function (p) { return p.id !== id; }); });
  }

  function adjustStock(id, delta) {
    if (!PZ.remote) return P(function () { return localAdjust(id, delta); });
    return P(requireDesk).then(function () {
      return PZ.api.rpc("adjust_stock", { p_id: id, p_delta: Math.trunc(delta) });
    }).then(function (row) { loadHistory().then(function () { PZ.notify(); }); return put(row); });
  }

  // Replace everything with the starting list (demo mode only).
  function reset() {
    if (PZ.remote) return Promise.reject(new Error("Resetting is not available when connected to the shop database."));
    return P(function () { requireManager(); return save(seed()); });
  }


  // ---------------- Payment instructions (the Manager writes, customers read) ----------------
  var PAY_KEY = "pz_pay_info";
  var payCache = "";

  PZ.addLoader(function () {
    if (!PZ.remote || !PZ.session()) return Promise.resolve();
    return PZ.api.get("shop_info", "select=value&key=eq.payment_instructions").then(function (rows) {
      payCache = rows && rows[0] ? String(rows[0].value || "") : "";
    }, function () {
      payCache = ""; // optional feature: the shop keeps working even if "update 2" has not been run yet
    });
  });

  function payInfo() {
    if (PZ.remote) return payCache;
    try { return localStorage.getItem(PAY_KEY) || ""; } catch (e) { return ""; }
  }

  function setPayInfo(text) {
    var value = String(text || "").trim().slice(0, 1000);
    if (!PZ.remote) {
      return P(function () {
        requireManager();
        try { localStorage.setItem(PAY_KEY, value); } catch (e) { throw new Error("Could not save on this device."); }
        return value;
      });
    }
    return P(requireManager).then(function () {
      return PZ.api.patch("shop_info", "key=eq.payment_instructions", { value: value, updated_at: new Date().toISOString() });
    }).then(function (rows) {
      if (rows && rows.length) return rows;
      return PZ.api.insert("shop_info", { key: "payment_instructions", value: value });
    }).then(function () { payCache = value; return value; });
  }

  // Save a (already resized) photo. Database mode: Storage, returns its web address.
  // Demo mode: keeps the picture inside this browser (small data address).
  function saveImage(blob) {
    return P(requireManager).then(function () {
      if (!blob) throw new Error("No photo chosen.");
      if (PZ.remote) {
        var name = "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
        return PZ.api.upload("product-images", name, blob);
      }
      return new Promise(function (resolve, reject) {
        var r = new FileReader();
        r.onload = function () { resolve(String(r.result)); };
        r.onerror = function () { reject(new Error("Could not read the photo.")); };
        r.readAsDataURL(blob);
      });
    });
  }

  // Used by orders-store after the database confirmed an order (stock changed there).
  function reload() {
    if (!PZ.remote) return Promise.resolve();
    return PZ.api.get("products", "select=*&order=sku.asc,created_at.asc").then(function (rows) {
      cache = (rows || []).map(fromRow);
    }).then(loadHistory);
  }

    // "out" = SOLD OUT (none left), "low" = at or below the reorder level, otherwise "in"
  function status(p) {
    if (p.stock <= 0) return "out";
    if (p.stock <= p.reorder) return "low";
    return "in";
  }

  var money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

  // Shrinks a chosen photo to a JPEG no bigger than maxSide pixels (resolves to a Blob).
  function resizeImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type || "")) { reject(new Error("Please choose a photo (JPG or PNG).")); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("Could not process the photo.")); }, "image/jpeg", quality);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read this photo. Please choose a JPG or PNG."));
      };
      img.src = url;
    });
  }

  return {
    all: all,
    get: get,
    add: add,
    update: update,
    remove: remove,
    adjustStock: adjustStock,
    history: history,
    reset: reset,
    reload: reload,
    payInfo: payInfo,
    setPayInfo: setPayInfo,
    saveImage: saveImage,
    resizeImage: resizeImage,
    status: status,
    money: function (n) { return money.format(n); }
  };
})();
