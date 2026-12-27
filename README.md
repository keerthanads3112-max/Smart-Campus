# Smart Campus Complaint Management System

## Run locally

Use Node.js 22.13 or newer. Install dependencies with `npm install`, then create a private `.env` file containing a random session secret and the path to the existing SQLite database:

```text
SESSION_SECRET=<at least 32 random characters>
DATABASE_PATH=<path to your existing SQLite database>
```

For example, generate a value with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Do not commit `.env`.

The default database path is `data/smart-campus.sqlite`. The server and administrator setup command intentionally refuse to create a missing database file; set `DATABASE_PATH` to the actual existing SQLite file before starting. On startup, additive migrations create the notifications, password-reset-token, and migration-tracking tables without deleting existing rows.

Run `npm run dev`. The frontend runs on port 3000 and proxies `/api` requests to the Express API on port 3001. The login page uses Student/Admin tabs; students can register from the Student tab, while administrator accounts are provisioned by the system operator.

Password recovery requires optional SMTP settings (`SMTP_HOST`, `SMTP_FROM`, `APP_URL`, and optionally `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USERNAME`, and `SMTP_PASSWORD`). Without those settings, the app reports that recovery is not configured instead of claiming an email was sent.

## Provision an administrator

Administrator registration is intentionally not public. With the API environment configured, set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 12 characters), and `ADMIN_NAME` in the environment, then run `npm run admin:create`. The password is stored as a bcrypt hash; clear those environment variables after provisioning.

## Production

Run `npm run build`, set `NODE_ENV=production`, and start the application with `npm start`. The server requires `SESSION_SECRET` and serves the built frontend and API on `PORT` (default 3001).

Private proof images are stored under `data/evidence/` by default and can be relocated with `UPLOADS_PATH`. Proof images are limited to JPEG, PNG, or WebP, up to 5 MB; they are normalized before storage and served only through authenticated, ownership-checked endpoints. Each administrator status update requires a proof image and non-empty remarks, is recorded in complaint history, and creates a student notification.
