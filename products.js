(function () {
  if (!Auth.current()) return;

  var listEl = document.getElementById("productList");
  var emptyEl = document.getElementById("empty");
  var countEl = document.getElementById("count");
  var searchEl = document.getElementById("search");
  var catFilter = document.getElementById("categoryFilter");
  var statusFilter = document.getElementById("statusFilter");

  var dialog = document.getElementById("productDialog");
  var form = document.getElementById("productForm");
  var dialogTitle = document.getElementById("dialogTitle");
  var dialogError = document.getElementById("dialogError");
  var editingId = null;

  var params = new URLSearchParams(window.location.search);
  if (["in", "low", "out"].indexOf(params.get("status")) !== -1) {
    statusFilter.value = params.get("status");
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

    document.getElementById("categoryList").innerHTML = names.map(function (n) {
      return '<option value="' + App.esc(n) + '"></option>';
    }).join("");
  }

  function render() {
    var q = searchEl.value.trim().toLowerCase();
    var cat = catFilter.value;
    var st = statusFilter.value;

    var items = Store.all().filter(function (p) {
      if (cat && p.category !== cat) return false;
      if (st && Store.status(p) !== st) return false;
      if (q && (p.name + " " + p.category + " " + p.sku).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    countEl.textContent = items.length + (items.length === 1 ? " product" : " products");
    emptyEl.hidden = items.length > 0;

    listEl.innerHTML = items.map(function (p) {
      var s = Store.status(p);
      var id = App.esc(p.id);
      var icon = p.image
        ? '<div class="p-icon has-img"><img src="' + App.esc(p.image) + '" alt="" loading="lazy" /></div>'
        : '<div class="p-icon" style="--h:' + hue(p.category) + '">' + App.esc(p.name.charAt(0).toUpperCase()) + "</div>";
      return '<li class="product' + (s === "out" ? " soldout" : "") + '" data-id="' + id + '">' + icon +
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
    }).join("");
  }

  function openDialog(product) {
    editingId = product ? product.id : null;
    dialogTitle.textContent = product ? "Edit Product" : "Add Product";
    dialogError.hidden = true;
    document.getElementById("fName").value = product ? product.name : "";
    document.getElementById("fCategory").value = product ? product.category : "";
    document.getElementById("fPrice").value = product ? product.price : "";
    document.getElementById("fStock").value = product ? product.stock : "";
    document.getElementById("fReorder").value = product ? product.reorder : 10;
    document.getElementById("fSku").value = product ? product.sku : "";
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    document.getElementById("fName").focus();
  }

  function closeDialog() {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  listEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    var row = e.target.closest(".product");
    if (!btn || !row) return;
    var id = row.getAttribute("data-id");
    var act = btn.getAttribute("data-act");

    if (act === "inc") Store.adjustStock(id, 1);
    else if (act === "dec") Store.adjustStock(id, -1);
    else if (act === "edit") {
      var p = Store.all().filter(function (x) { return x.id === id; })[0];
      if (p) openDialog(p);
      return;
    } else if (act === "del") {
      var target = Store.all().filter(function (x) { return x.id === id; })[0];
      if (target && confirm('Delete "' + target.name + '"?')) Store.remove(id);
      else return;
      fillCategories();
    }
    render();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = document.getElementById("fName").value.trim();
    var price = document.getElementById("fPrice").value;
    var stock = document.getElementById("fStock").value;

    if (!name) { showDialogError("Please enter a product name."); return; }
    if (price === "" || Number(price) < 0) { showDialogError("Please enter a valid price."); return; }
    if (stock === "" || Number(stock) < 0) { showDialogError("Please enter the stock quantity."); return; }

    var data = {
      name: name,
      category: document.getElementById("fCategory").value,
      price: price,
      stock: stock,
      reorder: document.getElementById("fReorder").value,
      sku: document.getElementById("fSku").value
    };

    if (editingId) Store.update(editingId, data);
    else Store.add(data);

    closeDialog();
    fillCategories();
    render();
  });

  function showDialogError(msg) {
    dialogError.textContent = msg;
    dialogError.hidden = false;
  }

  document.getElementById("addBtn").addEventListener("click", function () { openDialog(null); });
  document.getElementById("cancelBtn").addEventListener("click", closeDialog);
  searchEl.addEventListener("input", render);
  catFilter.addEventListener("change", render);
  statusFilter.addEventListener("change", render);

  fillCategories();
  render();
})();
