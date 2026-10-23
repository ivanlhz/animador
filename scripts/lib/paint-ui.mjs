// Selectores y gestos de la sección Fills and Strokes del Inspector (F85) para los checks por la interfaz real.
// La lista se lee como en pantalla: la fila 0 es la pintura que queda delante.

export const paintRows = (page) => page.locator('.inspector .paint-row');
export const fillRow = (page, index = 0) => page.locator('.inspector .paint-row[data-paint-kind="fill"]').nth(index);
export const strokeRow = (page, index = 0) => page.locator('.inspector .paint-row[data-paint-kind="stroke"]').nth(index);
export const optionsPopover = (page) => page.locator('.paint-options');

/** Añade un Fill o un Stroke con el «+» de la sección y espera a que aparezca la fila. */
export async function addPaint(page, kind) {
  const before = await paintRows(page).count();
  await page.locator('.inspector').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${kind === 'fill' ? 'Fill' : 'Stroke'}`) }).click();
  await page.waitForFunction((n) => document.querySelectorAll('.inspector .paint-row').length === n, before + 1);
}

/** Abre el popover de opciones de una fila (y espera a que esté colocado). */
export async function openOptions(page, row) {
  await row.getByRole('button', { name: /Options$/ }).click();
  await optionsPopover(page).waitFor();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.paint-options')).visibility === 'visible');
}

export async function closeOptions(page) {
  if (await optionsPopover(page).count()) {
    await page.keyboard.press('Escape');
    await optionsPopover(page).waitFor({ state: 'detached' });
  }
}

/** Alfa en % por el selector de color de la muestra de la fila; lo cierra con Esc. */
export async function setRowAlpha(page, row, percent) {
  await row.locator('.swatch').click();
  const input = page.locator('.cp .number-field input').last();
  await input.fill(String(percent));
  await input.press('Enter');
  await page.keyboard.press('Escape');
  await page.locator('.cp').waitFor({ state: 'detached' });
}

/** Pasa la pintura de la fila a degradado lineal desde sus opciones y deja el popover abierto. */
export async function makeLinear(page, row) {
  await openOptions(page, row);
  await optionsPopover(page).getByRole('button', { name: 'Linear', exact: true }).click();
}

/** El grosor del Stroke de la fila (el campo de la fila). */
export const widthInput = (row) => row.locator('.paint-row__width .number-field input');
