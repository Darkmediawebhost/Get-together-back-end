import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { CookieOptions, Response } from 'express';
import { COOKIE_NAME } from '../config/constants';
import { env, tokenTtlMs } from '../config/env';
import { Admin } from '../models/Admin';
import type { Role } from '../types/domain';
import { AppError } from '../utils/AppError';

const BCRYPT_ROUNDS = 12;

let dummyHash: Promise<string> | null = null;

function timingDummy(): Promise<string> {
  dummyHash ??= bcrypt.hash('not-a-real-admin-password', BCRYPT_ROUNDS);
  return dummyHash;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function signAdminToken(admin: { id: string; role: Role; email: string }): string {
  const options: SignOptions = {
    expiresIn: env().JWT_EXPIRES_IN as SignOptions['expiresIn'],
    algorithm: 'HS256',
  };
  return jwt.sign({ sub: admin.id, role: admin.role, email: admin.email }, env().JWT_SECRET, options);
}

export function authCookieOptions(): CookieOptions {
  const production = env().NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    path: '/',
    maxAge: tokenTtlMs(),
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, authCookieOptions());
}

export function clearAuthCookie(res: Response): void {
  const { maxAge: _maxAge, ...options } = authCookieOptions();
  res.clearCookie(COOKIE_NAME, options);
}

export function toAdminDto(admin: {
  _id: { toString(): string };
  name: string;
  email: string;
  role: string;
  createdAt?: Date;
}) {
  return {
    id: admin._id.toString(),
    name: admin.name,
    email: admin.email,
    role: admin.role,
    createdAt: admin.createdAt ?? null,
  };
}

export async function login(identifier: string, password: string) {
  const value = identifier.trim().toLowerCase();
  const admin = await Admin.findOne({ $or: [{ username: value }, { email: value }] }).select('+passwordHash');
  const hash = admin?.passwordHash ?? (await timingDummy());
  const matches = await bcrypt.compare(password, hash);
  if (!admin || !matches) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid username or password.');
  }
  const token = signAdminToken({
    id: admin._id.toString(),
    role: admin.role as Role,
    email: admin.email,
  });
  return { token, admin: toAdminDto(admin) };
}

export async function getProfile(adminId: string) {
  const admin = await Admin.findById(adminId);
  if (!admin) throw new AppError(401, 'UNAUTHORIZED', 'Sign in required.');
  return toAdminDto(admin);
}
