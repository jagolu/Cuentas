import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { ymFromDate } from './domain/month';
import { BankPage } from './features/bank/BankPage';
import { HistoryPage } from './features/history/HistoryPage';
import { MonthPage } from './features/month/MonthPage';
import { SettingsPage } from './features/settings/SettingsPage';

function CurrentMonthRedirect() {
  return <Navigate to={`/mes/${ymFromDate()}`} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/mes/:ym" element={<MonthPage />} />
          <Route path="/banco" element={<BankPage />} />
          <Route path="/historico" element={<HistoryPage />} />
          <Route path="/ajustes" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<CurrentMonthRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}
