import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETTINGS_KEY } from '../src/config/constants';
import { Participant } from '../src/models/Participant';
import { Settings } from '../src/models/Settings';
import { registerParticipant } from '../src/services/registration.service';
import { ensureSettings } from '../src/services/settings.service';
import { ensureStorageDirs } from '../src/services/storage.service';
import { createAccessKey, createQrToken } from '../src/utils/tokens';
import { sampleJpeg, startDb, stopDb } from './helpers';

beforeAll(async () => {
  await startDb();
  await ensureStorageDirs();
  await ensureSettings();
  await Settings.updateOne(
    { key: SETTINGS_KEY },
    { $set: { capacity: 20000, registrationOpen: true, registeredCount: 0 } },
    { upsert: true },
  );
});

afterAll(async () => {
  await stopDb();
});

describe('registration load', () => {
  it('registers 500 participants through the service and queries 6000 records', async () => {
    const photo = await sampleJpeg();
    const file = {
      fieldname: 'photo',
      originalname: 'face.jpg',
      encoding: '7bit',
      mimetype: 'image/jpeg',
      size: photo.length,
      buffer: photo,
      destination: '',
      filename: '',
      path: '',
      stream: undefined,
    } as Express.Multer.File;

    const pipelineStarted = performance.now();
    let cursor = 0;
    const totalPipeline = 500;
    async function worker() {
      while (cursor < totalPipeline) {
        const current = cursor;
        cursor += 1;
        const mobile = String(8200000000 + current);
        await registerParticipant(
          {
            fullName: current === 0 ? 'Pipeline Anchor' : `Pipeline Guest ${current}`,
            mobileNumber: mobile,
            email: `pipe${current}@example.com`,
            company: 'Load Test Co',
            location: 'Padubidri',
          },
          file,
        );
      }
    }
    await Promise.all(Array.from({ length: 8 }, () => worker()));
    const pipelineMs = performance.now() - pipelineStarted;
    expect(await Participant.countDocuments({ email: /@example.com$/ })).toBe(500);

    const count = 6000;
    const insertStarted = performance.now();
    const batchSize = 1000;
    for (let offset = 0; offset < count; offset += batchSize) {
      const size = Math.min(batchSize, count - offset);
      const docs = Array.from({ length: size }, (_, index) => {
        const n = offset + index + 1;
        return {
          registrationId: `PJG26-${String(900000 + n).padStart(6, '0')}`,
          fullName: n === count ? 'Zaynab Loadtest' : `Participant ${n}`,
          mobileNumber: `+91${String(7300000000 + n)}`,
          email: `load${n}@loadtest.local`,
          company: n % 2 === 0 ? 'Harbour Traders' : 'Padubidri Stores',
          location: 'Padubidri',
          photoUrl: 'https://example.com/photo.jpg',
          photoPublicId: `local:load-${n}.jpg`,
          qrToken: createQrToken(),
          accessToken: createAccessKey(),
          registrationStatus: n % 5 === 0 ? 'pending' : 'approved',
          badgeGenerated: false,
          checkedIn: false,
        };
      });
      await Participant.insertMany(docs, { ordered: false });
    }
    const insertMs = performance.now() - insertStarted;

    const searchStarted = performance.now();
    const matches = await Participant.find({ fullName: { $regex: 'Zaynab', $options: 'i' } }).limit(20).lean();
    const searchMs = performance.now() - searchStarted;

    const pageStarted = performance.now();
    const page = await Participant.find({ registrationStatus: 'approved' })
      .sort({ createdAt: -1, _id: -1 })
      .skip(40)
      .limit(20)
      .lean();
    const pageMs = performance.now() - pageStarted;

    const total = await Participant.countDocuments();
    console.info(
      JSON.stringify({
        pipelineCount: 500,
        pipelineMs: Math.round(pipelineMs),
        inserted: count,
        insertMs: Math.round(insertMs),
        searchMs: Math.round(searchMs),
        pageMs: Math.round(pageMs),
        total,
      }),
    );

    expect(matches).toHaveLength(1);
    expect(matches[0]?.fullName).toBe('Zaynab Loadtest');
    expect(page).toHaveLength(20);
    expect(searchMs).toBeLessThan(3000);
    expect(pageMs).toBeLessThan(3000);
    expect(total).toBe(6500);
  }, 180000);
});
