function crearEnlacePedidoWhatsApp(numero, mensaje) {
  if (typeof numero !== "string" || !/^[1-9][0-9]{7,14}$/.test(numero)) {
    throw new Error("El número debe incluir el prefijo internacional y solo dígitos.");
  }
  if (typeof mensaje !== "string" || !mensaje.trim()) {
    throw new Error("El mensaje del pedido es obligatorio.");
  }

  // El vendedor siempre confirma el precio y el stock final al recibir el mensaje.
  const enlace = document.createElement("a");
  enlace.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(mensaje);
  enlace.target = "_blank";
  enlace.rel = "noopener noreferrer";
  enlace.textContent = "Enviar pedido por WhatsApp";
  return enlace;
}
