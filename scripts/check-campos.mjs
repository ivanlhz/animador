// Campos numéricos con arrastre y flechas (F78), por la interfaz real en Chrome.
//   Arrastre con el ratón real de la etiqueta Thickness de un stroke (medido en el documento autoguardado y en píxeles
//   del Stage), Shift y Ctrl, límites, steppers (clic y mantener pulsado), rueda con y sin foco, flechas, un solo
//   Ctrl+Z por gesto, la key en Animate y el prefijo de un campo con prefijo.
// Las esperas son por estado (se sondea hasta que el valor, el documento o los píxeles cumplen); solo hay un tiempo fijo
// donde lo que se comprueba es que NO pasa nada.
// Uso: pnpm dev (otra terminal) y pnpm check:campos. Otro puerto: $env:ANIMADOR_URL='http://127.0.0.1:5295/'.
// Capturas en evidence\ (ignorada) y código 1 si algo falla.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const APP_URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const SCALE = Number(process.env.ANIMADOR_SCALE ?? 1);
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SCALE });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
};

/** Sondea hasta que `read` cumple `ok` (5 s por defecto) y devuelve la última lectura. */
async function until(read, ok, timeout = 5000) {
  const end = Date.now() + timeout;
  let value = await read();
  while (!ok(value) && Date.now() < end) {
    await page.waitForTimeout(50);
    value = await read();
  }
  return value;
}
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

await page.goto(APP_URL);
await page.evaluate(
  () =>
    new Promise((resolve) => {
      localStorage.clear();
      const open = indexedDB.open('animador', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('autosave');
      open.onerror = () => resolve();
      open.onsuccess = () => {
        const clear = open.result.transaction('autosave', 'readwrite').objectStore('autosave').clear();
        clear.onsuccess = clear.onerror = () => resolve();
      };
    }),
);
await page.reload();
await page.waitForSelector('.stage canvas');
const box = await page.locator('.stage canvas').boundingBox();
const c = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };

/** Documento autoguardado (la entrada más reciente de IndexedDB). */
const readSaved = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('animador', 1);
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const store = open.result.transaction('autosave').objectStore('autosave');
          const metas = store.getAll(IDBKeyRange.bound('meta:', 'meta:\uffff'));
          metas.onsuccess = () => {
            const newest = metas.result.sort((x, y) => y.savedAt.localeCompare(x.savedAt))[0];
            if (!newest) return resolve(null);
            const read = store.get(`text:${newest.id}`);
            read.onsuccess = () => resolve(read.result ? JSON.parse(read.result).document : null);
          };
        };
      }),
  );
const flatten = (nodes) => nodes.flatMap((n) => [n, ...(n.children ? flatten(n.children) : [])]);
const rectOf = (doc) => (doc ? flatten(doc.artboards[0].children).find((n) => n.geometry?.kind === 'rectangle') : undefined);
/** Grosor del Stroke de una forma guardada (undefined si no tiene). */
const strokeWidth = (shape) => shape?.paints.find((paint) => paint.kind === 'stroke')?.width;
/** Espera a que el autoguardado refleje `ok(rect)` y devuelve el rectángulo guardado. */
const savedRect = async (ok) => rectOf(await until(readSaved, (doc) => Boolean(rectOf(doc)) && ok(rectOf(doc)), 6000));

const thicknessRow = page.locator('.field-row', { has: page.locator('.field-row__label', { hasText: /^Thickness$/ }) });
const thickness = thicknessRow.locator('input');
const thicknessLabel = thicknessRow.locator('.field-row__label');
const widthOf = async () => Number(await thickness.inputValue());
const waitWidth = (expected) => until(widthOf, (v) => near(v, expected, 0.001));
const tick = () => page.waitForTimeout(100);

/**
 * Arrastre real: botón pulsado sobre `from`, se mueve `dx` px en horizontal y se suelta. El ratón avanza en pasos de
 * 2 píxeles enteros: con el pointer lock, Chrome entrega movementX redondeado a enteros, y los pasos fraccionarios
 * de Playwright perderían décimas que un ratón físico (siempre en píxeles enteros) no pierde.
 */
async function dragBy(from, dx, { modifier } = {}) {
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const sign = Math.sign(dx);
  for (let moved = 2; moved < Math.abs(dx); moved += 2) await page.mouse.move(from.x + sign * moved, from.y);
  await page.mouse.move(from.x + dx, from.y);
  await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
}
const centerOf = async (locator) => {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
};

/**
 * Inventario medido: todos los campos numéricos visibles de la página, con el modo de cambiarlos con el ratón
 * (prefijo con ew-resize, etiqueta de fila arrastrable, o el propio input sin foco), su ancho y si tienen steppers.
 * Falla si alguno solo se puede cambiar escribiendo, con la rueda o con las flechas.
 */
const inventory = [];
async function auditFields(target, where) {
  await target.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  const rows = await target.evaluate(() =>
    [...document.querySelectorAll('.number-field')]
      .filter((field) => field.offsetParent !== null)
      .map((field) => {
        const input = field.querySelector('input');
        const prefix = field.querySelector(':scope > span');
        const rowLabel = field.closest('.field-row')?.querySelector('.field-row__label');
        const via = [];
        if (prefix && getComputedStyle(prefix).cursor === 'ew-resize') via.push('prefijo');
        if (!prefix && rowLabel?.classList.contains('field-row__label--scrub')) via.push('etiqueta');
        if (getComputedStyle(input).cursor === 'ew-resize') via.push('input');
        const context = field.closest('.timeline__control, .sm-amount, .sm-condition, .sm-input, .data-property, .field-row, .cp__fields');
        const name = input.getAttribute('aria-label') || prefix?.textContent || (context?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 24) || '?';
        return { name, prefix: prefix?.textContent ?? '', width: Math.round(input.getBoundingClientRect().width), steppers: Boolean(field.querySelector('.number-field__steppers')), via };
      }),
  );
  for (const row of rows) inventory.push({ where, ...row });
  const orphans = rows.filter((row) => row.via.length === 0);
  check(`Inventario (${where}): los ${rows.length} campos numéricos se pueden cambiar con el ratón`, rows.length > 0 && orphans.length === 0, orphans.map((row) => row.name).join(', '));
}

/**
 * Ancho útil medido con 1234,5: en cada campo del inventario se escribe "1234.5" en el input (sin confirmar ni enfocar), se mide
 * el texto con la tipografía del input contra el ancho útil (clientWidth sin relleno y sin lo que tapan los steppers) y contra
 * scrollWidth, y que el campo no se salga de su panel. Después se devuelve el texto de antes.
 */
const FIT_TEXT = '1234.5';
const fitRows = [];
async function auditFit(target, where, scope = 'body') {
  await target.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  const rows = await target.evaluate(([fitText, scopeSelector]) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const write = (input, text) => {
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const ctx = document.createElement('canvas').getContext('2d');
    const inputs = [...document.querySelector(scopeSelector).querySelectorAll('.number-field input, .cp__hex')].filter((input) => input.offsetParent !== null);
    const out = [];
    for (const input of inputs) {
      const field = input.closest('.number-field');
      const original = input.value;
      const probe = field ? fitText : '#1234AB';
      write(input, probe);
      const style = getComputedStyle(input);
      ctx.font = style.font;
      const text = ctx.measureText(probe).width;
      const steppers = field?.querySelector('.number-field__steppers');
      const covered = steppers ? input.getBoundingClientRect().right - steppers.getBoundingClientRect().left : 0;
      const useful = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - covered;
      const panel = input.closest('.inspector, .cp, .timeline') ?? document.body;
      const outside = (field ?? input).getBoundingClientRect().right > panel.getBoundingClientRect().right + 0.5;
      const prefix = field?.querySelector(':scope > span');
      const context = input.closest('.timeline__control, .sm-amount, .sm-condition, .sm-input, .data-property, .field-row, .cp__fields, .cp__row');
      const name = input.getAttribute('aria-label') || prefix?.textContent || (context?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 24) || '?';
      // Los 15 px solo se exigen en el Inspector y el selector de color: Timeline, State Machine y Data son compactos (12,5 px) a propósito; a esos solo se les exige que quepan.
      out.push({ number: Boolean(field && input.closest('.field-row, .cp__fields')), name, prefix: prefix?.textContent ?? '', font: style.fontSize, width: Math.round(input.getBoundingClientRect().width), useful: Math.round(useful), text: Math.round(text), clipped: input.scrollWidth > input.clientWidth, outside, steppers: Boolean(steppers) });
      write(input, original);
    }
    return out;
  }, [FIT_TEXT, scope]);
  for (const row of rows) fitRows.push({ where, ...row });
  const bad = rows.filter((row) => row.clipped || row.outside || row.text > row.useful || (row.number && row.font !== '15px'));
  check(`Ancho útil (${where}): 1234,5 entero en los ${rows.length} campos y dentro del panel`, rows.length > 0 && bad.length === 0, bad.map((row) => `${row.name} ${row.prefix} ${row.text}/${row.useful}px${row.clipped ? ' recortado' : ''}${row.outside ? ' fuera del panel' : ''}`).join(', '));
}

/** Abre el selector de color del primer relleno visible, mide sus campos (RGB y HSL, alfa y HEX) y lo cierra con Escape. */
async function auditColorPicker(state) {
  await page.locator('.inspector .swatch').first().click();
  await page.locator('.cp').waitFor();
  await auditFit(page, `${state}: selector de color RGB`, '.cp');
  await page.locator('.cp .segmented button', { hasText: 'HSL' }).click();
  await until(() => page.locator('.cp__fields .number-field span', { hasText: /^H$/ }).count(), (n) => n === 1);
  await auditFit(page, `${state}: selector de color HSL`, '.cp');
  await page.locator('.cp .segmented button', { hasText: 'RGB' }).click();
  await page.keyboard.press('Escape');
  await until(() => page.locator('.cp').count(), (n) => n === 0);
}

/**
 * Grosor del trazo en píxeles del Stage: se cuentan los píxeles oscuros (el trazo #121726 sobre el artboard blanco y el relleno azul)
 * de una fila a un 40 % de la altura del rectángulo, lejos de las esquinas y de los tiradores del gizmo.
 */
let pixelOffset = 0;
const RECT = { left: c.x - 80, top: c.y - 60, bottom: c.y + 40 };
const strokePixels = () =>
  page.evaluate(
    ({ left, y }) => {
      const canvas = document.querySelector('.stage canvas');
      const r = canvas.getBoundingClientRect();
      const k = canvas.width / r.width;
      const ctx = canvas.getContext('2d');
      let dark = 0;
      const from = Math.round((left - 70 - r.left) * k);
      const to = Math.round((left + 70 - r.left) * k);
      for (let x = from; x <= to; x++) {
        const [red, green] = ctx.getImageData(x, Math.round((y - r.top) * k), 1, 1).data;
        if (red < 90 && green < 90) dark++;
      }
      return dark / k;
    },
    { left: RECT.left, y: Math.round(RECT.top + (RECT.bottom - RECT.top) * 0.4) },
  );
const zoom = async () => Number((await page.locator('.stage__zoom').textContent()).replace(/[^\d]/g, '')) / 100;
/** Espera a que el trazo medido en píxeles del Stage coincida con `width` unidades por el zoom. */
const waitStrokePixels = (width) => until(strokePixels, (px) => pixelsMatch(px, width));
const pixelsMatch = (px, width) => near(px, width * zoomNow + pixelOffset, 1);

// Prepara un rectángulo con trazo visible.
await page.keyboard.press('KeyR');
await page.mouse.move(RECT.left, RECT.top);
await page.mouse.down();
await page.mouse.move(c.x + 60, RECT.bottom, { steps: 6 });
await page.mouse.up();
const stroke = page.locator('.inspector section', { has: page.locator('h3', { hasText: /^Stroke$/ }) });
await stroke.locator('input[type="checkbox"]').check();
await thickness.waitFor();
const zoomNow = await zoom();
const startWidth = await widthOf();
// El borde de la selección que dibuja el Stage suma un píxel fijo al medir: se calibra con el grosor de partida (4 unidades).
const startPixels = await until(strokePixels, (px) => px > 0 && near(px, 4 * zoomNow, 2.5));
pixelOffset = startPixels - 4 * zoomNow;
check('Punto de partida: Thickness 4 y su trazo medido en el Stage', startWidth === 4 && startPixels > 0, `${startWidth} u, ${startPixels.toFixed(1)} px a zoom ${zoomNow}, desfase del borde de selección ${pixelOffset.toFixed(1)} px`);
await auditFields(page, 'Design: rectángulo con trazo');
await auditFit(page, 'Design: rectángulo con trazo');
await auditColorPicker('Design');
await page.locator('.tree__row--artboard').first().click();
await page.locator('.inspector h3', { hasText: /^Artboard$/ }).waitFor();
await auditFields(page, 'Design: artboard');
await auditFit(page, 'Design: artboard');
await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
await thickness.waitFor();

// 1. Rol y datos de accesibilidad del campo real.
const aria = await thickness.evaluate((el) => ({ role: el.getAttribute('role'), now: el.getAttribute('aria-valuenow'), min: el.getAttribute('aria-valuemin'), max: el.getAttribute('aria-valuemax') }));
check('Thickness es un spinbutton con aria-valuenow y aria-valuemin (sin max: no tiene tope)', aria.role === 'spinbutton' && aria.now === '4' && aria.min === '0' && aria.max === null, JSON.stringify(aria));
check('La etiqueta Thickness ofrece el arrastre (cursor ew-resize)', (await thicknessLabel.evaluate((el) => getComputedStyle(el).cursor)) === 'ew-resize');
const prefixCursor = await page.locator('.field-row', { hasText: 'Opacity' }).locator('.number-field > span').first().evaluate((el) => getComputedStyle(el).cursor).catch(() => null);
check('Un prefijo (el % de Opacity) también es ew-resize', prefixCursor === 'ew-resize', String(prefixCursor));

// 2. Arrastrar la etiqueta con el ratón real: +20 pasos (40 px a 2 px por paso).
const label = await centerOf(thicknessLabel);
await dragBy(label, 40);
check('Arrastre de la etiqueta: el campo pasa de 4 a 24', (await waitWidth(24)) === 24, String(await widthOf()));
const afterDrag = await savedRect((r) => strokeWidth(r) === 24);
check('Arrastre de la etiqueta: el documento guarda stroke.width 24', strokeWidth(afterDrag) === 24, String(strokeWidth(afterDrag)));
const dragPixels = await waitStrokePixels(24);
check('Arrastre de la etiqueta: el trazo del Stage mide 24 unidades en píxeles', pixelsMatch(dragPixels, 24), `${dragPixels.toFixed(1)} px, esperado ${(24 * zoomNow + pixelOffset).toFixed(1)}`);
await page.screenshot({ path: path.join(OUT, 'campos-1-arrastre.png') });

// 3. Un solo Ctrl+Z deshace el arrastre entero (un solo paso), y rehacer lo devuelve.
await page.keyboard.press('Control+KeyZ');
check('Ctrl+Z deshace el arrastre entero de una vez (24 -> 4)', (await waitWidth(4)) === 4, String(await widthOf()));
const undone = await savedRect((r) => strokeWidth(r) === 4);
check('Y el documento vuelve a 4', strokeWidth(undone) === 4);
check('Y el Stage también (trazo de 4)', pixelsMatch(await waitStrokePixels(4), 4));
await page.keyboard.press('Control+Shift+KeyZ');
check('Ctrl+Shift+Z lo rehace de una vez (4 -> 24)', (await waitWidth(24)) === 24);
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);

// 3b. Un clic sin mover en la etiqueta enfoca el input, no cambia el valor, no gasta un paso de deshacer y no pide pointer lock.
await page.evaluate(() => {
  window.__locks = 0;
  const original = Element.prototype.requestPointerLock;
  Element.prototype.requestPointerLock = function (...args) {
    window.__locks++;
    return original.apply(this, args);
  };
});
await page.mouse.move(label.x, label.y);
await page.mouse.down();
await page.mouse.up();
const clickFocus = await until(() => page.evaluate(() => document.activeElement?.getAttribute('role') === 'spinbutton'), (v) => v, 2000);
check('Un clic sin mover en la etiqueta Thickness enfoca el input', clickFocus);
check('Y el clic no pidió pointer lock ni cambió el valor', (await page.evaluate(() => window.__locks)) === 0 && (await widthOf()) === 4);
await page.evaluate(() => document.activeElement.blur());

// 4. Shift (x10), Ctrl (x0,1), los dos a la vez, y los límites.
await dragBy(label, 6, { modifier: 'Shift' });
check('Shift: 3 pasos de 10 (4 -> 34)', (await waitWidth(34)) === 34, String(await widthOf()));
check('Shift: el Stage lo refleja', pixelsMatch(await waitStrokePixels(34), 34));
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);
await dragBy(label, 10, { modifier: 'Control' });
check('Ctrl: 5 pasos de 0,1 (4 -> 4,5)', (await waitWidth(4.5)) === 4.5, String(await widthOf()));
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);
await page.keyboard.down('Shift');
await page.keyboard.down('Control');
await dragBy(label, 6);
await page.keyboard.up('Control');
await page.keyboard.up('Shift');
check('Shift y Ctrl a la vez se anulan: 3 pasos de 1 (4 -> 7)', (await waitWidth(7)) === 7, String(await widthOf()));
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);
await dragBy(label, -400);
check('Respeta el mínimo: arrastrar a la izquierda se queda en 0', (await waitWidth(0)) === 0, String(await widthOf()));
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);

// 5. Steppers: aparecen al pasar el ratón sin mover el layout; un clic da un paso; mantener pulsado repite.
const field = thicknessRow.locator('.number-field');
const steppers = field.locator('.number-field__steppers');
await page.mouse.move(label.x, label.y - 120);
const opacity = () => steppers.evaluate((el) => getComputedStyle(el).opacity);
const geometry = () => field.evaluate((el) => ({ box: JSON.stringify(el.getBoundingClientRect()), input: JSON.stringify(el.querySelector('input').getBoundingClientRect()) }));
const before = { opacity: await opacity(), ...(await geometry()) };
await page.mouse.move(...Object.values(await centerOf(thickness)));
const afterOpacity = await until(opacity, (o) => o === '1');
const during = await geometry();
check('Los steppers están ocultos sin ratón y aparecen al pasar por el campo', before.opacity === '0' && afterOpacity === '1', `${before.opacity} -> ${afterOpacity}`);
check('Y no mueven el layout: caja del campo y del input idénticas', before.box === during.box && before.input === during.input);
await page.screenshot({ path: path.join(OUT, 'campos-2-steppers.png'), clip: { x: 1280, y: 600, width: 320, height: 400 } });
const up = field.locator('.number-field__step').first();
const down = field.locator('.number-field__step').last();
await up.click();
check('Clic en ▲: un paso (4 -> 5)', (await waitWidth(5)) === 5, String(await widthOf()));
await down.click();
check('Clic en ▼: un paso (5 -> 4)', (await waitWidth(4)) === 4, String(await widthOf()));
await up.click();
await waitWidth(5);
await page.keyboard.press('Control+KeyZ');
check('Cada clic es un paso de deshacer (Ctrl+Z: 5 -> 4)', (await waitWidth(4)) === 4, String(await widthOf()));
await page.keyboard.press('Control+Shift+KeyZ');
await waitWidth(5);
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);
const upCenter = await centerOf(up);
await page.mouse.move(upCenter.x, upCenter.y);
await page.mouse.down();
const held = await until(widthOf, (v) => v >= 14, 8000);
const heldSamples = [held];
await page.waitForTimeout(400);
heldSamples.push(await widthOf());
await page.mouse.up();
const released = await widthOf();
check('Mantener pulsado ▲ repite y acelera (llegó a 14 o más)', held >= 14, `${held}, a los 400 ms más ${heldSamples[1]}`);
check('Soltar deja el valor final y no sigue subiendo', released >= held && (await until(widthOf, (v) => v !== released, 600)) === released, `${released}`);
const heldSaved = await savedRect((r) => strokeWidth(r) === released);
check('El documento guarda el valor al soltar', strokeWidth(heldSaved) === released, String(strokeWidth(heldSaved)));
await page.keyboard.press('Control+KeyZ');
check('Toda la pulsación larga es un solo Ctrl+Z (vuelve a 4)', (await waitWidth(4)) === 4, String(await widthOf()));
await page.keyboard.press('Control+Shift+KeyZ');
await waitWidth(released);
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);

// 6. Rueda: sin foco no toca el valor y desplaza el panel; con foco cambia el valor.
await page.mouse.move(...Object.values(await centerOf(thickness)));
const scroller = await thickness.evaluateHandle((el) => {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 5) return node;
  }
  return null;
});
const scrollable = await scroller.evaluate((node) => node !== null);
const room = scrollable ? await scroller.evaluate((node) => (node.scrollTop + node.clientHeight < node.scrollHeight - 5 ? 1 : -1)) : 0;
const scrollTop = () => scroller.evaluate((node) => (node ? node.scrollTop : 0));
const scrollBefore = await scrollTop();
await page.mouse.wheel(0, 120 * (room || 1));
const scrollAfter = await until(scrollTop, (s) => s !== scrollBefore, 1500);
await page.waitForTimeout(300);
check('Rueda sin foco: no cambia Thickness', (await widthOf()) === 4, String(await widthOf()));
check('Rueda sin foco: desplaza el panel como siempre', !scrollable || scrollAfter !== scrollBefore, `${scrollBefore} -> ${scrollAfter}${scrollable ? '' : ' (panel sin desbordar)'}`);
await page.mouse.wheel(0, -120 * (room || 1));
await until(scrollTop, (s) => s === scrollBefore, 1500);
await thickness.click();
await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'spinbutton');
await page.mouse.move(...Object.values(await centerOf(thickness)));
for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100);
check('Rueda con foco: tres muescas hacia arriba suman 3 (4 -> 7)', (await waitWidth(7)) === 7, String(await widthOf()));
await page.mouse.wheel(0, 100);
check('Rueda con foco: una muesca hacia abajo resta 1', (await waitWidth(6)) === 6, String(await widthOf()));
await page.mouse.move(...Object.values(await centerOf(up)));
await page.mouse.wheel(0, -100);
check('Rueda con el ratón sobre el stepper (que tapa parte del input): también cambia el valor', (await waitWidth(7)) === 7, String(await widthOf()));
await page.mouse.wheel(0, 100);
await waitWidth(6);
const scrollWithFocus = await scrollTop();
check('Rueda con foco: no desplaza el panel', scrollWithFocus === scrollBefore, `${scrollBefore} -> ${scrollWithFocus}`);
const wheelSaved = await savedRect((r) => strokeWidth(r) === 6);
check('Rueda con foco: el documento guarda 6', strokeWidth(wheelSaved) === 6);
await page.evaluate(() => document.activeElement.blur());
await page.keyboard.press('Control+KeyZ');
check('El gesto de rueda es un solo Ctrl+Z (vuelve a 4)', (await waitWidth(4)) === 4, String(await widthOf()));

// 7. Flechas del teclado como hasta ahora, y Ctrl las afina.
await thickness.click();
await page.keyboard.press('ArrowUp');
check('Flecha arriba con foco: +1', (await waitWidth(5)) === 5, String(await widthOf()));
await page.keyboard.press('Shift+ArrowUp');
check('Shift+flecha arriba: +10', (await waitWidth(15)) === 15, String(await widthOf()));
await page.keyboard.press('Control+ArrowDown');
check('Ctrl+flecha abajo: -0,1', (await waitWidth(14.9)) === 14.9, String(await widthOf()));
await page.evaluate(() => document.activeElement.blur());
await page.keyboard.press('Control+KeyZ');
await page.keyboard.press('Control+KeyZ');
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);

// 8. Un campo con prefijo (Opacity, %): arrastra el prefijo y respeta max 100; los enteros redondean.
const opacityRow = page.locator('.field-row', { has: page.locator('.field-row__label', { hasText: /^Opacity$/ }) });
const opacityInput = opacityRow.locator('input');
const opacityValue = async () => Number(await opacityInput.inputValue());
const opacityPrefix = await centerOf(opacityRow.locator('.number-field > span'));
await dragBy(opacityPrefix, -30);
check('Prefijo %: arrastrar 30 px a la izquierda baja 15 pasos (100 -> 85)', (await until(opacityValue, (v) => v === 85)) === 85, String(await opacityValue()));
await dragBy(opacityPrefix, 400);
check('Prefijo %: no pasa del máximo (100)', (await until(opacityValue, (v) => v === 100)) === 100, String(await opacityValue()));
await dragBy(opacityPrefix, 10, { modifier: 'Control' });
check('Entero con Ctrl: un campo de decimales 0 no baja de 1 paso (sigue en 100 por el tope)', (await opacityValue()) === 100);
await dragBy(opacityPrefix, -10, { modifier: 'Control' });
check('Entero con Ctrl: un paso de 1 y no 0,1 (100 -> 95 en 5 pasos)', (await until(opacityValue, (v) => v === 95)) === 95, String(await opacityValue()));

// 9. Pointer lock: no se puede forzar, se informa de lo que hace este Chrome.
const lockProbe = await (async () => {
  await page.mouse.move(label.x, label.y);
  await page.mouse.down();
  await page.mouse.move(label.x + 8, label.y);
  const locked = await until(() => page.evaluate(() => document.pointerLockElement !== null), (v) => v, 800);
  await page.mouse.move(label.x + 16, label.y);
  await page.mouse.up();
  const released = await until(() => page.evaluate(() => document.pointerLockElement === null), (v) => v, 2000);
  return { locked, released };
})();
check('Pointer lock: si se concedió, se libera al soltar', lockProbe.released, `concedido: ${lockProbe.locked ? 'sí' : 'no en este Chrome'}`);
await page.keyboard.press('Control+KeyZ');
check('Y ese arrastre también se deshace de una vez (vuelve a 4)', (await waitWidth(4)) === 4, String(await widthOf()));

// 9b. Un número largo (1234,5) nunca queda tapado: los campos estrechos (W/H) no tienen steppers y en los anchos el texto cabe a la izquierda del stepper.
const textFit = (input) =>
  input.evaluate((el) => {
    const ctx = document.createElement('canvas').getContext('2d');
    const style = getComputedStyle(el);
    ctx.font = style.font;
    const text = ctx.measureText(el.value).width;
    const steppers = el.closest('.number-field').querySelector('.number-field__steppers');
    const covered = steppers ? el.getBoundingClientRect().right - steppers.getBoundingClientRect().left : 0;
    return { text, room: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - covered, steppers: Boolean(steppers), clipped: el.scrollWidth > el.clientWidth };
  });
const sizeRow = page.locator('.field-row', { has: page.locator('.field-row__label', { hasText: /^Size$/ }) });
const widthField = sizeRow.locator('.number-field').first();
const widthInput = widthField.locator('input');
await widthInput.fill('1234.5');
await widthInput.press('Enter');
await until(() => widthInput.inputValue(), (v) => v === '1234.5');
await page.mouse.move(...Object.values(await centerOf(widthInput)));
await page.waitForTimeout(150);
const wFit = await textFit(widthInput);
check('W con 1234,5: el campo estrecho no tiene steppers y el texto no queda cortado ni tapado', !wFit.steppers && !wFit.clipped && wFit.text <= wFit.room, JSON.stringify({ ...wFit, text: Math.round(wFit.text), room: Math.round(wFit.room) }));
await page.screenshot({ path: path.join(OUT, 'campos-4-W-1234-5.png'), clip: { x: 1280, y: Math.max(0, (await sizeRow.boundingBox()).y - 30), width: 320, height: 110 } });
await page.keyboard.press('Control+KeyZ');
check('Y deshacer devuelve el ancho', (await until(() => widthInput.inputValue(), (v) => v !== '1234.5')) !== '1234.5');
await thickness.fill('1234.5');
await thickness.press('Enter');
await until(() => thickness.inputValue(), (v) => v === '1234.5');
await page.mouse.move(...Object.values(await centerOf(thickness)));
await until(opacity, (o) => o === '1');
const tFit = await textFit(thickness);
check('Thickness con 1234,5: hay steppers y el número cabe a su izquierda sin taparse', tFit.steppers && !tFit.clipped && tFit.text <= tFit.room, JSON.stringify({ ...tFit, text: Math.round(tFit.text), room: Math.round(tFit.room) }));
await page.screenshot({ path: path.join(OUT, 'campos-5-thickness-1234-5.png'), clip: { x: 1280, y: Math.max(0, (await thicknessRow.boundingBox()).y - 30), width: 320, height: 110 } });
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);

// 10. Animate: arrastrar X crea la key en el playhead y un Ctrl+Z la deshace con el valor.
await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
const modeButton = page.locator('button[aria-pressed]', { hasText: /^animate$/i });
await modeButton.click();
await page.waitForFunction(() => [...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim().toLowerCase() === 'animate'));
const addTimeline = page.locator('.timeline').getByRole('button', { name: '+ Timeline' });
if (await addTimeline.count()) await addTimeline.click();
const keys = () => page.locator('.keyframe:not(.keyframe--summary)').count();
await page.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
const frame = page.locator('.timeline__control', { hasText: 'Current' }).locator('input');
await frame.fill('20');
await frame.press('Enter');
const positionRow = page.locator('.field-row', { has: page.locator('.field-row__label', { hasText: /^Position$/ }) });
const xField = positionRow.locator('.number-field').first();
const xInput = xField.locator('input');
const xValue = async () => Number(await xInput.inputValue());
const keysBefore = await keys();
const x0 = await xValue();
await dragBy(await centerOf(xField.locator('span')), 40);
check('Animate: arrastrar el prefijo X cambia X en 20 (40 px a 2 px por paso)', (await until(xValue, (v) => near(v, x0 + 20, 0.001))) === x0 + 20, `${x0} -> ${await xValue()}`);
const keysAfter = await until(keys, (n) => n > keysBefore);
check('Animate: el arrastre crea la key de X en el playhead', keysAfter > keysBefore, `${keysBefore} -> ${keysAfter}`);
await page.screenshot({ path: path.join(OUT, 'campos-3-animate.png') });
await page.keyboard.press('Control+KeyZ');
check('Animate: un solo Ctrl+Z deshace el valor', (await until(xValue, (v) => near(v, x0, 0.001))) === x0, String(await xValue()));
check('Animate: y la key se va con él', (await until(keys, (n) => n === keysBefore)) === keysBefore, String(await keys()));
await page.keyboard.press('Control+Shift+KeyZ');
check('Animate: rehacer devuelve valor y key', (await until(xValue, (v) => near(v, x0 + 20, 0.001))) === x0 + 20 && (await until(keys, (n) => n > keysBefore)) > keysBefore);
const animationDoc = await until(readSaved, (doc) => Boolean(doc) && (doc.artboards[0].animations?.[0]?.tracks?.length ?? 0) > 0, 6000);
const track = animationDoc?.artboards[0].animations?.[0]?.tracks?.[0];
check('Animate: el documento guarda la key en el frame 20', track?.keyframes?.some((k) => k.frame === 20), JSON.stringify(track?.keyframes?.map((k) => k.frame)));

// 10b. Los campos del Timeline no tienen prefijo ni fila: se arrastran desde el propio input mientras no tiene el foco.
await auditFields(page, 'Animate: Timeline y Transform');
await auditFit(page, 'Animate: Timeline y Transform');
await auditColorPicker('Animate');
const durationInput = page.locator('.timeline__control', { hasText: 'Duration' }).locator('input');
const durationStart = Number(await durationInput.inputValue());
await dragBy(await centerOf(durationInput), 20);
const durationAfter = await until(async () => Number(await durationInput.inputValue()), (v) => v === durationStart + 10);
check('Timeline: arrastrar el input de Duration 20 px suma 10 frames', durationAfter === durationStart + 10, `${durationStart} -> ${durationAfter}`);
check('Y arrastrar no le dio el foco al campo', await page.evaluate(() => document.activeElement?.getAttribute('role') !== 'spinbutton'));
const durationSaved = await until(readSaved, (doc) => doc?.artboards[0].animations?.[0]?.durationFrames === durationStart + 10, 6000);
check('Y el documento guarda la duración nueva', durationSaved?.artboards[0].animations?.[0]?.durationFrames === durationStart + 10);
await page.keyboard.press('Control+KeyZ');
check('Un solo Ctrl+Z devuelve la duración', (await until(async () => Number(await durationInput.inputValue()), (v) => v === durationStart)) === durationStart);
await durationInput.click();
const focusedRole = await until(() => page.evaluate(() => document.activeElement?.getAttribute('role')), (role) => role === 'spinbutton', 1500);
check('Un clic sin mover en el input de Duration lo enfoca para escribir', focusedRole === 'spinbutton', String(focusedRole));
const selectedText = await page.evaluate(() => {
  const el = document.activeElement;
  return el.value.slice(el.selectionStart, el.selectionEnd);
});
check('Y con el texto seleccionado', selectedText === String(durationStart), selectedText);
const textBox = await centerOf(durationInput);
await page.mouse.move(textBox.x, textBox.y);
await page.mouse.down();
await page.mouse.move(textBox.x + 20, textBox.y, { steps: 5 });
await page.mouse.up();
await page.waitForTimeout(200);
check('Con el foco puesto, arrastrar dentro del input no cambia el valor (selecciona texto)', Number(await durationInput.inputValue()) === durationStart);
await page.evaluate(() => document.activeElement.blur());


// 11. Enter siempre confirma (crea la key aunque no cambie nada); salir solo confirma si el número difiere.
const setFrame = async (n) => {
  await frame.fill(String(n));
  await frame.press('Enter');
  await until(() => frame.inputValue(), (v) => v === String(n));
};
await setFrame(40);
const keysAt40 = await keys();
const shownX = await xInput.inputValue();
await xInput.click();
await xInput.press('Enter');
check('Enter sobre un valor sin cambios crea la key en Animate', (await until(keys, (n) => n > keysAt40)) > keysAt40, `${keysAt40} -> ${await keys()}`);
const saved40 = await until(readSaved, (doc) => doc?.artboards[0].animations?.[0]?.tracks?.some((t) => t.keyframes.some((k) => k.frame === 40)), 6000);
const key40 = saved40?.artboards[0].animations?.[0]?.tracks?.flatMap((t) => t.keyframes).find((k) => k.frame === 40);
check('Y el valor guardado es el escrito (el mostrado, redondeado), no el interno', key40 !== undefined && Math.abs(Number(key40.value) - Number(shownX)) < 1e-9, `${key40?.value} vs ${shownX}`);
await setFrame(60);
const keysAt60 = await keys();
await xInput.click();
await xInput.fill(`${await xInput.inputValue()}0`);
await xInput.press('Tab');
await page.waitForTimeout(500);
check('Salir con el mismo número escrito de otra forma (4.0 sobre 4) no crea key ni paso de deshacer', (await keys()) === keysAt60 && (await xInput.inputValue()) === shownX, `${keysAt60} -> ${await keys()}, ${await xInput.inputValue()}`);
await xInput.click();
await xInput.fill(String(Number(shownX) + 5));
await xInput.press('Tab');
check('Salir con un número distinto sí confirma y crea la key', (await until(keys, (n) => n > keysAt60)) > keysAt60);

// 12. X con 1234,5 en un par estrecho de Animate: sin steppers y legible.
await xInput.fill('1234.5');
await xInput.press('Enter');
await until(() => xInput.inputValue(), (v) => v === '1234.5');
await page.mouse.move(...Object.values(await centerOf(xInput)));
await page.waitForTimeout(150);
const xFit = await textFit(xInput);
check('X con 1234,5 en Animate: el campo estrecho no tiene steppers y el texto se lee entero', !xFit.steppers && !xFit.clipped && xFit.text <= xFit.room, JSON.stringify({ ...xFit, text: Math.round(xFit.text), room: Math.round(xFit.room) }));
await page.screenshot({ path: path.join(OUT, 'campos-6-X-1234-5.png'), clip: { x: 1280, y: Math.max(0, (await positionRow.boundingBox()).y - 30), width: 320, height: 110 } });

// 13. Un arrastre es UN paso de deshacer aunque el campo ignore los cambios transient y confirme dentro de su propia
// transacción (Speed con dos estados seleccionados de la State Machine): si cada paso del arrastre se confirmara,
// Ctrl+Z solo quitaría el último y el valor no volvería al de partida.
await page.getByRole('button', { name: '+ Timeline', exact: true }).click();
await page.getByRole('button', { name: '+ State Machine' }).click();
const graph = page.locator('.sm-graph');
const stateNodes = page.locator('.sm-node').filter({ hasNotText: /^(Entry|Any State|Exit)$/ });
await stateNodes.first().waitFor();
const graphBox = await graph.boundingBox();
await page.mouse.click(graphBox.x + graphBox.width - 160, graphBox.y + 60, { button: 'right' });
await page.getByRole('menu').getByRole('button', { name: 'Add State: Timeline 2' }).click();
await until(() => stateNodes.count(), (n) => n === 2);
await stateNodes.nth(0).click();
await page.keyboard.down('Shift');
await stateNodes.nth(1).click();
await page.keyboard.up('Shift');
const speedRow = page.locator('.field-row', { has: page.locator('.field-row__label', { hasText: /^Speed$/ }) });
const speedInput = speedRow.locator('input');
await speedInput.waitFor();
const speedStart = Number(await speedInput.inputValue());
await dragBy(await centerOf(speedRow.locator('.field-row__label')), 20);
const speedAfter = await until(async () => Number(await speedInput.inputValue()), (v) => near(v, speedStart + 1, 0.001));
check('Speed de dos estados: arrastrar la etiqueta 20 px sube 10 pasos de 0,1', near(speedAfter, speedStart + 1, 0.001), `${speedStart} -> ${speedAfter}`);
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press('Control+KeyZ');
const speedUndone = await until(async () => Number(await speedInput.inputValue()), (v) => near(v, speedStart, 0.001));
check('Y un solo Ctrl+Z devuelve el valor de partida (el arrastre no confirmó cada paso)', near(speedUndone, speedStart, 0.001), `${speedAfter} -> ${speedUndone}`);

// 14. State Machine, Inputs y Data: campos sin prefijo ni fila, se arrastran desde el input; Inputs ignora los transient.
await auditFields(page, 'State Machine: estados seleccionados');
await auditFit(page, 'State Machine: estados seleccionados');
await page.getByRole('tab', { name: 'Inputs (legacy)' }).click();
await page.getByRole('button', { name: '+ Input' }).click();
await page.getByRole('menuitem', { name: /^Number/ }).click();
const smNumber = page.locator('.sm-input .number-field input').first();
await smNumber.waitFor();
await auditFields(page, 'State Machine: Inputs');
await auditFit(page, 'State Machine: Inputs');
const smStart = Number(await smNumber.inputValue());
await dragBy(await centerOf(smNumber), 20);
const smAfter = await until(async () => Number(await smNumber.inputValue()), (v) => v === smStart + 10);
check('State Machine: arrastrar el valor de un Input Number 20 px suma 10', smAfter === smStart + 10, `${smStart} -> ${smAfter}`);
await page.keyboard.press('Control+KeyZ');
check('Y un solo Ctrl+Z lo devuelve (el campo ignora los transient y confirma al soltar)', (await until(async () => Number(await smNumber.inputValue()), (v) => v === smStart)) === smStart);
await page.getByRole('tab', { name: 'Data', exact: true }).click();
await page.getByRole('button', { name: 'Add View Model Property a ViewModel1' }).click();
await page.getByRole('menuitem', { name: /^Number/ }).click();
await page.locator('.data-property .number-field input').first().waitFor();
await auditFields(page, 'Data: propiedad Number');
await auditFit(page, 'Data: propiedad Number');
const dataNumber = page.locator('.data-property .number-field input').first();
const dataStart = Number(await dataNumber.inputValue());
await dragBy(await centerOf(dataNumber), 20);
const dataAfter = await until(async () => Number(await dataNumber.inputValue()), (v) => v === dataStart + 10);
check('Data: arrastrar el valor de una propiedad Number 20 px suma 10', dataAfter === dataStart + 10, `${dataStart} -> ${dataAfter}`);

// 15. Vértices (F76) en un documento aparte: los campos de distancia de las asas con 1234,5 se leen enteros.
const vertexContext = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SCALE });
const vp = await vertexContext.newPage();
vp.on('pageerror', (e) => errors.push(e.message));
await vp.goto(APP_URL);
await vp.waitForSelector('.stage canvas');
const vbox = await vp.locator('.stage canvas').boundingBox();
const vc = { x: Math.round(vbox.x + vbox.width / 2), y: Math.round(vbox.y + vbox.height / 2) };
await vp.keyboard.press('p');
await vp.mouse.click(vc.x - 120, vc.y + 60);
await vp.mouse.move(vc.x, vc.y - 40);
await vp.mouse.down();
await vp.mouse.move(vc.x + 30, vc.y - 40, { steps: 4 });
await vp.mouse.move(vc.x + 60, vc.y - 40, { steps: 4 });
await vp.mouse.up();
await vp.mouse.click(vc.x + 120, vc.y + 60);
await vp.keyboard.press('Enter');
await vp.locator('.tree__row--selected:not(.tree__row--artboard)').first().waitFor();
await vp.keyboard.press('Enter');
await vp.locator('[data-testid="vertex-section"]').waitFor();
await vp.mouse.click(vc.x, vc.y - 40);
const inDistance = vp.getByLabel('in distance', { exact: true });
await inDistance.waitFor();
await auditFields(vp, 'Vértices: asas');
await auditFit(vp, 'Vértices: asas');
await inDistance.fill('1234.5');
await inDistance.press('Enter');
await until(() => inDistance.inputValue(), (v) => v === '1234.5');
await vp.mouse.move(...Object.values(await centerOf(inDistance)));
const dFit = await textFit(inDistance);
check('Vértices: in distance con 1234,5 se lee entero y sin steppers encima', !dFit.steppers && !dFit.clipped && dFit.text <= dFit.room, JSON.stringify({ ...dFit, text: Math.round(dFit.text), room: Math.round(dFit.room) }));
const outDistance = vp.getByLabel('out distance', { exact: true });
await outDistance.fill('1234.5');
await outDistance.press('Enter');
await until(() => outDistance.inputValue(), (v) => v === '1234.5');
const oFit = await textFit(outDistance);
check('Vértices: out distance con 1234,5 también', !oFit.steppers && !oFit.clipped && oFit.text <= oFit.room, JSON.stringify({ ...oFit, text: Math.round(oFit.text), room: Math.round(oFit.room) }));
await vp.screenshot({ path: path.join(OUT, 'campos-7-vertices-1234-5.png'), clip: { x: 1280, y: Math.max(0, (await inDistance.boundingBox()).y - 100), width: 320, height: 230 } });
await vertexContext.close();

console.log('\nInventario de campos numéricos medidos (estado | campo | prefijo | ancho del input | steppers | vía con el ratón):');
for (const row of inventory) console.log(`  ${row.where} | ${row.name} | ${row.prefix || '-'} | ${row.width} px | ${row.steppers ? 'sí' : 'no'} | ${row.via.join('+')}`);

console.log('\nAncho útil con 1234,5 (estado | campo | prefijo | letra | ancho del input | ancho útil | texto | steppers):');
for (const row of fitRows) console.log(`  ${row.where} | ${row.name} | ${row.prefix || '-'} | ${row.font} | ${row.width} px | ${row.useful} px | ${row.text} px${row.text > row.useful || row.clipped || row.outside ? ' | NO CABE' : ''} | ${row.steppers ? 'sí' : 'no'}`);

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\nTODO OK' : `\n${failed} FALLO(S)`);
process.exit(failed === 0 ? 0 : 1);
