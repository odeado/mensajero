// Visor 3D táctil: abre archivos .FBX del equipo y modelos ya convertidos a GLB
// recibidos por el chat. three.js se carga recién cuando se abre el visor
// (import dinámico), para no pesar la carga inicial del chat.
const MODEL_LIMIT = 850_000; // igual criterio que fotos/audio/video: mensajes livianos en Firestore

let three = null; // { THREE, OrbitControls, FBXLoader, GLTFLoader, GLTFExporter, SimplifyModifier }

async function loadThree() {
  if (three) return three;
  const [THREE, { OrbitControls }, { FBXLoader }, { GLTFLoader }, { GLTFExporter }, { SimplifyModifier }, BufferGeometryUtils] = await Promise.all([
    import("three"),
    import("three/addons/controls/OrbitControls.js"),
    import("three/addons/loaders/FBXLoader.js"),
    import("three/addons/loaders/GLTFLoader.js"),
    import("three/addons/exporters/GLTFExporter.js"),
    import("three/addons/modifiers/SimplifyModifier.js"),
    import("three/addons/utils/BufferGeometryUtils.js")
  ]);
  three = { THREE, OrbitControls, FBXLoader, GLTFLoader, GLTFExporter, SimplifyModifier, BufferGeometryUtils };
  return three;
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
  cancelAnimationFrame(current.raf);
  window.removeEventListener("resize", current.onResize);
  if (current.object) disposeObject(current.object);
  current.mixer?.stopAllAction();
  current.controls.dispose();
  current.renderer.dispose();
  current.overlay.remove();
  current = null;
}

function fitCameraToObject(THREE, camera, controls, object) {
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

async function buildViewer(title) {
  const { THREE, OrbitControls } = await loadThree();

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

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a3a, 1.15));
  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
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

  current = { overlay, renderer, scene, camera, controls, object: null, onResize: resize, raf: 0 };
  animate();

  return {
    THREE,
    overlay,
    scene,
    setHint(text) { overlay.querySelector(".model-viewer-hint").textContent = text; },
    setObject(obj, animations = []) {
      if (current?.overlay !== overlay) { disposeObject(obj); return; } // se cerró mientras cargaba
      if (current.object) { scene.remove(current.object); disposeObject(current.object); }
      current.object = obj;
      scene.add(obj);
      fitCameraToObject(THREE, camera, controls, obj);
      if (animations.length) {
        current.mixer = new THREE.AnimationMixer(obj);
        current.mixer.clipAction(animations[0]).play();
      }
    }
  };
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
  { strip: true, simplifyRatio: 0 },
  { strip: true, simplifyRatio: 0.5 },
  { strip: true, simplifyRatio: 0.75 },
  { strip: true, simplifyRatio: 0.9 }
];

async function exportObjectAsGLB(object, animations = []) {
  const three = await loadThree();
  const exporter = new three.GLTFExporter();
  const toGLB = () => new Promise((resolve, reject) => {
    exporter.parse(object, resolve, reject, { binary: true, animations });
  });

  let dataUrl = null;
  for (let i = 0; i < EXPORT_TIERS.length; i++) {
    const tier = EXPORT_TIERS[i];
    const restoreTex = tier.strip ? stripTexturesDeep(object) : () => {};
    const restoreGeo = tier.simplifyRatio > 0 ? simplifyDeep(object, three, tier.simplifyRatio) : () => {};
    try {
      const buf = await toGLB();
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
  const isGLB = /\.glb$/i.test(file.name);
  let obj, original = null, animations = [];
  try {
    const buf = await file.arrayBuffer();
    // Un GLB liviano se manda tal cual: conserva texturas y animaciones.
    if (isGLB && buf.byteLength * 4 / 3 + 100 <= MODEL_LIMIT) original = arrayBufferToDataUrl(buf, "model/gltf-binary");
    if (isGLB) {
      const { GLTFLoader } = await loadThree();
      const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buf, "", resolve, reject));
      obj = gltf.scene;
      animations = gltf.animations;
    } else {
      const { FBXLoader } = await loadThree();
      obj = new FBXLoader().parse(buf, "");
      animations = obj.animations;
    }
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
    async function handleUploadClick() {
      btn.disabled = true;
      btn.textContent = "Subiendo a la nube…";
      try {
        await onSendLarge(file);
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
        const { dataUrl, reduced } = original ? { dataUrl: original, reduced: false } : await exportObjectAsGLB(obj, animations);
        await onSend(dataUrl, file.name, { reduced });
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

// Abre un modelo ya recibido por el chat (guardado como GLB en base64).
export async function openModelViewerFromDataUrl(dataUrl, name) {
  const viewer = await buildViewer(name || "Modelo 3D");
  try {
    const { GLTFLoader } = await loadThree();
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(bytes.buffer, "", resolve, reject));
    viewer.setObject(gltf.scene, gltf.animations);
  } catch (err) {
    console.error(err);
    viewer.setHint("No se pudo abrir ese modelo.");
  }
}

// Abre un .FBX o .GLB original que se bajó de la nube (llega como Blob, no como File).
export async function openModelViewerFromBlob(blob, name) {
  const viewer = await buildViewer(name || "Modelo 3D");
  const isGLB = /\.glb$/i.test(name || "");
  try {
    const buf = await blob.arrayBuffer();
    let obj;
    if (isGLB) {
      const { GLTFLoader } = await loadThree();
      const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buf, "", resolve, reject));
      obj = gltf.scene;
      obj.animations = gltf.animations;
    } else {
      const { FBXLoader } = await loadThree();
      obj = new FBXLoader().parse(buf, "");
    }
    viewer.setObject(obj, obj.animations);
  } catch (err) {
    console.error(err);
    viewer.setHint("No se pudo leer ese archivo.");
  }
}
