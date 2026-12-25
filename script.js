"use strict";
(() => {
  const {$, node, button, option, money, price, whatsapp, imageUrl, fail} = App;
  const db = App.client();
  const cart = new Map();
  let categorias = new Map(), marcas = new Map(), pagina = 0, version = 0, timer;
  const PAGE = 12;
  const disponible = p => !["Agotado", "Consultar por WhatsApp"].includes(p.estado);
  const nombre = (map, id) => map.get(id) || "Sin especificar";

  $("slogan").textContent = TIENDA.slogan;
  $("hero-descripcion").textContent = TIENDA.descripcion;
  $("direccion").textContent = TIENDA.direccion;
  $("horario").textContent = TIENDA.horario;
  $("tiktok").href = TIENDA.tiktok;
  $("facebook").href = TIENDA.facebook;
  App.tallas.forEach(t => $("f-talla").append(option(t, t)));
  const motion = Boolean(window.AOS && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (motion) {
    AOS.init({ once: true });
  }
  document.querySelectorAll(".mobile-menu a").forEach(a => a.addEventListener("click", () => {
    document.querySelector(".mobile-menu").open = false;
  }));
  function foto(p, cls) {
    // La lámina de Nike contiene tres columnas y cinco filas de fotografías.
    if (Number.isInteger(p.foto_indice) && p.foto_indice >= 0 && p.foto_indice < 15) {
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("class", cls);
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", p.nombre);
      svg.setAttribute("viewBox", "0 0 158 116");
      svg.setAttribute("overflow", "hidden");
      const frame = document.createElementNS(ns, "svg");
      frame.setAttribute("width", "158");
      frame.setAttribute("height", "116");
      frame.setAttribute("overflow", "hidden");
      const photo = document.createElementNS(ns, "image");
      photo.setAttribute("href", imageUrl(db, p.imagen_path));
      photo.setAttribute("width", "554");
      photo.setAttribute("height", "1221");
      photo.setAttribute("x", -[23, 198, 372][p.foto_indice % 3]);
      photo.setAttribute("y", -[62, 302, 542, 783, 1023][Math.floor(p.foto_indice / 3)]);
      frame.append(photo);
      svg.append(frame);
      return svg;
    }
    const img = node("img", cls);
    img.alt = p.nombre;
    img.loading = "lazy";
    img.decoding = "async";
    const url = imageUrl(db, p.imagen_path);
    if (url) img.src = url;
    img.addEventListener("error", () => { img.hidden = true; });
    return img;
  }
  function precios(p) {
    const line = node("div", "price-line");
    line.append(node("strong", "", money(price(p))));
    if (p.precio_oferta != null) line.append(node("del", "", money(p.precio)));
    return line;
  }
  function tarjeta(p) {
    const card = node("article", "product-card");
    if (motion) {
      card.dataset.aos = "jc-rise";
      card.dataset.aosOffset = "24";
    }
    const imageButton = button("", () => detalle(p), "product-image");
    imageButton.setAttribute("aria-label", "Ver " + p.nombre);
    imageButton.append(foto(p, "product-photo"));
    const body = node("div", "product-body");
    body.append(node("p", "eyebrow", nombre(marcas, p.marca_id)),
      node("h3", "", p.nombre), node("p", "status", p.estado), precios(p),
      button("Ver producto", () => detalle(p), "button secondary full"));
    card.append(imageButton, body);
    return card;
  }
  function detalle(p) {
    const area = $("detalle-contenido");
    area.replaceChildren();
    const layout = node("div", "detail-layout");
    const info = node("div", "detail-info");
    const title = node("h2", "", p.nombre);
    title.id = "detalle-titulo";
    info.append(node("p", "eyebrow", nombre(marcas, p.marca_id)), title,
      precios(p), node("p", "status", p.estado), node("p", "muted", p.descripcion));
    const label = node("label", "", "Talla");
    const select = node("select");
    select.append(option("", "Selecciona talla"));
    App.tallas.forEach(t => select.append(option(t, p.tallas.includes(t) ? t : t + " · Sin stock")));
    label.append(select);
    const error = node("p", "error");
    error.setAttribute("role", "status");
    let agregar, pedir, verificando = false;
    const actualizarTalla = () => {
      const sinStock = Boolean(select.value && !p.tallas.includes(select.value));
      error.textContent = sinStock ? "No hay disponibilidad para la talla " + select.value + ". Elige otra talla." : "";
      if (agregar) agregar.disabled = verificando || sinStock;
      if (pedir) pedir.disabled = verificando || sinStock;
    };
    select.addEventListener("change", actualizarTalla);
    const add = async open => {
      if (!select.value) { error.textContent = "Selecciona una talla."; select.focus(); return; }
      if (!p.tallas.includes(select.value)) { actualizarTalla(); return; }
      if (verificando) return;
      const talla = select.value;
      verificando = true; actualizarTalla();
      try {
        const actual = fail(await db.from("productos").select("id,nombre,tallas,estado,precio,precio_oferta")
          .eq("id", p.id).maybeSingle());
        if (!actual || !disponible(actual) || !actual.tallas.includes(talla)) {
          error.textContent = "Ya no hay disponibilidad para esta talla. Elige otra o consulta por WhatsApp.";
          return;
        }
        const key = p.id + ":" + talla;
        const item = cart.get(key);
        if (item) item.cantidad = Math.min(20, item.cantidad + 1);
        else cart.set(key, {producto: {...p, ...actual}, talla, cantidad: 1});
        actualizarCarrito();
        $("detalle").close();
        if (open) $("carrito").showModal();
        else $("abrir-carrito").focus();
      } catch {
        error.textContent = "No se pudo comprobar la disponibilidad. Intenta nuevamente.";
      } finally {
        verificando = false;
        if (agregar) agregar.disabled = !p.tallas.includes(select.value) && Boolean(select.value);
        if (pedir) pedir.disabled = !p.tallas.includes(select.value) && Boolean(select.value);
      }
    };
    if (disponible(p)) {
      agregar = button("Agregar a mi pedido", () => add(false), "button primary full");
      pedir = button("Pedir por WhatsApp", () => add(true), "button secondary full");
      info.append(label, agregar, pedir, error);
    } else if (p.estado === "Consultar por WhatsApp") {
      const a = node("a", "button primary full", "Consultar por WhatsApp");
      a.href = whatsapp("Hola, quisiera consultar por " + p.nombre + ".");
      a.target = "_blank"; a.rel = "noopener noreferrer";
      info.append(a);
    }
    layout.append(foto(p, "detail-photo"), info);
    area.append(layout);
    $("detalle").showModal();
  }
  function actualizarCarrito() {
    const area = $("items-carrito");
    area.replaceChildren();
    let cents = 0, count = 0;
    for (const [key, item] of cart) {
      const unit = Math.round(price(item.producto) * 100);
      cents += unit * item.cantidad; count += item.cantidad;
      const row = node("div", "cart-row");
      const info = node("div");
      info.append(node("strong", "", item.producto.nombre),
        node("p", "muted", item.talla + " · " + money(unit / 100)));
      const controls = node("div", "quantity");
      const change = delta => {
        item.cantidad = Math.min(20, item.cantidad + delta);
        if (item.cantidad <= 0) cart.delete(key);
        actualizarCarrito();
      };
      const minus = button("−", () => change(-1), "icon-button");
      const plus = button("+", () => change(1), "icon-button");
      minus.setAttribute("aria-label", "Quitar una unidad de " + item.producto.nombre);
      plus.setAttribute("aria-label", "Añadir una unidad de " + item.producto.nombre);
      controls.append(minus, node("span", "", item.cantidad), plus);
      row.append(info, controls);
      area.append(row);
    }
    if (!count) area.append(node("p", "empty", "Tu pedido está vacío."));
    $("contador").textContent = count;
    $("total").textContent = money(cents / 100);
    $("error-pedido").textContent = "";
  }
  $("abrir-carrito").addEventListener("click", () => { actualizarCarrito(); $("carrito").showModal(); });
  $("form-pedido").addEventListener("submit", e => {
    e.preventDefault();
    if (!cart.size) { $("error-pedido").textContent = "Agrega al menos un producto."; return; }
    if (!$("entrega").value) return;
    // El vendedor confirma el precio y stock final al recibir el mensaje.
    const lines = ["Hola, quiero consultar este pedido de JC El Búnker de las Zapatillas."];
    let cents = 0;
    for (const item of cart.values()) {
      const unit = Math.round(price(item.producto) * 100);
      cents += unit * item.cantidad;
      lines.push(item.cantidad + " × " + item.producto.nombre + " · " + item.talla + " · " + money(unit / 100));
    }
    lines.push("Entrega: " + $("entrega").value, "Total referencial: " + money(cents / 100),
      "Quedo atento a la confirmación de precio y stock.");
    window.open(whatsapp(lines.join(String.fromCharCode(10))), "_blank", "noopener,noreferrer");
  });
  const rail = $("grupos");
  let grupo = "TODAS";
  const aliases = {
    "FILA Y RS": ["FILA", "RS"], "JORDAN": ["JORDAN", "NIKE JORDAN"],
    "NIKE 1": ["NIKE"], "ADIDAS 1": ["ADIDAS"],
    "NEW BALANCE Y CONVERSE": ["NEW BALANCE", "CONVERSE"],
    "CATERPILLAR, HI-TEC Y GOODYEAR": ["CATERPILLAR", "HI-TEC", "GOODYEAR"]
  };
  const behavior = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
  function activar(nombre) {
    grupo = nombre;
    for (const item of rail.children) item.setAttribute("aria-pressed", String(item.textContent === grupo));
  }
  for (const label of [...App.grupos, "TODAS"]) {
    const item = button(label, () => {
      activar(label);
      $("f-categoria").value = $("f-marca").value = "";
      rail.scrollTo({left: item.offsetLeft - (rail.clientWidth - item.offsetWidth) / 2, behavior: behavior()});
      cargar();
    }, "group-chip");
    rail.append(item);
  }
  activar(grupo);
  function flechas() {
    $("prev-group").disabled = rail.scrollLeft <= 1;
    $("next-group").disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1;
  }
  rail.addEventListener("scroll", flechas, {passive: true});
  new ResizeObserver(flechas).observe(rail);
  for (const [id, dir] of [["prev-group", -1], ["next-group", 1]]) {
    $(id).onclick = () => rail.scrollBy({left: dir * rail.clientWidth * .8, behavior: behavior()});
  }
  function filtrarGrupo(q) {
    if (grupo === "TODAS") return q;
    // Una colección explícita tiene prioridad sobre la marca de productos anteriores.
    const condiciones = [];
    const anteriores = [];
    for (const [id, name] of categorias) {
      const key = name.trim().toUpperCase();
      if (key === grupo) condiciones.push("categoria_id.eq." + id);
      if (!App.grupos.includes(key)) anteriores.push(id);
    }
    const ids = [...marcas].filter(([,name]) =>
      (aliases[grupo] || [grupo]).includes(name.trim().toUpperCase())).map(([id]) => id);
    if (anteriores.length) {
      const legacy = "categoria_id.in.(" + anteriores.join(",") + ")";
      if (ids.length) {
        const exclusion = grupo === "ADIDAS 1" ? ",nombre.not.ilike.*terex*,nombre.not.ilike.*terrex*" : "";
        condiciones.push("and(" + legacy + ",marca_id.in.(" + ids.join(",") + ")" + exclusion + ")");
      }
      if (grupo === "TERREX") condiciones.push("and(" + legacy + ",or(nombre.ilike.*terex*,nombre.ilike.*terrex*))");
    }
    return condiciones.length ? q.or(condiciones.join(",")) : q.is("id", null);
  }
  async function cargar(reset = true) {
    if (!db) return;
    const current = ++version;
    if (reset) {
      pagina = 0;
      $("productos").replaceChildren();
    }
    $("estado-catalogo").hidden = false;
    $("estado-catalogo").textContent = "Cargando catálogo…";
    $("ver-mas").hidden = true;
    try {
      let q = filtrarGrupo(db.from("productos").select("*"));
      const search = $("buscar").value.trim().replace(/[%_*]/g, " ").split(String.fromCharCode(92)).join(" ");
      if (search) q = q.ilike("nombre", "%" + search + "%");
      if ($("f-categoria").value) q = q.eq("categoria_id", $("f-categoria").value);
      if ($("f-marca").value) q = q.eq("marca_id", $("f-marca").value);
      if ($("f-talla").value) q = q.contains("tallas", [$("f-talla").value]);
      const order = $("f-orden").value;
      q = order === "recientes" ? q.order("created_at", {ascending: false}) :
        q.order("precio_final", {ascending: order === "asc"});
      const rows = fail(await q.order("id").range(pagina * PAGE, pagina * PAGE + PAGE));
      if (current !== version) return;
      rows.slice(0, PAGE).forEach(p => $("productos").append(tarjeta(p)));
      pagina++;
      $("estado-catalogo").hidden = rows.length > 0 || pagina > 1;
      $("estado-catalogo").textContent = grupo !== "TODAS" || $("buscar").value || $("f-categoria").value ||
        $("f-marca").value || $("f-talla").value ? "No hay productos para estos filtros." : "Próximamente nuevos productos";
      $("ver-mas").hidden = rows.length <= PAGE;
      $("resultado").textContent = $("productos").children.length + " productos mostrados";
      if (motion) AOS.refreshHard();
    } catch {
      if (current !== version) return;
      $("estado-catalogo").hidden = false;
      $("estado-catalogo").textContent = "No se pudo cargar el catálogo. Intenta nuevamente.";
    }
  }
  function mostrarSeleccion(productos) {
    const destacados = $("productos-destacados");
    destacados.replaceChildren();
    $("estado-destacados").hidden = productos.length > 0;
    $("estado-destacados").textContent = "Próximamente nuevos productos";
    productos.forEach(p => destacados.append(tarjeta(p)));
  }
  async function iniciar() {
    if (!db) {
      $("estado-catalogo").textContent = "Próximamente nuevos productos";
      $("estado-ofertas").textContent = "Las ofertas aparecerán cuando se conecte el catálogo.";
      $("estado-destacados").textContent = "Próximamente nuevos productos";
      return;
    }
    try {
      const [cats, brands] = await Promise.all([
        db.from("categorias").select("id,nombre").order("nombre"),
        db.from("marcas").select("id,nombre").order("nombre")
      ]);
      for (const c of fail(cats)) { categorias.set(c.id, c.nombre); $("f-categoria").append(option(c.id, c.nombre)); }
      for (const m of fail(brands)) { marcas.set(m.id, m.nombre); $("f-marca").append(option(m.id, m.nombre)); }
      await cargar();
      const destacados = fail(await db.from("productos").select("*").order("created_at", {ascending: false}).limit(3));
      mostrarSeleccion(destacados);
      const offers = fail(await db.from("productos").select("*").not("precio_oferta", "is", null)
        .order("created_at", {ascending: false}).limit(4));
      $("estado-ofertas").hidden = offers.length > 0;
      $("estado-ofertas").textContent = "Próximamente ofertas.";
      offers.forEach(p => $("productos-oferta").append(tarjeta(p)));
      if (motion) AOS.refreshHard();
    } catch {
      $("estado-catalogo").textContent = "No se pudo conectar con el catálogo.";
      $("estado-ofertas").textContent = "No se pudieron cargar las ofertas.";
      $("estado-destacados").textContent = "No se pudieron cargar los destacados.";
    }
  }
  $("buscar").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => cargar(), 250); });
  ["f-categoria", "f-marca", "f-talla", "f-orden"].forEach(id => $(id).addEventListener("change", () => {
    if (id === "f-categoria" || id === "f-marca") activar("TODAS");
    cargar();
  }));
  $("ver-mas").addEventListener("click", () => cargar(false));
  actualizarCarrito();
  iniciar();
})();
