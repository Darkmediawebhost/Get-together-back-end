export type Role = 'superadmin' | 'admin' | 'scanner';
export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type BadgeLayout = 'native' | 'a4-1' | 'a4-4' | 'a4-6';
export type JobStatus = 'queued' | 'active' | 'completed' | 'failed';
export type JobMode = 'inline' | 'bullmq';

export interface AuthTokenPayload {
  sub: string;
  role: Role;
  email: string;
}

export interface FieldError {
  field: string;
  message: string;
}
