import { Outlet } from 'react-router';
import { TabBar } from './TabBar';

/** Estructura común: cabecera con el nombre, contenido de la pestaña y barra inferior. */
export function Layout() {
  return (
    <div className="layout">
      <header className="app-header">Cuentas</header>
      <main className="app-main">
        <Outlet />
      </main>
      <TabBar />
    </div>
  );
}
