// Mini vista previa de una tarjeta animada (.msncard) dentro de su burbuja, sin sonido.
import { whenVisible, reducedMotion } from "./visible.js";

export function createCardPreview(card) {
  const tile = document.createElement("div");
  tile.className = "card-preview";
  tile.setAttribute("aria-hidden", "true");
  if (typeof card.video === "string" && card.video.startsWith("data:video/")) return videoTile(tile, card);
  const scenes = Array.isArray(card.escenas) ? card.escenas.filter((s) => s && (s.imagen || s.texto)) : [];
  return scenes.length ? sceneTile(tile, scenes) : null;
}

function videoTile(tile, card) {
  const video = document.createElement("video");
  video.muted = video.loop = video.playsInline = true;
  video.preload = "metadata";
  // Estos videos traen la imagen arriba y su máscara abajo: el CSS deja ver solo la mitad de arriba.
  tile.classList.toggle("split", card.transparencia === "alpha-split-v1");
  tile.append(video);
  whenVisible(tile, () => {
    if (!video.src) video.src = card.video;
    if (!reducedMotion()) video.play().catch(() => {});
  }, () => video.pause());
  return tile;
}

function sceneTile(tile, scenes) {
  let index = 0, timer = null;
  const show = () => {
    const scene = scenes[index];
    const box = document.createElement("div");
    const anim = ["zoom-in", "flotar", "latido"].includes(scene.animacion) ? scene.animacion : "zoom-in";
    box.className = `card-preview-scene anim-${anim}`;
    if (typeof scene.imagen === "string" && scene.imagen.startsWith("data:image/")) {
      const img = document.createElement("img");
      img.src = scene.imagen;
      img.alt = "";
      box.append(img);
    }
    if (scene.texto) {
      const text = document.createElement("span");
      text.textContent = scene.texto;
      if (scene.color) text.style.color = scene.color;
      text.style.fontSize = `${Math.max(12, Math.min(46, (Number(scene.tamano) || 26) * 0.5))}px`;
      box.append(text);
    }
    tile.replaceChildren(box);
  };
  const next = () => {
    timer = setTimeout(() => {
      index = (index + 1) % scenes.length;
      show();
      next();
    }, Math.max(1, Number(scenes[index].duracion) || 3.5) * 1000);
  };
  whenVisible(tile, () => {
    show();
    if (scenes.length > 1 && !reducedMotion()) next();
  }, () => clearTimeout(timer));
  return tile;
}
