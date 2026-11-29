import '../config/load-env';
import { connectDB, disconnectDB } from '../config/db';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { Admin } from '../models/Admin';
import { hashPassword } from '../services/auth.service';
import { ensureSettings } from '../services/settings.service';

async function main() {
  const name = process.env.SEED_ADMIN_NAME?.trim() || 'Super Admin';
  const username = (process.env.SEED_ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? '';
  if (!username) {
    throw new Error('Set SEED_ADMIN_USERNAME in the environment.');
  }
  if (!email || !email.includes('@')) {
    throw new Error('Set SEED_ADMIN_EMAIL in the environment.');
  }
  if (password.length < 8) {
    throw new Error('Set SEED_ADMIN_PASSWORD to at least 8 characters.');
  }

  await connectDB(env().MONGODB_URI);
  await ensureSettings();

  const passwordHash = await hashPassword(password);
  const existing = await Admin.findOne({ $or: [{ email }, { username }] }).select('+passwordHash');
  if (existing) {
    existing.name = name;
    existing.username = username;
    existing.email = email;
    existing.passwordHash = passwordHash;
    existing.role = 'superadmin';
    await existing.save();
    logger.info({ username }, 'superadmin updated');
  } else {
    await Admin.create({
      name,
      username,
      email,
      passwordHash,
      role: 'superadmin',
    });
    logger.info({ username }, 'superadmin created');
  }

  await disconnectDB();
}

main().catch(async (err) => {
  logger.error({ err }, 'seed failed');
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
