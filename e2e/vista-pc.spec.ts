import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

// Mes en pantallas anchas (ROADMAP fase 16, spec 03 § Mes en pantallas anchas):
// cabecera tipo Excel, tarjetas con todos los pagos y «+» de cada tarjeta.
test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false });

/** "1.234,56 €" / "1.234,56" → número. */
async function readEur(locator: Locator): Promise<number> {
  const text = await locator.innerText();
  return Number(
    text
      .replace(/[−–]/g, '-')
      .replace(/[^\d,-]/g, '')
      .replace(',', '.'),
  );
}

test('vista PC: añadir un pago desde la tarjeta y abrir su detalle', async ({ page }) => {
  await page.goto('/mes/203001');
  await page.getByRole('button', { name: 'Cargar mi configuración del Excel' }).click();
  await page.getByRole('button', { name: 'Abrir enero 2030' }).click();

  // Cabecera tipo Excel y filas de Fijos y Opcionales; sin «Desplegar todo».
  const head = page.getByRole('region', { name: 'Resumen del mes' });
  const resto = head.locator('.xl-resumen__resto strong');
  await expect(resto).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Fijos/, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Opcionales/, level: 2 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desplegar todo' })).toHaveCount(0);

  const comida = page.getByRole('article', { name: 'Comida' });
  const total = comida.locator('.sheet-card__total dd');
  const resto0 = await readEur(resto);
  const total0 = await readEur(total);

  // «+» de la tarjeta: el formulario nace con la categoría Comida.
  await comida.getByRole('button', { name: 'Añadir un pago en Comida' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo movimiento' });
  await expect(form.getByLabel('Categoría')).toHaveValue(
    await form
      .getByLabel('Categoría')
      .locator('option', { hasText: /^Comida$/ })
      .getAttribute('value')
      .then((v) => v ?? ''),
  );
  await form.getByLabel('Importe').fill('25,50');
  await form.getByLabel('Concepto').fill('Compra PC');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  // El pago sale en la tarjeta, con el importe en su celda, sin desplegar nada.
  const mov = comida.getByRole('button', { name: /Compra PC/ });
  await expect(mov).toBeVisible();
  await expect(mov.locator('.mov__cell--cobrado')).toHaveText('25,50');
  await expect.poll(() => readEur(total)).toBeCloseTo(total0 + 25.5, 2);
  await expect.poll(() => readEur(resto)).toBeCloseTo(resto0 - 25.5, 2);

  // Al tocar el nombre se abre el detalle de la categoría en un modal.
  await comida.getByRole('button', { name: 'Comida', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Comida' });
  await expect(detail.getByLabel('Presupuesto previsto')).toBeVisible();
  await expect(detail.getByRole('button', { name: '+ Añadir aquí' })).toBeVisible();
});
