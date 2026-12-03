import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { createRepo } from './data/createRepo';
import { RepoProvider } from './data/RepoContext';
import { AuthProvider } from './features/auth/AuthContext';
import { registerSW } from 'virtual:pwa-register';
import './index.css';

// Service worker de la PWA (en `npm run dev` no hace nada).
// Con `autoUpdate`, cuando hay versión nueva la página se recarga sola. Pero el
// navegador solo la busca al navegar, y la PWA del móvil puede pasar días abierta
// en segundo plano: por eso se comprueba al volver a primer plano y cada hora.
const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const checkForUpdate = () => {
      if (navigator.onLine) void registration.update().catch(() => {});
    };
    setInterval(checkForUpdate, UPDATE_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root');

// Supabase si hay VITE_SUPABASE_* en .env.local; si no, modo demo.
const repoContext = createRepo(import.meta.env);

createRoot(root).render(
  <StrictMode>
    <RepoProvider value={repoContext}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </RepoProvider>
  </StrictMode>,
);
