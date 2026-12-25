// Miniaturas de los archivos de la nube. Se guardan solo en este dispositivo,
// la primera vez que se abre (o se envía) el archivo, para no volver a bajarlo.
const KEY = "mensajero_minis";
const MAX = 40;
function read() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(all) ? all : [];
  } catch { return []; }
}
export function getThumb(key) {
  return read().find(([k]) => k === key)?.[1] || null;
}
export function saveThumb(key, dataUrl) {
  if (!dataUrl) return;
  const all = [[key, dataUrl], ...read().filter(([k]) => k !== key)].slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sin espacio: seguimos sin miniatura */ }
}
// source: imagen, video o canvas ya cargado.
export function makeThumb(source, w, h) {
  if (!w || !h) return null;
  const scale = Math.min(1, 440 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.75);
}
