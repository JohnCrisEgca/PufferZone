/*
 * Product & stock data. Saved in this browser only (localStorage) for now.
 * The first time the site opens it is filled with SAMPLE products so the
 * dashboard has something to show. Edit them on the Products page, or replace
 * this file's functions with calls to your real database later.
 */
var Store = (function () {
  var KEY = "pz_products";

  var SAMPLE = [
    { name: "Disposable Vape - Mango Ice", category: "Disposables", price: 350, stock: 40, reorder: 10 },
    { name: "Disposable Vape - Blueberry", category: "Disposables", price: 350, stock: 8, reorder: 10 },
    { name: "Disposable Vape - Watermelon", category: "Disposables", price: 350, stock: 0, reorder: 10 },
    { name: "Pod System Starter Kit", category: "Pod Systems", price: 1200, stock: 15, reorder: 5 },
    { name: "Refill Pods (2-pack)", category: "Pods & Coils", price: 450, stock: 30, reorder: 10 },
    { name: "Replacement Coils (5-pack)", category: "Pods & Coils", price: 400, stock: 4, reorder: 8 },
    { name: "E-Liquid 60ml - Tobacco", category: "E-Liquids", price: 550, stock: 22, reorder: 8 },
    { name: "E-Liquid 60ml - Strawberry Cream", category: "E-Liquids", price: 550, stock: 12, reorder: 8 },
    { name: "USB-C Charging Cable", category: "Accessories", price: 150, stock: 50, reorder: 10 },
    { name: "Mod Kit 80W", category: "Vape Kits", price: 2800, stock: 6, reorder: 3 }
  ];

  function uid() {
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function seed() {
    return SAMPLE.map(function (p, i) {
      return {
        id: uid() + i,
        sku: "PZ-" + ("000" + (i + 1)).slice(-3),
        name: p.name,
        category: p.category,
        price: p.price,
        stock: p.stock,
        reorder: p.reorder
      };
    });
  }

  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
    return list;
  }

  function all() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return save(seed());
  }

  function clean(p) {
    return {
      name: String(p.name || "").trim(),
      category: String(p.category || "").trim() || "Other",
      sku: String(p.sku || "").trim(),
      price: Math.max(0, Number(p.price) || 0),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      reorder: Math.max(0, Math.floor(Number(p.reorder) || 0))
    };
  }

  function add(p) {
    var list = all();
    var item = clean(p);
    item.id = uid();
    if (!item.sku) item.sku = "PZ-" + ("000" + (list.length + 1)).slice(-3);
    list.push(item);
    save(list);
    return item;
  }

  function update(id, patch) {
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

  function remove(id) {
    save(all().filter(function (p) { return p.id !== id; }));
  }

  function adjustStock(id, delta) {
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

  function reset() {
    return save(seed());
  }

  // "out" = none left, "low" = at or below the reorder level, otherwise "in"
  function status(p) {
    if (p.stock <= 0) return "out";
    if (p.stock <= p.reorder) return "low";
    return "in";
  }

  var money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

  return {
    all: all,
    add: add,
    update: update,
    remove: remove,
    adjustStock: adjustStock,
    reset: reset,
    status: status,
    money: function (n) { return money.format(n); }
  };
})();
