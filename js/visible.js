// Avisa cuando un elemento entra o sale de la pantalla, para animar solo lo que se ve.
const watched = new WeakMap();
const observer = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const w = watched.get(target);
    if (isIntersecting === w.shown) continue;
    w.shown = isIntersecting;
    (isIntersecting ? w.enter : w.leave)();
  }
});
export function whenVisible(el, enter, leave) {
  watched.set(el, { enter, leave, shown: false });
  observer.observe(el);
}
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
