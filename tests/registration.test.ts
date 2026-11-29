import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { Participant } from '../src/models/Participant';
import { Settings } from '../src/models/Settings';
import { SETTINGS_KEY } from '../src/config/constants';
import { nextMobile, registerParticipant, resetDb, sampleJpeg, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(async () => {
  await startDb();
});
  
afterAll(async () => {
  await stopDb();
});

beforeEach(async () => {
  await resetDb();
});

describe('public registration', () => {
  it('registers and returns only the participant name, id, QR, and access key', async () => {
    const res = await registerParticipant(app, { fullName: 'Amina Sheikh', company: 'Seaside Traders' });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.fullName).toBe('Amina Sheikh');
    expect(res.body.data.registrationId).toMatch(/^PJG26-\d{6}$/);
    expect(res.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(res.body.data.accessKey).toEqual(expect.any(String));
    expect(res.body.data.email).toBeUndefined();
    expect(res.body.data.mobileNumber).toBeUndefined();
    expect(res.body.data.qrToken).toBeUndefined();

    const saved = await Participant.findOne({ registrationId: res.body.data.registrationId }).select('+qrToken');
    expect(saved?.registrationStatus).toBe('pending');
    expect(JSON.stringify(res.body)).not.toContain(saved?.qrToken);

    const lookup = await request(app).get(
      `/api/registration/${res.body.data.registrationId}?key=${encodeURIComponent(res.body.data.accessKey)}`,
    );
    expect(lookup.status).toBe(200);
    expect(Object.keys(lookup.body.data).sort()).toEqual(['fullName', 'qrCodeDataUrl', 'registrationId']);
    expect(lookup.body.data.fullName).toBe('Amina Sheikh');
  });

  it('hides the QR when the access key is wrong', async () => {
    const res = await registerParticipant(app);
    const lookup = await request(app).get(
      `/api/registration/${res.body.data.registrationId}?key=${'a'.repeat(32)}`,
    );
    expect(lookup.status).toBe(404);
    expect(JSON.stringify(lookup.body)).not.toContain('qrCodeDataUrl');
  });

  it('rejects a duplicate mobile even when the formatting differs', async () => {
    const mobile = nextMobile();
    const first = await registerParticipant(app, { mobileNumber: mobile, email: `${mobile}@one.test` });
    expect(first.status).toBe(201);
    const second = await registerParticipant(app, {
      mobileNumber: `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`,
      email: `${mobile}@two.test`,
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DUPLICATE_MOBILE');
  });

  it('rejects a duplicate email', async () => {
    const email = `shared-${nextMobile()}@example.com`;
    expect((await registerParticipant(app, { email })).status).toBe(201);
    const second = await registerParticipant(app, { email: email.toUpperCase() });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DUPLICATE_EMAIL');
  });

  it('registers without a portrait photo', async () => {
    const mobile = nextMobile();
    const res = await request(app)
      .post('/api/register')
      .field('fullName', 'No Photo Guest')
      .field('mobileNumber', mobile)
      .field('email', `${mobile}@example.com`)
      .field('company', 'Guest')
      .field('location', 'Padubidri');
    expect(res.status).toBe(201);
    expect(res.body.data.registrationId).toMatch(/^PJG26-\d{6}$/);
  });

  it('rejects a file that is not a real image', async () => {
    const res = await request(app)
      .post('/api/register')
      .field('fullName', 'Amina Sheikh')
      .field('mobileNumber', nextMobile())
      .field('email', `${nextMobile()}@example.com`)
      .field('company', 'Seaside Traders')
      .field('location', 'Padubidri')
      .attach('photo', Buffer.from('this is not an image'), { filename: 'face.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FILE');
  });

  it('rejects a photo larger than 5 MB', async () => {
    const res = await request(app)
      .post('/api/register')
      .field('fullName', 'Amina Sheikh')
      .field('mobileNumber', nextMobile())
      .field('email', `${nextMobile()}@example.com`)
      .field('company', 'Seaside Traders')
      .field('location', 'Padubidri')
      .attach('photo', Buffer.alloc(5 * 1024 * 1024 + 200, 1), {
        filename: 'big.jpg',
        contentType: 'image/jpeg',
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('accepts a WebP photo', async () => {
    const webp = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 10, g: 80, b: 60 } },
    })
      .webp()
      .toBuffer();
    const mobile = nextMobile();
    const res = await request(app)
      .post('/api/register')
      .field('fullName', 'WebP Guest')
      .field('mobileNumber', mobile)
      .field('email', `${mobile}@example.com`)
      .field('company', 'Harbour Co')
      .field('location', 'Padubidri')
      .attach('photo', webp, { filename: 'face.webp', contentType: 'image/webp' });
    expect(res.status).toBe(201);
  });

  it('rejects registration when it is closed', async () => {
    await Settings.updateOne({ key: SETTINGS_KEY }, { $set: { registrationOpen: false } });
    const res = await registerParticipant(app);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REGISTRATION_CLOSED');
  });

  it('rejects registration when capacity is reached, including concurrent requests', async () => {
    await Settings.updateOne({ key: SETTINGS_KEY }, { $set: { capacity: 2, registeredCount: 0 } });
    const photo = await sampleJpeg();
    const attempts = await Promise.all(
      Array.from({ length: 6 }, (_, index) => {
        const mobile = nextMobile();
        return request(app)
          .post('/api/register')
          .field('fullName', `Guest ${index}`)
          .field('mobileNumber', mobile)
          .field('email', `${mobile}@example.com`)
          .field('company', 'Seaside Traders')
          .field('location', 'Padubidri')
          .attach('photo', photo, { filename: 'face.jpg', contentType: 'image/jpeg' });
      }),
    );
    const created = attempts.filter((res) => res.status === 201);
    const full = attempts.filter((res) => res.body?.error?.code === 'CAPACITY_REACHED');
    expect(created).toHaveLength(2);
    expect(full).toHaveLength(4);
    const settings = await Settings.findOne({ key: SETTINGS_KEY }).lean();
    expect(settings?.registeredCount).toBe(2);
  });

  it('publishes event info', async () => {
    const res = await request(app).get('/api/event-info');
    expect(res.status).toBe(200);
    expect(res.body.data.eventName).toContain('Padubidri Jamath');
    expect(res.body.data.registrationOpen).toBe(true);
    expect(res.body.data.remainingCapacity).toBeGreaterThan(0);
  });
});
