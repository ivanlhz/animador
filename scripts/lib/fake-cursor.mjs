// Playwright no pinta el cursor en las capturas ni en el vídeo: se inyecta una flecha
// falsa que sigue los eventos de ratón del documento. Lo comparten los scripts que
// graban medios (record-readme-media.mjs y tutorial-gato.mjs).

/** Se ejecuta en la página (addInitScript): flecha SVG que sigue al ratón, se encoge y suelta un aro al pulsar. */
export const installFakeCursor = () => {
  const mount = () => {
    if (document.getElementById('fake-cursor')) return;
    const root = document.createElement('div');
    root.id = 'fake-cursor';
    root.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483647;display:none;';
    root.innerHTML =
      '<div data-ring style="position:absolute;left:-19px;top:-19px;width:38px;height:38px;border-radius:50%;border:3px solid rgba(59,130,246,.9);background:rgba(59,130,246,.25);opacity:0;transform:scale(.4);transition:opacity 120ms,transform 120ms"></div>' +
      '<svg data-arrow width="26" height="26" viewBox="0 0 26 26" style="position:absolute;left:-2px;top:-2px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.6));transform-origin:3px 3px;transition:transform 90ms">' +
      '<path d="M3 2 L3 20 L7.6 15.8 L10.8 23 L14 21.6 L10.8 14.6 L17 14.6 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(root);
    const ring = root.querySelector('[data-ring]');
    const arrow = root.querySelector('[data-arrow]');
    const place = (event) => {
      root.style.display = 'block';
      root.style.transform = `translate(${event.clientX}px,${event.clientY}px)`;
    };
    const press = (down) => {
      ring.style.opacity = down ? '1' : '0';
      ring.style.transform = down ? 'scale(1)' : 'scale(.4)';
      arrow.style.transform = down ? 'scale(.85)' : 'scale(1)';
    };
    document.addEventListener('mousemove', place, true);
    document.addEventListener('mousedown', (event) => (place(event), press(true)), true);
    document.addEventListener('mouseup', () => press(false), true);
  };
  if (document.documentElement) mount();
  else document.addEventListener('DOMContentLoaded', mount);
  window.addEventListener('DOMContentLoaded', mount);
};
