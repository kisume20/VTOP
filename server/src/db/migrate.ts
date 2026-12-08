import { getDb, runMigrations } from './index.js';
import { log } from '../utils/logger.js';

runMigrations(getDb());
log('info', 'Database migrations applied successfully');
