import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// Flujo principal en modo demo (ROADMAP fase 6):
// abrir mes → añadir gasto → ver el resto actualizado → marcar como cobrado.

/** "1.234,56 €" / "-25,50 €" → número. */
function parseEur(text: string): number {
  const clean = text
    .replace(/[−–]/g, '-')
    .replace(/[^\d,-]/g, '')
    .replace(',', '.');
  return Number(clean);
}

async function readEur(locator: Locator): Promise<number> {
  return parseEur(await locator.innerText());
}

function summary(page: Page) {
  const card = page.getByRole('region', { name: 'Resumen del mes' });
  return {
    resto: card.locator('.summary__resto'),
    pending: card.locator('dt', { hasText: 'Previsto sin cobrar' }).locator('+ dd'),
  };
}

test('abrir mes, añadir un gasto previsto y marcarlo como cobrado', async ({ page }) => {
  // Enero de 2030: mes fijo sin meses anteriores abiertos → arrastre 0, resultado determinista.
  await page.goto('/mes/203001');

  // Primera vez: cargar la configuración del Excel.
  await page.getByRole('button', { name: 'Cargar mi configuración del Excel' }).click();

  // El mes no existe: vista previa y botón "Abrir enero 2030".
  await page.getByRole('button', { name: 'Abrir enero 2030' }).click();
  const { resto, pending } = summary(page);
  await expect(resto).toBeVisible();

  const resto0 = await readEur(resto);
  const pending0 = await readEur(pending);

  // Añadir un gasto previsto de 25,50 € en "Comida" (sin presupuesto: todo cuenta en el resto).
  await page.getByRole('button', { name: 'Añadir movimiento' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo movimiento' });
  await form.getByLabel('Importe').fill('25,50');
  await form.getByLabel('Concepto').fill('Compra e2e');
  await form.getByLabel('Categoría').selectOption({ label: 'Comida' });
  // El radio está oculto bajo su etiqueta (control segmentado): se toca la etiqueta.
  await form.locator('label', { hasText: 'Previsto' }).click();
  await expect(form.getByRole('radio', { name: 'Previsto' })).toBeChecked();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  // El resto baja 25,50 € y el previsto sin cobrar sube 25,50 €.
  await expect.poll(() => readEur(resto)).toBeCloseTo(resto0 - 25.5, 2);
  await expect.poll(() => readEur(pending)).toBeCloseTo(pending0 + 25.5, 2);

  // Abrir la categoría y el movimiento, que aparece como previsto.
  await page.getByRole('button', { name: /^Comida/ }).click();
  const mov = page.getByRole('button', { name: /Compra e2e/ });
  await expect(mov.getByRole('img', { name: 'Previsto' })).toBeVisible();
  await mov.click();

  // "Ya se ha cobrado" y guardar.
  const edit = page.getByRole('dialog', { name: 'Editar movimiento' });
  await edit.getByRole('button', { name: 'Ya se ha cobrado' }).click();
  await edit.getByRole('button', { name: 'Guardar' }).click();
  await expect(edit).toBeHidden();

  // Ahora es cobrado: el previsto sin cobrar vuelve a su valor y el resto no cambia.
  await expect(mov.getByRole('img', { name: 'Cobrado' })).toBeVisible();
  await expect.poll(() => readEur(pending)).toBeCloseTo(pending0, 2);
  await expect.poll(() => readEur(resto)).toBeCloseTo(resto0 - 25.5, 2);
});
