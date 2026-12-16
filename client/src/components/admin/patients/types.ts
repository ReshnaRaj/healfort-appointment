export interface PatientRow {
  id: string; patientCode: string; fullName: string; phone: string; email?: string | null; dateOfBirth?: string | null; gender: string;
  address?: string | null; emergencyContactName?: string | null; emergencyContactPhone?: string | null; isActive: boolean; createdAt: string;
  totalAppointments?: number; lastVisit?: string | null;
  medicalAccess?: boolean; medicalHistory?: string | null; allergies?: string | null;
}
