import { Navigate, Route, Routes } from "react-router-dom";

import AppShell from "./components/AppShell.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { OnboardingGate, RequireContent } from "./components/RequireContent.jsx";
import { DataProvider } from "./data/DataContext.jsx";
import CreatePage from "./pages/CreatePage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import OnboardingPage from "./pages/OnboardingPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";
import ResumeDetailPage from "./pages/ResumeDetailPage.jsx";
import ResumesPage from "./pages/ResumesPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import SignupPage from "./pages/SignupPage.jsx";

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      <Route
        element={
          <ProtectedRoute>
            <DataProvider>
              <AppShell />
            </DataProvider>
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/create" replace />} />
        <Route
          path="/onboarding"
          element={
            <OnboardingGate>
              <OnboardingPage />
            </OnboardingGate>
          }
        />
        <Route
          path="/create"
          element={
            <RequireContent>
              <CreatePage />
            </RequireContent>
          }
        />
        <Route
          path="/resumes"
          element={
            <RequireContent>
              <ResumesPage />
            </RequireContent>
          }
        />
        <Route
          path="/resumes/:id"
          element={
            <RequireContent>
              <ResumeDetailPage />
            </RequireContent>
          }
        />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
