import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { ymFromDate } from './domain/month';
import { AtrasosPage } from './features/atrasos/AtrasosPage';
import { ReplanProvider } from './features/atrasos/ReplanProvider';
import { FirstRunGate } from './features/auth/FirstRunGate';
import { LoginPage } from './features/auth/LoginPage';
import { RequireAuth } from './features/auth/RequireAuth';
import { BankPage } from './features/bank/BankPage';
import { HistoryPage } from './features/history/HistoryPage';
import { MonthPage } from './features/month/MonthPage';
import { PrintPage } from './features/print/PrintPage';
import { SettingsPage } from './features/settings/SettingsPage';

function CurrentMonthRedirect() {
  return <Navigate to={`/mes/${ymFromDate()}`} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<FirstRunGate />}>
            <Route
              element={
                <ReplanProvider>
                  <Layout />
                </ReplanProvider>
              }
            >
              <Route path="/mes/:ym" element={<MonthPage />} />
              <Route path="/banco" element={<BankPage />} />
              <Route path="/atrasos" element={<AtrasosPage />} />
              <Route path="/historico" element={<HistoryPage />} />
              <Route path="/ajustes" element={<SettingsPage />} />
            </Route>
            {/* Hoja PDF de un mes cerrado: sin la barra de pestañas. */}
            <Route path="/mes/:ym/pdf" element={<PrintPage />} />
            <Route path="*" element={<CurrentMonthRedirect />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
