import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const srcPath = path.resolve(process.cwd(), 'server/data/vtop.sqlite');
const backupDir = path.resolve(process.cwd(), 'backups');
fs.mkdirSync(backupDir, { recursive: true });

if (!fs.existsSync(srcPath)) {
  console.error('Database file not found:', srcPath);
  process.exit(1);
}

const ts = new Date().toISOString().replace(/[:.]/g, '-');
const destPath = path.join(backupDir, `vtop-backup-${ts}.sqlite`);

const db = new DatabaseSync(srcPath);
db.exec(`VACUUM INTO '${destPath.replace(/\\/g, '/')}'`);
db.close();

// Verify backup integrity immediately
const verifyDb = new DatabaseSync(destPath);
const integrity = verifyDb.prepare('PRAGMA integrity_check').get();
verifyDb.close();

if (integrity.integrity_check !== 'ok') {
  console.error('Backup integrity check FAILED:', integrity);
  process.exit(1);
}

console.log(`Backup created and verified OK: ${destPath}`);
