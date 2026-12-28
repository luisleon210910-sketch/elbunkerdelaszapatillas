"use strict";
(() => {
  const {$, node, button, option, money, price, formatMarca, whatsapp, renderFoto, fail} = App;
  const db = App.client();
  const cart = new Map();
  let categorias = new Map(), marcas = new Map(), pagina = 0, version = 0, timer;
  const PAGE = 12;
  const disponible = p => !["Agotado", "Consultar por WhatsApp"].includes(p.estado);
  const nombreMarca = id => formatMarca(marcas.get(id));

  $("slogan").textContent = TIENDA.slogan;
  $("hero-descripcion").textContent = TIENDA.descripcion;
  $("direccion").textContent = TIENDA.direccion;
  $("horario").textContent = TIENDA.horario;
  if (TIENDA.pagos && $("medios-pago")) $("medios-pago").textContent = TIENDA.pagos;
  if (TIENDA.cambios && $("politica-cambios")) $("politica-cambios").textContent = TIENDA.cambios;
  $("tiktok").href = TIENDA.tiktok;
  $("facebook").href = TIENDA.facebook;
  App.tallas.forEach(t => $("f-talla").append(option(t, t)));
  const motion = Boolean(window.AOS && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (motion) AOS.init({ once: true });
  document.querySelectorAll(".mobile-menu a").forEach(a => a.addEventListener("click", () => {
    document.querySelector(".mobile-menu").open = false;
  }));
  $("wa-flotante").href = whatsapp("Hola, JC. Quisiera ayuda para elegir unas zapatillas.");

  const enOferta = p => Number(p.precio_oferta) > 0 && Number(p.precio_oferta) < Number(p.precio);
  function descuentoPct(p) {
    if (!enOferta(p)) return 0;
    return 100 * (1 - price(p) / Number(p.precio));
  }
  function precios(p) {
    const line = node("div", "price-line");
    if (enOferta(p)) {
      const pct = descuentoPct(p);
      line.append(node("del", "", money(p.precio)), node("strong", "", money(price(p))),
        node("span", "discount", pct < .5 ? "Oferta" : "−" + Math.min(99, Math.round(pct)) + "%"));
    } else {
      line.append(node("strong", "", money(p.precio)));
    }
    return line;
  }
  function contacto(p, talla, consulta = false) {
    const size = talla ? ", talla " + talla : "";
    return whatsapp("Hola, JC. Quisiera " + (consulta ? "consultar por " : "pedir ") +
      p.nombre + size + " (" + money(price(p)) + "). ¿Me confirmas disponibilidad?");
  }
  function mostrarEstado(id, texto, reintentarFn = null, ocultar = false) {
    const box = $(id);
    box.replaceChildren();
    box.hidden = ocultar;
    if (ocultar) return;
    box.append(node("p", "state-text", texto));
    if (reintentarFn) {
      box.append(button("Reintentar", reintentarFn, "button secondary retry-btn"));
    }
  }
  // No se registra el desplazamiento ni se guarda información del visitante.
  const vistas = new Set();
  async function registrarVista(id) {
    const key = "jc:vista:" + id;
    if (vistas.has(id)) return;
    try { if (sessionStorage.getItem(key)) return; } catch {}
    vistas.add(id);
    try {
      fail(await db.rpc("jc_registrar_vista", {modelo: id}));
    } catch {
      vistas.delete(id);
      return;
    }
    try { sessionStorage.setItem(key, "1"); } catch {}
  }
  function opciones(p, body, preseleccion) {
    const consulta = !disponible(p);
    const link = node("a", "button full direct-order",
      p.estado === "Agotado" ? "Consultar reposición" : (consulta ? "Consultar por WhatsApp" : "Pedir por WhatsApp"));
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    let talla = Array.isArray(p.tallas) && p.tallas.includes(preseleccion) ? preseleccion : "";
    link.href = contacto(p, talla, consulta);
    if (consulta) {
      body.append(node("p", "status", p.estado === "Agotado" ? "Agotado · Consulta reposición" : "Consulta tallas por WhatsApp"));
    } else {
      const sizes = node("div", "sizes");
      sizes.setAttribute("role", "group");
      sizes.setAttribute("aria-label", "Tallas disponibles de " + p.nombre);
      sizes.append(node("span", "sizes-label", "Tallas:"));
      for (const t of p.tallas) {
        const chip = button(t.replace(/^EUR /, ""), () => {
          talla = talla === t ? "" : t;
          for (const c of sizes.querySelectorAll("button")) c.setAttribute("aria-pressed", String(c === chip && !!talla));
          link.href = contacto(p, talla);
        }, "size-chip");
        chip.setAttribute("aria-pressed", String(t === talla));
        chip.setAttribute("aria-label", t);
        sizes.append(chip);
      }
      body.append(sizes);
    }
    link.addEventListener("click", () => registrarVista(p.id));
    body.append(link);
  }
  function badgeEstado(p) {
    if (enOferta(p)) return null; // El badge de descuento ya se muestra en .price-line / posicionado
    if (p.estado === "Nuevo") return node("span", "card-badge badge-new", "Nuevo");
    if (p.estado === "Agotado") return node("span", "card-badge badge-out", "Agotado");
    if (p.estado === "Consultar por WhatsApp") return node("span", "card-badge badge-ask", "Consultar");
    return null;
  }
  function tarjeta(p, preseleccion = "") {
    const card = node("article", "product-card");
    if (motion) {
      card.dataset.aos = "jc-rise";
      card.dataset.aosOffset = "24";
    }
    const imageButton = button("", () => {
      const size = card.querySelector('.size-chip[aria-pressed="true"]');
      detalle(p, size?.getAttribute("aria-label") || "");
    }, "product-image");
    imageButton.setAttribute("aria-label", "Ver " + p.nombre);
    imageButton.append(renderFoto(db, p, "product-photo", true));
    const badge = badgeEstado(p);
    if (badge) card.append(badge);
    const body = node("div", "product-body");
    body.append(node("p", "eyebrow", nombreMarca(p.marca_id)),
      node("h3", "", p.nombre), precios(p));
    opciones(p, body, preseleccion);
    card.append(imageButton, body);
    return card;
  }
  function detalle(p, preseleccion) {
    const area = $("detalle-contenido");
    area.replaceChildren();
    const layout = node("div", "detail-layout");
    const info = node("div", "detail-info");
    const title = node("h2", "", p.nombre);
    title.id = "detalle-titulo";
    info.append(node("p", "eyebrow", nombreMarca(p.marca_id)), title,
      precios(p), node("p", "status", p.estado));
    if (p.descripcion) info.append(node("p", "muted", p.descripcion));
    const label = node("label", "", "Talla");
    const select = node("select");
    select.append(option("", "Selecciona talla"));
    App.tallas.forEach(t => select.append(option(t, p.tallas.includes(t) ? t : t + " · Sin stock")));
    if (p.tallas.includes(preseleccion)) select.value = preseleccion;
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
    const add = async () => {
      if (!select.value) { error.textContent = "Selecciona una talla."; select.focus(); return; }
      if (!p.tallas.includes(select.value)) { actualizarTalla(); return; }
      if (verificando) return;
      const talla = select.value;
      verificando = true;
      if (agregar) { agregar.textContent = "Verificando…"; }
      actualizarTalla();
      try {
        const actual = fail(await db.from("productos").select("id,nombre,tallas,estado,precio,precio_oferta")
          .eq("id", p.id).maybeSingle());
        if (!actual || !disponible(actual) || !actual.tallas.includes(talla)) {
          if (actual) {
            p.tallas = actual.tallas || [];
            p.estado = actual.estado;
            select.replaceChildren(option("", "Selecciona talla"));
            App.tallas.forEach(t => select.append(option(t, p.tallas.includes(t) ? t : t + " · Sin stock")));
          }
          error.textContent = "Ya no hay disponibilidad para esta talla. Elige otra o consulta por WhatsApp.";
          return;
        }
        const key = p.id + ":" + talla;
        const item = cart.get(key);
        if (item) item.cantidad = Math.min(20, item.cantidad + 1);
        else cart.set(key, {producto: {...p, ...actual}, talla, cantidad: 1});
        actualizarCarrito();
        $("detalle").close();
        $("carrito").showModal();
      } catch {
        error.textContent = "No se pudo comprobar la disponibilidad. Intenta nuevamente.";
      } finally {
        verificando = false;
        if (agregar) {
          agregar.textContent = "Agregar a mi pedido";
          agregar.disabled = !p.tallas.includes(select.value) && Boolean(select.value);
        }
        if (pedir) pedir.disabled = !p.tallas.includes(select.value) && Boolean(select.value);
      }
    };
    if (disponible(p)) {
      agregar = button("Agregar a mi pedido", add, "button primary full");
      pedir = button("Pedir por WhatsApp", () => {
        if (!select.value) { error.textContent = "Selecciona una talla."; select.focus(); return; }
        if (p.tallas.includes(select.value)) window.open(contacto(p, select.value), "_blank", "noopener,noreferrer");
      }, "button direct-order full");
      info.append(label, agregar, pedir, error);
    } else if (p.estado === "Agotado") {
      info.append(node("p", "muted", "Este modelo está agotado temporalmente. Escríbenos para consultar próxima reposición."));
      const a = node("a", "button direct-order full", "Consultar reposición por WhatsApp");
      a.href = contacto(p, "", true);
      a.target = "_blank"; a.rel = "noopener noreferrer";
      info.append(a);
    } else if (p.estado === "Consultar por WhatsApp") {
      const a = node("a", "button direct-order full", "Consultar por WhatsApp");
      a.href = whatsapp("Hola, JC. Quisiera consultar por " + p.nombre + ".");
      a.target = "_blank"; a.rel = "noopener noreferrer";
      info.append(a);
    }
    layout.append(renderFoto(db, p, "detail-photo", false), info);
    area.append(layout);
    $("detalle").showModal();
    registrarVista(p.id);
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
    if (!$("entrega").value) { $("error-pedido").textContent = "Selecciona un tipo de entrega."; $("entrega").focus(); return; }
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
  const labelGrupo = g => ({ "NIKE 1": "NIKE", "ADIDAS 1": "ADIDAS" }[g] || g);
  const behavior = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
  function activar(nombre) {
    grupo = nombre;
    for (const item of rail.children) item.setAttribute("aria-pressed", String(item.dataset.grupo === grupo));
  }
  function renderGrupos(visibles) {
    rail.replaceChildren();
    const lista = ["TODAS", ...visibles];
    for (const key of lista) {
      const item = button(labelGrupo(key), () => {
        activar(key);
        $("f-categoria").value = $("f-marca").value = "";
        rail.scrollTo({left: item.offsetLeft - (rail.clientWidth - item.offsetWidth) / 2, behavior: behavior()});
        cargar();
      }, "group-chip");
      item.dataset.grupo = key;
      rail.append(item);
    }
    activar(lista.includes(grupo) ? grupo : "TODAS");
    $("rail-grupos").hidden = visibles.length === 0;
    flechas();
  }
  function grupoCoincide(row, target) {
    const catName = (categorias.get(row.categoria_id) || "").trim().toUpperCase();
    if (catName === target) return true;
    if (App.grupos.includes(catName)) return false;
    const brandName = (marcas.get(row.marca_id) || "").trim().toUpperCase();
    const allowed = aliases[target] || [target];
    if (target === "TERREX" && /terex|terrex/i.test(row.nombre)) return true;
    if (target === "ADIDAS 1" && /terex|terrex/i.test(row.nombre)) return false;
    return allowed.includes(brandName);
  }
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
  function limpiarFiltros() {
    $("buscar").value = "";
    $("f-talla").value = "";
    $("f-marca").value = "";
    $("f-categoria").value = "";
    $("f-orden").value = "recientes";
    activar("TODAS");
    cargar();
  }
  async function cargar(reset = true) {
    if (!db) return;
    const current = ++version;
    if (reset) {
      pagina = 0;
      $("productos").replaceChildren();
    }
    mostrarEstado("estado-catalogo", "Cargando catálogo…");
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
      rows.slice(0, PAGE).forEach(p => $("productos").append(tarjeta(p, $("f-talla").value)));
      pagina++;
      const hayFiltros = grupo !== "TODAS" || $("buscar").value || $("f-categoria").value ||
        $("f-marca").value || $("f-talla").value;
      if (rows.length === 0 && pagina === 1) {
        mostrarEstado("estado-catalogo",
          hayFiltros ? "No hay productos para estos filtros." : "Próximamente nuevos productos.",
          hayFiltros ? limpiarFiltros : null,
          false);
        if (hayFiltros) {
          const btn = $("estado-catalogo").querySelector("button");
          if (btn) btn.textContent = "Limpiar filtros";
        }
      } else {
        mostrarEstado("estado-catalogo", "", null, true);
      }
      $("ver-mas").hidden = rows.length <= PAGE;
      const total = $("productos").children.length;
      $("resultado").textContent = total === 1 ? "1 producto mostrado" : total + " productos mostrados";
      if (motion) AOS.refreshHard();
    } catch {
      if (current !== version) return;
      mostrarEstado("estado-catalogo", "No se pudo cargar el catálogo.", () => cargar(reset), false);
    }
  }
  function mostrarSeleccion(productos) {
    const destacados = $("productos-destacados");
    destacados.replaceChildren();
    mostrarEstado("estado-destacados", "Próximamente nuevos productos.", null, productos.length > 0);
    destacados.dataset.total = productos.length;
    productos.forEach(p => destacados.append(tarjeta(p)));
  }
  async function iniciar() {
    if (!db) {
      mostrarEstado("estado-catalogo", "Próximamente nuevos productos.");
      mostrarEstado("estado-ofertas", "Las ofertas aparecerán cuando se conecte el catálogo.");
      mostrarEstado("estado-destacados", "Próximamente nuevos productos.");
      return;
    }
    try {
      const [cats, brands, idx] = await Promise.all([
        db.from("categorias").select("id,nombre").order("nombre"),
        db.from("marcas").select("id,nombre").order("nombre"),
        db.from("productos").select("nombre,categoria_id,marca_id").limit(1000)
      ]);
      categorias.clear(); marcas.clear();
      $("f-categoria").replaceChildren(option("", "Todas"));
      $("f-marca").replaceChildren(option("", "Todas"));
      for (const c of fail(cats)) { categorias.set(c.id, c.nombre); $("f-categoria").append(option(c.id, c.nombre)); }
      for (const m of fail(brands)) { marcas.set(m.id, m.nombre); $("f-marca").append(option(m.id, formatMarca(m.nombre))); }
      // Muestra únicamente grupos que tienen al menos 1 producto real.
      const resumen = idx.data || [];
      const gruposConStock = App.grupos.filter(g => resumen.some(r => grupoCoincide(r, g)));
      renderGrupos(gruposConStock);
      await cargar();
      const activos = () => db.from("productos").select("*").in("estado", ["Disponible", "Nuevo", "Oferta"]);
      const [top, promos, minimo] = await Promise.all([
        db.rpc("jc_mas_vistos"),
        activos().not("precio_oferta", "is", null).order("created_at", {ascending: false}).order("id").limit(40),
        activos().order("precio_final").limit(1)
      ]);
      const destacados = top.data || [];
      $("destacados").hidden = !destacados.length;
      document.querySelectorAll('a[href="#destacados"]').forEach(a => { a.hidden = !destacados.length; });
      if (destacados.length) mostrarSeleccion(destacados);
      if (minimo.data?.length) {
        $("desde").textContent = "Desde " + money(price(minimo.data[0]));
        $("desde").hidden = false;
      }
      // Prioriza los mayores descuentos que no estén ya en Destacados.
      const offers = (promos.data || [])
        .filter(p => enOferta(p) && !destacados.some(d => d.id === p.id))
        .sort((a, b) => descuentoPct(b) - descuentoPct(a))
        .slice(0, 4);
      $("productos-oferta").replaceChildren();
      mostrarEstado("estado-ofertas", "Próximamente ofertas.", null, offers.length > 0);
      offers.forEach(p => $("productos-oferta").append(tarjeta(p)));
      if (motion) AOS.refreshHard();
    } catch {
      mostrarEstado("estado-catalogo", "No se pudo conectar con el catálogo.", iniciar, false);
      mostrarEstado("estado-ofertas", "No se pudieron cargar las ofertas.", iniciar, false);
      mostrarEstado("estado-destacados", "No se pudieron cargar los destacados.", iniciar, false);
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
