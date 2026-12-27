import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import {createApp} from '../server/app.js';
import {createDatabase} from '../server/database.js';

test('SQLite migrations are repeatable and preserve existing complaint rows', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'smart-campus-migration-test-'));
  const databasePath = path.join(directory, 'existing.sqlite');
  let db = createDatabase(databasePath);
  let databaseOpen = true;
  t.after(async () => {
    if (databaseOpen) db.close();
    await rm(directory, {recursive: true, force: true});
  });

  const student = db.prepare(`
    INSERT INTO accounts (email, password_hash, role, name, usn, department)
    VALUES ('migration@example.test', 'existing-hash', 'student', 'Existing Student', 'MIG001', 'CSE')
  `).run();
  db.prepare(`
    INSERT INTO complaints (id, student_id, category, location, title, description, priority)
    VALUES ('CMP000123', ?, 'Other', 'Library', 'Existing report', 'Keep this row during migration.', 'Low')
  `).run(student.lastInsertRowid);
  assert.deepEqual(
    db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => row.version),
    [1, 2],
  );
  db.close();
  databaseOpen = false;

  db = createDatabase(databasePath);
  databaseOpen = true;
  assert.equal(db.prepare('SELECT title FROM complaints WHERE id = ?').get('CMP000123').title, 'Existing report');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM notifications').get().count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM password_reset_tokens').get().count, 0);
});

test('role boundaries and evidence-backed complaint updates', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'smart-campus-test-'));
  const db = createDatabase(path.join(directory, 'test.sqlite'));
  const sentEmails = [];
  const app = createApp({
    db,
    uploadsDir: path.join(directory, 'evidence'),
    sessionSecret: 'test-only-session-secret-that-is-long-enough',
    publicAppUrl: 'http://localhost:3000',
    mailer: {sendMail: async (message) => sentEmails.push(message)},
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (url, options) => fetch(origin + url, {
    ...options,
    headers: {...(options?.headers || {}), Origin: origin},
  });

  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
    await rm(directory, {recursive: true, force: true});
  });

  const studentResponse = await request('/api/auth/register', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      name: 'Test Student',
      email: 'student@example.test',
      password: 'student-test-password-12',
      usn: 'TEST001',
      department: 'CSE',
    }),
  });
  assert.equal(studentResponse.status, 201);
  const studentCookie = studentResponse.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await studentResponse.json()).user.role, 'student');

  const profileResponse = await request('/api/auth/profile', {
    method: 'PATCH',
    headers: {'Content-Type': 'application/json', Cookie: studentCookie},
    body: JSON.stringify({name: 'Updated Student'}),
  });
  assert.equal(profileResponse.status, 200);
  assert.equal((await profileResponse.json()).user.name, 'Updated Student');

  const complaintResponse = await request('/api/complaints', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Cookie: studentCookie},
    body: JSON.stringify({
      category: 'Electrical Issues',
      location: 'Block A',
      title: 'Broken light',
      description: 'The corridor light is not working.',
      priority: 'Medium',
    }),
  });
  assert.equal(complaintResponse.status, 201);
  const complaintId = (await complaintResponse.json()).complaint.id;

  const otherStudentResponse = await request('/api/auth/register', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      name: 'Other Student',
      email: 'other@example.test',
      password: 'other-student-password-12',
      usn: 'TEST002',
      department: 'ISE',
    }),
  });
  const otherStudentCookie = otherStudentResponse.headers.getSetCookie()[0].split(';')[0];
  assert.equal(otherStudentResponse.status, 201);
  assert.equal((await request(`/api/complaints/${complaintId}`, {
    headers: {Cookie: otherStudentCookie},
  })).status, 404);
  assert.equal((await request('/api/complaints', {
    headers: {Cookie: otherStudentCookie},
  }).then((response) => response.json())).complaints.length, 0);

  const studentAdminLogin = await request('/api/auth/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: 'student@example.test', password: 'student-test-password-12', role: 'admin'}),
  });
  assert.equal(studentAdminLogin.status, 401);

  const adminHash = await bcrypt.hash('admin-test-password', 4);
  db.prepare(`
    INSERT INTO accounts (email, password_hash, role, name)
    VALUES ('admin@example.test', ?, 'admin', 'Test Admin')
  `).run(adminHash);
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: 'admin@example.test', password: 'admin-test-password', role: 'admin'}),
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await adminLogin.json()).user.role, 'admin');

  const studentStatusAttempt = await request(`/api/complaints/${complaintId}/status`, {
    method: 'PATCH',
    headers: {Cookie: studentCookie},
    body: new FormData(),
  });
  assert.equal(studentStatusAttempt.status, 403);

  const missingProofForm = new FormData();
  missingProofForm.set('status', 'In Progress');
  const missingProofResponse = await request(`/api/complaints/${complaintId}/status`, {
    method: 'PATCH',
    headers: {Cookie: adminCookie},
    body: missingProofForm,
  });
  assert.equal(missingProofResponse.status, 400);
  assert.match((await missingProofResponse.json()).error, /proof image is required/i);
  const unchangedComplaint = await request(`/api/complaints/${complaintId}`, {
    headers: {Cookie: studentCookie},
  });
  assert.equal((await unchangedComplaint.json()).complaint.status, 'Pending');

  const validPng = await sharp({
    create: {width: 2, height: 2, channels: 4, background: {r: 12, g: 96, b: 180, alpha: 1}},
  }).png().toBuffer();
  const missingRemarksForm = new FormData();
  missingRemarksForm.set('status', 'In Progress');
  missingRemarksForm.set('proof', new Blob([validPng], {type: 'image/png'}), 'proof.png');
  const missingRemarksResponse = await request(`/api/complaints/${complaintId}/status`, {
    method: 'PATCH',
    headers: {Cookie: adminCookie},
    body: missingRemarksForm,
  });
  assert.equal(missingRemarksResponse.status, 400);
  assert.match((await missingRemarksResponse.json()).error, /administrator remarks/i);

  const invalidImageForm = new FormData();
  invalidImageForm.set('status', 'In Progress');
  invalidImageForm.set('response', 'The repair is underway.');
  invalidImageForm.set('proof', new Blob(['not an image'], {type: 'image/png'}), 'proof.png');
  const invalidImageResponse = await request(`/api/complaints/${complaintId}/status`, {
    method: 'PATCH',
    headers: {Cookie: adminCookie},
    body: invalidImageForm,
  });
  assert.equal(invalidImageResponse.status, 400);
  assert.match((await invalidImageResponse.json()).error, /valid jpeg, png, or webp/i);

  const updateForm = new FormData();
  updateForm.set('status', 'Resolved');
  updateForm.set('response', 'The light was replaced.');
  updateForm.set('proof', new Blob([validPng], {type: 'image/png'}), 'proof.png');
  const updateResponse = await request(`/api/complaints/${complaintId}/status`, {
    method: 'PATCH',
    headers: {Cookie: adminCookie},
    body: updateForm,
  });
  assert.equal(updateResponse.status, 200, await updateResponse.clone().text());
  const updatedComplaint = (await updateResponse.json()).complaint;
  assert.equal(updatedComplaint.status, 'Resolved');
  assert.equal(updatedComplaint.history.length, 1);
  assert.equal(updatedComplaint.history[0].response, 'The light was replaced.');

  const studentComplaint = await request(`/api/complaints/${complaintId}`, {
    headers: {Cookie: studentCookie},
  });
  const visibleUpdate = (await studentComplaint.json()).complaint.history[0];
  assert.equal(visibleUpdate.status, 'Resolved');
  assert.equal(visibleUpdate.adminName, 'Test Admin');
  assert.ok(visibleUpdate.updatedAt);
  const evidenceResponse = await request(visibleUpdate.evidenceUrl, {
    headers: {Cookie: studentCookie},
  });
  assert.equal(evidenceResponse.status, 200);
  assert.equal(evidenceResponse.headers.get('content-type'), 'image/png');
  assert.ok((await evidenceResponse.arrayBuffer()).byteLength > 0);

  const notificationsResponse = await request('/api/notifications', {
    headers: {Cookie: studentCookie},
  });
  assert.equal(notificationsResponse.status, 200);
  const notifications = (await notificationsResponse.json()).notifications;
  assert.equal(notifications.length, 1);
  assert.match(notifications[0].message, /Resolved/);
  assert.equal((await request('/api/notifications', {
    headers: {Cookie: adminCookie},
  })).status, 403);
  assert.equal((await request(`/api/notifications/${notifications[0].id}/read`, {
    method: 'PATCH',
    headers: {Cookie: studentCookie},
  })).status, 204);
  assert.ok((await request('/api/notifications', {
    headers: {Cookie: studentCookie},
  }).then((response) => response.json())).notifications[0].readAt);

  const logoutResponse = await request('/api/auth/logout', {
    method: 'POST',
    headers: {Cookie: studentCookie},
  });
  assert.equal(logoutResponse.status, 204);
  assert.equal((await request('/api/complaints', {headers: {Cookie: studentCookie}})).status, 401);

  const preResetLogin = await request('/api/auth/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: 'student@example.test', password: 'student-test-password-12', role: 'student'}),
  });
  assert.equal(preResetLogin.status, 200);
  const preResetCookie = preResetLogin.headers.getSetCookie()[0].split(';')[0];

  const forgotResponse = await request('/api/auth/forgot-password', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: 'student@example.test'}),
  });
  assert.equal(forgotResponse.status, 200);
  const resetLink = sentEmails[0].text.match(/https?:\/\/\S+/)[0];
  const resetToken = new URL(resetLink).searchParams.get('reset');
  assert.ok(resetToken);
  const resetResponse = await request('/api/auth/reset-password', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({token: resetToken, password: 'student-new-password-12'}),
  });
  assert.equal(resetResponse.status, 200);
  assert.equal((await request('/api/complaints', {headers: {Cookie: preResetCookie}})).status, 401);
  assert.equal((await request('/api/auth/reset-password', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({token: resetToken, password: 'student-new-password-13'}),
  })).status, 400);
  assert.equal((await request('/api/auth/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: 'student@example.test', password: 'student-new-password-12', role: 'student'}),
  })).status, 200);
});
