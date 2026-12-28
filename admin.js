"use strict";
(() => {
  const {$, node, button, option, fail, tallas, estados, validateImage, compressImage, renderFoto, formatMarca} = App;
  const db = App.client();
  let categorias = [], marcas = [], productos = [];
  let categoriaId = null, marcaId = null, productoId = null;
  let autorizado = false, ocupado = false, previewUrl = "";
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const nombresGenericos = new Set(["zapatilla", "zapatillas", "zapato", "zapatos", "producto", "productos", "test", "prueba", "modelo"]);
  const norm = s => String(s || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const aviso = text => { $("aviso").textContent = text; };
  const errorProducto = text => { $("error-producto").textContent = text; };

  function traducirErrorAuth(err) {
    const msg = String(err?.message || "");
    if (/invalid login credentials/i.test(msg)) return "Correo o contraseña incorrectos.";
    if (/email not confirmed/i.test(msg)) return "Tu correo todavía no está confirmado en Supabase.";
    if (/rate limit|too many/i.test(msg)) return "Demasiados intentos. Espera un momento antes de volver a intentar.";
    if (/failed to fetch|network/i.test(msg)) return "No se pudo conectar. Revisa tu conexión a internet.";
    return msg || "No se pudo iniciar sesión.";
  }
  function limpiarPreview() {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ""; }
    const box = $("foto-preview");
    box.replaceChildren();
    box.hidden = true;
  }
  function ocultar() {
    limpiarExcel();
    limpiarPreview();
    autorizado = false;
    $("panel").hidden = true; $("login").hidden = false; $("salir").hidden = true;
    categorias = []; marcas = []; productos = [];
    resetProducto();
  }
  async function run(fn) {
    if (ocupado) return;
    $("panel").inert = true;
    ocupado = true; aviso(""); errorProducto("");
    try { await fn(); }
    catch (e) { aviso(e instanceof Error ? e.message : (e?.message || "No se pudo completar la operación.")); }
    finally { $("panel").inert = false; ocupado = false; }
  }
  async function verificar() {
    const user = fail(await db.auth.getUser()).user;
    if (!user || !fail(await db.rpc("es_admin"))) throw new Error("Esta cuenta no tiene permisos de administración.");
    autorizado = true;
    $("login").hidden = true; $("panel").hidden = false; $("salir").hidden = false;
    await cargar();
  }
  async function todos(table) {
    const rows = [];
    for (let start = 0; ; start += 1000) {
      const page = fail(await db.from(table).select("*").order("id").range(start, start + 999));
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  }
  let visitas = new Map();
  async function cargarVistas() {
    try {
      const rows = await todos("jc_vistas");
      visitas = new Map(rows.map(r => [r.id, Number(r.total)]));
    } catch { visitas = null; }
    renderProductos();
  }
  $("refrescar-vistas").onclick = () => run(cargarVistas);
  async function cargar() {
    [categorias, marcas, productos] = await Promise.all([todos("categorias"), todos("marcas"), todos("productos")]);
    renderTaxonomia("categoria", categorias);
    renderTaxonomia("marca", marcas);
    rellenarSelect("p-categoria", categorias);
    rellenarSelect("p-marca", marcas, formatMarca);
    rellenarSelect("admin-f-marca", marcas, formatMarca, "Todas");
    await cargarVistas();
    pendientes();
  }
  function rellenarSelect(id, rows, transform = s => s, placeholder = "Selecciona una opción") {
    const select = $(id), previous = select.value;
    select.replaceChildren(option("", placeholder));
    [...rows].sort((a,b) => a.nombre.localeCompare(b.nombre, "es"))
      .forEach(r => select.append(option(r.id, transform(r.nombre))));
    select.value = rows.some(r => r.id === previous) ? previous : "";
  }
  function resetTax(tipo) {
    if (tipo === "categoria") categoriaId = null; else marcaId = null;
    $("form-" + tipo).reset();
    $("cancelar-" + tipo).hidden = true;
  }
  function renderTaxonomia(tipo, rows) {
    const area = $("lista-" + tipo + "s");
    area.replaceChildren();
    if (!rows.length) area.append(node("p", "muted", "Sin registros."));
    for (const r of rows) {
      const row = node("div", "admin-row"), actions = node("div", "actions");
      actions.append(button("Editar", () => {
        if (tipo === "categoria") categoriaId = r.id; else marcaId = r.id;
        $(tipo + "-nombre").value = r.nombre;
        $("cancelar-" + tipo).hidden = false;
        $(tipo + "-nombre").focus();
      }), button("Eliminar", () => run(async () => {
        if (!confirm("¿Eliminar " + r.nombre + "? Los productos asociados impedirán el borrado.")) return;
        const result = fail(await db.from(tipo + "s").delete().eq("id", r.id).select("id"));
        if (!result.length) throw new Error("No se pudo eliminar el registro.");
        resetTax(tipo); await cargar(); aviso("Registro eliminado.");
      }), "button danger"));
      row.append(node("strong", "", r.nombre), actions); area.append(row);
    }
  }
  for (const tipo of ["categoria", "marca"]) {
    $("cancelar-" + tipo).addEventListener("click", () => resetTax(tipo));
    $("form-" + tipo).addEventListener("submit", e => {
      e.preventDefault();
      run(async () => {
        const nombre = $(tipo + "-nombre").value.trim();
        if (!nombre || nombre.length > 80) throw new Error("Escribe un nombre válido (1 a 80 caracteres).");
        const id = tipo === "categoria" ? categoriaId : marcaId;
        const lista = tipo === "categoria" ? categorias : marcas;
        if (lista.some(r => r.id !== id && norm(r.nombre) === norm(nombre))) {
          throw new Error("Ya existe un registro con ese nombre.");
        }
        const query = id ? db.from(tipo + "s").update({nombre}).eq("id", id) :
          db.from(tipo + "s").insert({nombre});
        fail(await query.select("id").single());
        resetTax(tipo); await cargar(); aviso("Registro guardado.");
      });
    });
  }
  estados.forEach(s => {
    $("p-estado").append(option(s, s));
    $("admin-f-estado").append(option(s, s));
  });
  tallas.forEach((t, i) => {
    const label = node("label"), input = node("input");
    input.type = "checkbox"; input.value = t; input.id = "talla-" + i;
    label.append(input, node("span", "", t.replace(/^EUR /, ""))); $("p-tallas").append(label);
  });
  const nike = [
    ["Nike Cortez", "Zapatillas para mujer", 469, 234.95],
    ["Nike United Jr Mercurial Superfly 10 Academy", "Zapatillas de fútbol para niños grandes", 369, 188.45],
    ["Nike Dunk Low SE", "Zapatillas para mujer", 549, 384.93],
    ["Nike Free Ride", "Zapatillas de correr para niños grandes", 369, 299.91],
    ["Nike Tennis Essential (Blanco/Azul)", "Zapatillas casuales", 369, 188.45],
    ["Nike Air Max Portal", "Zapatillas para mujer", 579, 347.94],
    ["Nike Team Hustle D 12", "Zapatillas bebé e infantil", 299, 269.91],
    ["Nike Air Max Moto 2K 2Tone", "Zapatillas para hombre", 639, 447.93],
    ["ACG Pegasus Trail GORE-TEX", "Trail running impermeable para hombre", 619, 557.91],
    ["Nike Tennis Essential (Blanco)", "Zapatillas bebé e infantil", 169, 152.91],
    ["Nike Quest 7", "Zapatillas de correr en pavimento para mujer", 379, 341.91],
    ["Nike Total 90", "Zapatillas para mujer", 569, 259.45],
    ["Nike Alphafly 3", "Carrera en pavimento para mujer", 1319, 592.45],
    ["Nike 24.7", "Zapatillas para mujer", 649, 454.93],
    ["Nike Court Vision Low 2D Premium", "Zapatillas para mujer", 319, 191.94]
  ];
  function pendientes() {
    const lista = $("borrador"), prev = lista.value;
    lista.replaceChildren(option("", "Seleccionar modelo…"));
    nike.forEach(([name], i) => {
      if (!productos.some(p => norm(p.nombre) === norm(name))) lista.append(option(i, name));
    });
    lista.value = prev;
    const sinPendientes = lista.length === 1;
    lista.disabled = sinPendientes;
    $("borrador-wrap").hidden = sinPendientes;
  }
  $("borrador").onchange = e => {
    const value = e.target.value;
    if (($("p-nombre").value || $("p-foto").files.length) &&
        !confirm("¿Reemplazar la ficha actual sin guardar?")) { e.target.value = ""; return; }
    resetProducto();
    if (!value) return;
    e.target.value = value;
    const [name, desc, normal, oferta] = nike[value];
    $("p-nombre").value = name;
    $("p-descripcion").value = desc;
    $("p-precio").value = normal;
    $("p-oferta").value = oferta;
    $("p-estado").value = "Oferta";
    $("p-marca").value = marcas.find(m => m.nombre.trim().toUpperCase() === "NIKE")?.id || "";
    $("p-categoria").value = categorias.find(c => c.nombre.trim().toUpperCase() === "NIKE 1")?.id || "";
    // No preseleccionar tallas para evitar publicar tallas equivocadas.
    document.querySelectorAll("#p-tallas input").forEach(c => { c.checked = false; });
    $("foto-actual").textContent = "Marca manualmente las tallas reales y sube la foto principal.";
  };
  $("p-foto").addEventListener("change", () => {
    limpiarPreview();
    const file = $("p-foto").files[0];
    if (!file) {
      const old = productos.find(p => p.id === productoId);
      if (old) mostrarFotoActual(old);
      return;
    }
    previewUrl = URL.createObjectURL(file);
    const img = node("img", "preview-thumb");
    img.alt = "Vista previa de la foto seleccionada";
    img.src = previewUrl;
    $("foto-preview").append(img, node("span", "muted", file.name + " · " + (file.size / 1024).toFixed(0) + " KB (se optimizará al guardar)"));
    $("foto-preview").hidden = false;
  });
  function mostrarFotoActual(p) {
    limpiarPreview();
    if (!p?.imagen_path) return;
    const box = $("foto-preview");
    box.append(renderFoto(db, p, "preview-thumb", false), node("span", "muted", "Foto actual"));
    box.hidden = false;
  }
  function resetProducto() {
    $("borrador").value = "";
    productoId = null;
    $("form-producto").reset();
    errorProducto("");
    limpiarPreview();
    $("titulo-producto").textContent = "Nuevo producto";
    $("foto-actual").textContent = "";
    $("cancelar-producto").hidden = true;
    $("btn-guardar-producto").textContent = "Guardar producto";
  }
  function editar(p) {
    $("borrador").value = "";
    productoId = p.id;
    errorProducto("");
    $("titulo-producto").textContent = "Editar producto";
    $("p-nombre").value = p.nombre;
    $("p-categoria").value = p.categoria_id; $("p-marca").value = p.marca_id;
    $("p-precio").value = p.precio; $("p-oferta").value = p.precio_oferta ?? "";
    $("p-estado").value = p.estado; $("p-descripcion").value = p.descripcion || "";
    $("p-foto").value = "";
    document.querySelectorAll("#p-tallas input").forEach(c => { c.checked = Array.isArray(p.tallas) && p.tallas.includes(c.value); });
    mostrarFotoActual(p);
    $("foto-actual").textContent = "Se conserva la foto actual si no eliges otra.";
    $("cancelar-producto").hidden = false;
    $("btn-guardar-producto").textContent = "Actualizar producto";
    $("seccion-producto").scrollIntoView({block: "start", behavior: "smooth"});
    $("p-nombre").focus();
  }
  function renderProductos() {
    const area = $("lista-productos");
    area.replaceChildren();
    const total = p => visitas?.get(p.id) || 0;
    const query = norm($("admin-buscar").value);
    const fMarca = $("admin-f-marca").value;
    const fEstado = $("admin-f-estado").value;
    const filtrados = productos.filter(p => {
      if (query && !norm(p.nombre).includes(query)) return false;
      if (fMarca && p.marca_id !== fMarca) return false;
      if (fEstado && p.estado !== fEstado) return false;
      return true;
    }).sort((a,b) => total(b) - total(a) || a.nombre.localeCompare(b.nombre, "es"));

    $("resumen-vistas").textContent = visitas
      ? productos.reduce((s,p) => s + total(p), 0) + " visualizaciones totales · " + productos.length + " modelos"
      : "No se pudieron consultar las visualizaciones.";
    $("admin-resultado").textContent = filtrados.length === 1
      ? "1 producto mostrado"
      : filtrados.length + " productos mostrados";

    if (!filtrados.length) {
      area.append(node("p", "muted empty-admin", productos.length ? "Ningún producto coincide con el filtro." : "Todavía no hay productos."));
      return;
    }
    const marcaById = new Map(marcas.map(m => [m.id, formatMarca(m.nombre)]));
    for (const p of filtrados) {
      const row = node("div", "admin-row admin-product-row");
      const thumbWrap = node("div", "admin-thumb-wrap");
      thumbWrap.append(renderFoto(db, p, "admin-thumb", true));

      const info = node("div", "admin-product-info");
      info.append(node("strong", "", p.nombre));
      const precioText = p.precio_oferta != null && Number(p.precio_oferta) < Number(p.precio)
        ? App.money(p.precio_oferta) + " (antes " + App.money(p.precio) + ")"
        : App.money(p.precio);
      info.append(node("p", "muted", (marcaById.get(p.marca_id) || "Sin marca") + " · " + precioText));
      info.append(node("p", "muted admin-sizes", "Tallas: " + (Array.isArray(p.tallas) && p.tallas.length ? p.tallas.map(t => t.replace(/^EUR /, "")).join(", ") : "Ninguna")));
      if (visitas) info.append(node("span", "view-count", total(p) + (total(p) === 1 ? " visualización" : " visualizaciones")));

      const actions = node("div", "actions admin-product-actions");
      const statusSel = node("select", "admin-status-select");
      statusSel.setAttribute("aria-label", "Estado de " + p.nombre);
      estados.forEach(st => statusSel.append(option(st, st)));
      statusSel.value = p.estado;
      statusSel.addEventListener("change", () => run(async () => {
        const nuevoEstado = statusSel.value;
        if (nuevoEstado === "Oferta" && p.precio_oferta == null) {
          statusSel.value = p.estado;
          editar(p);
          $("p-estado").value = "Oferta";
          $("p-oferta").focus();
          errorProducto("Indica el precio de oferta y pulsa Actualizar producto.");
          return;
        }
        fail(await db.from("productos").update({estado: nuevoEstado}).eq("id", p.id).select("id").single());
        p.estado = nuevoEstado;
        renderProductos();
        aviso("Estado actualizado: " + p.nombre + " → " + nuevoEstado + ".");
      }));

      actions.append(
        statusSel,
        button("Editar", () => editar(p)),
        button("Eliminar", () => run(async () => {
          if (!confirm("¿Eliminar el producto «" + p.nombre + "»?")) return;
          const deleted = fail(await db.from("productos").delete().eq("id", p.id).select("id"));
          if (!deleted.length) throw new Error("No se pudo eliminar el producto.");
          await limpiarFoto(p.imagen_path);
          if (productoId === p.id) resetProducto();
          productos = productos.filter(x => x.id !== p.id);
          renderProductos();
          pendientes();
          aviso("Producto eliminado.");
        }), "button danger")
      );
      row.append(thumbWrap, info, actions);
      area.append(row);
    }
  }
  ["admin-buscar", "admin-f-marca", "admin-f-estado"].forEach(id => {
    const evt = id === "admin-buscar" ? "input" : "change";
    $(id).addEventListener(evt, () => renderProductos());
  });
  async function subirFoto(rawFile) {
    const file = await compressImage(rawFile);
    const {type, ext} = await validateImage(file);
    const path = crypto.randomUUID() + "." + ext;
    fail(await db.storage.from("productos").upload(path, file, {
      contentType: type,
      cacheControl: "31536000",
      upsert: false
    }));
    return path;
  }
  async function limpiarFoto(path) {
    if (!App.imagePattern.test(path || "")) return;
    try {
      const result = await db.from("productos").select("id", {count: "exact", head: true}).eq("imagen_path", path);
      fail(result);
      if (result.count === 0) fail(await db.storage.from("productos").remove([path]));
    } catch { /* Una foto sin referencias puede limpiarse desde Storage. */ }
  }
  $("cancelar-producto").addEventListener("click", resetProducto);
  $("form-producto").addEventListener("submit", e => {
    e.preventDefault();
    run(async () => {
      if (!autorizado) throw new Error("Inicia sesión.");
      const old = productos.find(p => p.id === productoId);
      const nombre = $("p-nombre").value.trim().replace(/\s+/g, " ");
      const precio = Number($("p-precio").value);
      const oferta = $("p-oferta").value === "" ? null : Number($("p-oferta").value);
      const sizes = [...document.querySelectorAll("#p-tallas input:checked")].map(c => c.value);
      let estado = $("p-estado").value;
      const failForm = (msg, focusId) => {
        errorProducto(msg);
        if (focusId && $(focusId)) $(focusId).focus();
        throw new Error(msg);
      };
      if (!nombre || nombre.length < 3 || nombre.length > 120) failForm("Escribe el nombre del modelo (mínimo 3 caracteres).", "p-nombre");
      if (nombresGenericos.has(norm(nombre))) failForm("Usa el nombre real del modelo, no un texto genérico como «" + nombre + "».", "p-nombre");
      if (productos.some(p => p.id !== productoId && norm(p.nombre) === norm(nombre))) {
        failForm("Ya existe otro producto con ese nombre: «" + nombre + "».", "p-nombre");
      }
      if (!categorias.some(c => c.id === $("p-categoria").value)) failForm("Selecciona una categoría.", "p-categoria");
      if (!marcas.some(m => m.id === $("p-marca").value)) failForm("Selecciona una marca.", "p-marca");
      if (!Number.isFinite(precio) || precio <= 0) failForm("Ingresa un precio válido mayor a 0.", "p-precio");
      if (oferta !== null && (!Number.isFinite(oferta) || oferta <= 0 || oferta >= precio)) {
        failForm("El precio de oferta debe ser mayor a 0 y menor que el precio normal.", "p-oferta");
      }
      if (estado === "Oferta" && oferta === null) failForm("Para marcar como Oferta debes escribir un precio de oferta.", "p-oferta");
      if (oferta !== null && estado === "Disponible") {
        estado = "Oferta";
        $("p-estado").value = "Oferta";
      }
      if (!sizes.length) failForm("Marca al menos una talla europea disponible.");
      const file = $("p-foto").files[0];
      if (productoId && !old) failForm("El producto ya no existe. Cancela la edición.");
      if (!old && !file) failForm("Selecciona la foto principal del producto.", "p-foto");

      const saveBtn = $("btn-guardar-producto");
      const prevText = saveBtn.textContent;
      saveBtn.disabled = true;
      let uploaded = null;
      try {
        if (file) {
          saveBtn.textContent = "Optimizando y subiendo foto…";
          uploaded = await subirFoto(file);
        }
        if (!autorizado) throw new Error("Sesión vencida. Vuelve a iniciar sesión.");
        saveBtn.textContent = "Guardando…";
        const data = {
          nombre, precio, precio_oferta: oferta, tallas: sizes, estado,
          categoria_id: $("p-categoria").value, marca_id: $("p-marca").value,
          descripcion: $("p-descripcion").value.trim(), imagen_path: uploaded || old.imagen_path
        };
        try {
          if (uploaded && old?.foto_indice != null) data.foto_indice = null;
          const query = productoId ? db.from("productos").update(data).eq("id", productoId) :
            db.from("productos").insert(data);
          fail(await query.select("id").single());
        } catch (error) {
          if (uploaded) await limpiarFoto(uploaded);
          throw error;
        }
        if (uploaded && old) await limpiarFoto(old.imagen_path);
        resetProducto();
        await cargar();
        aviso("Producto guardado correctamente.");
      } finally {
        saveBtn.disabled = false;
        if (productoId === null && saveBtn.textContent !== "Guardar producto") saveBtn.textContent = "Guardar producto";
        else if (productoId !== null) saveBtn.textContent = prevText;
      }
    });
  });
  $("form-login").addEventListener("submit", e => {
    e.preventDefault();
    if (!db) { aviso("Configura primero SUPABASE_URL y SUPABASE_ANON_KEY."); return; }
    const email = $("email").value.trim(), password = $("password").value;
    if (!email || !password) { aviso("Ingresa tu correo y contraseña."); return; }
    run(async () => {
      const btn = $("btn-login");
      btn.disabled = true;
      btn.textContent = "Entrando…";
      try {
        fail(await db.auth.signInWithPassword({email, password}));
        $("password").value = "";
        await verificar();
      } catch (error) {
        try { await db.auth.signOut(); } catch {}
        ocultar();
        throw new Error(traducirErrorAuth(error));
      } finally {
        btn.disabled = false;
        btn.textContent = "Entrar al panel";
      }
    });
  });
  $("salir").addEventListener("click", () => run(async () => {
    fail(await db.auth.signOut()); ocultar(); aviso("Sesión cerrada.");
  }));
  async function inicio() {
    if (!db) { aviso("Conexión pendiente. Completa config.js con la URL y la clave pública de Supabase."); return; }
    const session = fail(await db.auth.getSession()).session;
    if (session) {
      try { await verificar(); }
      catch (e) { await db.auth.signOut(); ocultar(); aviso(traducirErrorAuth(e)); }
    }
    db.auth.onAuthStateChange(event => { if (event === "SIGNED_OUT") ocultar(); });
  }

  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject; reader.readAsDataURL(blob);
    });
  }
  $("exportar").addEventListener("click", () => run(async () => {
    if (!autorizado) return;
    const [cats, brands, prods] = await Promise.all([todos("categorias"), todos("marcas"), todos("productos")]);
    const imagenes = {};
    for (const path of new Set(prods.map(p => p.imagen_path))) {
      if (!App.imagePattern.test(path)) throw new Error("Ruta de imagen inválida.");
      const blob = fail(await db.storage.from("productos").download(path));
      const type = path.endsWith(".jpg") ? "image/jpeg" : path.endsWith(".png") ? "image/png" : "image/webp";
      imagenes[path] = {type, data: await toBase64(blob)};
    }
    const blob = new Blob([JSON.stringify({version: 1, categorias: cats, marcas: brands, productos: prods, imagenes})],
      {type: "application/json"});
    if (blob.size > 200 * 1024 * 1024) throw new Error("El respaldo supera 200 MB.");
    const url = URL.createObjectURL(blob), a = node("a");
    a.href = url; a.download = "respaldo-jc-" + new Date().toISOString().slice(0,10) + ".json";
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    aviso("Respaldo exportado.");
  }));
  function validarRespaldo(obj) {
    if (!obj || obj.version !== 1 || !Array.isArray(obj.categorias) || !Array.isArray(obj.marcas) ||
      !Array.isArray(obj.productos) || !obj.imagenes || typeof obj.imagenes !== "object")
      throw new Error("Formato de respaldo inválido.");
    const tax = rows => rows.map(r => {
      if (!r || !uuid.test(r.id) || typeof r.nombre !== "string" || !r.nombre.trim() || r.nombre.length > 80)
        throw new Error("Categoría o marca inválida.");
      return {id: r.id, nombre: r.nombre.trim()};
    });
    const cats = tax(obj.categorias), brands = tax(obj.marcas);
    const catIds = new Set(cats.map(r => r.id)), brandIds = new Set(brands.map(r => r.id));
    const prods = obj.productos.map(p => {
      if (!p || !uuid.test(p.id) || typeof p.nombre !== "string" || !p.nombre.trim() || p.nombre.length > 120 ||
        !catIds.has(p.categoria_id) || !brandIds.has(p.marca_id) ||
        typeof p.precio !== "number" || !Number.isFinite(p.precio) || p.precio <= 0 || p.precio > 9999999999 ||
        (p.precio_oferta != null && (typeof p.precio_oferta !== "number" || !Number.isFinite(p.precio_oferta) ||
          p.precio_oferta <= 0 || p.precio_oferta >= p.precio)) ||
        !Array.isArray(p.tallas) || !p.tallas.length || p.tallas.length > tallas.length ||
        !p.tallas.every(t => tallas.includes(t)) || !estados.includes(p.estado) ||
        (p.estado === "Oferta" && p.precio_oferta == null) ||
        typeof p.descripcion !== "string" || p.descripcion.length > 1000 ||
        !App.imagePattern.test(p.imagen_path || "") || !Object.hasOwn(obj.imagenes, p.imagen_path))
        throw new Error("Producto inválido en el respaldo.");
      return {id: p.id, nombre: p.nombre.trim(), categoria_id: p.categoria_id, marca_id: p.marca_id,
        precio: p.precio, precio_oferta: p.precio_oferta ?? null, tallas: p.tallas, estado: p.estado,
        descripcion: p.descripcion, imagen_path: p.imagen_path,
        foto_indice: Number.isInteger(p.foto_indice) ? p.foto_indice : null};
    });
    for (const rows of [cats, brands, prods]) {
      if (new Set(rows.map(r => r.id)).size !== rows.length) throw new Error("Hay identificadores repetidos.");
    }
    return {cats, brands, prods};
  }
  $("importar").addEventListener("change", e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    run(async () => {
      if (!autorizado) return;
      if (file.size > 200 * 1024 * 1024) throw new Error("El respaldo supera 200 MB.");
      const obj = JSON.parse(await file.text());
      const {cats, brands, prods} = validarRespaldo(obj);
      const images = new Map();
      for (const path of new Set(prods.map(p => p.imagen_path))) {
        const entry = obj.imagenes[path];
        if (!entry || !["image/jpeg","image/png","image/webp"].includes(entry.type) ||
          typeof entry.data !== "string" || entry.data.length > 7000000) throw new Error("Imagen inválida en el respaldo.");
        const bytes = Uint8Array.from(atob(entry.data), c => c.charCodeAt(0));
        const image = new File([bytes], path, {type: entry.type});
        await validateImage(image); images.set(path, image);
      }
      if (!confirm("¿Importar el respaldo? Se actualizarán los registros con el mismo ID. No se borrarán otros registros.")) return;
      const paths = new Map();
      for (const [path, image] of images) paths.set(path, await subirFoto(image));
      if (cats.length) fail(await db.from("categorias").upsert(cats));
      if (brands.length) fail(await db.from("marcas").upsert(brands));
      const data = prods.map(p => ({...p, imagen_path: paths.get(p.imagen_path)}));
      if (data.length) fail(await db.from("productos").upsert(data));
      resetProducto(); await cargar(); aviso("Respaldo importado.");
    }).catch(() => {});
  });
  const limpiarExcel = iniciarExcel({
    run, todos, cargar, subirFoto, limpiarFoto, db,
    autorizado: () => autorizado
  });
  inicio().catch(e => aviso(traducirErrorAuth(e)));
})();
