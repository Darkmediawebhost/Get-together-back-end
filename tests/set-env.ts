import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pjg-test-unused';
process.env.JWT_SECRET = 'test-jwt-secret-must-be-at-least-32-chars';
process.env.JWT_EXPIRES_IN = '8h';
process.env.QR_SECRET = 'test-qr-secret-must-be-at-least-32-chars';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.PUBLIC_BASE_URL = 'http://localhost:4000';
process.env.LOG_LEVEL = 'silent';
process.env.START_WORKER = 'false';
process.env.UPLOAD_DIR = path.join(process.cwd(), 'test-output', 'uploads');
process.env.BADGE_DIR = path.join(process.cwd(), 'test-output', 'badges');
delete process.env.REDIS_URL;
delete process.env.CLOUDINARY_CLOUD_NAME;
delete process.env.CLOUDINARY_API_KEY;
delete process.env.CLOUDINARY_API_SECRET;
