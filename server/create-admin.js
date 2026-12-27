import 'dotenv/config';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createDatabase} from './database.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME?.trim();

if (!email || !password || !name) {
  throw new Error('Set ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_NAME in the environment before running npm run admin:create.');
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
  throw new Error('Use a valid email address and a 12-128 character password.');
}

const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(root, 'data', 'smart-campus.sqlite'));
if (!existsSync(databasePath)) {
  throw new Error(`SQLite database not found at ${databasePath}. Set DATABASE_PATH to your existing database; refusing to create a new database.`);
}
const db = createDatabase(databasePath);
try {
  const passwordHash = await bcrypt.hash(password, 12);
  db.prepare(`
    INSERT INTO accounts (email, password_hash, role, name)
    VALUES (?, ?, 'admin', ?)
  `).run(email, passwordHash, name);
  console.log(`Administrator account created for ${email}.`);
} catch (error) {
  if (String(error.message).includes('UNIQUE constraint failed')) {
    throw new Error('An account already uses that email address.');
  }
  throw error;
} finally {
  db.close();
}
