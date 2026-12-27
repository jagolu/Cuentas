import { NavLink, useLocation } from 'react-router';

/** Barra de navegación inferior fija con las 5 pestañas. */
export function TabBar() {
  const { pathname } = useLocation();
  // Si ya estamos en un mes, la pestaña "Mes" se queda en él; si no, `/mes` elige cuál abrir.
  const inMonth = pathname.startsWith('/mes/');

  const tabs = [
    { to: inMonth ? pathname : '/mes', label: 'Mes', icon: '📅' },
    { to: '/banco', label: 'Banco', icon: '🏦' },
    { to: '/atrasos', label: 'Atrasos', icon: '⏳' },
    { to: '/historico', label: 'Histórico', icon: '📊' },
    { to: '/ajustes', label: 'Ajustes', icon: '⚙️' },
  ];

  return (
    <nav className="tab-bar" aria-label="Navegación principal">
      {tabs.map((tab) => (
        <NavLink
          key={tab.label}
          to={tab.to}
          className={({ isActive }) => (isActive ? 'tab tab--active' : 'tab')}
        >
          <span className="tab__icon" aria-hidden="true">
            {tab.icon}
          </span>
          <span className="tab__label">{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
