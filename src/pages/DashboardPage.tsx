import { useAuth } from '@/contexts/AuthContext';
import { ManagementDashboardPage } from '@/pages/ManagementDashboardPage';
import { MemberDashboardPage } from '@/pages/MemberDashboardPage';

export function DashboardPage() {
  const { isManagement } = useAuth();
  return isManagement ? <ManagementDashboardPage /> : <MemberDashboardPage />;
}
