export type Preset = 'today' | 'yesterday' | 'last7' | 'last30' | 'custom';
export type Group = 'day' | 'week' | 'month';

export interface Summary {
  range: { from: string; to: string };
  appointments: { today: number; total: number; pending: number; confirmed: number; completed: number; cancelled: number; checkedIn: number; inConsultation: number; noShow: number };
  patients: { total: number; newInRange: number; newThisMonth: number };
  doctors: number; departments: number;
  revenue: { today: number; week: number; month: number; range: number; currency: string } | null;
}
export interface Stats {
  range: { from: string; to: string }; group: Group;
  series: { label: string; total: number; completed: number; cancelled: number }[];
  statusDistribution: { status: string; count: number }[];
  completedVsCancelled: { completed: number; cancelled: number };
  registrations: { label: string; count: number }[];
}
export interface RevenueData { range: { from: string; to: string }; currency: string; total: number; series: { label: string; amount: number; payments: number }[] }
export interface DashAppt {
  id: string; code: string; startsAt: string; endsAt: string; status: import('../appointments/types').ApptStatus; type: string; needsReview: boolean;
  patient: { id: string; fullName: string; patientCode: string }; doctor: { id: string; name: string };
  department?: { id: string; name: string } | null; service?: { id: string; name: string } | null;
}
export interface DashAppointments { today: DashAppt[]; upcoming: DashAppt[] }
export interface Availability { date: string; items: { id: string; name: string; specialty: string; imageUrl?: string | null; status: 'AVAILABLE' | 'ON_LEAVE' | 'UNAVAILABLE'; reason: string; todayAppointments: number }[] }
export interface Activity { id: string; action: string; module: string; summary?: string | null; userName?: string | null; createdAt: string }
