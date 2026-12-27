import {createHash, randomBytes} from 'node:crypto';
import {mkdir, unlink, writeFile} from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import express from 'express';
import session from 'express-session';
import multer from 'multer';
import sharp from 'sharp';
import {createSessionStore, runTransaction} from './database.js';

const SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_STATUSES = new Set(['Pending', 'In Progress', 'Resolved']);
const ALLOWED_CATEGORIES = new Set([
  'Internet / Wi-Fi',
  'Classroom Maintenance',
  'Electrical Issues',
  'Laboratory Equipment',
  'Washroom Maintenance',
  'Drinking Water',
  'Other',
]);
const ALLOWED_DEPARTMENTS = new Set(['CSE', 'ISE', 'AIML', 'ECE', 'EEE', 'Mechanical', 'Civil', 'Other']);

// Approved administrator email addresses
const ALLOWED_ADMIN_EMAILS = new Set([
  'admin1@smartcampus.com',
  'admin2@smartcampus.com',
  'admin3@smartcampus.com',
  'admin4@smartcampus.com',
  'admin5@smartcampus.com',
]);

// Approved student email addresses
const ALLOWED_STUDENT_EMAILS = new Set([
  'student1@gmail.com',
  'student2@gmail.com',
  'student3@gmail.com',
  'student4@gmail.com',
  'student5@gmail.com',
]);

const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function cleanText(value, label, maxLength) {
  if (typeof value !== 'string') throw httpError(400, `${label} is required.`);
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > maxLength) throw httpError(400, `${label} must be between 1 and ${maxLength} characters.`);
  return cleaned;
}

function isImageDecodeError(error) {
  return error instanceof Error &&
    /^(Input buffer|Unsupported image format|vipspng:|vips:|pngload:|jpegload:|webpload:)/i.test(error.message);
}

function accountForSession(db, userId) {
  return db.prepare('SELECT id, email, role, name, usn, department FROM accounts WHERE id = ?').get(userId);
}

function requireAuth(db, role) {
  return (req, res, next) => {
    const user = req.session.userId ? accountForSession(db, req.session.userId) : null;
    if (!user) return res.status(401).json({error: 'Please sign in to continue.'});
    if (role && user.role !== role) return res.status(403).json({error: 'You do not have permission to access this resource.'});
    req.user = user;
    next();
  };
}

function publicComplaint(db, complaint) {
  const student = db.prepare('SELECT name, usn, department FROM accounts WHERE id = ?').get(complaint.student_id);
  const history = db.prepare(`
    SELECT u.id, u.status, u.response, u.evidence_filename, u.created_at, a.name AS admin_name
    FROM complaint_updates u
    JOIN accounts a ON a.id = u.admin_id
    WHERE u.complaint_id = ?
    ORDER BY u.id ASC
  `).all(complaint.id);

  return {
    id: complaint.id,
    studentName: student.name,
    usn: student.usn,
    department: student.department,
    category: complaint.category,
    location: complaint.location,
    title: complaint.title,
    description: complaint.description,
    priority: complaint.priority,
    status: complaint.status,
    date: complaint.created_at.slice(0, 10),
    adminResponse: complaint.admin_response,
    statusUpdatedAt: complaint.status_updated_at,
    history: history.map((update) => ({
      id: update.id,
      status: update.status,
      response: update.response,
      adminName: update.admin_name,
      updatedAt: update.created_at,
      evidenceUrl: `/api/complaints/${encodeURIComponent(complaint.id)}/updates/${update.id}/evidence`,
    })),
  };
}

function getComplaint(db, id, user) {
  const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(id);
  if (!complaint) throw httpError(404, 'Complaint not found.');
  if (user.role === 'student' && complaint.student_id !== user.id) {
    throw httpError(404, 'Complaint not found.');
  }
  return complaint;
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function createApp({
  db,
  uploadsDir,
  sessionSecret,
  production = false,
  staticDir,
  mailer,
  publicAppUrl,
}) {
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be set to a random value of at least 32 characters.');
  }
  const app = express();
  const loginAttempts = new Map();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {fileSize: MAX_IMAGE_BYTES, files: 1},
  });

  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'${production ? '' : ' ws: wss:'}; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'`,
    });
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.path.startsWith('/api/')) {
      const origin = req.get('origin');
      if (origin) {
  try {
    const requestOrigin = new URL(origin);

    const allowedDevelopmentOrigins = [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ];

    const isSameOrigin = requestOrigin.host === req.get('host');

    const isAllowedDevelopmentOrigin =
      !production &&
      allowedDevelopmentOrigins.includes(requestOrigin.origin);

    if (!isSameOrigin && !isAllowedDevelopmentOrigin) {
      return res.status(403).json({
        error: 'Cross-origin requests are not allowed.',
      });
    }
  } catch (_error) {
    return res.status(403).json({
      error: 'Cross-origin requests are not allowed.',
    });
  }
}
    }
    next();
  });
  app.use(express.json({limit: '32kb'}));
  app.use((req, _res, next) => {
    req.body = req.body || {};
    next();
  });
  app.use(session({
    name: 'smart-campus.sid',
    secret: sessionSecret,
    store: createSessionStore(db, session),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'strict',
      secure: production,
      maxAge: SESSION_MAX_AGE,
    },
  }));
  app.use((req, res, next) => {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    next();
  });

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({status: 'ok'});
  });

  app.post('/api/auth/register', asyncRoute(async (req, res) => {
    const name = cleanText(req.body.name, 'Name', 100);
    const email = cleanText(req.body.email, 'Email', 254).toLowerCase();
    const password = cleanText(req.body.password, 'Password', 128);
    const usn = cleanText(req.body.usn, 'Student ID', 32).toUpperCase();
    const department = cleanText(req.body.department, 'Department', 32);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.');
    if (!ALLOWED_STUDENT_EMAILS.has(email)) {
  throw httpError(403, 'This email is not approved for student registration.');
}
    if (password.length < 12) throw httpError(400, 'Password must be at least 12 characters long.');
    if (!ALLOWED_DEPARTMENTS.has(department)) throw httpError(400, 'Select a valid department.');
    const existing = db.prepare('SELECT id FROM accounts WHERE email = ? OR usn = ?').get(email, usn);
    if (existing) throw httpError(409, 'An account already exists for that email or student ID.');

    const passwordHash = await bcrypt.hash(password, 12);
    const result = db.prepare(`
      INSERT INTO accounts (email, password_hash, role, name, usn, department)
      VALUES (?, ?, 'student', ?, ?, ?)
    `).run(email, passwordHash, name, usn, department);
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.userId = Number(result.lastInsertRowid);
    res.status(201).json({user: accountForSession(db, req.session.userId)});
  }));

  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const now = Date.now();
    const attemptKey = req.ip;
    const attempts = loginAttempts.get(attemptKey);
    if (attempts && attempts.expiresAt > now && attempts.count >= 10) {
      throw httpError(429, 'Too many sign-in attempts. Try again in 15 minutes.');
    }
    const email = cleanText(req.body.email, 'Email', 254).toLowerCase();
    const password = cleanText(req.body.password, 'Password', 128);
    const role = req.body.role;
    if (!['student', 'admin'].includes(role)) throw httpError(400, 'Choose a valid login type.');
      // Check approved email addresses
  if (role === 'admin' && !ALLOWED_ADMIN_EMAILS.has(email)) {
    throw httpError(403, 'This email is not approved for administrator login.');
  }

  if (role === 'student' && !ALLOWED_STUDENT_EMAILS.has(email)) {
    throw httpError(403, 'This email is not approved for student login.');
  }
    const account = db.prepare('SELECT * FROM accounts WHERE email = ? AND role = ?').get(email, role);
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      const current = loginAttempts.get(attemptKey);
      loginAttempts.set(attemptKey, {
        count: current && current.expiresAt > now ? current.count + 1 : 1,
        expiresAt: current && current.expiresAt > now ? current.expiresAt : now + 15 * 60 * 1000,
      });
      throw httpError(401, 'Email or password is incorrect.');
    }
    loginAttempts.delete(attemptKey);
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.userId = account.id;
    res.json({user: accountForSession(db, account.id)});
  }));

  app.get('/api/auth/me', (req, res) => {
    const user = req.session.userId ? accountForSession(db, req.session.userId) : null;
    if (!user) return res.status(401).json({error: 'Please sign in to continue.'});
    res.json({user});
  });

  app.patch('/api/auth/profile', requireAuth(db), (req, res) => {
    const name = cleanText(req.body.name, 'Name', 100);
    db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(name, req.user.id);
    res.json({user: accountForSession(db, req.user.id)});
  });

  app.post('/api/auth/forgot-password', asyncRoute(async (req, res) => {
    const email = cleanText(req.body.email, 'Email', 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.');
    if (!mailer || !publicAppUrl) {
      throw httpError(503, 'Password recovery is not configured. Ask the system operator to configure SMTP email settings.');
    }

    const account = db.prepare('SELECT id, email, name FROM accounts WHERE email = ?').get(email);
    if (account) {
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      runTransaction(db, () => {
        db.prepare('DELETE FROM password_reset_tokens WHERE account_id = ?').run(account.id);
        db.prepare(`
          INSERT INTO password_reset_tokens (token_hash, account_id, expires_at)
          VALUES (?, ?, ?)
        `).run(tokenHash, account.id, expiresAt);
      });

      const resetUrl = new URL('/', publicAppUrl);
      resetUrl.searchParams.set('reset', rawToken);
      try {
        await mailer.sendMail({
          to: account.email,
          subject: 'Reset your Smart Campus password',
          text: `Hello ${account.name},\n\nUse this link within 30 minutes to reset your password:\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
        });
      } catch (error) {
        const code = error && typeof error.code === 'string' ? error.code : 'unknown';
        console.error(`Password recovery email delivery failed (code: ${code}).`);
        db.prepare('DELETE FROM password_reset_tokens WHERE token_hash = ?').run(tokenHash);
        throw httpError(503, 'The password recovery email could not be sent. Check the email service configuration and try again.');
      }
    }
    res.json({message: 'If an account exists for that email, a password reset link has been sent.'});
  }));

  app.post('/api/auth/reset-password', asyncRoute(async (req, res) => {
    const token = cleanText(req.body.token, 'Reset token', 128);
    const password = cleanText(req.body.password, 'Password', 128);
    if (password.length < 12) throw httpError(400, 'Password must be at least 12 characters long.');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const reset = db.prepare(`
      SELECT account_id FROM password_reset_tokens
      WHERE token_hash = ? AND expires_at > ?
    `).get(tokenHash, new Date().toISOString());
    if (!reset) throw httpError(400, 'This password reset link is invalid or has expired.');

    const passwordHash = await bcrypt.hash(password, 12);
    runTransaction(db, () => {
      db.prepare('UPDATE accounts SET password_hash = ? WHERE id = ?').run(passwordHash, reset.account_id);
      db.prepare('DELETE FROM password_reset_tokens WHERE account_id = ?').run(reset.account_id);
      db.prepare("DELETE FROM sessions WHERE json_extract(data, '$.userId') = ?").run(reset.account_id);
    });
    res.json({message: 'Your password has been reset. Sign in with your new password.'});
  }));

  app.get('/api/notifications', requireAuth(db, 'student'), (req, res) => {
    const notifications = db.prepare(`
      SELECT id, complaint_id AS complaintId, title, message, created_at AS createdAt, read_at AS readAt
      FROM notifications WHERE student_id = ? ORDER BY created_at DESC LIMIT 100
    `).all(req.user.id);
    res.json({notifications});
  });

  app.patch('/api/notifications/:id/read', requireAuth(db, 'student'), (req, res) => {
    const result = db.prepare(`
      UPDATE notifications SET read_at = COALESCE(read_at, ?)
      WHERE id = ? AND student_id = ?
    `).run(new Date().toISOString(), Number(req.params.id), req.user.id);
    if (!result.changes) throw httpError(404, 'Notification not found.');
    res.status(204).end();
  });

  app.post('/api/notifications/read-all', requireAuth(db, 'student'), (req, res) => {
    db.prepare(`
      UPDATE notifications SET read_at = COALESCE(read_at, ?)
      WHERE student_id = ? AND read_at IS NULL
    `).run(new Date().toISOString(), req.user.id);
    res.status(204).end();
  });

  app.post('/api/auth/logout', (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie('smart-campus.sid', {httpOnly: true, sameSite: 'strict', secure: production});
      res.status(204).end();
    });
  });

  app.get('/api/complaints', requireAuth(db), (req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM complaints ORDER BY created_at DESC').all()
      : db.prepare('SELECT * FROM complaints WHERE student_id = ? ORDER BY created_at DESC').all(req.user.id);
    res.json({complaints: rows.map((row) => publicComplaint(db, row))});
  });

  app.post('/api/complaints', requireAuth(db, 'student'), (req, res) => {
    const category = cleanText(req.body.category, 'Category', 64);
    const location = cleanText(req.body.location, 'Location', 160);
    const title = cleanText(req.body.title, 'Title', 160);
    const description = cleanText(req.body.description, 'Description', 4000);
    const priority = req.body.priority;
    if (!ALLOWED_CATEGORIES.has(category)) throw httpError(400, 'Select a valid complaint category.');
    if (!['Low', 'Medium', 'High'].includes(priority)) throw httpError(400, 'Select a valid priority.');

    const complaint = runTransaction(db, () => {
      const sequence = db.prepare('INSERT INTO complaint_sequence DEFAULT VALUES').run().lastInsertRowid;
      const id = `CMP${String(sequence).padStart(6, '0')}`;
      db.prepare(`
        INSERT INTO complaints (id, student_id, category, location, title, description, priority)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, req.user.id, category, location, title, description, priority);
      return db.prepare('SELECT * FROM complaints WHERE id = ?').get(id);
    });
    res.status(201).json({complaint: publicComplaint(db, complaint)});
  });

  app.get('/api/complaints/:id', requireAuth(db), (req, res) => {
    const complaint = getComplaint(db, req.params.id, req.user);
    res.json({complaint: publicComplaint(db, complaint)});
  });

  app.patch('/api/complaints/:id/status', requireAuth(db, 'admin'), upload.single('proof'), asyncRoute(async (req, res) => {
    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
    if (!complaint) throw httpError(404, 'Complaint not found.');
    const status = req.body.status;
    if (!ALLOWED_STATUSES.has(status)) throw httpError(400, 'Select a valid complaint status.');
    if (!req.file) throw httpError(400, 'A proof image is required to update complaint status.');
    const response = cleanText(req.body.response, 'Administrator remarks', 2000);

    let imageMetadata;
    try {
      imageMetadata = await sharp(req.file.buffer, {limitInputPixels: 40_000_000}).metadata();
    } catch (error) {
      if (isImageDecodeError(error)) {
        throw httpError(400, 'Upload a valid JPEG, PNG, or WebP image.');
      }
      throw error;
    }
    if (!imageMetadata.format || !['jpeg', 'png', 'webp'].includes(imageMetadata.format)) {
      throw httpError(400, 'Upload a valid JPEG, PNG, or WebP image.');
    }
    const extension = ALLOWED_IMAGE_TYPES.get(`image/${imageMetadata.format === 'jpeg' ? 'jpeg' : imageMetadata.format}`);
    const contentType = `image/${imageMetadata.format === 'jpeg' ? 'jpeg' : imageMetadata.format}`;
    const filename = `${randomBytes(24).toString('hex')}.${extension}`;
    await mkdir(uploadsDir, {recursive: true, mode: 0o700});
    const evidencePath = path.join(uploadsDir, filename);

    try {
      let output;
      try {
        output = await sharp(req.file.buffer, {limitInputPixels: 40_000_000})
          .rotate()
          .resize({width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true})
          .toFormat(imageMetadata.format, {quality: 85})
          .toBuffer();
      } catch (error) {
        if (isImageDecodeError(error)) {
          throw httpError(400, 'Upload a valid JPEG, PNG, or WebP image.');
        }
        throw error;
      }
      await writeFile(evidencePath, output, {flag: 'wx', mode: 0o600});
      const updated = runTransaction(db, () => {
        const now = new Date().toISOString();
        db.prepare(`
          UPDATE complaints SET status = ?, admin_response = ?, status_updated_at = ? WHERE id = ?
        `).run(status, response, now, complaint.id);
        db.prepare(`
          INSERT INTO complaint_updates (complaint_id, admin_id, status, response, evidence_filename, evidence_type)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(complaint.id, req.user.id, status, response, filename, contentType);
        db.prepare(`
          INSERT INTO notifications (student_id, complaint_id, title, message)
          VALUES (?, ?, ?, ?)
        `).run(
          complaint.student_id,
          complaint.id,
          `Complaint ${complaint.id} updated`,
          `Status changed to ${status}. ${response}`,
        );
        return db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaint.id);
      });
      res.json({complaint: publicComplaint(db, updated)});
    } catch (error) {
      await unlink(evidencePath).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') console.error('Unable to remove unassociated evidence file:', cleanupError);
      });
      throw error;
    }
  }));

  app.get('/api/complaints/:id/updates/:updateId/evidence', requireAuth(db), asyncRoute(async (req, res) => {
    getComplaint(db, req.params.id, req.user);
    const update = db.prepare(`
      SELECT evidence_filename, evidence_type FROM complaint_updates
      WHERE id = ? AND complaint_id = ?
    `).get(Number(req.params.updateId), req.params.id);
    if (!update) throw httpError(404, 'Evidence image not found.');
    res.type(update.evidence_type);
    res.set('Content-Disposition', 'inline');
    res.sendFile(path.join(uploadsDir, path.basename(update.evidence_filename)), (error) => {
      if (error && !res.headersSent) res.status(error.statusCode || 404).json({error: 'Evidence image could not be loaded.'});
    });
  }));

  app.use('/api', (req, res) => {
    res.status(404).json({error: `No API route for ${req.method} ${req.path}.`});
  });

  if (staticDir) {
    app.use(express.static(staticDir, {index: 'index.html'}));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Proof images must be 5 MB or smaller.'
        : 'Upload one proof image at a time.';
      return res.status(400).json({error: message});
    }
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error(error);
    res.status(status).json({error: status >= 500 ? 'The request could not be completed.' : error.message});
  });

  return app;
}
