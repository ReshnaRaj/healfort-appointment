import { BarChart3, Hospital, Video, Building2, ClipboardList, FileText, Settings, LayoutDashboard, UserCog, ScrollText, Stethoscope, Users, CalendarCheck, CalendarDays, type LucideIcon } from 'lucide-react';

export interface NavItem { href: string; label: string; icon: LucideIcon; permission?: string; }

/** Only routes that exist are listed; each phase appends its pages. Permissions mirror the backend guards. */
export const NAV_ITEMS: NavItem[] = [
  { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard:read' },
  { href: '/admin/appointments', label: 'Appointments', icon: CalendarCheck, permission: 'appointments:read' },
  { href: '/admin/calendar', label: 'Calendar', icon: CalendarDays, permission: 'appointments:read' },
  { href: '/admin/doctors', label: 'Doctors', icon: Stethoscope, permission: 'doctors:read' },
  { href: '/admin/departments', label: 'Departments', icon: Building2, permission: 'departments:read' },
  { href: '/admin/services', label: 'Services', icon: ClipboardList, permission: 'services:read' },
  { href: '/admin/patients', label: 'Patients', icon: Users, permission: 'patients:read' },
  { href: '/admin/cctv', label: 'CCTV', icon: Video, permission: 'cctv:view' },
  { href: '/admin/cms', label: 'Website Content', icon: FileText, permission: 'cms:read' },
  { href: '/admin/settings', label: 'Settings', icon: Settings, permission: 'settings:read' },
  { href: '/admin/reports', label: 'Reports', icon: BarChart3, permission: 'reports:read' },
  { href: '/admin/activity-logs', label: 'Activity Logs', icon: ScrollText, permission: 'activity_logs:read' },
  { href: '/admin/users', label: 'Users', icon: UserCog, permission: 'users:read' },
  { href: '/admin/clinics', label: 'Clinics', icon: Hospital, permission: 'clinics:manage' },
];
