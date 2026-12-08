import http from 'node:http';
import { config } from './config.js';
import { createApp } from './app.js';
import { seedDatabase } from './db/seed.js';
import { initSocketServer } from './realtime/socket.js';
import { log } from './utils/logger.js';

async function bootstrap() {
  await seedDatabase();
  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(config.port, () => {
    log('info', `VTOP Server running on http://localhost:${config.port}`, {
      env: config.nodeEnv,
      port: config.port,
    });
  });
}

bootstrap().catch((err) => {
  log('error', 'Failed to start VTOP server', { error: (err as Error).message });
  process.exit(1);
});
