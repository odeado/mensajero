// Mini vistas previas 3D dentro del chat: un solo renderer WebGL para todas las
// burbujas; solo trabaja mientras la burbuja está visible en pantalla.
const W = 440, H = 300;
import { whenVisible, reducedMotion } from "./visible.js";

let depsPromise = null;
function deps() {
  depsPromise ||= Promise.all([import("three"), import("three/addons/loaders/GLTFLoader.js")])
    .then(([THREE, { GLTFLoader }]) => {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(W, H, false);
      return { THREE, GLTFLoader, renderer };
    })
    .catch((err) => { depsPromise = null; throw err; });
  return depsPromise;
}

const live = new Map(); // canvas -> { scene, camera, spin, mixer, root }
const visible = new Set();
const sources = new WeakMap(); // canvas -> GLB en base64
let raf = 0, last = 0;
async function load(canvas) {
  const { THREE, GLTFLoader, renderer } = await deps();
  const dataUrl = sources.get(canvas);
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, "");
  if (!visible.has(canvas) || live.has(canvas)) return release(gltf.scene);

  const root = gltf.scene;
  root.updateMatrixWorld(true); // sin esto, los modelos con esqueleto quedan mal encuadrados
  const box = new THREE.Box3().setFromObject(root);
  let mixer = null;
  if (gltf.animations.length) {
    const clip = gltf.animations[0];
    mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    // Encuadrar todo el recorrido de la animación, no solo la pose inicial.
    for (const part of [0.25, 0.5, 0.75, 0.99]) {
      mixer.setTime(clip.duration * part);
      root.updateMatrixWorld(true);
      root.traverse((o) => { if (o.isSkinnedMesh) o.computeBoundingBox(); });
      box.expandByObject(root);
    }
    root.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
    mixer.setTime(0);
  }
  const size = box.getSize(new THREE.Vector3()).length() || 1;
  const holder = new THREE.Group();
  holder.position.copy(box.getCenter(new THREE.Vector3())).negate();
  holder.add(root);
  const spin = new THREE.Group();
  spin.add(holder);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 5, 4);
  scene.add(spin, new THREE.HemisphereLight(0xffffff, 0x555555, 1.8), sun);
  const camera = new THREE.PerspectiveCamera(40, W / H, size / 100, size * 20);
  camera.position.set(0, size * 0.35, size * 1.35);
  camera.lookAt(0, 0, 0);

  const item = { scene, camera, spin, mixer, root };
  live.set(canvas, item);
  draw(renderer, canvas, item);
  canvas.classList.add("ready");
  if (!reducedMotion() && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

function draw(renderer, canvas, item) {
  renderer.render(item.scene, item.camera);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(renderer.domElement, 0, 0, W, H);
}

async function tick(now) {
  const { renderer } = await deps();
  const dt = Math.min((now - last) / 1000, 0.1);
  const paused = document.querySelector(".model-viewer-overlay"); // el visor grande tiene prioridad
  if (dt >= 0.03) {
    last = now;
    for (const [canvas, item] of live) {
      if (!canvas.isConnected) { drop(canvas); continue; }
      if (paused) continue;
      item.mixer?.update(dt);
      item.spin.rotation.y += dt * 0.6;
      draw(renderer, canvas, item);
    }
  }
  raf = live.size ? requestAnimationFrame(tick) : 0;
}

function release(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    o.skeleton?.dispose();
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
  });
}
function drop(canvas) {
  const item = live.get(canvas);
  if (item) { live.delete(canvas); release(item.root); }
}

export function createModelPreview(dataUrl, onFail) {
  const canvas = document.createElement("canvas");
  canvas.className = "model-preview";
  canvas.width = W;
  canvas.height = H;
  canvas.setAttribute("aria-hidden", "true");
  sources.set(canvas, dataUrl);
  whenVisible(canvas, () => {
    visible.add(canvas);
    if (!live.has(canvas)) load(canvas).catch((err) => {
      console.warn("Sin vista previa 3D", err);
      if (!canvas.classList.contains("ready")) onFail?.(canvas);
    });
  }, () => {
    visible.delete(canvas);
    drop(canvas); // queda dibujado el último cuadro
  });
  return canvas;
}
