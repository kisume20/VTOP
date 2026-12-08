import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { authRouter } from './modules/auth/routes.js';
import { usersRouter } from './modules/users/routes.js';
import { uploadsRouter } from './modules/uploads/routes.js';
import { feedRouter } from './modules/feed/routes.js';
import { storiesRouter } from './modules/stories/routes.js';
import { messengerRouter } from './modules/messenger/routes.js';
import { reelsRouter } from './modules/reels/routes.js';
import { liveRouter } from './modules/live/routes.js';
import { pkRouter } from './modules/pk/routes.js';
import { giftsRouter } from './modules/gifts/routes.js';
import { walletRouter } from './modules/wallet/routes.js';
import { creatorRouter } from './modules/creator/routes.js';
import { communityRouter } from './modules/community/routes.js';
import { rankingsRouter } from './modules/rankings/routes.js';
import { searchRouter } from './modules/search/routes.js';
import { notificationsRouter } from './modules/notifications/routes.js';
import { moderationRouter } from './modules/moderation/routes.js';
import { adminRouter } from './modules/admin/routes.js';
import { engagementRouter } from './modules/engagement/routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    }),
  );
  app.use(
    cors({
      origin: config.clientOrigin,
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // Serve uploaded media files safely with nosniff & attachment for PDFs
  fs.mkdirSync(config.uploadDir, { recursive: true });
  app.use(
    '/uploads',
    express.static(config.uploadDir, {
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (filePath.toLowerCase().endsWith('.pdf')) {
          res.setHeader('Content-Disposition', 'attachment');
        }
      },
    }),
  );

  // Global API rate limiter (protects against scraping / DoS floods)
  const globalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 300,
    keyPrefix: 'api_global',
    message: 'Hệ thống nhận quá nhiều yêu cầu từ kết nối của bạn. Vui lòng chờ giây lát.',
  });
  app.use('/api/v1', globalApiLimiter);

  // Liveness & Readiness checks
  app.get('/api/v1/health', (_req, res) => {
    try {
      getDb().prepare('SELECT 1').get();
      res.json({
        status: 'ok',
        service: 'vtop-api',
        timestamp: new Date().toISOString(),
        uptimeSec: Math.round(process.uptime()),
      });
    } catch {
      res.status(503).json({ status: 'degraded', error: 'Database unavailable' });
    }
  });

  // Mount all domain routers
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/uploads', uploadsRouter);
  app.use('/api/v1/feed', feedRouter);
  app.use('/api/v1/posts', feedRouter);
  app.use('/api/v1/stories', storiesRouter);
  app.use('/api/v1/messenger', messengerRouter);
  app.use('/api/v1/reels', reelsRouter);
  app.use('/api/v1/live', liveRouter);
  app.use('/api/v1/pk', pkRouter);
  app.use('/api/v1/gifts', giftsRouter);
  app.use('/api/v1/wallet', walletRouter);
  app.use('/api/v1/creator', creatorRouter);
  app.use('/api/v1/community', communityRouter);
  app.use('/api/v1/rankings', rankingsRouter);
  app.use('/api/v1/search', searchRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/moderation', moderationRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/engagement', engagementRouter);

  // Serve production client build if present (supports both repo-root /app and server/ cwd)
  const clientDistCandidates = [
    path.resolve(process.cwd(), 'client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
  ];
  const clientDist = clientDistCandidates.find((p) => fs.existsSync(p));
  if (clientDist) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/uploads|\/socket\.io).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
