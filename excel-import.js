"use strict";
// Importación de altas. Los libros y fotos se revisan localmente antes de confirmar.
function iniciarExcel({run, todos, cargar, subirFoto, limpiarFoto, db, autorizado}) {
  const {$, node, fail, validateImage, estados, tallas, money} = App;
  const file = $("excel-file"), photos = $("excel-photos"), save = $("excel-save");
  const list = $("excel-preview"), status = $("excel-status");
  const headers = ["Nombre", "Marca", "Categoría", "Precio", "Oferta", "Tallas", "Foto", "Descripción", "Estado"];
  const key = s => String(s ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const error = text => { throw new Error(text); };
  const message = text => { status.textContent = text; };
  let batch = [];
  function clear(reset = true) {
    list.querySelectorAll("img").forEach(img => URL.revokeObjectURL(img.src));
    list.replaceChildren();
    batch = [];
    save.hidden = true;
    if (reset) file.value = photos.value = "";
    message("");
  }
  for (const input of [file, photos]) input.onchange = () => clear(false);
  $("excel-reset").onclick = () => clear();
  function action(fn) {
    return () => run(async () => {
      if (!autorizado()) return;
      try { await fn(); }
      catch (e) { message(e.message || "No se pudo procesar el archivo."); }
    });
  }
  async function book() {
    if (!window.ExcelJS) await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "./exceljs.min.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("No se pudo cargar el lector de Excel. Inténtalo de nuevo."));
      document.head.append(script);
    });
    return new ExcelJS.Workbook();
  }
  $("excel-template").onclick = action(async () => {
    message("Preparando plantilla…");
    const [wb, brands, cats] = await Promise.all([book(), todos("marcas"), todos("categorias")]);
    const sheet = wb.addWorksheet("Productos", {views: [{state: "frozen", ySplit: 1}]});
    const guide = wb.addWorksheet("Guía");
    const opts = wb.addWorksheet("Listas");
    function head(ws, titles, widths) {
      const row = ws.addRow(titles);
      row.height = 28;
      row.eachCell((c,i) => {
        ws.getColumn(i).width = widths[i-1];
        c.font = {bold: true, size: 12, color: {argb: "FFFFFFFF"}};
        c.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FF172033"}};
        c.alignment = {vertical: "middle", indent: 1};
      });
    }
    head(sheet, headers, [36,22,35,16,16,28,30,48,30]);
    head(guide, ["Campo", "Ejemplo", "Cómo completarlo"], [20,32,76]);
    head(opts, ["Marca", "Categoría", "Estado"], [25,38,32]);
    const examples = [
      ["Modelo blanco","Un modelo nuevo por fila, sin repetir nombres."],
      ["Nike","Selecciona una marca existente de la lista."],
      ["NIKE 1","Selecciona una categoría existente."],
      ["399.00","Precio normal en soles. Escribe solo el número."],
      ["254.00","Opcional. Debe ser menor que el precio normal."],
      ["40, 41, 42","Separa las tallas europeas del 36 al 46 con comas."],
      ["modelo-blanco.jpg","Nombre exacto con extensión. Selecciona las fotos en el panel."],
      ["Zapatillas urbanas","Opcional. Hasta 1000 caracteres."],
      ["Oferta","Si lo dejas vacío se asignará Disponible u Oferta según el precio."]
    ];
    examples.forEach(([sample,note],i) => {
      const row = guide.addRow([headers[i],sample,note]);
      row.height = 36;
      row.alignment = {vertical: "middle",wrapText: true};
      row.getCell(1).font = {bold:true};
    });
    const names = rows => rows.map(r => r.nombre).sort((a,b) => a.localeCompare(b,"es"));
    [names(brands),names(cats),estados].forEach((items,i) => {
      const col = "ABC"[i];
      items.forEach((v,j) => { opts.getCell(col+(j+2)).value = v; });
      if (items.length) wb.definedNames.add("Listas!$"+col+"$2:$"+col+"$"+(items.length+1), "Lista"+col);
    });
    for (let i=2;i<=101;i++) {
      sheet.getRow(i).height = 22;
      for (const [col,name] of [["B","ListaA"],["C","ListaB"],["I","ListaC"]]) {
        sheet.getCell(col+i).dataValidation = {type:"list",allowBlank:true,formulae:[name],showErrorMessage:true,error:"Selecciona una opción de la lista."};
      }
      for (const col of ["D","E"]) sheet.getCell(col+i).numFmt = '0.00';
      sheet.getCell("F"+i).numFmt = "@";
    }
    const link = node("a");
    link.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    link.download = "Plantilla-JC.xlsx";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
    message("Completa Productos desde la fila 2. Consulta la hoja Guía para ver ejemplos.");
  });
  function amount(v) {
    const text = String(v).trim().replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(text) || +text <= 0 || +text > 9999999999) error("Precio inválido. Usa un número positivo con hasta dos decimales.");
    return +text;
  }
  function match(rows, text, field) {
    const equal = rows.filter(r => key(r.nombre) === key(text));
    if (equal.length !== 1) error(field + " sin identificar. Usa una opción de la plantilla.");
    return equal[0].id;
  }
  function cell(row, col) {
    const v = row.getCell(col).value;
    if (v == null) return "";
    if (typeof v === "string" || typeof v === "number") return String(v).trim();
    if (v.richText) return v.richText.map(t => t.text).join("").trim();
    error("Usa valores simples en " + headers[col-1] + ", sin fórmulas ni enlaces.");
  }
  async function check() {
    clear(false);
    const source = file.files[0];
    if (!source || !/\.xlsx$/i.test(source.name) || source.size > 10*1024*1024) error("Selecciona un archivo .xlsx de hasta 10 MB.");
    message("Leyendo el archivo…");
    const wb = await book();
    try { await wb.xlsx.load(await source.arrayBuffer()); }
    catch { error("No se pudo abrir el Excel. Usa la plantilla .xlsx sin contraseña."); }
    const ws = wb.getWorksheet("Productos") || wb.worksheets[0];
    if (!ws || !headers.every((name,i) => key(cell(ws.getRow(1),i+1)) === key(name))) error("Conserva las nueve columnas de la plantilla, en el mismo orden.");
    const rows = [];
    ws.eachRow((row,n) => { if (n>1 && row.hasValues) rows.push(row); });
    if (!rows.length || rows.length>100) error("Completa entre 1 y 100 filas en Productos.");
    const [brands,cats,products] = await Promise.all([todos("marcas"),todos("categorias"),todos("productos")]);
    const seen = new Set(products.map(x => key(x.nombre)));
    const images = new Map();
    for (const photo of photos.files) {
      if (images.has(key(photo.name))) error("Hay dos imágenes con el mismo nombre: " + photo.name);
      images.set(key(photo.name),photo);
    }
    let errors = 0;
    for (const row of rows) {
      const item = node("li");
      const prefix = "Fila " + row.number + " · ";
      try {
        const [nombre,marca,cat,normal,oferta,sizes,photo,descripcion,state] = headers.map((_,i) => cell(row,i+1));
        if (!nombre || nombre.length>120 || descripcion.length>1000) error("Revisa el nombre (1–120 caracteres) y la descripción (máximo 1000).");
        if (seen.has(key(nombre))) error("Modelo repetido en Excel o en la tienda: " + nombre);
        const precio = amount(normal), precio_oferta = oferta ? amount(oferta) : null;
        if (precio_oferta !== null && precio_oferta >= precio) error("La oferta debe ser menor que el precio normal.");
        const estado = state ? estados.find(s => key(s) === key(state)) : (oferta ? "Oferta" : "Disponible");
        if (!estado || (estado==="Oferta" && !oferta)) error("Revisa el estado y el precio de oferta.");
        const nums = [...new Set(sizes.replace(/EUR\s*/gi,"").split(/[,;\s]+/).filter(Boolean).sort())];
        const stock = nums.map(n => "EUR " + n);
        if (!stock.length || !stock.every(t => tallas.includes(t))) error("Tallas incorrectas. Ejemplo: 40, 41, 42.");
        const marca_id = match(brands,marca,"Marca"), categoria_id = match(cats,cat,"Categoría");
        const image = images.get(key(photo));
        if (!image) error("Selecciona la foto " + (photo || "indicada en la columna Foto") + " en el panel.");
        await validateImage(image);
        const thumb = node("img");
        thumb.alt = "";
        thumb.src = URL.createObjectURL(image);
        item.append(thumb,node("span","",prefix+nombre+" · "+marca+" · "+cat+" · "+money(precio)+(oferta?" → "+money(precio_oferta):"")+" · EUR "+nums.join(", ")+" · "+estado));
        seen.add(key(nombre));
        batch.push({image,data:{nombre,marca_id,categoria_id,precio,precio_oferta,tallas:stock,descripcion,estado}});
      } catch (e) {
        errors++;
        item.append(node("span","error",prefix+e.message));
      }
      list.append(item);
    }
    if (!autorizado()) return clear();
    if (errors) return message("Corrige las filas indicadas y vuelve a revisar. No se guardó ningún producto.");
    message("Revisa las fotos, tallas y precios. Al confirmar se publicarán los modelos en la tienda.");
    save.textContent = "Confirmar e importar ("+batch.length+")";
    save.hidden = false;
  }
  $("excel-check").onclick = action(check);
  save.onclick = action(async () => {
    if (!batch.length || save.hidden) return;
    const existing = new Set((await todos("productos")).map(p => key(p.nombre)));
    if (batch.some(p => existing.has(key(p.data.nombre)))) {
      clear(false);
      error("El catálogo cambió. Vuelve a revisar los duplicados.");
    }
    const uploads = new Map(), data = [];
    try {
      for (const {image,data:product} of batch) {
        if (!autorizado()) error("Sesión vencida.");
        message("Preparando producto " + (data.length+1) + " de " + batch.length + "…");
        if (!uploads.has(image)) uploads.set(image,await subirFoto(image));
        data.push({...product,imagen_path:uploads.get(image)});
      }
      if (!autorizado() || data.length !== batch.length) error("Sesión vencida.");
      fail(await db.from("productos").insert(data).select("id"));
    } catch (e) {
      for (const path of uploads.values()) await limpiarFoto(path);
      clear(false);
      error("No se pudo confirmar la importación. Revisa el catálogo antes de reintentar. " + e.message);
    }
    clear();
    message("Productos publicados: " + data.length + ".");
    try { await cargar(); } catch { message("Productos publicados. Recarga el panel para verlos."); }
  });
  return clear;
}
