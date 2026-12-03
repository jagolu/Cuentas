import { defineConfig, devices } from '@playwright/test';

const PORT = 5190;

// Tests e2e en modo demo (datos en el navegador). Ver e2e/.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // Móvil (375 px) con el Edge instalado en el sistema: no hace falta descargar navegadores.
      // Para usar el Chromium de Playwright: quita `channel` y ejecuta `npx playwright install chromium`.
      name: 'movil',
      use: {
        ...devices['Desktop Edge'],
        channel: 'msedge',
        viewport: { width: 375, height: 812 },
        isMobile: false,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Una URL no válida fuerza el modo demo aunque exista .env.local con Supabase.
    env: { VITE_SUPABASE_URL: 'demo', VITE_SUPABASE_ANON_KEY: 'demo' },
  },
});
