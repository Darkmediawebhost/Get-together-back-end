import { Admin } from '../models/Admin';
import type { Role } from '../types/domain';
import { AppError } from '../utils/AppError';
import { hashPassword, toAdminDto } from './auth.service';

async function assertSuperadminRemains(adminId: string, nextRole?: Role): Promise<void> {
  const current = await Admin.findById(adminId);
  if (!current || current.role !== 'superadmin') return;
  if (nextRole === undefined || nextRole === 'superadmin') return;
  const others = await Admin.countDocuments({ role: 'superadmin', _id: { $ne: current._id } });
  if (others === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The last superadmin cannot be changed.', [
      { field: 'role', message: 'Assign another superadmin first.' },
    ]);
  }
}

export async function listAdmins() {
  const admins = await Admin.find().sort({ createdAt: 1 });
  return admins.map((admin) => toAdminDto(admin));
}

export async function createAdmin(input: { name: string; email: string; password: string; role: Role }) {
  const existing = await Admin.exists({ email: input.email.toLowerCase() });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.', [
      { field: 'email', message: 'An account with this email already exists.' },
    ]);
  }
  const admin = await Admin.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash: await hashPassword(input.password),
    role: input.role,
  });
  return toAdminDto(admin);
}

export async function updateAdmin(
  id: string,
  actorId: string,
  input: { name?: string; email?: string; password?: string; role?: Role },
) {
  const admin = await Admin.findById(id);
  if (!admin) throw new AppError(404, 'NOT_FOUND', 'Account not found.');
  if (input.role && input.role !== admin.role) {
    if (admin.role === 'superadmin' && actorId === id && input.role !== 'superadmin') {
      throw new AppError(400, 'VALIDATION_ERROR', 'You cannot remove your own superadmin access.');
    }
    await assertSuperadminRemains(id, input.role);
    admin.role = input.role;
  }
  if (input.name) admin.name = input.name;
  if (input.email && input.email !== admin.email) {
    const clash = await Admin.exists({ email: input.email.toLowerCase(), _id: { $ne: admin._id } });
    if (clash) {
      throw new AppError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.', [
        { field: 'email', message: 'An account with this email already exists.' },
      ]);
    }
    admin.email = input.email.toLowerCase();
  }
  if (input.password) admin.passwordHash = await hashPassword(input.password);
  await admin.save();
  return toAdminDto(admin);
}

export async function deleteAdmin(id: string, actorId: string): Promise<void> {
  if (id === actorId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'You cannot delete your own account.');
  }
  const admin = await Admin.findById(id);
  if (!admin) throw new AppError(404, 'NOT_FOUND', 'Account not found.');
  if (admin.role === 'superadmin') {
    const others = await Admin.countDocuments({ role: 'superadmin', _id: { $ne: admin._id } });
    if (others === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'The last superadmin cannot be removed.');
    }
  }
  await admin.deleteOne();
}
