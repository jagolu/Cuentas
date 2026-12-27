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

/** Pone en Ajustes la superhucha "Gaticos" a dos huchas de Gato. */
async function createJar(page: Page) {
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByText('Recurrentes', { exact: true }).click();
  for (const hucha of [/Hucha vacuna Quasi/, /Hucha vacuna Termi/]) {
    await page.getByRole('button', { name: hucha }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Superhucha (opcional)').fill('Gaticos');
    await form.getByRole('button', { name: 'Guardar' }).click();
    await expect(form).toBeHidden();
  }
}

test('Banco: en un previsto, en una superhucha y en el marcador', async ({ page }) => {
  await page.goto('/mes/203001');
  await page.getByRole('button', { name: 'Cargar mi configuración del Excel' }).click();
  await page.getByRole('button', { name: 'Abrir enero 2030' }).click();
  await expect(page.locator('.cat').first()).toBeVisible();
  await createJar(page);
  const pago = page.locator('.mov--focus');
  const banco = page.getByRole('link', { name: 'Banco' });

  // Previsto suelto.
  await banco.click();
  await page
    .locator('.bank-mov', { hasText: 'Renfe' })
    .getByRole('link', { name: 'Ver en el mes' })
    .click();
  await expect(pago).toContainText('Renfe');
  await expect(page.locator('.cat--open .cat__name')).toHaveText('Transporte público');

  // Superhucha: se abren la categoría y la superhucha, y se resalta su primera hucha.
  await banco.click();
  await page
    .locator('.bank-mov--hucha')
    .first()
    .getByRole('link', { name: 'Ver en el mes' })
    .click();
  await expect(page.locator('.mov-list--jar').locator(pago)).toBeInViewport({ ratio: 1 });

  // Pago cobrado: el marcador.
  await banco.click();
  await page
    .locator('.bank-mov', { hasText: 'Renfe' })
    .getByRole('button', { name: 'Cobrado' })
    .click();
  await page.getByRole('dialog').getByLabel('Fecha').fill('2030-01-05');
  await page.getByRole('dialog').getByRole('button', { name: 'Marcar como cobrado' }).click();
  await page.getByRole('button', { name: 'Elegir marcador' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Renfe/ }).click();
  await page
    .locator('.bank-mov', { hasText: '🚩' })
    .getByRole('link', { name: 'Ver en el mes' })
    .click();
  await expect(pago).toContainText('Renfe');
});
