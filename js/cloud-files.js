// Subida/bajada de archivos pesados a Google Drive, con UNA cuenta de Google
// compartida por los tres (no cada quien la suya): sin tarjeta, sin servidor
// propio. Se usa SOLO como respaldo: cuando una foto, un video o un modelo 3D
// no entra comprimido en un mensaje normal, se sube completo acá; el mensaje
// de Firestore solo guarda el id de ese archivo (la "key"). Como todos
// autorizan con la misma cuenta, no hace falta compartir nada entre ellos:
// quien lo sube y quien lo baja ven el mismo Drive.
//
// Hay que completar GOOGLE_CLIENT_ID en config.js antes de que esto funcione
// (ver google-drive/LEEME.md).
import * as config from "./config.js?v=20261227b";
const { GOOGLE_CLIENT_ID } = config;

const SCOPE = "https://www.googleapis.com/auth/drive.file";

let gisPromise = null;
function loadGIS() {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve(window.google);
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new Error("sin-google-oauth2")));
    s.onerror = () => reject(new Error("no-se-pudo-cargar-google"));
    document.head.appendChild(s);
  });
  return gisPromise;
}

// Precarga el script de Google (sin pedir login) para que, cuando haga falta
// subir algo pesado, el popup de inicio de sesión se abra al toque sin demora:
// los navegadores solo dejan abrir ese popup si pasa justo después de un clic,
// y cargar el script por primera vez tarda lo suficiente como para perder esa
// "ventana". Conviene llamarla apenas arranca la app, sin esperar su resultado.
export function preloadGoogleIdentity() {
  loadGIS().catch(() => {}); // si falla (sin red, bloqueado), se reintenta solo cuando haga falta
}

let tokenClient = null;
let cachedToken = null; // { access_token, expiresAt }

// Pide un token de acceso a la cuenta de Google compartida. La primera vez
// muestra un popup para elegir/iniciar sesión con esa cuenta; después,
// mientras el token siga vigente (~1 hora), no vuelve a preguntar.
async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 10_000) return cachedToken.access_token;
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.startsWith("TU-")) {
    throw new Error("google-no-configurado");
  }
  const google = await loadGIS();
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      callback: () => {} // se reemplaza en cada pedido (ver abajo)
    });
  }
  return new Promise((resolve, reject) => {
    tokenClient.callback = (resp) => {
      if (resp.error) return reject(new Error(resp.error));
      cachedToken = { access_token: resp.access_token, expiresAt: Date.now() + (resp.expires_in || 3600) * 1000 };
      resolve(resp.access_token);
    };
    tokenClient.error_callback = (err) => reject(new Error(err?.type || "google-cancelado"));
    tokenClient.requestAccessToken();
  });
}

// Sube un File/Blob a Drive. Devuelve { key, size } para guardar en el mensaje.
export async function uploadToCloud(fileOrBlob, name) {
  const token = await getAccessToken();

  const metadata = { name: name || "archivo" };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("file", fileOrBlob);

  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  if (!res.ok) throw new Error("no-se-pudo-subir");
  const data = await res.json();
  return { key: data.id, size: Number(data.size) || fileOrBlob.size || 0 };
}

// Baja un archivo subido antes (por su key = id de Drive) y devuelve un Blob.
export async function downloadFromCloud(key) {
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(key)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error("no-se-pudo-bajar");
  return res.blob();
}

// ---------- Enlaces públicos (visor.html) ----------
// Cualquiera con el enlace puede ver y descargar el archivo, sin cuenta de Google.
async function drive(path, options = {}) {
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
  });
  return res;
}

export async function shareInCloud(key) {
  const res = await drive(`${encodeURIComponent(key)}/permissions`, {
    method: "POST",
    body: JSON.stringify({ type: "anyone", role: "reader" })
  });
  if (!res.ok) throw new Error("no-se-pudo-compartir");
}

// Quita el acceso público; el archivo sigue guardado en el Drive.
export async function unshareInCloud(key) {
  const res = await drive(`${encodeURIComponent(key)}/permissions/anyoneWithLink`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error("no-se-pudo-dejar-de-compartir");
}

// Quien recibe un enlace no inicia sesión: Google exige entonces una clave de API
// (ver google-drive/LEEME.md, paso 7). Sin ella no se pueden crear enlaces.
export const canShareLinks = () => !!config.GOOGLE_API_KEY;

// Baja un archivo compartido sin iniciar sesión. onProgress recibe los bytes leídos.
export async function downloadShared(key, onProgress) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(key)}?alt=media&key=${encodeURIComponent(config.GOOGLE_API_KEY || "")}`);
  if (!res.ok) throw new Error("enlace-no-disponible");
  const chunks = [];
  let read = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    read += value.length;
    onProgress?.(read);
  }
  return new Blob(chunks).arrayBuffer();
}

export function formatBytes(n) {
  const num = Number(n) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}
