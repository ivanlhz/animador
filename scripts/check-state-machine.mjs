// Comprobaciones en Chrome real de la State Machine: se crea por la interfaz (estados,
// transición con condición, input y listener), se reproduce y el ratón real sobre el
// botón del ejemplo cambia de estado. Capturas del Graph en los dos temas y del modo
// de reproducción en evidence/. Sale con código 1 si algo falla.
// Uso: pnpm dev (en otra terminal) y después node scripts/check-state-machine.mjs
// (ANIMADOR_URL cambia la dirección, p. ej. http://127.0.0.1:5281/).
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const URL = process.env.ANIMADOR_URL ?? 'http://localhost:5280/';
const OUT = path.resolve('evidence');
const EXAMPLE = path.resolve('examples', 'boton.anim.json');
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => existsSync(p));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (dialog) => dialog.accept());
const results = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  results.push(`${ok ? 'OK ' : 'FALLO'}  ${name}${detail ? `  (${detail})` : ''}`);
  console.log(results[results.length - 1]);
};

const graph = page.locator('.sm-graph');
const node = (name) => graph.locator('.sm-node', { has: page.locator('.sm-node__name', { hasText: new RegExp(`^${name}$`) }) });
const activeNames = () => graph.locator('.sm-node--active .sm-node__name').allTextContents();
/** Espera a que el estado activo de la layer sea `name` (o se agote el tiempo). */
const waitActive = async (name, timeout = 2500) => {
  try {
    await page.waitForFunction((n) => [...document.querySelectorAll('.sm-node--active .sm-node__name')].some((el) => el.textContent === n), name, { timeout });
    return true;
  } catch {
    return false;
  }
};
const center = async (locator) => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/**
 * Como en Rive: acerca el cursor al borde derecho del estado `from` hasta que sale
 * el círculo y lo arrastra hasta el centro del estado `to`.
 */
const connect = async (from, to) => {
  const box = await node(from).boundingBox();
  await page.mouse.move(box.x + box.width + 30, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width + 10, box.y + box.height / 2, { steps: 3 });
  const handle = await center(graph.locator('.sm-graph__handle'));
  const target = await center(node(to));
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move((handle.x + target.x) / 2, (handle.y + target.y) / 2, { steps: 5 });
  await page.mouse.move(target.x, target.y, { steps: 5 });
  await page.mouse.up();
};
const edges = (fromName, toName) =>
  page.evaluate(
    ([a, b]) => {
      const idOf = (name) => [...document.querySelectorAll('.sm-node')].find((el) => el.querySelector('.sm-node__name')?.textContent === name)?.dataset.stateId;
      return document.querySelectorAll(`.sm-edge[data-from="${idOf(a)}"][data-to="${idOf(b)}"]`).length;
    },
    [fromName, toName],
  );
/** El botón del ejemplo está centrado en el artboard, y el Stage encuadra el artboard en su centro. */
const stageCenter = async () => center(page.locator('.stage canvas'));

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('.stage canvas');

try {
// ---------- 1. Abrir el ejemplo por File > Open ----------
await page.getByRole('button', { name: 'File' }).click();
const chooser = page.waitForEvent('filechooser');
await page.getByRole('button', { name: /^Open/ }).click();
await (await chooser).setFiles(EXAMPLE);
// La carga es asíncrona y loadDocument vuelve a Design: se espera al aviso «abierto» antes de Ctrl+4.
await page.getByText('abierto').first().waitFor();
await page.keyboard.press('Control+Digit4');
await page.waitForSelector('.bottom-panel .list-row');
const rows = await page.locator('.list-row .list-row__name').allTextContents();
check('El ejemplo abre con Idle, Hover, Press y la State Machine Botón en Animations', ['Idle', 'Hover', 'Press', 'Botón'].every((n) => rows.includes(n)), rows.join(', '));

// ---------- 2. Crear una State Machine por la interfaz ----------
await page.getByRole('button', { name: '+ State Machine' }).click();
check('+ State Machine abre el Graph en lugar del Timeline', (await graph.count()) === 1 && (await page.locator('.timeline__ruler').count()) === 0);
check('La máquina nueva tiene Entry, Any State, Exit e Idle (la primera animación) unida a Entry, como en Rive', (await graph.locator('.sm-node').count()) === 4 && (await node('Entry').count()) === 1 && (await node('Any State').count()) === 1 && (await node('Exit').count()) === 1 && (await edges('Entry', 'Idle')) === 1);
check('La fila nueva aparece seleccionada en la lista', (await page.locator('.list-row--selected .list-row__name').textContent()) === 'State Machine 2');

// Input Boolean renombrado a "hover"
await page.getByRole('tab', { name: 'Inputs (legacy)' }).click();
await page.getByRole('button', { name: '+ Input' }).click();
await page.getByRole('menuitem', { name: /^Boolean/ }).click();
await page.locator('.sm-input .sm-input__name').first().dblclick();
await page.getByLabel('Nombre del input').fill('hover');
await page.getByLabel('Nombre del input').press('Enter');
check('+ Input > Boolean crea un input y se renombra con doble clic', (await page.locator('.sm-input[data-input-name="hover"]').count()) === 1);

// Estado Press arrastrando la animación al Graph
const graphBox = await graph.boundingBox();
await page.locator('.list-row[data-kind="animation"]', { hasText: 'Press' }).dragTo(graph, { targetPosition: { x: 330, y: 200 } });
check('Arrastrar Press de la lista al Graph crea el estado', (await node('Press').count()) === 1);

// Estado Hover con clic derecho en el Graph
await page.mouse.click(graphBox.x + 500, graphBox.y + 80, { button: 'right' });
await page.getByRole('menu').getByRole('button', { name: 'Add State: Hover' }).click();
check('Clic derecho > Add State: Hover crea el estado', (await node('Hover').count()) === 1);

// Mover un nodo arrastrándolo
const before = await node('Hover').boundingBox();
await page.mouse.move(before.x + 30, before.y + 20);
await page.mouse.down();
await page.mouse.move(before.x + 60, before.y + 50, { steps: 6 });
await page.mouse.up();
const after = await node('Hover').boundingBox();
check('Los nodos se arrastran', Math.abs(after.x - before.x - 30) < 2 && Math.abs(after.y - before.y - 30) < 2, `${Math.round(after.x - before.x)}, ${Math.round(after.y - before.y)}`);

// Transiciones arrastrando desde el asa
await connect('Idle', 'Hover');
check('Asa de Idle hasta Hover crea la transición y el Inspector la muestra', (await edges('Idle', 'Hover')) === 1 && (await page.locator('.sm-transition-title').textContent()).includes('Idle → Hover'));
await page.getByRole('button', { name: '+ Condition' }).click();
const conditionInput = await page.getByLabel('Source', { exact: true }).inputValue();
const conditionOp = await page.getByLabel('Operador', { exact: true }).inputValue();
const conditionValue = await page.getByLabel('Valor', { exact: true }).inputValue();
check('+ Condition añade hover == true (el archivo antiguo no tiene View Model: usa el Input)', conditionOp === '==' && conditionValue === 'true' && conditionInput.startsWith('i:'), `${conditionInput} ${conditionOp} ${conditionValue}`);
const duration = page.locator('.inspector .field-row', { hasText: 'Duration' }).locator('input').first();
await duration.fill('200');
await duration.press('Enter');
check('La duración de la transición se edita en el Inspector', (await duration.inputValue()) === '200');

// Contador con dos transiciones entre los mismos estados
await connect('Idle', 'Hover');
check('Una segunda transición Idle → Hover muestra el contador 2', (await graph.locator('.sm-edge__count').first().textContent()) === '2');
await page.keyboard.press('Delete');
check('Supr borra la transición seleccionada y el contador desaparece', (await graph.locator('.sm-edge__count').count()) === 0 && (await edges('Idle', 'Hover')) === 1);
await connect('Hover', 'Entry');
check('No se puede crear una transición hacia Entry', (await edges('Hover', 'Entry')) === 0 && (await page.locator('.toast').count()) === 1);
await page.getByRole('button', { name: 'Cerrar aviso' }).click();

// Layers: añadir, renombrar, reordenar y borrar
await page.getByRole('button', { name: 'Añadir layer' }).click();
check('+ añade Layer 2 y la selecciona', (await page.locator('.sm-layers [role="tab"][aria-selected="true"]').textContent()) === 'Layer 2');
await page.locator('.sm-layers [role="tab"][aria-selected="true"]').dblclick();
await page.getByLabel('Nombre de la layer').fill('Extra');
await page.getByLabel('Nombre de la layer').press('Enter');
await page.getByRole('button', { name: 'Mover la layer a la izquierda' }).click();
check('Renombrar y reordenar layers', (await page.locator('.sm-layers [role="tab"]').allTextContents()).join(',') === 'Extra,Layer 1');
await page.getByRole('button', { name: 'Borrar la layer' }).click();
await page.locator('.sm-layers [role="tab"]', { hasText: 'Layer 1' }).click();
check('Borrar la layer deja Layer 1 con sus estados', (await page.locator('.sm-layers [role="tab"]').count()) === 1 && (await node('Idle').count()) === 1);

// Listener sobre el botón: Pointer Enter -> hover = true
await page.getByRole('tab', { name: 'Hierarchy' }).click();
await page.locator('.tree__row:not(.tree__row--artboard)', { hasText: 'Botón' }).first().click();
await page.getByRole('tab', { name: 'Listeners' }).click();
await page.getByRole('button', { name: '+ Listener' }).click();
const targetText = await page.getByLabel('Target del listener').evaluate((el) => el.options[el.selectedIndex].text.trim());
check('+ Listener usa la capa seleccionada en Hierarchy como target', targetText === 'Botón', targetText);
await page.getByLabel('Evento del listener').selectOption('pointerEnter');
await page.getByRole('button', { name: 'Añadir acción' }).click();
await page.getByRole('menuitem', { name: /^Input Change/ }).click();
check('La acción del listener pone hover a true', (await page.getByLabel('Cambio', { exact: true }).inputValue()) === 'true');
await page.screenshot({ path: path.join(OUT, '26-sm-listener.png') });

// Captura del Graph en los dos temas
await page.locator('.sm-graph__canvas').click({ position: { x: 900, y: 240 } });
for (const theme of ['dark', 'light']) {
  await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, `26-sm-graph-${theme === 'dark' ? 'oscuro' : 'claro'}.png`) });
  const ratios = await page.evaluate(() => {
    const parse = (value) => {
      const m = value.match(/[\d.]+/g).map(Number);
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const bgOf = (el) => {
      for (let n = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c.a === 1) return c;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const text = (selector) => {
      const el = document.querySelector(selector);
      return el ? ratio(parse(getComputedStyle(el).color), bgOf(el)) : 0;
    };
    const stage = bgOf(document.querySelector('.sm-graph'));
    const line = document.querySelector('.sm-edge__line');
    return {
      'nombre del estado': text('.sm-node__name'),
      'pestaña de layer': text('.sm-layers [role="tab"]'),
      'nombre del input': text('.list-row__name'),
      'flecha sobre el fondo del Graph (>= 3)': line ? ratio(parse(getComputedStyle(line).stroke), stage) : 0,
    };
  });
  for (const [name, value] of Object.entries(ratios)) {
    const minimum = name.includes('>= 3') ? 3 : 4.5;
    check(`Contraste en tema ${theme}: ${name}`, value >= minimum, `${value.toFixed(2)}:1`);
  }
}
await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));

// ---------- 3. Reproducir la máquina creada y pasar el ratón por el botón ----------
await page.mouse.move(5, 500);
await page.getByRole('button', { name: 'Play SM' }).click();
check('Play SM arranca en Idle (Entry -> Idle)', await waitActive('Idle'));
const buttonCenter = await stageCenter();
await page.mouse.move(buttonCenter.x, buttonCenter.y, { steps: 8 });
check('El ratón real sobre el botón dispara Pointer Enter y la máquina pasa a Hover', await waitActive('Hover'), (await activeNames()).join(','));
await page.screenshot({ path: path.join(OUT, '27-sm-reproduccion-creada.png') });
await page.keyboard.press('Shift+Space');
check('Shift+Space para la reproducción', (await graph.locator('.sm-node--active').count()) === 0 && (await page.getByRole('button', { name: 'Play SM' }).count()) === 1);

// ---------- 4. La máquina del ejemplo: hover, press, inputs en vivo ----------
await page.keyboard.press('Control+Digit4');
await page.waitForSelector('.bottom-panel .list-row');
await page.locator('.list-row[data-kind="stateMachine"]', { hasText: 'Botón' }).click();
await page.mouse.move(5, 500);
await page.keyboard.press('Shift+Space');
check('Shift+Space reproduce la máquina del ejemplo en Idle', await waitActive('Idle'));
await page.mouse.move(buttonCenter.x, buttonCenter.y, { steps: 8 });
check('Hover con el ratón real', await waitActive('Hover'));
await page.mouse.down();
const pressed = await waitActive('Press', 1000);
const transitionSeen = (await graph.locator('.sm-edge--active').count()) > 0 || pressed;
await page.screenshot({ path: path.join(OUT, '27-sm-reproduccion-press.png') });
check('Pointer Down dispara el trigger press y pasa a Press', pressed);
check('El Graph resalta el estado activo (y la transición en curso)', transitionSeen && (await graph.locator('.sm-node--active').count()) === 1);
await page.mouse.up();
check('Al acabar Press vuelve a Hover (exit time 100 %, hover sigue a true)', await waitActive('Hover', 3000));
await page.mouse.move(5, 500, { steps: 8 });
check('Pointer Exit devuelve a Idle', await waitActive('Idle'));
await page.getByRole('tab', { name: 'Inputs' }).click();
await page.getByLabel('hover: valor en vivo').check();
check('El panel de Inputs cambia hover en vivo y la máquina pasa a Hover', await waitActive('Hover'));
await page.getByLabel('hover: valor en vivo').uncheck();
await waitActive('Idle');
await page.locator('.sm-input[data-input-name="press"]').getByRole('button', { name: 'Fire' }).click();
check('Fire en el panel dispara el trigger press', await waitActive('Press', 1000));
await waitActive('Idle', 3000);
await page.screenshot({ path: path.join(OUT, '27-sm-reproduccion-ejemplo.png') });
await page.getByRole('button', { name: 'Stop SM' }).click();

// ---------- 5. Persistencia ----------
await page.waitForTimeout(1200);
await page.reload();
await page.waitForSelector('.stage canvas');
await page.keyboard.press('Control+Digit4');
await page.waitForSelector('.bottom-panel .list-row');
await page.locator('.list-row[data-kind="stateMachine"]', { hasText: 'State Machine 2' }).click();
check('Tras recargar (autoguardado) la máquina creada conserva estados y transiciones', (await node('Idle').count()) === 1 && (await edges('Idle', 'Hover')) === 1);

// ---------- 6. El menú del clic derecho no se sale de la ventana ----------
for (const viewport of [
  { width: 1600, height: 1000 },
  { width: 1366, height: 768 },
]) {
  const size = `${viewport.width}x${viewport.height}`;
  const small = await browser.newPage({ viewport });
  small.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
  await small.goto(URL);
  await small.evaluate(() => localStorage.clear());
  await small.reload();
  await small.waitForSelector('.stage canvas');
  await small.getByRole('button', { name: 'File' }).click();
  const smallChooser = small.waitForEvent('filechooser');
  await small.getByRole('button', { name: /^Open/ }).click();
  await (await smallChooser).setFiles(EXAMPLE);
  await small.getByRole('button', { name: 'Animate', exact: true }).click();
  await small.locator('.list-row[data-kind="stateMachine"]', { hasText: 'Botón' }).click();
  const box = await small.locator('.sm-graph').boundingBox();
  await small.mouse.click(box.x + box.width - 6, box.y + box.height - 6, { button: 'right' });
  const items = small.getByRole('menu').locator('.menu__item');
  await small.waitForFunction(() => getComputedStyle(document.querySelector('.sm-graph__menu')).visibility === 'visible');
  const menuBox = await small.getByRole('menu').boundingBox();
  if (viewport.width === 1366) await small.screenshot({ path: path.join(OUT, '28-sm-menu-1366.png') });
  const inside = menuBox.x >= 0 && menuBox.y >= 0 && menuBox.x + menuBox.width <= viewport.width && menuBox.y + menuBox.height <= viewport.height;
  const itemTexts = await items.allTextContents();
  check(`${size}: el menú del clic derecho en la esquina inferior derecha del Graph queda dentro de la ventana`, inside, `menú en ${Math.round(menuBox.x)},${Math.round(menuBox.y)} ${Math.round(menuBox.width)}x${Math.round(menuBox.height)}`);
  // Cada item, visible tras el scroll del propio menú si hiciera falta, cae dentro de la ventana y se puede pulsar.
  let allReachable = true;
  for (let i = 0; i < itemTexts.length; i++) {
    await items.nth(i).scrollIntoViewIfNeeded();
    const itemBox = await items.nth(i).boundingBox();
    const ok = itemBox && itemBox.y >= 0 && itemBox.y + itemBox.height <= viewport.height && itemBox.x >= 0 && itemBox.x + itemBox.width <= viewport.width;
    const hit = ok && (await small.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.menu__item')?.textContent ?? '', [itemBox.x + itemBox.width / 2, itemBox.y + itemBox.height / 2]));
    if (!ok || hit !== itemTexts[i]) allReachable = false;
  }
  check(`${size}: los ${itemTexts.length} items del menú están dentro de la ventana y se pueden pulsar`, allReachable && itemTexts.includes('Add State: Press'), itemTexts.join(' | '));
  const before = await small.locator('.sm-node').count();
  await items.filter({ hasText: 'Add State: Press' }).click();
  check(`${size}: Add State: Press desde ese menú crea el estado`, (await small.locator('.sm-node').count()) === before + 1);
  await small.close();
}
} catch (error) {
  await page.screenshot({ path: path.join(OUT, 'state-machine-fallo.png') }).catch(() => {});
  check('El recorrido llega al final sin excepciones', false, String(error.message).split('\n')[0]);
}

check('Sin errores de página', errors.length === 0, errors.join(' | '));
await writeFile(path.join(OUT, 'state-machine.log'), [...results, failed ? `FALLOS: ${failed}` : 'TODO OK'].join('\n'));
await browser.close();
if (failed) {
  console.error(`${failed} comprobaciones fallidas`);
  process.exit(1);
}
