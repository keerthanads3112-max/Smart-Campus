import 'dotenv/config';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import nodemailer from 'nodemailer';
import {createDatabase} from './database.js';
import {createApp} from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(root, 'data', 'smart-campus.sqlite'));
const uploadsDir = path.resolve(process.env.UPLOADS_PATH || path.join(root, 'data', 'evidence'));
const staticDir = path.join(root, 'dist');
const port = Number(process.env.PORT || 3001);
const production = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET;
const smtpHost = process.env.SMTP_HOST;
const smtpFrom = process.env.SMTP_FROM;
const appUrl = process.env.APP_URL;

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters.');
}
if ((smtpHost || smtpFrom || process.env.SMTP_USERNAME || process.env.SMTP_PASSWORD) &&
    (!smtpHost || !smtpFrom || !appUrl)) {
  throw new Error('SMTP_HOST, SMTP_FROM, and APP_URL must all be configured to enable password recovery.');
}
if (Boolean(process.env.SMTP_USERNAME) !== Boolean(process.env.SMTP_PASSWORD)) {
  throw new Error('Set both SMTP_USERNAME and SMTP_PASSWORD, or neither.');
}

if (production && !existsSync(path.join(staticDir, 'index.html'))) {
  throw new Error('Production frontend is missing. Run npm run build before starting the server.');
}

const db = createDatabase(databasePath);
const mailer = smtpHost
  ? nodemailer.createTransport({
    host: smtpHost,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USERNAME
      ? {user: process.env.SMTP_USERNAME, pass: process.env.SMTP_PASSWORD}
      : undefined,
  })
  : undefined;
const app = createApp({
  db,
  uploadsDir,
  sessionSecret,
  production,
  staticDir: production ? staticDir : undefined,
  mailer,
  publicAppUrl: appUrl,
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Smart Campus API listening on http://localhost:${port}`);
});
