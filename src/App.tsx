import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { AppLayout } from '@/layouts/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ProgramsPage } from '@/pages/ProgramsPage';
import { ProgramDetailPage } from '@/pages/ProgramDetailPage';
import { TeamsPage } from '@/pages/TeamsPage';
import { TeamDetailPage } from '@/pages/TeamDetailPage';
import { MembersPage } from '@/pages/MembersPage';
import { TasksPage } from '@/pages/TasksPage';
import { DailyReportsPage } from '@/pages/DailyReportsPage';
import { StudentsContactedPage } from '@/pages/StudentsContactedPage';
import { StudentDataPage } from '@/pages/StudentDataPage';
import { RegistrationsPage } from '@/pages/RegistrationsPage';
import { TargetsPage } from '@/pages/TargetsPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { ReportsCenterPage } from '@/pages/ReportsCenterPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ProfilePage } from '@/pages/ProfilePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <ErrorBoundary>
            <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<DashboardPage />} />
              <Route path="/programs" element={<ProgramsPage />} />
              <Route path="/programs/:id" element={<ProgramDetailPage />} />

              <Route
                path="/teams"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'program_lead']}>
                    <TeamsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teams/:id"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'program_lead']}>
                    <TeamDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/members"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'program_lead']}>
                    <MembersPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/daily-reports" element={<DailyReportsPage />} />
              <Route path="/students-contacted" element={<StudentsContactedPage />} />
              <Route path="/student-data" element={<StudentDataPage />} />
              <Route path="/registrations" element={<RegistrationsPage />} />
              <Route path="/targets" element={<TargetsPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />

              <Route
                path="/reports-center"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'program_lead']}>
                    <ReportsCenterPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'program_lead']}>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ErrorBoundary>
        </BrowserRouter>
        <Toaster position="top-center" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
