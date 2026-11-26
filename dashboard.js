(function () {
  var user = Auth.current();
  if (!user) return;

  document.getElementById("userName").textContent = user.username;
  document.getElementById("today").textContent = new Date().toLocaleDateString("en-PH", {
    weekday: "long", year: "numeric", month: "long", day: "numeric"
  });

  var statsEl = document.getElementById("stats");
  var restockEl = document.getElementById("restockList");
  var barsEl = document.getElementById("categoryBars");

  function stat(label, value, tone, href) {
    var tag = href ? "a" : "div";
    var attr = href ? ' href="' + href + '"' : "";
    return "<" + tag + ' class="stat ' + (tone || "") + '"' + attr + '>' +
      '<div class="label">' + App.esc(label) + "</div>" +
      '<div class="value">' + App.esc(value) + "</div></" + tag + ">";
  }

  function render() {
    var items = Store.all();
    var units = 0, value = 0, low = 0, out = 0;

    items.forEach(function (p) {
      units += p.stock;
      value += p.stock * p.price;
      var s = Store.status(p);
      if (s === "low") low++;
      if (s === "out") out++;
    });

    statsEl.innerHTML =
      stat("Products", items.length, "", "products.html") +
      stat("Units in stock", units, "good", "products.html") +
      stat("Low stock", low, low ? "low" : "", "products.html?status=low") +
      stat("Out of stock", out, out ? "out" : "", "products.html?status=out") +
      '<div class="stat wide"><div class="label">Inventory value (at selling price)</div>' +
      '<div class="value">' + App.esc(Store.money(value)) + "</div></div>";

    // Restock list: out of stock first, then lowest stock
    var needs = items.filter(function (p) { return Store.status(p) !== "in"; })
      .sort(function (a, b) { return a.stock - b.stock; });

    if (!needs.length) {
      restockEl.innerHTML = '<li class="empty" style="display:block;border:0;background:none">Everything is well stocked.</li>';
    } else {
      restockEl.innerHTML = needs.map(function (p) {
        var s = Store.status(p);
        return '<li>' +
          '<div class="grow"><div class="name">' + App.esc(p.name) + "</div>" +
          '<div class="sub">' + p.stock + " left &middot; reorder at " + p.reorder + "</div></div>" +
          '<span class="badge ' + s + '">' + App.statusText[s] + "</span>" +
          '<button class="btn-small" type="button" data-restock="' + App.esc(p.id) + '">+10</button>' +
          "</li>";
      }).join("");
    }

    // Stock by category
    var cats = {};
    items.forEach(function (p) { cats[p.category] = (cats[p.category] || 0) + p.stock; });
    var names = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; });
    var max = Math.max.apply(null, names.map(function (n) { return cats[n]; }).concat([1]));

    barsEl.innerHTML = names.length ? names.map(function (n) {
      return '<div class="bar-row"><div class="bar-top"><span>' + App.esc(n) + "</span><span>" +
        cats[n] + ' units</span></div><div class="bar-track"><div class="bar-fill" style="width:' +
        Math.round((cats[n] / max) * 100) + '%"></div></div></div>';
    }).join("") : '<p class="empty">No products yet.</p>';
  }

  restockEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-restock]");
    if (!btn) return;
    Store.adjustStock(btn.getAttribute("data-restock"), 10);
    render();
  });

  document.getElementById("resetData").addEventListener("click", function (e) {
    e.preventDefault();
    if (confirm("Replace all products with the sample products? Your changes will be lost.")) {
      Store.reset();
      render();
    }
  });

  render();
})();
