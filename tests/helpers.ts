import bcrypt from 'bcrypt';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import sharp from 'sharp';
import request from 'supertest';
import type { Express } from 'express';
import { Admin } from '../src/models/Admin';
import { BadgeJob } from '../src/models/BadgeJob';
import { Counter } from '../src/models/Counter';
import { Participant } from '../src/models/Participant';
import { Settings } from '../src/models/Settings';
import { ensureSettings } from '../src/services/settings.service';
import { ensureStorageDirs } from '../src/services/storage.service';

let memory: MongoMemoryServer | null = null;
let mobileSeq = 8100000000;

export async function startDb(): Promise<void> {
  memory = await MongoMemoryServer.create();
  await mongoose.connect(memory.getUri());
  await Promise.all([
    Participant.init(),
    Admin.init(),
    Settings.init(),
    BadgeJob.init(),
    Counter.init(),
  ]);
  await ensureStorageDirs();
}

export async function stopDb(): Promise<void> {
  await mongoose.disconnect();
  if (memory) await memory.stop();
  memory = null;
}

export async function resetDb(): Promise<void> {
  await Promise.all([
    Participant.deleteMany({}),
    BadgeJob.deleteMany({}),
    Counter.deleteMany({}),
    Settings.deleteMany({}),
  ]);
  await ensureSettings();
}

export async function createSuperAdmin() {
  const password = 'SuperAdmin#2026';
  const admin = await Admin.create({
    name: 'Super Admin',
    email: 'admin@test.local',
    passwordHash: await bcrypt.hash(password, 12),
    role: 'superadmin',
  });
  return { admin, password, email: 'admin@test.local' };
}

export function cookieHeader(setCookie: string | string[] | undefined): string {
  if (!setCookie) throw new Error('Login did not set a cookie');
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((item) => item.split(';')[0]).join('; ');
}

export async function login(app: Express, email: string, password: string): Promise<string> {
  const res = await request(app).post('/api/admin/login').send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return cookieHeader(res.headers['set-cookie']);
}

let jpeg: Buffer | null = null;

export async function sampleJpeg(): Promise<Buffer> {
  if (!jpeg) {
    jpeg = await sharp({
      create: { width: 90, height: 120, channels: 3, background: { r: 7, g: 92, b: 70 } },
    })
      .jpeg()
      .toBuffer();
  }
  return jpeg;
}

export function nextMobile(): string {
  mobileSeq += 1;
  return String(mobileSeq);
}

export async function registerParticipant(
  app: Express,
  overrides: Partial<{ fullName: string; mobileNumber: string; email: string; company: string; location: string }> = {},
) {
  const mobile = overrides.mobileNumber ?? nextMobile();
  const email = overrides.email ?? `${mobile}@example.com`;
  const photo = await sampleJpeg();
  return request(app)
    .post('/api/register')
    .field('fullName', overrides.fullName ?? 'Amina Sheikh')
    .field('mobileNumber', mobile)
    .field('email', email)
    .field('company', overrides.company ?? 'Seaside Traders')
    .field('location', overrides.location ?? 'Padubidri')
    .attach('photo', photo, { filename: 'face.jpg', contentType: 'image/jpeg' });
}

export function parseBinary(res: NodeJS.ReadableStream, callback: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer | string) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}
