import { UserRole } from '../generated/prisma/enums';
import { Permission } from './permissions';

export interface AuthUser {
  userId: string;
  clinicId: string;
  role: UserRole;
  email: string;
  name: string;
  permissions: Permission[];
  doctorId?: string;
}
