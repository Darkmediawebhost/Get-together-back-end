import path from 'node:path';

const backendRoot = path.resolve(__dirname, '../..');

export function uploadsDir(): string {
  return process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.join(backendRoot, 'uploads');
}

export function badgesDir(): string {
  return process.env.BADGE_DIR
    ? path.resolve(process.env.BADGE_DIR)
    : path.join(backendRoot, 'storage', 'badges');
}

export function fontsDir(): string {
  return path.join(backendRoot, 'assets', 'fonts');
}

export function badgeTemplatePath(): string {
  return path.join(backendRoot, 'assets', 'badge-template.png');
}
