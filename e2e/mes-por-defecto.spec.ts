import { expect, test } from '@playwright/test';

// Mes por defecto de la pestaña Mes (ROADMAP fase 22, spec 03 § "Qué mes abre la pestaña Mes").

test('abre el mes abierto más tardío, salvo que se estuviera viendo otro', async ({ page }) => {
  const titulo = page.getByRole('heading', { level: 1 });
  const mes = page.getByRole('link', { name: 'Mes', exact: true });
  const banco = page.getByRole('link', { name: 'Banco' });

  await page.goto('/mes/203001');
  await page.getByRole('button', { name: 'Cargar mi configuración del Excel' }).click();
  await page.getByRole('button', { name: 'Abrir enero 2030' }).click();
  await expect(page.locator('.cat').first()).toBeVisible();
  await page.getByRole('link', { name: 'Mes siguiente' }).click();
  await page.getByRole('button', { name: 'Abrir febrero 2030' }).click();
  await expect(page.locator('.cat').first()).toBeVisible();

  // Se estaba viendo enero: al volver de Banco sigue enero.
  await page.getByRole('link', { name: 'Mes anterior' }).click();
  await expect(titulo).toHaveText('enero 2030');
  await banco.click();
  await expect(page).toHaveURL(/\/banco$/);
  await mes.click();
  await expect(titulo).toHaveText('enero 2030');

  // App recién abierta, por la raíz o por otra pestaña: febrero, el más tardío.
  await page.goto('/');
  await expect(titulo).toHaveText('febrero 2030');
  await page.goto('/banco');
  await mes.click();
  await expect(titulo).toHaveText('febrero 2030');
  await expect(mes).toHaveClass(/tab--active/);
});
