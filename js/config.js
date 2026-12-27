// ==========================================================
//  CONFIGURACIÓN
// ==========================================================

export const firebaseConfig = {
  apiKey: "AIzaSyDdjpQBmzHzPH-8_GZk699E_VKh6gcMhzM",
  authDomain: "familia-a9fb6.firebaseapp.com",
  projectId: "familia-a9fb6",
  storageBucket: "familia-a9fb6.firebasestorage.app",
  messagingSenderId: "1024161963947",
  appId: "1:1024161963947:web:5b01e8038dabe090defcee",
  measurementId: "G-WJMHD7799X"
};

// Los 3 usuarios del sistema:
// Papá habla con Hija y con Amor de forma 1-a-1 totalmente aislada.
export const FAMILY = {
  "papa@chat-familia.local": { name: "Papá", avatar: "👨" },
  "hija@chat-familia.local": { name: "Hija", avatar: "👧" },
  "amor@chat-familia.local": { name: "Amor", avatar: "❤️" }
};

// Define los canales 1-a-1 permitidos y quiénes participan
export const CHATS = {
  "papa_hija": {
    participants: ["papa@chat-familia.local", "hija@chat-familia.local"],
    name: "Chat con Hija"
  },
  "papa_amor": {
    participants: ["papa@chat-familia.local", "amor@chat-familia.local"],
    name: "Chat con Amor"
  }
};

// Conexión directa para videollamadas. No guardar claves TURN permanentes aquí.
// Si se añade un servicio TURN, credentialsEndpoint debe devolver { iceServers }
// con credenciales temporales y validar el token de Firebase del encabezado Bearer.
export const videoCallConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  credentialsEndpoint: ''
};

// ---------- Nube (respaldo para fotos/videos/modelos que no entran comprimidos) ----------
// Se usa UNA sola cuenta de Google dedicada a esto (ya creada aparte, solo para MSN).
// Los tres autorizan con esa misma cuenta cuando el navegador lo pida — nadie ve
// ni toca esta configuración, queda puesta de una vez. Ver google-drive/LEEME.md.

// El "Client ID" que te da Google Cloud Console al crear las credenciales OAuth.
export const GOOGLE_CLIENT_ID = "326695016779-padrkffj16en1fs841ci3resmnd40fg5.apps.googleusercontent.com";

// Clave de API para que quien recibe un enlace del visor 3D pueda ver el modelo sin cuenta.
// Es pública: en Google Cloud debe quedar limitada a este sitio y solo a Google Drive API
// (ver google-drive/LEEME.md, paso 7).
export const GOOGLE_API_KEY = "AIzaSyC4WgdbDta6bXorKlm6GiuTvCEXXeUxQj0";
