import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './core/router/AppShell';
import { AppStateProvider } from './core/state/AppStateContext';
import { ThemeProvider } from './core/theme/ThemeContext';
import { AuthPage } from './features/auth/AuthPage';
import { BookingAssistancePage } from './features/booking/BookingAssistancePage';
import { NotificationsPage } from './features/commutes/NotificationsPage';
import { SavedCommutesPage } from './features/commutes/SavedCommutesPage';
import { ExploreMapPage } from './features/explore/ExploreMapPage';
import { TransportHubPage } from './features/explore/TransportHubPage';
import { HomePage } from './features/home/HomePage';
import { WhyUnimovePage } from './features/home/WhyUnimovePage';
import { MonthlyInsightsPage } from './features/insights/MonthlyInsightsPage';
import { ActiveJourneyPage } from './features/journey/ActiveJourneyPage';
import { JourneyDetailsPage } from './features/journey/JourneyDetailsPage';
import { TransferRecoveryPage } from './features/journey/TransferRecoveryPage';
import { OnboardingPage } from './features/onboarding/OnboardingPage';
import { DestinationSearchPage } from './features/planner/DestinationSearchPage';
import { JourneyPreferencesPage } from './features/planner/JourneyPreferencesPage';
import { RouteComparisonPage } from './features/planner/RouteComparisonPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { SettingsPage } from './features/profile/SettingsPage';
import { PassengerReportPage } from './features/reports/PassengerReportPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/why-unimove" element={<WhyUnimovePage />} />
        <Route path="/search" element={<DestinationSearchPage />} />
        <Route path="/explore" element={<ExploreMapPage />} />
        <Route path="/preferences" element={<JourneyPreferencesPage />} />
        <Route path="/routes" element={<RouteComparisonPage />} />
        <Route path="/journey/:journeyId" element={<JourneyDetailsPage />} />
        <Route path="/active" element={<ActiveJourneyPage />} />
        <Route path="/recovery" element={<TransferRecoveryPage />} />
        <Route path="/hub/:stopId" element={<TransportHubPage />} />
        <Route path="/booking" element={<BookingAssistancePage />} />
        <Route path="/commutes" element={<SavedCommutesPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/insights" element={<MonthlyInsightsPage />} />
        <Route path="/report" element={<PassengerReportPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AppStateProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AppStateProvider>
    </ThemeProvider>
  );
}

export default App;
