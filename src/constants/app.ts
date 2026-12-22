import type { UserRole } from '@/types/database';

export const APP_NAME = 'WorkSphere';
export const APP_TAGLINE = 'One Workspace. Every Team. Every Target.';
export const PARENT_BRAND = 'Student Forge';
export const FOOTER_ATTRIBUTION = 'WorkSphere — A Branch of Student Forge';
export const TIMEZONE = 'Asia/Kolkata';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  program_lead: 'Program Lead',
  member: 'Marketing Member',
};

export interface NavItem {
  label: string;
  path: string;
  icon: string;
  shortcut?: string;
}

export const MANAGEMENT_NAV: NavItem[] = [
  { label: 'Dashboard', path: '/', icon: 'LayoutDashboard' },
  { label: 'Programs / Events', path: '/programs', icon: 'CalendarRange', shortcut: 'Alt+N' },
  { label: 'Teams', path: '/teams', icon: 'UsersRound' },
  { label: 'Team Members', path: '/members', icon: 'UserCheck', shortcut: 'Alt+M' },
  { label: 'Tasks', path: '/tasks', icon: 'CheckSquare', shortcut: 'Alt+T' },
  { label: 'Daily Activities', path: '/daily-reports', icon: 'ClipboardCheck', shortcut: 'Alt+R' },
  { label: 'Student Data', path: '/student-data', icon: 'Database' },
  { label: 'Students Contacted', path: '/students-contacted', icon: 'PhoneCall' },
  { label: 'Registrations', path: '/registrations', icon: 'UserPlus' },
  { label: 'Targets', path: '/targets', icon: 'Target' },
  { label: 'Performance Analytics', path: '/analytics', icon: 'BarChart3' },
  { label: 'Reports', path: '/reports-center', icon: 'FileSpreadsheet' },
  { label: 'Notifications', path: '/notifications', icon: 'Bell' },
  { label: 'Settings', path: '/settings', icon: 'Settings' },
];

export const MEMBER_NAV: NavItem[] = [
  { label: 'My Dashboard', path: '/', icon: 'LayoutDashboard' },
  { label: 'My Programs', path: '/programs', icon: 'CalendarRange' },
  { label: 'My Tasks', path: '/tasks', icon: 'CheckSquare' },
  { label: 'Daily Work Report', path: '/daily-reports', icon: 'ClipboardCheck' },
  { label: 'Student Data', path: '/student-data', icon: 'Database' },
  { label: 'Students Contacted', path: '/students-contacted', icon: 'PhoneCall' },
  { label: 'My Registrations', path: '/registrations', icon: 'UserPlus' },
  { label: 'My Targets', path: '/targets', icon: 'Target' },
  { label: 'My Performance', path: '/analytics', icon: 'BarChart3' },
  { label: 'Notifications', path: '/notifications', icon: 'Bell' },
  { label: 'Profile', path: '/profile', icon: 'UserCircle' },
];

export const EVENT_CATEGORIES = [
  'Workshop',
  'Bootcamp',
  'Seminar',
  'Webinar',
  'Hackathon',
  'Campus Drive',
  'Summit',
  'Student Engagement',
] as const;

export const REGISTRATION_SOURCES = [
  'Direct Outreach',
  'Campus Ambassador',
  'WhatsApp Campaign',
  'Instagram / Social',
  'College Seminar',
  'Referral',
  'Website Form',
] as const;

export const DEPARTMENTS = [
  { name: 'Marketing', prefix: 'MD' },
  { name: 'Program Management', prefix: 'PM' },
  { name: 'Operations', prefix: 'OP' },
  { name: 'Sales', prefix: 'SD' },
  { name: 'Tech & Design', prefix: 'TD' },
  { name: 'Administration', prefix: 'AD' },
] as const;

export const STORAGE_BUCKETS = {
  PROFILE_PICTURES: 'profile-pictures',
  DAILY_WORK_PROOFS: 'daily-work-proofs',
  REPORT_ATTACHMENTS: 'report-attachments',
  EVENT_DOCUMENTS: 'event-documents',
} as const;
