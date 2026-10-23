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
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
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
/** Espera a que el autoguardado refleje `ok(rect)` y devuelve el rectángulo guardado. */
const savedRect = async (ok) => rectOf(await until(readSaved, (doc) => Boolean(rectOf(doc)) && ok(rectOf(doc)), 6000));

const thicknessRow = page.locator('.field-row', { has: page.locator('.field-row__label', { hasText: /^Thickness$/ }) });
const thickness = thicknessRow.locator('input');
const thicknessLabel = thicknessRow.locator('.field-row__label');
const widthOf = async () => Number(await thickness.inputValue());
const waitWidth = (expected) => until(widthOf, (v) => near(v, expected, 0.001));
const tick = () => page.waitForTimeout(100);

/** Arrastre real: botón pulsado sobre `from`, se mueve `dx` px en horizontal y se suelta. */
async function dragBy(from, dx, { steps = 12, modifier } = {}) {
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y, { steps });
  await page.mouse.move(from.x + dx, from.y, { steps });
  await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
}
const centerOf = async (locator) => {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
};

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
      for (let x = left - 70; x <= left + 70; x++) {
        const [red, green] = ctx.getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data;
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
const afterDrag = await savedRect((r) => r.stroke.width === 24);
check('Arrastre de la etiqueta: el documento guarda stroke.width 24', afterDrag?.stroke.width === 24, String(afterDrag?.stroke.width));
const dragPixels = await waitStrokePixels(24);
check('Arrastre de la etiqueta: el trazo del Stage mide 24 unidades en píxeles', pixelsMatch(dragPixels, 24), `${dragPixels.toFixed(1)} px, esperado ${(24 * zoomNow + pixelOffset).toFixed(1)}`);
await page.screenshot({ path: path.join(OUT, 'campos-1-arrastre.png') });

// 3. Un solo Ctrl+Z deshace el arrastre entero (un solo paso), y rehacer lo devuelve.
await page.keyboard.press('Control+KeyZ');
check('Ctrl+Z deshace el arrastre entero de una vez (24 -> 4)', (await waitWidth(4)) === 4, String(await widthOf()));
const undone = await savedRect((r) => r.stroke.width === 4);
check('Y el documento vuelve a 4', undone?.stroke.width === 4);
check('Y el Stage también (trazo de 4)', pixelsMatch(await waitStrokePixels(4), 4));
await page.keyboard.press('Control+Shift+KeyZ');
check('Ctrl+Shift+Z lo rehace de una vez (4 -> 24)', (await waitWidth(24)) === 24);
await page.keyboard.press('Control+KeyZ');
await waitWidth(4);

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
const heldSaved = await savedRect((r) => r.stroke.width === released);
check('El documento guarda el valor al soltar', heldSaved?.stroke.width === released, String(heldSaved?.stroke.width));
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
const scrollWithFocus = await scrollTop();
check('Rueda con foco: no desplaza el panel', scrollWithFocus === scrollBefore, `${scrollBefore} -> ${scrollWithFocus}`);
const wheelSaved = await savedRect((r) => r.stroke.width === 6);
check('Rueda con foco: el documento guarda 6', wheelSaved?.stroke.width === 6);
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

// 10. Animate: arrastrar X crea la key en el playhead y un Ctrl+Z la deshace con el valor.
await page.locator('.tree__row:not(.tree__row--artboard)').first().click();
await page.keyboard.press('Control+KeyZ');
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

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\nTODO OK' : `\n${failed} FALLO(S)`);
process.exit(failed === 0 ? 0 : 1);
