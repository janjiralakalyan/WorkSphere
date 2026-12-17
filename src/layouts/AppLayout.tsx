import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarRange,
  CheckSquare,
  ClipboardCheck,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PhoneCall,
  Plus,
  Search,
  Settings,
  Target,
  UserCheck,
  UserCircle,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/hooks/useWorkspaceData';
import { APP_NAME, MANAGEMENT_NAV, MEMBER_NAV, ROLE_LABELS } from '@/constants/app';
import { formatDayAndFullDateIST } from '@/utils/ist';
import { cn } from '@/utils/cn';
import { Avatar } from '@/components/ui/Avatar';
import { GlobalSearchModal } from '@/components/layout/GlobalSearchModal';

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  CalendarRange,
  UsersRound,
  UserCheck,
  CheckSquare,
  ClipboardCheck,
  UserPlus,
  Target,
  BarChart3,
  FileSpreadsheet,
  Bell,
  Settings,
  UserCircle,
  PhoneCall,
};

export function AppLayout() {
  const { profile, isManagement, signOut } = useAuth();
  const { data: notifications = [] } = useNotifications();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const navItems = isManagement ? MANAGEMENT_NAV : MEMBER_NAV;
  const { dayName, fullDate } = formatDayAndFullDateIST();

  // Global keyboard shortcuts (Ctrl+K, Alt+N, Alt+M, Alt+T, Alt+R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (!isManagement || !e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === 'n') {
        e.preventDefault();
        navigate('/programs?action=create');
      } else if (k === 'm') {
        e.preventDefault();
        navigate('/members?action=invite');
      } else if (k === 't') {
        e.preventDefault();
        navigate('/tasks?action=create');
      } else if (k === 'r') {
        e.preventDefault();
        navigate('/daily-reports');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isManagement, navigate]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#172033] text-slate-300">
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#315CF5] text-white shadow-md shadow-[#315CF5]/30">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-white">{APP_NAME}</span>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">
              {profile ? ROLE_LABELS[profile.role] : 'Workspace'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = iconMap[item.icon] || LayoutDashboard;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
              className={({ isActive }) =>
                cn(
                  'group flex items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all',
                  isActive
                    ? 'bg-[#315CF5] text-white shadow-sm shadow-[#315CF5]/25'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                )
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.path === '/notifications' && unreadCount > 0 && (
                <span className="rounded-full bg-[#EF4444] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
              {item.shortcut && (
                <span className="hidden xl:inline text-[10px] text-slate-400 group-hover:text-slate-200">
                  {item.shortcut}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
          <Avatar name={profile?.full_name || 'User'} avatarPath={profile?.avatar_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{profile?.full_name}</p>
            <p className="truncate text-[11px] text-slate-400">{profile?.employee_id || profile?.email}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            title="Sign Out"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FC] text-[#172033]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-68 max-w-[85vw] h-full">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-[#64748B] hover:border-slate-300 hover:bg-white transition-colors w-44 sm:w-72 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Search WorkSphere...</span>
              <kbd className="ml-auto hidden sm:inline rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:flex flex-col items-end text-right mr-1">
              <span className="text-xs font-semibold text-[#172033]">{dayName}</span>
              <span className="text-[11px] text-[#64748B]">{fullDate} (IST)</span>
            </div>

            {!isManagement ? (
              <button
                type="button"
                onClick={() => navigate('/daily-reports?action=submit')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#315CF5] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#254EDB] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">SUBMIT TODAY&apos;S WORK</span>
                <span className="sm:hidden">Report</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/programs?action=create')}
                title="Create Event (Alt+N)"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#315CF5] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#254EDB] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Event
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate(isManagement ? '/settings' : '/profile')}
              className="hidden sm:flex items-center gap-2 rounded-xl border border-slate-200 py-1 pl-1 pr-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Avatar name={profile?.full_name || 'User'} avatarPath={profile?.avatar_url} size="xs" />
              <span className="text-xs font-medium text-[#172033] max-w-[110px] truncate">
                {profile?.full_name.split(' ')[0]}
              </span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Quick Nav for Marketing Members */}
      {!isManagement && (
        <nav className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 backdrop-blur py-2 lg:hidden">
          {[
            { label: 'Home', path: '/', icon: LayoutDashboard },
            { label: 'Tasks', path: '/tasks', icon: CheckSquare },
            { label: 'Contacts', path: '/students-contacted', icon: PhoneCall },
            { label: 'Report', path: '/daily-reports', icon: ClipboardCheck },
            { label: 'Regs', path: '/registrations', icon: UserPlus },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium',
                    isActive ? 'text-[#315CF5]' : 'text-[#64748B]'
                  )
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
