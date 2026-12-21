import { MultiChartPage } from '../pages/multi/MultiChartPage';
import { CheatSheetPage } from '../pages/cheatsheet/CheatSheetPage';
import { IndicatorsPage } from '../pages/indicators/IndicatorsPage';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider } from 'antd';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { GATE_QUERY_KEY } from '../entities/session/api/gate';
import { ME_QUERY_KEY } from '../entities/session/api/session';
import { ApiError } from '../shared/api/httpClient';
import { ANTD_LOCALES, useLanguageStore } from '../shared/i18n';
import { ANTD_THEMES, useThemeStore } from '../shared/theme';
import { ThemeByRole } from './ThemeByRole';
import { Layout } from './Layout';
import { RequireAuth } from './RequireAuth';
import { DashboardPage } from '../pages/dashboard/DashboardPage';
import { LongTermPage } from '../pages/long-term/LongTermPage';
import { TradesPage } from '../pages/trades/TradesPage';
import { AnalyticsPage } from '../pages/analytics/AnalyticsPage';
import { SettingsPage } from '../pages/settings/SettingsPage';
import { TermsPage } from '../pages/terms/TermsPage';
import { LoginPage } from '../pages/login/LoginPage';
import { RegisterPage } from '../pages/register/RegisterPage';
import { NewsPage } from '../pages/news/NewsPage';
import { AuthorPage } from '../pages/author/AuthorPage';
import { StrategiesPage } from '../pages/strategies/StrategiesPage';
import { StrategyDetailPage } from '../pages/strategies/StrategyDetailPage';
import { AdminPage } from '../pages/admin/AdminPage';
import { MiniStrategies } from '../pages/mini-strategies/MiniStrategies';
import { MiniTrades } from '../pages/mini-trades/MiniTrades';
import { MiniAnalytics } from '../pages/mini-analytics/MiniAnalytics';
import { MiniSettings } from '../pages/mini-settings/MiniSettings';
import { MiniHome } from '../pages/mini-home/MiniHome';
import { isMiniApp } from '../shared/telegram/miniApp';
import { HomePage } from '../pages/home/HomePage';
import { MiniAppGate } from './MiniAppGate';

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // Session expired or revoked mid-visit: any 401 sends the user back to the login page.
    onError: (err) => {
      if (err instanceof ApiError && err.status === 401) queryClient.setQueryData(ME_QUERY_KEY, null);
      // The subscription ran out mid-visit: the gate asks again and takes over the screen.
      if (err instanceof ApiError && err.code === 'SUBSCRIPTION_REQUIRED') void queryClient.invalidateQueries({ queryKey: GATE_QUERY_KEY });
    },
  }),
});

export default function App() {
  const language = useLanguageStore((s) => s.language);
  const themeName = useThemeStore((s) => s.name);

  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={ANTD_THEMES[themeName]} locale={ANTD_LOCALES[language]}>
        <AntApp>
        <ThemeByRole />
        <MiniAppGate>
        <BrowserRouter>
          <Routes>
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/login" element={<RequireAuth guestOnly><LoginPage /></RequireAuth>} />
            <Route path="/register" element={<RequireAuth guestOnly><RegisterPage /></RequireAuth>} />
            <Route element={<RequireAuth><Layout /></RequireAuth>}>
              <Route index element={isMiniApp() ? <MiniHome /> : <HomePage />} />
              <Route path="/scalping" element={<DashboardPage />} />
              <Route path="/strategies" element={isMiniApp() ? <MiniStrategies /> : <StrategiesPage />} />
              <Route path="/authors/:id" element={<AuthorPage />} />
              <Route path="/strategies/:id" element={<StrategyDetailPage />} />
              <Route path="/long-term" element={<LongTermPage />} />
              <Route path="/multi" element={<MultiChartPage />} />
              <Route path="/indicators" element={<IndicatorsPage />} />
              <Route path="/cheatsheet" element={<RequireAuth cheatSheet><CheatSheetPage /></RequireAuth>} />
              <Route path="/trades" element={isMiniApp() ? <MiniTrades /> : <TradesPage />} />
              <Route path="/analytics" element={isMiniApp() ? <MiniAnalytics /> : <AnalyticsPage />} />
              <Route path="/settings" element={isMiniApp() ? <MiniSettings /> : <SettingsPage />} />
              <Route path="/ai" element={<Navigate to="/strategies/AI?tab=panel" replace />} />
              <Route path="/ai-long" element={<Navigate to="/strategies/AI_LONG?tab=panel" replace />} />
              <Route path="/admin/*" element={<RequireAuth superAdmin><AdminPage /></RequireAuth>} />
              <Route path="/news" element={<RequireAuth superAdmin><NewsPage /></RequireAuth>} />
            </Route>
          </Routes>
        </BrowserRouter>
        </MiniAppGate>
        </AntApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
