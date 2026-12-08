import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { uploadMiddleware } from '../../utils/upload.js';
import { AppError } from '../../middleware/errorHandler.js';

export const uploadsRouter = Router();

const uploadLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 30,
  keyPrefix: 'uploads',
  message: 'Bạn tải tệp lên quá nhanh. Vui lòng thử lại sau vài phút.',
});

uploadsRouter.post('/', requireAuth, uploadLimiter, uploadMiddleware.array('files', 10), (req, res, next) => {
  try {
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      throw new AppError(400, 'Chưa chọn tệp để tải lên');
    }
    const items = files.map((f) => {
      const type = f.mimetype.startsWith('video/')
        ? 'video'
        : f.mimetype === 'image/gif'
          ? 'gif'
          : f.mimetype.startsWith('audio/')
            ? 'voice'
            : f.mimetype.startsWith('image/')
              ? 'image'
              : 'file';
      return {
        url: `/uploads/${f.filename}`,
        originalName: f.originalname,
        mimeType: f.mimetype,
        size: f.size,
        type,
      };
    });
    res.status(201).json({ files: items });
  } catch (err) {
    next(err);
  }
});
