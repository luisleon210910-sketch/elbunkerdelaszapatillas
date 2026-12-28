"use strict";
const App = (() => {
  const tallas = Array.from({length: 11}, (_, i) => "EUR " + (36 + i));
  const grupos = [
    "PUMA", "FILA Y RS", "REEBOK", "JORDAN", "LACOSTE", "EXCLUSIVAS",
    "NIKE 1", "NIKE 2", "NIKE 3", "NIKE 4", "ADIDAS 1", "ADIDAS 2",
    "NEW BALANCE Y CONVERSE", "POLO", "MICHELIN", "UNDER ARMOUR", "TERREX",
    "MERRELL", "CATERPILLAR, HI-TEC Y GOODYEAR", "BABY JC"
  ];
  const estados = ["Disponible", "Nuevo", "Oferta", "Consultar por WhatsApp", "Agotado"];
  const imagePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$/;
  const $ = id => document.getElementById(id);
  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = String(text);
    return n;
  }
  function button(text, fn, cls = "button secondary") {
    const b = node("button", cls, text);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function option(value, text) {
    const o = node("option", "", text);
    o.value = value;
    return o;
  }
  function money(value) {
    const n = Number(value);
    return "S/ " + (Number.isFinite(n) ? n.toFixed(2) : "0.00");
  }
  function price(p) {
    const oferta = Number(p.precio_oferta);
    const base = Number(p.precio);
    return Number.isFinite(oferta) && oferta > 0 && oferta < base ? oferta : base;
  }
  function formatMarca(name) {
    const clean = String(name || "").trim();
    if (!clean) return "Sin especificar";
    const keepUpper = new Set(["RS", "ACG"]);
    return clean.split(/\s+/).map(word => {
      if (keepUpper.has(word.toUpperCase())) return word.toUpperCase();
      if (word.includes("-")) return word.split("-").map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "").join("-");
      return word[0].toUpperCase() + word.slice(1);
    }).join(" ");
  }
  function whatsapp(message) {
    if (!/^[1-9][0-9]{7,14}$/.test(TIENDA.whatsapp)) throw new Error("Número inválido");
    return "https://wa.me/" + TIENDA.whatsapp + "?text=" + encodeURIComponent(message);
  }
  function client() {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase) return null;
    let url;
    try { url = new URL(SUPABASE_URL); } catch { return null; }
    if (url.protocol !== "https:" || !/^[a-z0-9-]+[.]supabase[.]co$/.test(url.hostname)
      || url.pathname !== "/" || url.search || url.hash) return null;
    let publicKey = SUPABASE_ANON_KEY.startsWith("sb_publishable_");
    if (!publicKey) {
      try {
        const payload = SUPABASE_ANON_KEY.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        publicKey = JSON.parse(atob(payload)).role === "anon";
      } catch { publicKey = false; }
    }
    if (!publicKey) return null;
    return window.supabase.createClient(url.origin, SUPABASE_ANON_KEY, {
      auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }
  function imageUrl(db, path) {
    if (!imagePattern.test(path || "")) return "";
    return db.storage.from("productos").getPublicUrl(path).data.publicUrl;
  }
  // Lámina de Nike (3 columnas × 5 filas) usada por los primeros 15 productos cargados.
  function renderFoto(db, p, cls, lazy = true) {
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
    if (lazy) img.loading = "lazy";
    img.decoding = "async";
    const url = imageUrl(db, p.imagen_path);
    if (url) img.src = url;
    img.addEventListener("error", () => { img.hidden = true; });
    return img;
  }
  async function validateImage(file) {
    if (!file || file.size < 12 || file.size > 5 * 1024 * 1024) throw new Error("La imagen debe pesar hasta 5 MB.");
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const ascii = (start, end) => String.fromCharCode(...b.slice(start, end));
    let type, ext;
    if (b[0] === 255 && b[1] === 216 && b[2] === 255) { type = "image/jpeg"; ext = "jpg"; }
    else if (b[0] === 137 && ascii(1, 4) === "PNG" && b[4] === 13 && b[5] === 10 && b[6] === 26 && b[7] === 10) { type = "image/png"; ext = "png"; }
    else if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") { type = "image/webp"; ext = "webp"; }
    else throw new Error("Solo se admiten imágenes JPG, PNG o WEBP válidas.");
    if (file.type && file.type !== type) throw new Error("El formato de la imagen no coincide.");
    const bitmap = await createImageBitmap(file);
    const valid = bitmap.width <= 12000 && bitmap.height <= 12000 && bitmap.width * bitmap.height <= 40000000;
    bitmap.close();
    if (!valid) throw new Error("La imagen supera las dimensiones permitidas.");
    return {type, ext};
  }
  // Comprime y redimensiona fotos grandes del celular a WEBP antes de subir.
  async function compressImage(file, maxSide = 1200, quality = 0.82) {
    if (!file) throw new Error("Selecciona una imagen.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size > 5 * 1024 * 1024) {
      throw new Error("Solo se admiten imágenes JPG, PNG o WEBP.");
    }
    if (file.size <= 350 * 1024 && file.type === "image/webp") return file;
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return file;
    }
    try {
      const largest = Math.max(bitmap.width, bitmap.height);
      const scale = largest > maxSide ? maxSide / largest : 1;
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", quality));
      if (!blob || blob.type !== "image/webp") return file;
      // Usa la versión comprimida si realmente reduce peso o si el archivo original superaba 5 MB.
      if (blob.size < file.size || file.size > 5 * 1024 * 1024) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", {type: "image/webp"});
      }
      return file;
    } finally {
      bitmap.close();
    }
  }
  function fail(result) {
    if (result.error) throw result.error;
    return result.data;
  }
  document.querySelectorAll(".brand-logo").forEach(img => {
    const hide = () => { img.hidden = true; };
    img.addEventListener("error", hide);
    if (img.complete && !img.naturalWidth) hide();
  });
  document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => $(b.dataset.close).close()));
  return {$, node, button, option, money, price, formatMarca, whatsapp, client, imageUrl, renderFoto, validateImage, compressImage, fail, grupos, tallas, estados, imagePattern};
})();
