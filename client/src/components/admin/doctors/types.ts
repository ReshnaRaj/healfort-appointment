export interface DoctorRow {
  id: string; slug: string; name: string; specialty: string; qualifications?: string | null; experienceYears: number;
  phone?: string | null; email?: string | null; imageUrl?: string | null; consultationFee: string; slotDurationMinutes: number;
  isAvailable: boolean; showOnWebsite: boolean; isActive: boolean; onLeaveNow?: boolean; overview?: string | null;
  departments: { id: string; name: string }[];
}
export interface ScheduleSession { id?: string; dayOfWeek: number; startTime: string; endTime: string; maxPerSlot: number }
export interface Leave { id: string; startsAt: string; endsAt: string; fullDay: boolean; reason?: string | null }
export interface Department { id: string; slug: string; name: string }
