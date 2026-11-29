import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { MAX_PHOTO_BYTES } from '../config/constants';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
});

/** Real type is verified with sharp after this. Multer only enforces the 5 MB cap. */
export function photoUpload(field = 'photo') {
  const handler = upload.single(field);
  return (req: Request, res: Response, next: NextFunction) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      next();
      return;
    }
    handler(req, res, (err) => {
      next(err);
    });
  };
}
