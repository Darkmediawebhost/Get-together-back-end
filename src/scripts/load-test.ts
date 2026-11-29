import '../config/load-env';
import { performance } from 'node:perf_hooks';
import { connectDB, disconnectDB } from '../config/db';
import { env } from '../config/env';
import { Participant } from '../models/Participant';
import { createAccessKey, createQrToken } from '../utils/tokens';
import { ensureSettings } from '../services/settings.service';
import { Settings } from '../models/Settings';
import { SETTINGS_KEY } from '../config/constants';

/**
 * Database load check. Does not upload photos.
 * Usage: npm run load-test -- 6000
 */
async function main() {
  const count = Number(process.argv[2] ?? 6000);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Pass a positive record count, for example: npm run load-test -- 6000');
  }

  const uri = env().MONGODB_URI;
  const local = /localhost|127\.0\.0\.1/.test(uri);
  if (!local && process.env.LOAD_TEST_CONFIRM !== 'yes') {
    throw new Error('Refusing to load-test a remote database. Set LOAD_TEST_CONFIRM=yes to override.');
  }

  await connectDB(uri);
  await ensureSettings();
  await Participant.deleteMany({ email: /@loadtest\.local$/ });
  await Settings.updateOne(
    { key: SETTINGS_KEY },
    { $set: { capacity: Math.max(count + 100, 6000), registrationOpen: true } },
  );

  const started = performance.now();
  const batchSize = 1000;
  for (let offset = 0; offset < count; offset += batchSize) {
    const size = Math.min(batchSize, count - offset);
    const docs = Array.from({ length: size }, (_, index) => {
      const n = offset + index + 1;
      return {
        registrationId: `PJG26-${String(900000 + n).padStart(6, '0')}`,
        fullName: n === count ? 'Zaynab Loadtest' : `Participant ${n}`,
        mobileNumber: `+91${String(7000000000 + n)}`,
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
  const insertMs = performance.now() - started;

  const searchStarted = performance.now();
  const matches = await Participant.find({ fullName: { $regex: 'Zaynab', $options: 'i' } }).limit(20).lean();
  const searchMs = performance.now() - searchStarted;

  const pageStarted = performance.now();
  const page = await Participant.find({ registrationStatus: 'approved' })
    .sort({ createdAt: -1 })
    .skip(40)
    .limit(20)
    .lean();
  const pageMs = performance.now() - pageStarted;
  const total = await Participant.countDocuments();

  console.log(
    JSON.stringify(
      {
        inserted: count,
        total,
        insertMs: Math.round(insertMs),
        searchMs: Math.round(searchMs),
        searchHits: matches.length,
        pageMs: Math.round(pageMs),
        pageSize: page.length,
      },
      null,
      2,
    ),
  );

  await disconnectDB();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
