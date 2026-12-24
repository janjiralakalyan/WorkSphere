import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BellRing,
  CalendarRange,
  CheckSquare,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  LayoutGrid,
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
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications, useNotificationsRealtime } from '@/hooks/useWorkspaceData';
import { useAutoWorkReminders } from '@/hooks/useWorkReminders';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  type BrowserNotifPermission,
} from '@/utils/browserNotifications';
import {
  APP_NAME,
  FOOTER_ATTRIBUTION,
  MANAGEMENT_NAV,
  MEMBER_NAV,
  PARENT_BRAND,
  ROLE_LABELS,
} from '@/constants/app';
import { formatDayAndFullDateIST } from '@/utils/ist';
import { cn } from '@/utils/cn';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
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
  Database,
};

export function AppLayout() {
  const { profile, isManagement, signOut } = useAuth();
  useNotificationsRealtime();
  useAutoWorkReminders();
  const { data: notifications = [] } = useNotifications();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState<BrowserNotifPermission>(() =>
    getBrowserNotificationPermission()
  );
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
    setMoreOpen(false);
  }, [location.pathname]);

  const bottomNavItems = isManagement
    ? [
        { label: 'Home', path: '/', icon: LayoutDashboard, featured: false },
        { label: 'Programs', path: '/programs', icon: CalendarRange, featured: false },
        { label: 'Tasks', path: '/tasks', icon: CheckSquare, featured: false },
        { label: 'Reports', path: '/daily-reports', icon: ClipboardCheck, featured: false },
      ]
    : [
        { label: 'Home', path: '/', icon: LayoutDashboard, featured: false },
        { label: 'Contacts', path: '/students-contacted', icon: PhoneCall, featured: false },
        { label: 'Report', path: '/daily-reports', icon: ClipboardCheck, featured: true },
        { label: 'Regs', path: '/registrations', icon: UserPlus, featured: false },
      ];

  const mobileSheetNavItems = isManagement
    ? [...navItems, { label: 'My Profile', path: '/profile', icon: 'UserCircle' }]
    : navItems;

  const SidebarContent = (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#010B1C] via-[#011E39] to-[#010B1C] text-slate-300">
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#FCA622]/35 bg-[#010B1C] shadow-md shadow-[#FCA622]/15">
            <img
              src="/student-forge-logo.png"
              alt={PARENT_BRAND}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <span className="text-base font-bold tracking-tight text-[#FEFEFE]">{APP_NAME}</span>
            <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#FBCC74]">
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
                    ? 'bg-gradient-to-r from-[#FCA622] to-[#E9982F] text-[#010B1C] font-semibold shadow-sm shadow-[#FCA622]/25'
                    : 'text-slate-300 hover:bg-white/8 hover:text-[#FEFEFE]'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-[#010B1C]' : 'text-[#FBCC74]/85')} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.path === '/notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-[#EF4444] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {unreadCount}
                    </span>
                  )}
                  {item.shortcut && (
                    <span
                      className={cn(
                        'hidden xl:inline text-[10px]',
                        isActive ? 'text-[#010B1C]/75' : 'text-slate-400 group-hover:text-slate-200'
                      )}
                    >
                      {item.shortcut}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-2.5">
        <div className="flex items-center gap-3 rounded-xl bg-[#182A3A]/70 border border-white/5 px-3 py-2.5">
          <Avatar name={profile?.full_name || 'User'} avatarPath={profile?.avatar_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[#FEFEFE]">{profile?.full_name}</p>
            <p className="truncate text-[11px] text-[#FBCC74]/80">{profile?.employee_id || profile?.email}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            title="Sign Out"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-[#FCA622] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <p className="text-center text-[10px] font-medium tracking-wide text-slate-400">
          {FOOTER_ATTRIBUTION}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex bg-[#F4F5F7] text-[#010B1C]">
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
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-200/80 bg-[#FEFEFE]/95 backdrop-blur px-3 sm:px-6 py-2.5 sm:py-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden shrink-0 rounded-xl border border-slate-200 p-2 text-[#011E39] hover:bg-slate-50 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F4F5F7] px-2.5 sm:px-3 py-1.5 text-xs text-[#64748B] hover:border-[#E9982F]/50 hover:bg-white transition-colors min-w-0 flex-1 sm:flex-initial sm:w-72 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-[#011E39]" />
              <span className="truncate">Search WorkSphere...</span>
              <kbd className="ml-auto hidden sm:inline rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="hidden md:flex flex-col items-end text-right mr-1">
              <span className="text-xs font-semibold text-[#010B1C]">{dayName}</span>
              <span className="text-[11px] text-[#64748B]">{fullDate} (IST)</span>
            </div>

            {!isManagement ? (
              <button
                type="button"
                onClick={() => navigate('/daily-reports?action=submit')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FCA622] to-[#E9982F] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#010B1C] shadow-sm shadow-[#FCA622]/25 hover:brightness-105 transition-all cursor-pointer"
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
                className="inline-flex items-center gap-1 sm:gap-1.5 rounded-xl bg-gradient-to-r from-[#FCA622] to-[#E9982F] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#010B1C] shadow-sm shadow-[#FCA622]/25 hover:brightness-105 transition-all cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Create Event</span>
                <span className="sm:hidden">Event</span>
              </button>
            )}

            {notifPerm === 'default' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await requestBrowserNotificationPermission();
                  setNotifPerm(res);
                  if (res === 'granted') {
                    toast.success('Free live browser notifications enabled!');
                  } else if (res === 'denied') {
                    toast.error('Browser notifications blocked — enable them in browser site settings.');
                  }
                }}
                title="Enable Free Browser & Mobile Work Alerts"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#FCA622]/45 bg-[#FCA622]/12 px-2.5 py-1.5 text-xs font-semibold text-[#011E39] hover:bg-[#FCA622]/22 transition-colors cursor-pointer"
              >
                <BellRing className="h-3.5 w-3.5 text-[#E9982F]" />
                <span>Enable Alerts</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="relative rounded-xl border border-slate-200 p-2 text-[#011E39] hover:bg-slate-50 transition-colors cursor-pointer"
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
              className="flex items-center gap-2 rounded-xl border border-slate-200 p-1 sm:py-1 sm:pl-1 sm:pr-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
              aria-label="Account"
            >
              <Avatar name={profile?.full_name || 'User'} avatarPath={profile?.avatar_url} size="xs" />
              <span className="hidden sm:inline text-xs font-medium text-[#010B1C] max-w-[110px] truncate">
                {profile?.full_name.split(' ')[0]}
              </span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 flex flex-col p-3.5 sm:p-6 lg:p-7 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 max-w-[1440px] w-full mx-auto min-w-0">
          <div className="flex-1">
            <ErrorBoundary key={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>

          {/* Brand Footer */}
          <footer className="mt-8 border-t border-slate-200/80 pt-4 pb-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
            <div className="flex items-center gap-2">
              <img
                src="/student-forge-logo.png"
                alt={PARENT_BRAND}
                className="h-5 w-5 rounded-md object-cover border border-[#011E39]/20"
              />
              <span className="font-semibold text-[#011E39]">{APP_NAME}</span>
              <span className="text-slate-300">•</span>
              <span className="font-medium text-[#925400]">A Branch of {PARENT_BRAND}</span>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Timezone: Asia/Kolkata (IST) • Real-time Synced
            </span>
          </footer>
        </main>
      </div>

      {/* Universal Mobile Bottom Navigation Bar (All Roles) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/90 bg-[#FEFEFE]/95 backdrop-blur-md shadow-[0_-4px_24px_rgba(1,11,28,0.08)] pb-safe lg:hidden"
      >
        <div className="grid grid-cols-5 items-center px-1.5 pt-1.5 pb-1.5">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition-all min-h-[48px]',
                    isActive ? 'text-[#011E39]' : 'text-[#64748B] active:scale-95'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                        item.featured
                          ? isActive
                            ? 'bg-gradient-to-br from-[#FCA622] to-[#E9982F] text-[#010B1C] shadow-sm shadow-[#FCA622]/35'
                            : 'bg-[#FCA622]/18 text-[#925400]'
                          : isActive
                          ? 'bg-[#FCA622]/22 text-[#011E39]'
                          : 'text-current'
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="truncate max-w-full px-0.5">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition-all min-h-[48px] cursor-pointer',
              moreOpen ? 'text-[#011E39]' : 'text-[#64748B] active:scale-95'
            )}
          >
            <span
              className={cn(
                'relative flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                moreOpen ? 'bg-[#FCA622]/22 text-[#011E39]' : ''
              )}
            >
              <LayoutGrid className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-[#EF4444] ring-2 ring-white" />
              )}
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" App Menu Bottom Sheet */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-[#010B1C]/60 backdrop-blur-[2px]"
            onClick={() => setMoreOpen(false)}
          />
          <div className="relative z-10 rounded-t-3xl bg-[#FEFEFE] border-t border-slate-200 shadow-2xl max-h-[84dvh] flex flex-col overflow-hidden pb-safe">
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="h-1 w-10 rounded-full bg-slate-300" />
            </div>

            {/* Profile Header inside Sheet */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  navigate('/profile');
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <Avatar name={profile?.full_name || 'User'} avatarPath={profile?.avatar_url} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#010B1C]">{profile?.full_name}</p>
                  <p className="truncate text-[11px] text-[#64748B]">
                    {profile ? ROLE_LABELS[profile.role] : 'Workspace'}
                    {profile?.employee_id ? ` • ${profile.employee_id}` : ''}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-[#EF4444] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close navigation menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* All Role Routes Grid */}
            <div className="overflow-y-auto p-4">
              <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                All {profile ? ROLE_LABELS[profile.role] : ''} Sections
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {mobileSheetNavItems.map((item) => {
                  const Icon = iconMap[item.icon] || LayoutDashboard;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      onClick={() => setMoreOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center transition-all min-h-[76px]',
                          isActive
                            ? 'border-[#E9982F] bg-[#FCA622]/15 text-[#011E39] font-semibold'
                            : 'border-slate-200/80 bg-[#F4F5F7]/70 text-[#010B1C] active:scale-[0.98]'
                        )
                      }
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="text-[11px] font-medium leading-tight line-clamp-2">
                        {item.label}
                      </span>
                      {item.path === '/notifications' && unreadCount > 0 && (
                        <span className="absolute right-2 top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold text-white">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
              <p className="mt-4 text-center text-[10px] font-medium text-[#64748B]">
                {FOOTER_ATTRIBUTION}
              </p>
            </div>
          </div>
        </div>
      )}

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
