/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Una sola persona usa la app: se actualiza sola al detectar versión nueva.
      registerType: 'autoUpdate',
      injectRegister: false, // se registra en main.tsx
      manifest: {
        name: 'Cuentas',
        short_name: 'Cuentas',
        description: 'Presupuesto mensual y gastos personales',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#1f6f5c',
        background_color: '#ffffff',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Precaché del "app shell": la interfaz carga sin conexión.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // Rutas de la SPA (/mes/202612…) sirven index.html también offline.
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        // Los datos (Supabase) no se cachean: siempre van a la red.
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
