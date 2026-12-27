// Visor 3D táctil: abre archivos .FBX del equipo y modelos ya convertidos a GLB
// recibidos por el chat. three.js se carga recién cuando se abre el visor
// (import dinámico), para no pesar la carga inicial del chat.
const MODEL_LIMIT = 850_000; // igual criterio que fotos/audio/video: mensajes livianos en Firestore

// Lo básico para mirar un GLB; el lector de FBX y el exportador se bajan solo si hacen falta.
async function loadThree() {
  const [THREE, { OrbitControls }, { GLTFLoader }] = await Promise.all([
    import("three"),
    import("three/addons/controls/OrbitControls.js"),
    import("three/addons/loaders/GLTFLoader.js")
  ]);
  return { THREE, OrbitControls, GLTFLoader };
}

async function loadExporter() {
  const [{ GLTFExporter }, { SimplifyModifier }, BufferGeometryUtils] = await Promise.all([
    import("three/addons/exporters/GLTFExporter.js"),
    import("three/addons/modifiers/SimplifyModifier.js"),
    import("three/addons/utils/BufferGeometryUtils.js")
  ]);
  return { GLTFExporter, SimplifyModifier, BufferGeometryUtils };
}

// Los GLB comprimidos (Draco o Meshopt) necesitan un lector extra; se baja solo si hace falta.
async function gltfLoaderFor(buf, GLTFLoader) {
  const loader = new GLTFLoader();
  const view = new DataView(buf);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, view.getUint32(12, true))));
  const used = json.extensionsUsed || [];
  if (used.includes("KHR_draco_mesh_compression")) {
    const { DRACOLoader } = await import("three/addons/loaders/DRACOLoader.js");
    loader.setDRACOLoader(new DRACOLoader().setDecoderPath("https://unpkg.com/three@0.160.0/examples/jsm/libs/draco/gltf/"));
  }
  if (used.includes("EXT_meshopt_compression")) {
    const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader;
}

async function parseModel(buf, isGLB) {
  if (isGLB) {
    const { GLTFLoader } = await loadThree();
    const gltf = await (await gltfLoaderFor(buf, GLTFLoader)).parseAsync(buf, "");
    return { obj: gltf.scene, animations: gltf.animations };
  }
  const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
  const obj = new FBXLoader().parse(buf, "");
  return { obj, animations: obj.animations || [] };
}

let current = null; // visor abierto actualmente (solo uno a la vez)

function disposeMaterial(m) {
  for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "bumpMap", "specularMap"]) {
    if (m[key]) m[key].dispose();
  }
  m.dispose();
}

function disposeObject(obj) {
  obj.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) {
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      mats.forEach(disposeMaterial);
    }
  });
}

function closeModelViewer() {
  if (!current) return;
  const v = current;
  current = null;
  document.removeEventListener("keydown", onViewerKey, true);
  v.overlay.remove();
  v.onClose?.();
  if (!v.renderer) return; // se cerró antes de terminar de cargar
  cancelAnimationFrame(v.raf);
  window.removeEventListener("resize", v.onResize);
  v.mixer?.stopAllAction();
  if (v.object) disposeObject(v.object);
  v.controls.dispose();
  v.renderer.dispose();
}

function onViewerKey(e) {
  if (e.key !== "Escape") return;
  e.stopPropagation();
  closeModelViewer();
}

function fitCameraToObject(THREE, camera, controls, object) {
  object.updateMatrixWorld(true); // sin esto, los modelos con esqueleto quedan mal encuadrados
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  object.position.sub(center); // centrar el modelo en el origen
  const dist = maxDim * 1.8;
  camera.position.set(dist, dist * 0.65, dist);
  camera.near = Math.max(maxDim / 100, 0.001);
  camera.far = maxDim * 100;
  camera.updateProjectionMatrix();
  controls.target.set(0, 0, 0);
  controls.update();
}

async function buildViewer(title, { onClose } = {}) {
  closeModelViewer(); // solo uno a la vez, aunque se toque dos veces
  const overlay = document.createElement("div");
  overlay.className = "model-viewer-overlay";
  overlay.innerHTML =
    '<div class="model-viewer-head">' +
      '<strong class="model-viewer-title"></strong>' +
      '<button type="button" class="model-viewer-close" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button>' +
    '</div>' +
    '<div class="model-viewer-stage"></div>' +
    '<p class="model-viewer-hint">👆 Un dedo: girar · ✌️ Dos dedos: acercar / mover</p>' +
    '<div class="model-viewer-actions"></div>';
  overlay.querySelector(".model-viewer-title").textContent = title || "Modelo 3D";
  document.body.appendChild(overlay);

  const stage = overlay.querySelector(".model-viewer-stage");
  overlay.querySelector(".model-viewer-close").addEventListener("click", closeModelViewer);
  document.addEventListener("keydown", onViewerKey, true);
  current = { overlay, onClose };
  const hint = overlay.querySelector(".model-viewer-hint");
  const usage = hint.textContent;
  hint.textContent = "Cargando modelo…";

  let deps;
  try {
    deps = await loadThree();
  } catch (err) {
    console.error(err);
    hint.textContent = "No se pudo cargar el visor 3D. Revisa tu conexión e inténtalo otra vez.";
    return null;
  }
  if (current?.overlay !== overlay) return null;
  const { THREE, OrbitControls } = deps;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 1.8));
  const dir = new THREE.DirectionalLight(0xffffff, 1.6);
  dir.position.set(3, 5, 4);
  scene.add(dir);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  // Un dedo gira, dos dedos acercan/mueven (son los valores por defecto de OrbitControls).

  function resize() {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  let lastFrame = performance.now();
  function animate() {
    current.raf = requestAnimationFrame(animate);
    const now = performance.now();
    current.mixer?.update(Math.min((now - lastFrame) / 1000, 0.1));
    lastFrame = now;
    controls.update();
    renderer.render(scene, camera);
  }

  current = { overlay, onClose, renderer, scene, camera, controls, object: null, mixer: null, onResize: resize, raf: 0 };
  const self = current;
  animate();

  return {
    THREE,
    overlay,
    scene,
    renderer,
    controls,
    // Pose original para exportar; devuelve cómo seguir con la animación.
    rest() {
      const { mixer, action } = self;
      mixer?.stopAllAction();
      return () => { action?.play(); };
    },
    // Miniatura del modelo con las proporciones de la burbuja del chat.
    snapshot() {
      if (current !== self || !self.object) return null;
      const aspect = camera.aspect;
      const position = camera.position.clone();
      camera.position.multiplyScalar(0.6); // más cerca: en la burbuja se ve chico
      const size = renderer.getSize(new THREE.Vector2());
      renderer.setPixelRatio(1);
      renderer.setSize(440, 300, false);
      camera.aspect = 440 / 300;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL("image/webp", 0.8);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(size.x, size.y);
      camera.position.copy(position);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      return url;
    },
    setHint(text) { overlay.querySelector(".model-viewer-hint").textContent = text; },
    setObject(obj, animations = []) {
      if (current?.overlay !== overlay) { disposeObject(obj); return; } // se cerró mientras cargaba
      if (current.object) { scene.remove(current.object); disposeObject(current.object); }
      current.object = obj;
      scene.add(obj);
      fitCameraToObject(THREE, camera, controls, obj);
      hint.textContent = usage;
      if (animations.length) addAnimationControls(THREE, self, obj, animations);
    }
  };
}

// Pausa y, si el archivo trae varias animaciones, un selector.
function addAnimationControls(THREE, viewer, obj, animations) {
  viewer.mixer = new THREE.AnimationMixer(obj);
  // Al animarse, el esqueleto puede salir de la caja inicial y Three dejaría de dibujarlo.
  obj.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
  const play = (i) => {
    viewer.mixer.stopAllAction();
    viewer.action = viewer.mixer.clipAction(animations[i]);
    viewer.action.paused = false;
    viewer.action.play();
  };
  play(0);

  const bar = document.createElement("div");
  bar.className = "model-viewer-anim";
  const toggle = document.createElement("button");
  toggle.type = "button";
  const label = () => {
    const paused = viewer.action.paused;
    toggle.innerHTML = `<i class="fa-solid ${paused ? "fa-play" : "fa-pause"}"></i>`;
    toggle.setAttribute("aria-label", paused ? "Reproducir animación" : "Pausar animación");
  };
  toggle.addEventListener("click", () => { viewer.action.paused = !viewer.action.paused; label(); });
  label();
  bar.append(toggle);
  if (animations.length > 1) {
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Elegir animación");
    animations.forEach((clip, i) => select.add(new Option(clip.name || `Animación ${i + 1}`, i)));
    select.addEventListener("change", () => { play(Number(select.value)); label(); });
    bar.append(select);
  }
  viewer.overlay.querySelector(".model-viewer-actions").before(bar);
}

function stripTexturesDeep(object) {
  const removed = [];
  object.traverse((c) => {
    if (!c.material) return;
    const mats = Array.isArray(c.material) ? c.material : [c.material];
    for (const m of mats) {
      for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "bumpMap", "specularMap"]) {
        if (m[key]) { removed.push([m, key, m[key]]); m[key] = null; }
      }
      m.needsUpdate = true;
    }
  });
  return () => { for (const [m, key, val] of removed) { m[key] = val; m.needsUpdate = true; } };
}

function arrayBufferToDataUrl(buf, mime) {
  let binary = "";
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

// Reduce la cantidad de triángulos de cada malla (mientras más grande, más se nota).
// Devuelve una función para restaurar las geometrías originales.
function simplifyDeep(object, { SimplifyModifier, BufferGeometryUtils }, ratio) {
  const modifier = new SimplifyModifier();
  const swapped = [];
  object.traverse((c) => {
    if (!c.isMesh || !c.geometry?.attributes?.position) return;
    if (c.isSkinnedMesh || c.morphTargetInfluences) return; // simplificar rompería su animación
    // Muchos exportadores (incluido FBX) entregan "triangle soup": un vértice repetido
    // por cada esquina de triángulo. Soldamos primero los duplicados para saber cuántos
    // vértices distintos hay en realidad; si no, un % del total puede borrar casi toda la malla.
    let welded = c.geometry;
    try { welded = BufferGeometryUtils.mergeVertices(c.geometry); } catch { /* seguimos sin soldar */ }
    const count = welded.attributes.position.count;
    if (count < 300) return; // ya es chica, no vale la pena simplificarla
    const removeCount = Math.min(Math.floor(count * ratio), count - 12);
    if (removeCount < 1) return;
    try {
      const simplified = modifier.modify(welded, removeCount);
      swapped.push([c, c.geometry]);
      c.geometry = simplified;
    } catch (err) {
      console.warn("No se pudo simplificar una malla, se deja igual:", err);
    }
  });
  return () => { for (const [c, geo] of swapped) c.geometry = geo; };
}

// Intenta exportar a GLB probando, en orden, menos calidad cada vez hasta que entre
// en el límite de Firestore. Devuelve { dataUrl, reduced } (reduced = si tuvo que bajar calidad).
const EXPORT_TIERS = [
  { strip: false, simplifyRatio: 0 },
  { strip: false, simplifyRatio: 0, maxTextureSize: 512 },
  { strip: false, simplifyRatio: 0, maxTextureSize: 256 },
  { strip: true, simplifyRatio: 0 },
  { strip: true, simplifyRatio: 0.5 },
  { strip: true, simplifyRatio: 0.75 },
  { strip: true, simplifyRatio: 0.9 }
];

async function exportObjectAsGLB(object, animations = []) {
  const three = await loadExporter();
  const exporter = new three.GLTFExporter();
  const toGLB = (maxTextureSize = Infinity) => new Promise((resolve, reject) => {
    exporter.parse(object, resolve, reject, { binary: true, animations, maxTextureSize });
  });

  let dataUrl = null;
  for (let i = 0; i < EXPORT_TIERS.length; i++) {
    const tier = EXPORT_TIERS[i];
    const restoreTex = tier.strip ? stripTexturesDeep(object) : () => {};
    const restoreGeo = tier.simplifyRatio > 0 ? simplifyDeep(object, three, tier.simplifyRatio) : () => {};
    try {
      const buf = await toGLB(tier.maxTextureSize);
      dataUrl = arrayBufferToDataUrl(buf, "model/gltf-binary");
    } finally {
      restoreGeo();
      restoreTex();
    }
    if (dataUrl && dataUrl.length <= MODEL_LIMIT) return { dataUrl, reduced: i > 0 };
  }
  throw new Error("modelo-muy-grande");
}

// Abre un archivo .FBX o .GLB elegido en el equipo. Si se pasa onSend, agrega un
// botón para convertirlo a GLB y enviarlo al chat (solo si queda liviano). Si
// además se pasa onSendLarge, cuando ni reduciendo calidad entra en el chat, se
// usa ese respaldo (por ejemplo: subir el archivo original a la nube) sin perder
// calidad.
export async function openModelViewerFromFile(file, { onSend, onSendLarge } = {}) {
  const viewer = await buildViewer(file.name);
  if (!viewer) return;
  const isGLB = /\.glb$/i.test(file.name);
  let obj, original = null, animations = [];
  try {
    const buf = await file.arrayBuffer();
    // Un GLB liviano se manda tal cual: conserva texturas y animaciones.
    if (isGLB && buf.byteLength * 4 / 3 + 100 <= MODEL_LIMIT) original = arrayBufferToDataUrl(buf, "model/gltf-binary");
    ({ obj, animations } = await parseModel(buf, isGLB));
    viewer.setObject(obj, animations);
  } catch (err) {
    console.error(err);
    viewer.setHint("No se pudo leer ese archivo. ¿Es un .fbx o .glb válido?");
    return;
  }

  if (onSend) {
    const actions = viewer.overlay.querySelector(".model-viewer-actions");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "modal-btn primary";
    btn.textContent = "Enviar al chat";

    // El popup de inicio de sesión de Google solo se puede abrir en respuesta
    // DIRECTA a un clic: si pasan pasos async de por medio (como intentar
    // comprimir el modelo primero), el navegador lo bloquea. Por eso, si hace
    // falta subir a la nube, no se hace automático: se cambia el botón para
    // pedir un segundo clic explícito, y ESE clic es el que abre el popup.
    // El mensaje rechazado ya quedó en el chat con su botón Reintentar.
    function notSent() {
      btn.textContent = "No enviado";
      viewer.setHint("No se pudo enviar. Cierra el visor y toca Reintentar en el chat.");
    }

    async function handleUploadClick() {
      btn.disabled = true;
      btn.textContent = "Subiendo a la nube…";
      try {
        if (await onSendLarge(file, viewer.snapshot()) === false) return notSent();
        btn.textContent = "Enviado ✅";
        viewer.setHint("Se subió completo a la nube ☁️ (sin perder calidad).");
      } catch (err2) {
        console.error(err2);
        btn.disabled = false;
        btn.textContent = "Subir a la nube ☁️";
        viewer.setHint(
          err2?.message === "google-cancelado" || err2?.message === "access_denied" || err2?.message === "popup_failed_to_open"
            ? "No se pudo iniciar sesión con Google (¿cancelaste, o el navegador bloqueó la ventana?). Toca de nuevo para reintentar."
            : "No se pudo subir a la nube. Toca de nuevo para reintentar."
        );
      }
    }

    async function handleSendClick() {
      btn.disabled = true;
      btn.textContent = "Preparando…";
      try {
        let result = { dataUrl: original, reduced: false };
        if (!original) {
          const resume = viewer.rest();
          try { result = await exportObjectAsGLB(obj, animations); } finally { resume(); }
        }
        const { dataUrl, reduced } = result;
        if (await onSend(dataUrl, file.name, { reduced }) === false) return notSent();
        btn.textContent = "Enviado ✅";
        if (reduced) viewer.setHint("Se redujo un poco la calidad para que pesara menos de 1MB.");
        return;
      } catch (err) {
        console.error(err);
        if (err?.message === "modelo-muy-grande" && onSendLarge) {
          btn.removeEventListener("click", handleSendClick);
          btn.addEventListener("click", handleUploadClick);
          btn.disabled = false;
          btn.textContent = "Subir a la nube ☁️";
          viewer.setHint("Pesa demasiado para el chat normal. Toca \"Subir a la nube\" para mandarlo completo, sin perder calidad (puede pedirte iniciar sesión con Google).");
          return;
        }
        btn.disabled = false;
        btn.textContent = "Enviar al chat";
        if (err?.message === "modelo-muy-grande") {
          viewer.setHint("Este modelo pesa demasiado para enviarse (muchos polígonos o texturas grandes). Puedes seguir viéndolo aquí.");
        } else {
          viewer.setHint("No se pudo preparar el envío.");
        }
      }
    }

    btn.addEventListener("click", handleSendClick);
    actions.appendChild(btn);
  }
}

async function openReceived(name, isGLB, getBuffer) {
  const viewer = await buildViewer(name || "Modelo 3D");
  if (!viewer) return null;
  try {
    const { obj, animations } = await parseModel(await getBuffer(), isGLB);
    viewer.setObject(obj, animations);
    return viewer.snapshot();
  } catch (err) {
    console.error(err);
    viewer.setHint("No se pudo abrir ese modelo.");
    return null;
  }
}

// Abre un modelo ya recibido por el chat (guardado como GLB en base64).
export function openModelViewerFromDataUrl(dataUrl, name) {
  return openReceived(name, true, () =>
    Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0)).buffer);
}

// Abre un .FBX o .GLB original que se bajó de la nube. Devuelve su miniatura.
export function openModelViewerFromBlob(blob, name) {
  return openReceived(name, /\.glb$/i.test(name || ""), () => blob.arrayBuffer());
}

// Para la página visor.html: abre un modelo desde cualquier origen. getBuffer recibe
// una función para mostrar el avance. Devuelve el visor, o null si se cerró o falló.
export async function openModelViewer(name, getBuffer, { onClose } = {}) {
  const viewer = await buildViewer(name, { onClose });
  if (!viewer) return null;
  try {
    const buf = await getBuffer(viewer.setHint);
    viewer.setHint("Preparando modelo…");
    const isGLB = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(4, buf.byteLength))) === "glTF";
    const { obj, animations } = await parseModel(buf, isGLB);
    viewer.setObject(obj, animations);
    return viewer.overlay.isConnected ? viewer : null;
  } catch (err) {
    console.error(err);
    viewer.setHint(err?.userMessage || "No se pudo leer ese archivo. ¿Es un .glb o .fbx válido?");
    return null;
  }
}
