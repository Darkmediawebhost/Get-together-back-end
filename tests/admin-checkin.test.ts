import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { Participant } from '../src/models/Participant';
import { Admin } from '../src/models/Admin';
import {
  cookieHeader,
  createSuperAdmin,
  login,
  parseBinary,
  registerParticipant,
  resetDb,
  startDb,
  stopDb,
} from './helpers';

const app = createApp();
let cookie = '';

beforeAll(async () => {
  await startDb();
  const admin = await createSuperAdmin();
  cookie = await login(app, admin.email, admin.password);
});

afterAll(async () => {
  await stopDb();
});

beforeEach(async () => {
  await resetDb();
});

async function tokenFor(registrationId: string) {
  const doc = await Participant.findOne({ registrationId }).select('+qrToken');
  if (!doc?.qrToken) throw new Error('missing token');
  return { id: doc._id.toString(), qrToken: doc.qrToken };
}

describe('admin participants', () => {
  it('requires a sign-in and rejects a bad password', async () => {
    const denied = await request(app).get('/api/admin/participants');
    expect(denied.status).toBe(401);
    const bad = await request(app).post('/api/admin/login').send({
      email: 'admin@test.local',
      password: 'wrong-password',
    });
    expect(bad.status).toBe(401);
    const me = await request(app).get('/api/admin/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.data.role).toBe('superadmin');
    expect(me.body.data.passwordHash).toBeUndefined();
  });

  it('lists, filters, edits, approves, rejects, and deletes', async () => {
    const created = await registerParticipant(app, { fullName: 'Yusuf Merchant', company: 'Harbour Traders' });
    const registrationId = created.body.data.registrationId;

    const list = await request(app)
      .get('/api/admin/participants')
      .query({ q: 'Yusuf', status: 'pending' })
      .set('Cookie', cookie);
    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items[0].email).toContain('@');
    const id = list.body.data.items[0].id as string;

    const approved = await request(app).post(`/api/admin/participants/${id}/approve`).set('Cookie', cookie);
    expect(approved.body.data.registrationStatus).toBe('approved');

    const edited = await request(app)
      .patch(`/api/admin/participants/${id}`)
      .set('Cookie', cookie)
      .send({ company: 'Updated Traders', location: 'Mangaluru' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.company).toBe('Updated Traders');

    const rejected = await request(app).post(`/api/admin/participants/${id}/reject`).set('Cookie', cookie);
    expect(rejected.body.data.registrationStatus).toBe('rejected');

    const removed = await request(app).delete(`/api/admin/participants/${id}`).set('Cookie', cookie);
    expect(removed.status).toBe(200);
    expect(await Participant.countDocuments({ registrationId })).toBe(0);
  });

  it('streams a CSV export without the QR token', async () => {
    const created = await registerParticipant(app, { fullName: 'Export Guest' });
    const saved = await Participant.findOne({ registrationId: created.body.data.registrationId }).select('+qrToken');
    const res = await request(app).get('/api/admin/participants/export?format=csv').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('registrationId');
    expect(res.text).toContain(created.body.data.registrationId);
    expect(res.text).not.toContain(saved?.qrToken);
  });

  it('streams an xlsx export', async () => {
    await registerParticipant(app, { fullName: 'Sheet Guest' });
    const res = await request(app)
      .get('/api/admin/participants/export?format=xlsx')
      .set('Cookie', cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(Buffer.from(res.body).subarray(0, 2).toString()).toBe('PK');
  });

  it('limits a scanner to check-in and keeps reset for superadmin', async () => {
    const created = await request(app)
      .post('/api/admin/admins')
      .set('Cookie', cookie)
      .send({
        name: 'Gate Scanner',
        email: 'scanner@test.local',
        password: 'Scanner#2026',
        role: 'scanner',
      });
    expect(created.status).toBe(201);
    const scannerCookie = await login(app, 'scanner@test.local', 'Scanner#2026');

    const blocked = await request(app).get('/api/admin/participants').set('Cookie', scannerCookie);
    expect(blocked.status).toBe(403);

    const registered = await registerParticipant(app, { fullName: 'Gate Guest' });
    const { id, qrToken } = await tokenFor(registered.body.data.registrationId);
    await request(app).post(`/api/admin/participants/${id}/approve`).set('Cookie', cookie);

    const verified = await request(app).post('/api/checkin/verify').set('Cookie', scannerCookie).send({ qrToken });
    expect(verified.status).toBe(200);
    expect(verified.body.data.canCheckIn).toBe(true);
    expect(verified.body.data.participant.fullName).toBe('Gate Guest');
    expect(verified.body.data.participant.email).toBeUndefined();

    const resetDenied = await request(app)
      .post('/api/checkin/reset')
      .set('Cookie', scannerCookie)
      .send({ participantId: id });
    expect(resetDenied.status).toBe(403);

    await Admin.deleteOne({ email: 'scanner@test.local' });
  });
});

describe('check-in', () => {
  it('checks in once, blocks a repeat scan, and allows reset', async () => {
    const registered = await registerParticipant(app, { fullName: 'Checked Guest', company: 'Harbour Traders' });
    const { id, qrToken } = await tokenFor(registered.body.data.registrationId);

    const pending = await request(app).post('/api/checkin/confirm').set('Cookie', cookie).send({ qrToken });
    expect(pending.status).toBe(403);

    await request(app).post(`/api/admin/participants/${id}/approve`).set('Cookie', cookie);
    const stillOut = await Participant.findById(id).lean();
    expect(stillOut?.checkedIn).toBe(false);

    const [first, second] = await Promise.all([
      request(app).post('/api/checkin/confirm').set('Cookie', cookie).send({ qrToken }),
      request(app).post('/api/checkin/confirm').set('Cookie', cookie).send({ qrToken }),
    ]);
    const results = [first.body.data?.result, second.body.data?.result].sort();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(results).toEqual(['already_checked_in', 'checked_in']);

    const checked = await Participant.findById(id).lean();
    expect(checked?.checkedIn).toBe(true);
    expect(checked?.checkInDate).toBeTruthy();

    const repeat = await request(app).post('/api/checkin/confirm').set('Cookie', cookie).send({ qrToken });
    expect(repeat.body.data.result).toBe('already_checked_in');
    expect(repeat.body.data.participant.checkInDate).toBeTruthy();

    const reset = await request(app).post('/api/checkin/reset').set('Cookie', cookie).send({ participantId: id });
    expect(reset.status).toBe(200);
    expect(reset.body.data.checkedIn).toBe(false);

    const again = await request(app).post('/api/checkin/confirm').set('Cookie', cookie).send({ participantId: id });
    expect(again.body.data.result).toBe('checked_in');

    const search = await request(app).get('/api/checkin/search').query({ q: 'Checked' }).set('Cookie', cookie);
    expect(search.status).toBe(200);
    expect(search.body.data[0].fullName).toBe('Checked Guest');
  });

  it('rejects an unsigned QR token', async () => {
    const res = await request(app)
      .post('/api/checkin/verify')
      .set('Cookie', cookie)
      .send({ qrToken: `${'a'.repeat(40)}.${'b'.repeat(40)}` });
    expect(res.status).toBe(404);
  });
});

describe('badges', () => {
  it('builds a single 90x120mm PDF and warns before reprinting', async () => {
    const registered = await registerParticipant(app, {
      fullName: 'Mohammed Abdul Rahman Hussain',
      company: 'International Trading Company of Coastal Karnataka',
    });
    const { id } = await tokenFor(registered.body.data.registrationId);
    const pdf = await request(app)
      .get(`/api/admin/badges/${id}/pdf`)
      .set('Cookie', cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(pdf.status).toBe(200);
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');
    const saved = await Participant.findById(id).lean();
    expect(saved?.badgeGenerated).toBe(true);

    const reprint = await request(app).get(`/api/admin/badges/${id}/pdf`).set('Cookie', cookie);
    expect(reprint.status).toBe(409);
    expect(reprint.body.error.code).toBe('REPRINT_CONFIRMATION_REQUIRED');

    const forced = await request(app)
      .get(`/api/admin/badges/${id}/pdf`)
      .query({ force: 'true' })
      .set('Cookie', cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(forced.status).toBe(200);
  });

  it('generates a bulk PDF job and marks badges generated', async () => {
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const registered = await registerParticipant(app, { fullName: `Bulk Guest ${index}` });
      const row = await tokenFor(registered.body.data.registrationId);
      await request(app).post(`/api/admin/participants/${row.id}/approve`).set('Cookie', cookie);
      ids.push(row.id);
    }

    const created = await request(app)
      .post('/api/admin/badges/jobs')
      .set('Cookie', cookie)
      .send({ participantIds: ids, layout: 'a4-4', force: false });
    expect(created.status).toBe(202);
    const jobId = created.body.data.id as string;

    let status = 'queued';
    const started = Date.now();
    while (Date.now() - started < 20000 && status !== 'completed' && status !== 'failed') {
      const polled = await request(app).get(`/api/admin/badges/jobs/${jobId}`).set('Cookie', cookie);
      status = polled.body.data.status;
      if (status === 'completed' || status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(status).toBe('completed');

    const download = await request(app)
      .get(`/api/admin/badges/jobs/${jobId}/download`)
      .set('Cookie', cookie)
      .buffer(true)
      .parse(parseBinary);
    expect(download.status).toBe(200);
    expect(Buffer.from(download.body).subarray(0, 5).toString()).toBe('%PDF-');
    const marked = await Participant.countDocuments({ _id: { $in: ids }, badgeGenerated: true });
    expect(marked).toBe(3);

    const again = await request(app)
      .post('/api/admin/badges/jobs')
      .set('Cookie', cookie)
      .send({ participantIds: ids, layout: 'native', force: false });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('REPRINT_CONFIRMATION_REQUIRED');
  });
});

describe('settings and accounts', () => {
  it('updates badge options and refuses a capacity below current registrations', async () => {
    await registerParticipant(app);
    await registerParticipant(app);
    const patched = await request(app)
      .patch('/api/admin/settings')
      .set('Cookie', cookie)
      .send({ badgeConfig: { showMobile: false }, registrationOpen: true });
    expect(patched.status).toBe(200);
    expect(patched.body.data.badgeConfig.showMobile).toBe(false);

    const tooSmall = await request(app).patch('/api/admin/settings').set('Cookie', cookie).send({ capacity: 1 });
    expect(tooSmall.status).toBe(400);
  });

  it('refuses to delete the last superadmin', async () => {
    const me = await request(app).get('/api/admin/me').set('Cookie', cookie);
    const res = await request(app).delete(`/api/admin/admins/${me.body.data.id}`).set('Cookie', cookie);
    expect(res.status).toBe(400);
  });
});

describe('logout', () => {
  it('clears the session cookie', async () => {
    const res = await request(app).post('/api/admin/logout').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const header = cookieHeader(res.headers['set-cookie']);
    expect(header).toContain('pjg_admin');
  });
});
