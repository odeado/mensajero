// Página visor.html. Dos usos:
//  - sin nada en la dirección: abrir un .glb/.fbx del equipo y, si se quiere, crear un enlace;
//  - con #m=<id de Drive>&n=<nombre>: mostrar un modelo que alguien compartió.
import { openModelViewer } from "./model-viewer.js?v=20261227b"; // subir la versión al cambiar el archivo: el navegador guarda copias 10 minutos
import { uploadToCloud, shareInCloud, unshareInCloud, downloadShared, canShareLinks, formatBytes, preloadGoogleIdentity } from "./cloud-files.js?v=20261227b";

const $ = (id) => document.getElementById(id);
const landing = $("landing"), received = $("received"), dialog = $("share-dialog");
const LINKS_KEY = "visor-enlaces";

function readLinks() {
  try { return JSON.parse(localStorage.getItem(LINKS_KEY)) || []; } catch { return []; }
}
function saveLinks(list) {
  try { localStorage.setItem(LINKS_KEY, JSON.stringify(list)); } catch { /* modo privado: el enlace igual sirve */ }
  renderLinks();
}
const linkFor = (key, name) => `${location.origin}${location.pathname}#${new URLSearchParams({ m: key, n: name })}`;

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  const key = params.get("m") || "";
  return /^[\w-]{10,100}$/.test(key) ? { key, name: (params.get("n") || "Modelo 3D").slice(0, 120) } : null;
}

function button(icon, label, onClick, pressed) {
  const b = document.createElement("button");
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = `<i class="fa-solid ${icon}"></i>`;
  if (pressed !== undefined) b.setAttribute("aria-pressed", pressed);
  b.addEventListener("click", () => onClick(b));
  return b;
}

// Luz de estudio: sin un entorno que reflejar, los metales se ven negros.
async function addStudioLight({ THREE, renderer, scene, overlay }) {
  const { RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js");
  if (!overlay.isConnected) return;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.traverse((o) => { if (o.isLight) o.intensity *= 0.45; });
}

function addTools(viewer, file) {
  const { controls, overlay } = viewer;
  // El encuadre común deja mucho aire; aquí el modelo es el protagonista.
  const camera = controls.object;
  camera.position.multiplyScalar(Math.min(1, 0.66 / Math.min(1, camera.aspect)));
  controls.update();
  controls.saveState();
  const setSpin = (b, on) => { controls.autoRotate = on; b.setAttribute("aria-pressed", on); };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const spin = button("fa-rotate", "Girar solo", (b) => setSpin(b, !controls.autoRotate), !calm);
  setSpin(spin, !calm);
  controls.addEventListener("start", () => setSpin(spin, false)); // al tocarlo, manda la persona

  const tools = document.createElement("div");
  tools.className = "visor-tools";
  tools.append(
    spin,
    button("fa-crosshairs", "Volver a centrar", () => controls.reset()),
    button("fa-circle-half-stroke", "Fondo claro", (b) => b.setAttribute("aria-pressed", overlay.classList.toggle("light")), false)
  );
  if (document.fullscreenEnabled) {
    tools.append(button("fa-expand", "Pantalla completa", () => {
      const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      change.catch(() => {});
    }));
  }
  if (file && canShareLinks()) {
    const share = document.createElement("button");
    share.type = "button";
    share.className = "visor-btn primary";
    share.innerHTML = '<i class="fa-solid fa-link"></i> Crear enlace';
    share.addEventListener("click", () => openShare(file));
    tools.append(share);
  }
  overlay.querySelector(".model-viewer-actions").append(tools);
  if (matchMedia("(pointer: fine)").matches) viewer.setHint("Arrastra para girar · Rueda para acercar · Botón derecho para mover");
}

async function show(name, getBuffer, file) {
  document.title = `${name} · Visor 3D`;
  const viewer = await openModelViewer(name, getBuffer, {
    onClose: () => {
      document.title = "Visor 3D";
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  });
  if (!viewer) return;
  addTools(viewer, file);
  addStudioLight(viewer).catch((err) => console.warn("Sin luz de estudio:", err));
}

function openFile(file) {
  if (!file) return;
  const valid = /\.(fbx|glb)$/i.test(file.name);
  $("landing-error").textContent = valid ? "" : "Ese archivo no sirve aquí. Elige uno .glb o .fbx.";
  if (valid) show(file.name, () => file.arrayBuffer(), file);
}

function openReceived({ key, name }) {
  show(name, async (setHint) => {
    try {
      return await downloadShared(key, (bytes) => setHint(`Descargando modelo… ${formatBytes(bytes)}`));
    } catch (err) {
      throw Object.assign(err, {
        userMessage: err.message === "enlace-no-disponible"
          ? "Este modelo ya no está disponible. Pide un enlace nuevo a quien te lo mandó."
          : "No se pudo descargar el modelo. Puede ser la conexión, o que ya no esté compartido."
      });
    }
  });
}

// ---------- Compartir ----------
let shareFile = null;
let uploading = false;

function fillReady(url, name) {
  $("share-ask").classList.add("hidden");
  $("share-ready").classList.remove("hidden");
  $("share-url").value = url;
  const subject = encodeURIComponent(`Modelo 3D: ${name}`);
  const body = encodeURIComponent(`Hola:\n\nTe comparto un modelo 3D. Ábrelo en tu navegador y gíralo, no necesitas instalar nada:\n\n${url}\n`);
  $("share-gmail").href = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${body}`;
  $("share-mail").href = `mailto:?subject=${subject}&body=${body}`;
}

function openShare(file) {
  if (!uploading) {
    shareFile = file;
    $("share-status").textContent = "";
    // El mismo archivo no se sube dos veces.
    const key = shared.get(file);
    if (key) fillReady(linkFor(key, file.name), file.name);
    else {
      $("share-ask").classList.remove("hidden");
      $("share-ready").classList.add("hidden");
    }
  }
  dialog.showModal();
}

const uploaded = new Map(); // File -> id de Drive, aunque todavía no sea público
const shared = new Map(); // File -> id de Drive, mientras la página siga abierta

function googleError(err, fallback) {
  return /cancelado|access_denied|popup/.test(err?.message || "")
    ? "No se pudo entrar a la cuenta de Google. Revisa que el navegador no haya bloqueado la ventana y prueba otra vez."
    : fallback;
}

$("share-create").addEventListener("click", async () => {
  const btn = $("share-create"), status = $("share-status"), file = shareFile;
  btn.disabled = uploading = true;
  status.textContent = `Subiendo ${formatBytes(file.size)}… no cierres esta página.`;
  try {
    const name = file.name.slice(0, 120);
    // Si ya subió y solo falló el permiso, al reintentar no se sube de nuevo.
    if (!uploaded.has(file)) uploaded.set(file, (await uploadToCloud(file, name)).key);
    const key = uploaded.get(file);
    await shareInCloud(key);
    shared.set(file, key);
    saveLinks([{ key, name }, ...readLinks()]);
    fillReady(linkFor(key, name), name);
    status.textContent = "";
  } catch (err) {
    console.error(err);
    status.textContent = googleError(err, "No se pudo crear el enlace. Revisa tu conexión y prueba otra vez.");
  } finally {
    btn.disabled = uploading = false;
  }
});

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
$("share-copy").addEventListener("click", async () => {
  if (await copy($("share-url").value)) $("share-status").textContent = "Enlace copiado. Pégalo en tu correo.";
  else {
    $("share-url").select();
    $("share-status").textContent = "Copia el enlace seleccionado con Ctrl + C.";
  }
});
if (navigator.share) {
  $("share-native").classList.remove("hidden");
  $("share-native").addEventListener("click", () => navigator.share({ title: "Modelo 3D", url: $("share-url").value }).catch(() => {}));
}
$("share-close").addEventListener("click", () => dialog.close());
// Escape cierra solo el cuadro, no el modelo que está detrás.
window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !dialog.open) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  dialog.close();
}, true);

function renderLinks() {
  const list = readLinks();
  $("links").classList.toggle("hidden", !list.length);
  $("links-list").replaceChildren(...list.map(({ key, name }) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "name";
    a.href = linkFor(key, name);
    a.target = "_blank";
    a.textContent = name;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "visor-btn";
    copyBtn.textContent = "Copiar";
    copyBtn.addEventListener("click", async () => {
      copyBtn.textContent = await copy(a.href) ? "Copiado" : "No se pudo";
      setTimeout(() => { copyBtn.textContent = "Copiar"; }, 1800);
    });
    const stop = document.createElement("button");
    stop.type = "button";
    stop.className = "visor-btn";
    stop.textContent = "Dejar de compartir";
    stop.addEventListener("click", async () => {
      if (!confirm(`¿Dejar de compartir "${name}"? El enlace dejará de funcionar para todos.`)) return;
      stop.disabled = true;
      $("landing-error").textContent = "";
      try {
        await unshareInCloud(key);
        for (const [file, id] of shared) if (id === key) shared.delete(file);
        saveLinks(readLinks().filter((l) => l.key !== key));
      } catch (err) {
        console.error(err);
        stop.disabled = false;
        $("landing-error").textContent = googleError(err, "No se pudo dejar de compartir. El enlace sigue activo; prueba otra vez.");
      }
    });
    li.append(a, copyBtn, stop);
    return li;
  }));
}

// ---------- Inicio ----------
$("file-input").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  openFile(file);
});
let link = null;
// Se puede soltar el archivo en cualquier parte de la página.
for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
  document.addEventListener(type, (e) => {
    e.preventDefault();
    document.body.classList.toggle("dragging", type === "dragenter" || type === "dragover");
    if (type === "drop" && !link && !dialog.open) openFile(e.dataTransfer?.files?.[0]);
  });
}
$("received-open").addEventListener("click", () => openReceived(link));

function start() {
  link = readHash();
  received.classList.toggle("hidden", !link);
  landing.classList.toggle("hidden", !!link);
  if (link) {
    $("received-name").textContent = link.name;
    openReceived(link);
  } else {
    preloadGoogleIdentity(); // quien solo recibe un enlace no necesita Google
    renderLinks();
  }
}
window.addEventListener("hashchange", start);
start();
