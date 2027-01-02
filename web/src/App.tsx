import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingPage } from "@/components/Loading";
import { Toaster } from "@/components/ui/sonner";
import { EditorProvider } from "@/components/editor/EditorProvider";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { AuthProvider } from "@/contexts/AuthContext";
import { ConfirmProvider } from "@/contexts/ConfirmContext";
import { ContactModeProvider } from "@/contexts/ContactModeContext";
import { useAuth } from "@/hooks/useAuth";
import ActivitiesPage from "@/pages/ActivitiesPage";
import ActivityPage from "@/pages/ActivityPage";
import { InvitationPage, ForgotPasswordPage, ResetPasswordPage } from "@/pages/auth/PasswordPages";
import LoginPage from "@/pages/auth/LoginPage";
import SetupPage from "@/pages/auth/SetupPage";
import ContactPage from "@/pages/ContactPage";
import ContactsPage from "@/pages/ContactsPage";
import DealPage from "@/pages/DealPage";
import DealsPage from "@/pages/DealsPage";
import MyDayPage from "@/pages/MyDayPage";
import NotFoundPage from "@/pages/NotFoundPage";
import OrganizationPage from "@/pages/OrganizationPage";
import OrganizationsPage from "@/pages/OrganizationsPage";

// Few people open these, so they load on demand.
const AdminPage = lazy(() => import("@/pages/admin/AdminPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));

function SignedIn() {
  const { user, setup, isLoading } = useAuth();
  if (isLoading) return <LoadingPage />;
  if (!user) return <Navigate to={setup?.needed ? "/setup" : "/login"} replace />;
  return (
    <EditorProvider>
      <DashboardLayout>
        <Suspense fallback={<LoadingPage />}>
          <Outlet />
        </Suspense>
      </DashboardLayout>
    </EditorProvider>
  );
}

function SignedOut() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingPage />;
  return user ? <Navigate to="/dashboard" replace /> : <Outlet />;
}

function Setup() {
  const { setup } = useAuth();
  return setup?.needed ? <SetupPage /> : <Navigate to="/login" replace />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<SignedOut />}>
        <Route path="/setup" element={<Setup />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
      <Route path="/invitation/:token" element={<InvitationRoute />} />
      <Route element={<SignedIn />}>
        <Route path="/dashboard" element={<MyDayPage />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/organizations/:id" element={<OrganizationPage />} />
        <Route path="/contacts" element={<ContactsPage />} />
        <Route path="/contacts/:id" element={<ContactPage />} />
        <Route path="/deals" element={<DealsPage />} />
        <Route path="/deals/:id" element={<DealPage />} />
        <Route path="/activities" element={<ActivitiesPage />} />
        <Route path="/activities/:id" element={<ActivityPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin/:tab?" element={<AdminPage />} />
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/** Joining signs the new person in, and then they belong on their home page. */
function InvitationRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingPage />;
  return user ? <Navigate to="/dashboard" replace /> : <InvitationPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <Toaster position="bottom-right" />
        <ConfirmProvider>
          <AuthProvider>
            <ContactModeProvider>
              <BrowserRouter>
                <AppRoutes />
              </BrowserRouter>
            </ContactModeProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
