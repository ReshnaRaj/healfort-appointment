export type ApptStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export interface ApptRow {
  id: string; code: string; startsAt: string; endsAt: string; status: ApptStatus; type: string; source: string; reason?: string | null; needsReview: boolean; createdAt: string;
  patient: { id: string; fullName: string; phone: string; patientCode: string };
  doctor: { id: string; name: string; specialty: string };
  department?: { id: string; name: string } | null; service?: { id: string; name: string } | null;
}
export interface ApptDetail extends ApptRow {
  internalNotes?: string | null; cancelReason?: string | null; confirmedAt?: string | null; checkedInAt?: string | null; completedAt?: string | null; cancelledAt?: string | null;
  createdBy?: { id: string; name: string } | null;
  payments: { id: string; amount: string; method: string; status: string; reference?: string | null; paidAt?: string | null }[];
}
export interface SlotsResponse { date: string; slotMinutes: number; closedReason?: string; slots: { startsAt: string; time: string; available: boolean; remaining: number; reason?: string }[] }
export const STATUSES: ApptStatus[] = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
