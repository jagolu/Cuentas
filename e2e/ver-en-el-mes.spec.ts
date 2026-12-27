import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// "Ver en el mes" desde Atrasos (ROADMAP fase 21, spec 03 § "Ver en el mes").

/** Abre enero de 2030, apunta "Cena e2e" pagada en parte por Carlos y pulsa "Ver en el mes". */
async function goFromAtrasos(page: Page) {
  await page.goto('/mes/203001');
  await page.getByRole('button', { name: 'Cargar mi configuración del Excel' }).click();
  await page.getByRole('button', { name: 'Abrir enero 2030' }).click();
  await page.getByRole('button', { name: 'Añadir movimiento' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo movimiento' });
  await form.getByLabel('Importe').fill('100');
  await form.getByLabel('Concepto').fill('Cena e2e');
  await form.getByLabel('Categoría').selectOption({ label: 'Comida' });
  await form.getByText('Lo pagué por otra persona').click();
  await form.getByLabel('Quién').selectOption({ label: '+ Nueva persona…' });
  await form.getByLabel('Nombre').fill('Carlos');
  await form.getByRole('textbox', { name: 'Su parte' }).fill('50');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  await page.getByRole('link', { name: 'Atrasos' }).click();
  await expect(page.getByText('Balance', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Carlos/ }).click();
  await page.getByRole('link', { name: 'Ver en el mes' }).click();
}

test('móvil: despliega solo su categoría y resalta el pago 2 segundos', async ({ page }) => {
  await goFromAtrasos(page);
  const pago = page.locator('.mov--focus');
  await expect(pago).toContainText('Carlos');
  await expect(pago).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.cat--open')).toHaveCount(1);
  await expect(page.locator('.cat--open .cat__name')).toContainText('Comida');
  await expect(pago).toHaveCount(0, { timeout: 3000 });
  // Se apaga el resaltado, pero la categoría sigue abierta. Al recargar no se repite.
  await expect(page.locator('.cat--open')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.cat').first()).toBeVisible();
  await expect(page.locator('.cat--open')).toHaveCount(0);
});

test.describe('PC', () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false });

  test('resalta la tarjeta de la categoría y el pago 2 segundos', async ({ page }) => {
    await goFromAtrasos(page);
    const tarjeta = page.locator('.sheet-card--focus');
    await expect(tarjeta).toHaveAttribute('aria-label', 'Comida');
    const pago = tarjeta.locator('.mov--focus');
    await expect(pago).toContainText('Carlos');
    await expect(pago).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.sheet-card--focus, .mov--focus')).toHaveCount(0, { timeout: 3000 });
  });
});
