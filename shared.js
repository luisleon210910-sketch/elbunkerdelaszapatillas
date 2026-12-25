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
  function money(value) { return "S/ " + Number(value).toFixed(2); }
  function price(p) { return Number(p.precio_oferta ?? p.precio); }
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
  return {$, node, button, option, money, price, whatsapp, client, imageUrl, validateImage, fail, grupos, tallas, estados, imagePattern};
})();
