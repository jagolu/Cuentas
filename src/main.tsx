import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { createRepo } from './data/createRepo';
import { RepoProvider } from './data/RepoContext';
import { AuthProvider } from './features/auth/AuthContext';
import { registerSW } from 'virtual:pwa-register';
import './index.css';

// Service worker de la PWA (en `npm run dev` no hace nada).
registerSW({ immediate: true });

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
