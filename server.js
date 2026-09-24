const express = require('express');
const cookieSession = require('cookie-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const db = require('./db');
const storage = require('./storage');

const { readJson, writeJson } = db;

const app = express();
const PORT = process.env.PORT || 3000;

// Express 4 has no built-in handling for a rejected promise in an async route
// handler - left alone, that would crash the entire process on any
// unexpected error (a DB hiccup, a storage backend outage, ...), taking the
// whole site down for every user over one bad request. This wraps every
// async handler passed to app.get/post/put/delete so a rejection reaches the
// error-handling middleware at the bottom of this file instead of the
// process itself.
['get', 'post', 'put', 'delete'].forEach((method) => {
  const original = app[method].bind(app);
  app[method] = (routePath, ...handlers) => original(routePath, ...handlers.map((handler) => {
    if (handler.constructor.name !== 'AsyncFunction') return handler;
    return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  }));
});

const STUDENTS_FILE = 'students';
const PAIRINGS_FILE = 'pairings';
const ADMIN_CONFIG_FILE = 'admin-config';
const FORUM_POSTS_FILE = 'forum-posts';
const FORUM_REPLIES_FILE = 'forum-replies';
const RESOURCES_FILE = 'resources';
const EVENTS_FILE = 'events';
const POKES_FILE = 'pokes';
const REACTIONS_FILE = 'reactions';
const BANNER_FILE = 'banner';

const VALID_YEARS = ['part_ia', 'part_ib', 'part_ii', 'year_abroad', 'non_law'];
const VALID_CAREER_INTERESTS = ['undecided', 'commercial', 'bar', 'postgrad', 'escaping_law'];
const VALID_RESOURCE_PARTS = ['part_ia', 'part_ib', 'part_ii', 'general'];
const VALID_REACTION_TARGETS = ['post', 'reply', 'resource'];
const VALID_REACTION_EMOJIS = ['heart', 'thumbsup', 'thumbsdown', 'thinking'];
const ALLOWED_PHOTO_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
// Documents shared on the forum and the Resources page - notes, past papers, slides.
const ALLOWED_DOC_TYPES = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'image/jpeg': '.jpg',
  'image/png': '.png',
};
const MIME_BY_EXT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
};

// The real Cambridge Law Tripos paper catalogue, organised by Part. Compulsory
// papers are auto-assigned - everyone in that year takes them, no choice involved.
const PART_IA_COMPULSORY = ['Constitutional Law', 'Law of Tort', 'Civil Law', 'Criminal Law'];

const PART_IB_COMPULSORY = ['Law of Contract', 'Land Law'];
const PART_IB_OPTIONAL = [
  'Constitutional Law', 'Law of Tort', 'Advanced Civil Law', 'Administrative Law', 'Family Law',
  'Legal History', 'Criminology and Criminal Justice in Context', 'Criminal Procedure and Criminal Evidence',
  'Jurisprudence', 'International Law', 'Human Rights Law',
];

const PART_II_COMPULSORY = ['European Union Law', 'Equity'];
const PART_II_FULL_OPTIONAL = [
  'Criminal Law', 'Advanced Civil Law', 'Administrative Law', 'Family Law', 'Legal History',
  'Criminology and Criminal Justice in Context', 'Criminal Procedure and Criminal Evidence', 'Jurisprudence',
  'International Law', 'Human Rights Law', 'Competition Law', 'Commercial Law', 'Labour Law',
  'Intellectual Property', 'Company Law', 'Conflict of Laws',
];
const PART_II_HALF_PAPERS = [
  'Landlord and Tenant Law', 'Topics in European Legal History', 'Topics in Legal & Political Philosophy',
  'Animal Rights Law', 'Comparative Law', 'Advanced Torts', 'Historical Foundations of the British Constitution',
];
const PART_II_SEMINAR_PAPERS = [
  'Family in Society', 'Public Law', 'Select Issues in International Law',
  'Select Issues in Criminal Law and Criminal Justice', 'Tax Law and Policy',
];
const PART_II_OPTIONAL_ALL = [...PART_II_FULL_OPTIONAL, ...PART_II_HALF_PAPERS, ...PART_II_SEMINAR_PAPERS];

// Papers automatically assigned this year - no choice, everyone in that year has them.
function compulsorySittingFor(year) {
  if (year === 'part_ia') return PART_IA_COMPULSORY;
  if (year === 'part_ib') return PART_IB_COMPULSORY;
  if (year === 'part_ii') return PART_II_COMPULSORY;
  return [];
}

// Papers a student can additionally choose to be "sitting" this year, given their year.
function optionalSittingCatalogueFor(year) {
  if (year === 'part_ia') return []; // fully compulsory, nothing to choose
  if (year === 'part_ib') return PART_IB_OPTIONAL;
  if (year === 'part_ii') return PART_II_OPTIONAL_ALL;
  return null; // year_abroad / non_law: no fixed catalogue, free text instead
}

// Papers automatically counted as "taken" already, given their current year
// (everyone in Part IB has done Part IA; everyone in Part II has done both).
function compulsoryTakenFor(year) {
  if (year === 'part_ib') return PART_IA_COMPULSORY;
  if (year === 'part_ii') return [...PART_IA_COMPULSORY, ...PART_IB_COMPULSORY];
  return [];
}

// Papers a student can additionally choose as "taken", given their current year.
function optionalTakenCatalogueFor(year) {
  if (year === 'part_ib') return []; // Part IA has no optional papers
  if (year === 'part_ii') return PART_IB_OPTIONAL;
  return null; // part_ia / year_abroad / non_law
}

// Every real paper in a given Part, flattened - used to tag a Resources
// upload with which paper(s) it's about. Independent of any student's own
// sitting/taken record.
function allPapersCatalogueFor(part) {
  if (part === 'part_ia') return PART_IA_COMPULSORY;
  if (part === 'part_ib') return [...PART_IB_COMPULSORY, ...PART_IB_OPTIONAL];
  if (part === 'part_ii') return [...PART_II_COMPULSORY, ...PART_II_OPTIONAL_ALL];
  return [];
}

function sanitizePaperList(input, allowedList) {
  const items = Array.isArray(input) ? input : (input ? [input] : []);
  if (!allowedList) {
    // Free text path (year_abroad / non_law): accept a comma-separated string or array as-is.
    return items.flatMap((v) => String(v).split(',')).map((p) => p.trim()).filter(Boolean);
  }
  return items.map(String).filter((p) => allowedList.includes(p));
}

function buildPapersSitting(year, submittedOptional) {
  const compulsory = compulsorySittingFor(year);
  const optionalCatalogue = optionalSittingCatalogueFor(year);
  const optional = sanitizePaperList(submittedOptional, optionalCatalogue);
  return Array.from(new Set([...compulsory, ...optional]));
}

function buildPapersTaken(year, submittedOptional) {
  const compulsory = compulsoryTakenFor(year);
  const optionalCatalogue = optionalTakenCatalogueFor(year);
  const optional = sanitizePaperList(submittedOptional, optionalCatalogue);
  return Array.from(new Set([...compulsory, ...optional]));
}

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED_PHOTO_TYPES[file.mimetype])),
});

// Forum attachments and Resources uploads - notes, past papers, slides. Bigger
// size allowance than a profile photo since these are often scanned documents.
const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED_DOC_TYPES[file.mimetype])),
});

// multer's memoryStorage doesn't name the file - we generate the opaque name
// ourselves and hand the buffer to storage.js, which puts it on local disk or
// Vercel Blob depending on environment.
async function storeUploadedFile(file, typeMap) {
  if (!file) return { filename: null, originalName: null, size: null };
  const filename = crypto.randomUUID() + typeMap[file.mimetype];
  await storage.saveFile(file.buffer, filename, file.mimetype);
  return { filename, originalName: file.originalname, size: file.size };
}

function deletePhotoIfExists(filename) {
  storage.deleteStoredFile(filename);
}

function mimeForFilename(filename) {
  return MIME_BY_EXT[path.extname(filename).toLowerCase()] || 'application/octet-stream';
}

// Strips characters that could break out of the quoted Content-Disposition
// filename (user-supplied via their original upload filename).
function safeDownloadName(name, fallback) {
  const cleaned = String(name || '').replace(/[\r\n"]/g, '');
  return cleaned || fallback || 'file';
}

function nextId(items) {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

// Builds { heart: { count, reacted }, thumbsup: { ... }, ... } for one target,
// from the full reactions list - reacted is whether studentId (the viewer)
// has that reaction on this target, so the UI can highlight their own picks.
function reactionSummary(targetType, targetId, reactions, studentId) {
  const summary = {};
  VALID_REACTION_EMOJIS.forEach((emoji) => { summary[emoji] = { count: 0, reacted: false }; });
  reactions
    .filter((r) => r.targetType === targetType && r.targetId === targetId)
    .forEach((r) => {
      summary[r.emoji].count++;
      if (r.studentId === studentId) summary[r.emoji].reacted = true;
    });
  return summary;
}

async function deleteReactionsFor(targetType, targetId) {
  const reactions = await readJson(REACTIONS_FILE, []);
  await writeJson(REACTIONS_FILE, reactions.filter((r) => !(r.targetType === targetType && r.targetId === targetId)));
}

function stripPasswordHash({ passwordHash, ...rest }) {
  return rest;
}

if (!process.env.SESSION_SECRET && process.env.VERCEL) {
  console.warn('WARNING: SESSION_SECRET is not set. Sessions will not persist reliably in production - set it in your Vercel project settings.');
}

app.use(express.json());
app.use(cookieSession({
  name: 'session',
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  maxAge: 1000 * 60 * 60 * 8,
  httpOnly: true,
}));

function requireAdminPage(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  res.redirect('/admin-login.html');
}

function requireAdminApi(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  res.status(401).json({ error: 'Not logged in.' });
}

function requireMemberPage(req, res, next) {
  if (req.session && (req.session.isMember || req.session.isAdmin)) return next();
  res.redirect('/member-login.html');
}

function requireMemberApi(req, res, next) {
  if (req.session && (req.session.isMember || req.session.isAdmin)) return next();
  res.status(401).json({ error: 'Not logged in.' });
}

function requireStudentPage(req, res, next) {
  if (req.session && req.session.isMember && req.session.studentId) return next();
  res.redirect('/member-login.html');
}

function requireStudentApi(req, res, next) {
  if (req.session && req.session.isMember && req.session.studentId) return next();
  res.status(401).json({ error: 'Not logged in.' });
}

// --- Admin auth ---

app.post('/api/admin/login', async (req, res) => {
  const { password } = req.body;
  const config = await readJson(ADMIN_CONFIG_FILE, {});

  if (!config.passwordHash) {
    return res.status(500).json({ error: 'Admin password has not been set up yet. Run scripts/set-admin-password.js on the server.' });
  }

  if (!password || !bcrypt.compareSync(password, config.passwordHash)) {
    return res.status(401).json({ error: 'Incorrect password.' });
  }

  req.session.isAdmin = true;
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

// --- Member (student) auth ---

app.post('/api/login', async (req, res) => {
  const { crsid, password } = req.body;
  if (!crsid || !password) {
    return res.status(400).json({ error: 'CRSID and password are required.' });
  }

  const students = await readJson(STUDENTS_FILE, []);
  const crsidClean = String(crsid).trim().toLowerCase();
  const student = students.find((s) => s.crsid === crsidClean);

  if (!student || !bcrypt.compareSync(password, student.passwordHash)) {
    return res.status(401).json({ error: 'Incorrect CRSID or password.' });
  }

  req.session.isMember = true;
  req.session.studentId = student.id;
  res.json({ ok: true, name: student.name });
});

app.post('/api/logout', (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

app.get('/api/session', async (req, res) => {
  let name = null;
  if (req.session && req.session.isMember && req.session.studentId) {
    const students = await readJson(STUDENTS_FILE, []);
    const student = students.find((s) => s.id === req.session.studentId);
    name = student ? student.name : null;
  }
  res.json({
    isMember: !!(req.session && req.session.isMember),
    isAdmin: !!(req.session && req.session.isAdmin),
    name,
    studentId: (req.session && req.session.studentId) || null,
  });
});

// Public site-wide banner (e.g. "Welcome freshers!") - shown on every page,
// including logged-out ones, so no auth gate on the read. Only admin can set it.
app.get('/api/banner', async (req, res) => {
  const banner = await readJson(BANNER_FILE, { text: '' });
  res.json({ text: banner.text || '' });
});

app.post('/api/banner', requireAdminApi, async (req, res) => {
  const text = req.body.text ? String(req.body.text).trim() : '';
  await writeJson(BANNER_FILE, { text, updatedAt: new Date().toISOString() });
  res.json({ ok: true });
});

// Public - needed on the sign-up form before a student has an account.
app.get('/api/papers-catalogue', (req, res) => {
  res.json({
    partIaCompulsory: PART_IA_COMPULSORY,
    partIbCompulsory: PART_IB_COMPULSORY,
    partIbOptional: PART_IB_OPTIONAL,
    partIiCompulsory: PART_II_COMPULSORY,
    partIiFullOptional: PART_II_FULL_OPTIONAL,
    partIiHalf: PART_II_HALF_PAPERS,
    partIiSeminar: PART_II_SEMINAR_PAPERS,
  });
});

// --- Protected pages (kept out of the public/ static folder) ---

// Force a real reload on every navigation - never let the browser silently
// show a stale cached copy of a page after we've shipped a fix to it.
function sendProtectedPage(res, filename) {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'protected', filename));
}

app.get('/admin.html', requireAdminPage, (req, res) => {
  sendProtectedPage(res, 'admin.html');
});

app.get('/directory.html', requireMemberPage, (req, res) => {
  sendProtectedPage(res, 'directory.html');
});

app.get('/profile.html', requireStudentPage, (req, res) => {
  sendProtectedPage(res, 'profile.html');
});

app.get('/forum.html', requireMemberPage, (req, res) => {
  sendProtectedPage(res, 'forum.html');
});

app.get('/forum-post.html', requireMemberPage, (req, res) => {
  sendProtectedPage(res, 'forum-post.html');
});

// Folded into Tripos Resources > For Freshers - kept as a redirect for any old links.
app.get('/freshers-guide.html', requireMemberPage, (req, res) => {
  res.redirect('/resources.html');
});

app.get('/resources.html', requireMemberPage, (req, res) => {
  sendProtectedPage(res, 'resources.html');
});

app.get('/calendar.html', requireMemberPage, (req, res) => {
  sendProtectedPage(res, 'calendar.html');
});

app.get('/leaderboard.html', requireMemberPage, (req, res) => {
  sendProtectedPage(res, 'leaderboard.html');
});

// no-cache (not no-store) so browsers always revalidate with the server
// instead of trusting a stale copy - .js files here (e.g. committee-data.js)
// change occasionally and a phone holding an old cached copy indefinitely
// was showing outdated committee info without any request even going out.
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.js')) res.set('Cache-Control', 'no-cache');
  },
}));

// Profile photos are behind login too, same as everything else in the
// directory. Looked up by student ID (not a raw filename) so the storage
// backend - local disk or Vercel Blob - stays fully opaque to the client.
app.get('/api/photo/:studentId', requireMemberApi, async (req, res) => {
  const id = Number(req.params.studentId);
  const students = await readJson(STUDENTS_FILE, []);
  const student = students.find((s) => s.id === id);
  if (!student || !student.photoFilename) return res.status(404).end();

  const buffer = await storage.readStoredFile(student.photoFilename);
  if (!buffer) return res.status(404).end();
  res.set('Content-Type', mimeForFilename(student.photoFilename));
  res.send(buffer);
});

app.get('/api/forum/attachment/post/:id', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const posts = await readJson(FORUM_POSTS_FILE, []);
  const post = posts.find((p) => p.id === id);
  if (!post || !post.attachmentFilename) return res.status(404).end();

  const buffer = await storage.readStoredFile(post.attachmentFilename);
  if (!buffer) return res.status(404).end();
  res.set('Content-Type', mimeForFilename(post.attachmentFilename));
  res.set('Content-Disposition', `attachment; filename="${safeDownloadName(post.attachmentOriginalName, post.attachmentFilename)}"`);
  res.send(buffer);
});

app.get('/api/forum/attachment/reply/:id', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const reply = replies.find((r) => r.id === id);
  if (!reply || !reply.attachmentFilename) return res.status(404).end();

  const buffer = await storage.readStoredFile(reply.attachmentFilename);
  if (!buffer) return res.status(404).end();
  res.set('Content-Type', mimeForFilename(reply.attachmentFilename));
  res.set('Content-Disposition', `attachment; filename="${safeDownloadName(reply.attachmentOriginalName, reply.attachmentFilename)}"`);
  res.send(buffer);
});

// --- Students ---

app.get('/api/students', requireMemberApi, async (req, res) => {
  const students = await readJson(STUDENTS_FILE, []);
  const { paper, year } = req.query;

  let filtered = students.filter((s) => !s.hideFromDirectory);
  if (paper) {
    const needle = paper.toLowerCase();
    filtered = filtered.filter((s) =>
      s.papersTaken.some((p) => p.toLowerCase().includes(needle)) ||
      s.papersSitting.some((p) => p.toLowerCase().includes(needle))
    );
  }
  if (year) {
    filtered = filtered.filter((s) => s.year === year);
  }

  // Password hash never leaves the server. CRSID is shown - it doubles as an email handle.
  const directoryFields = filtered.map(({ id, name, crsid, year, papersTaken, papersSitting, bio, needs, contactPreference, openToQuestions, careerInterest, photoFilename }) => ({
    id, name, crsid, year, papersTaken, papersSitting, bio, needs, contactPreference, openToQuestions, careerInterest, photoFilename
  }));

  res.json(directoryFields);
});

app.post('/api/signup', photoUpload.single('photo'), async (req, res) => {
  const { name, crsid, password, year, papersTaken, papersSitting, bio, needs, contactPreference, openToQuestions, careerInterest, hideFromDirectory } = req.body;

  if (!name || !crsid || !password || !year) {
    return res.status(400).json({ error: 'Missing required fields.' });
  }
  if (!VALID_YEARS.includes(year)) {
    return res.status(400).json({ error: 'Invalid year.' });
  }
  if (careerInterest && !VALID_CAREER_INTERESTS.includes(careerInterest)) {
    return res.status(400).json({ error: 'Invalid career interest.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const students = await readJson(STUDENTS_FILE, []);
  const crsidClean = String(crsid).trim().toLowerCase();

  if (students.some((s) => s.crsid === crsidClean)) {
    return res.status(409).json({ error: 'That CRSID is already registered. Log in instead.' });
  }

  const uploaded = await storeUploadedFile(req.file, ALLOWED_PHOTO_TYPES);

  const student = {
    id: nextId(students),
    name: String(name).trim(),
    crsid: crsidClean,
    passwordHash: bcrypt.hashSync(String(password), 12),
    year,
    papersSitting: buildPapersSitting(year, papersSitting),
    papersTaken: buildPapersTaken(year, papersTaken),
    bio: bio ? String(bio).trim() : '',
    needs: needs ? String(needs).trim() : '',
    contactPreference: contactPreference ? String(contactPreference).trim() : `${crsidClean}@cam.ac.uk`,
    openToQuestions: openToQuestions === true || openToQuestions === 'true' || openToQuestions === 'on',
    careerInterest: VALID_CAREER_INTERESTS.includes(careerInterest) ? careerInterest : 'undecided',
    hideFromDirectory: hideFromDirectory === true || hideFromDirectory === 'true' || hideFromDirectory === 'on',
    photoFilename: uploaded.filename,
    createdAt: new Date().toISOString(),
  };

  students.push(student);
  await writeJson(STUDENTS_FILE, students);

  req.session.isMember = true;
  req.session.studentId = student.id;

  res.status(201).json({ ok: true, id: student.id });
});

// --- Student's own profile (edit what appears in the directory) ---

app.get('/api/profile', requireStudentApi, async (req, res) => {
  const students = await readJson(STUDENTS_FILE, []);
  const student = students.find((s) => s.id === req.session.studentId);
  if (!student) return res.status(404).json({ error: 'Profile not found.' });
  res.json(stripPasswordHash(student));
});

app.put('/api/profile', requireStudentApi, photoUpload.single('photo'), async (req, res) => {
  const { name, year, papersTaken, papersSitting, bio, needs, contactPreference, openToQuestions, careerInterest, hideFromDirectory, removePhoto } = req.body;

  if (!name || !year) {
    return res.status(400).json({ error: 'Missing required fields.' });
  }
  if (!VALID_YEARS.includes(year)) {
    return res.status(400).json({ error: 'Invalid year.' });
  }
  if (!VALID_CAREER_INTERESTS.includes(careerInterest)) {
    return res.status(400).json({ error: 'Invalid career interest.' });
  }

  const students = await readJson(STUDENTS_FILE, []);
  const index = students.findIndex((s) => s.id === req.session.studentId);
  if (index === -1) return res.status(404).json({ error: 'Profile not found.' });

  const existing = students[index];

  let photoFilename = existing.photoFilename;
  if (req.file) {
    deletePhotoIfExists(existing.photoFilename);
    const uploaded = await storeUploadedFile(req.file, ALLOWED_PHOTO_TYPES);
    photoFilename = uploaded.filename;
  } else if (removePhoto === 'true' || removePhoto === true) {
    deletePhotoIfExists(existing.photoFilename);
    photoFilename = null;
  }

  students[index] = {
    ...existing,
    name: String(name).trim(),
    year,
    papersSitting: buildPapersSitting(year, papersSitting),
    papersTaken: buildPapersTaken(year, papersTaken),
    bio: bio ? String(bio).trim() : '',
    needs: needs ? String(needs).trim() : '',
    contactPreference: contactPreference ? String(contactPreference).trim() : `${existing.crsid}@cam.ac.uk`,
    openToQuestions: openToQuestions === true || openToQuestions === 'true' || openToQuestions === 'on',
    careerInterest,
    hideFromDirectory: hideFromDirectory === true || hideFromDirectory === 'true' || hideFromDirectory === 'on',
    photoFilename,
  };

  await writeJson(STUDENTS_FILE, students);
  res.json({ ok: true });
});

// --- Admin: full listing (includes CRSID, excludes password hashes) ---

app.get('/api/admin/students', requireAdminApi, async (req, res) => {
  res.json((await readJson(STUDENTS_FILE, [])).map(stripPasswordHash));
});

app.delete('/api/admin/students/:id', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const students = await readJson(STUDENTS_FILE, []);
  const removed = students.find((s) => s.id === id);
  if (removed) deletePhotoIfExists(removed.photoFilename);
  await writeJson(STUDENTS_FILE, students.filter((s) => s.id !== id));
  res.json({ ok: true });
});

// A student who forgets their password has no self-service reset (no email
// sending is set up). The protocol is: they contact the admin, who sets a new
// password for them here and tells them what it is out of band.
app.post('/api/admin/students/:id/reset-password', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const { password } = req.body;

  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const students = await readJson(STUDENTS_FILE, []);
  const index = students.findIndex((s) => s.id === id);
  if (index === -1) return res.status(404).json({ error: 'Student not found.' });

  students[index].passwordHash = bcrypt.hashSync(String(password), 12);
  await writeJson(STUDENTS_FILE, students);

  res.json({ ok: true });
});

// --- Pairings ---

app.get('/api/pairings', requireAdminApi, async (req, res) => {
  const pairings = await readJson(PAIRINGS_FILE, []);
  const students = (await readJson(STUDENTS_FILE, [])).map(stripPasswordHash);
  const byId = Object.fromEntries(students.map((s) => [s.id, s]));

  const enriched = pairings.map((p) => ({
    ...p,
    studentA: byId[p.studentAId] || null,
    studentB: byId[p.studentBId] || null,
  }));

  res.json(enriched);
});

app.post('/api/pairings', requireAdminApi, async (req, res) => {
  const { studentAId, studentBId, note } = req.body;
  if (!studentAId || !studentBId) {
    return res.status(400).json({ error: 'Both students are required.' });
  }

  const pairings = await readJson(PAIRINGS_FILE, []);
  const pairing = {
    id: nextId(pairings),
    studentAId: Number(studentAId),
    studentBId: Number(studentBId),
    note: note ? String(note).trim() : '',
    createdAt: new Date().toISOString(),
  };
  pairings.push(pairing);
  await writeJson(PAIRINGS_FILE, pairings);

  res.status(201).json({ ok: true, id: pairing.id });
});

app.delete('/api/pairings/:id', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const pairings = (await readJson(PAIRINGS_FILE, [])).filter((p) => p.id !== id);
  await writeJson(PAIRINGS_FILE, pairings);
  res.json({ ok: true });
});

// --- Forum ---

// Validates an optional "link a resource" reference from a forum post/reply
// form - returns the resource's id if it exists, or null if none was given.
// Throws a plain object with a status/error the route can respond with.
async function resolveResourceLink(resourceId) {
  if (!resourceId) return null;
  const resources = await readJson(RESOURCES_FILE, []);
  const resource = resources.find((r) => r.id === Number(resourceId));
  if (!resource) {
    throw { status: 400, error: 'That resource could not be found.' };
  }
  return resource.id;
}

function linkedResourceSummary(resourceId, resourcesById) {
  if (!resourceId) return null;
  const r = resourcesById[resourceId];
  if (!r) return null;
  return { id: r.id, title: r.title, part: r.part };
}

function authorSummary(studentId, isAnonymous, studentsById, session) {
  const student = studentsById[studentId];
  if (!student) return { id: null, name: 'Deleted user', photoFilename: null, isAnonymous: false };

  const canSeeIdentity = !isAnonymous || session.isAdmin || session.studentId === studentId;
  if (!canSeeIdentity) {
    return { id: null, name: 'Anonymous', photoFilename: null, isAnonymous: true };
  }
  return { id: student.id, name: student.name, photoFilename: student.photoFilename, isAnonymous: !!isAnonymous };
}

app.get('/api/forum/posts', requireMemberApi, async (req, res) => {
  const posts = await readJson(FORUM_POSTS_FILE, []);
  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const students = await readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));
  const resourcesById = Object.fromEntries((await readJson(RESOURCES_FILE, [])).map((r) => [r.id, r]));
  const reactions = await readJson(REACTIONS_FILE, []);

  const enriched = posts
    .map((post) => ({
      id: post.id,
      title: post.title,
      body: post.body,
      author: authorSummary(post.studentId, post.anonymous, studentsById, req.session),
      createdAt: post.createdAt,
      replyCount: replies.filter((r) => r.postId === post.id).length,
      canDelete: req.session.isAdmin || post.studentId === req.session.studentId,
      attachmentFilename: post.attachmentFilename || null,
      attachmentOriginalName: post.attachmentOriginalName || null,
      linkedResource: linkedResourceSummary(post.resourceId, resourcesById),
      reactions: reactionSummary('post', post.id, reactions, req.session.studentId),
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json(enriched);
});

app.get('/api/forum/posts/:id', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const posts = await readJson(FORUM_POSTS_FILE, []);
  const post = posts.find((p) => p.id === id);
  if (!post) return res.status(404).json({ error: 'Question not found.' });

  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const students = await readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));
  const resourcesById = Object.fromEntries((await readJson(RESOURCES_FILE, [])).map((r) => [r.id, r]));
  const reactions = await readJson(REACTIONS_FILE, []);

  const postReplies = replies
    .filter((r) => r.postId === id)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .map((r) => ({
      id: r.id,
      body: r.body,
      author: authorSummary(r.studentId, r.anonymous, studentsById, req.session),
      createdAt: r.createdAt,
      canDelete: req.session.isAdmin || r.studentId === req.session.studentId,
      attachmentFilename: r.attachmentFilename || null,
      attachmentOriginalName: r.attachmentOriginalName || null,
      linkedResource: linkedResourceSummary(r.resourceId, resourcesById),
      reactions: reactionSummary('reply', r.id, reactions, req.session.studentId),
    }));

  res.json({
    id: post.id,
    title: post.title,
    body: post.body,
    author: authorSummary(post.studentId, post.anonymous, studentsById, req.session),
    createdAt: post.createdAt,
    canDelete: req.session.isAdmin || post.studentId === req.session.studentId,
    attachmentFilename: post.attachmentFilename || null,
    attachmentOriginalName: post.attachmentOriginalName || null,
    linkedResource: linkedResourceSummary(post.resourceId, resourcesById),
    reactions: reactionSummary('post', post.id, reactions, req.session.studentId),
    replies: postReplies,
  });
});

app.post('/api/forum/posts', requireStudentApi, fileUpload.single('attachment'), async (req, res) => {
  const { title, body, anonymous, resourceId } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'A title is required.' });
  }

  let linkedResourceId;
  try {
    linkedResourceId = await resolveResourceLink(resourceId);
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.error || 'Invalid resource link.' });
  }

  const uploaded = await storeUploadedFile(req.file, ALLOWED_DOC_TYPES);

  const posts = await readJson(FORUM_POSTS_FILE, []);
  const post = {
    id: nextId(posts),
    studentId: req.session.studentId,
    title: String(title).trim(),
    body: body ? String(body).trim() : '',
    anonymous: anonymous === true || anonymous === 'true' || anonymous === 'on',
    attachmentFilename: uploaded.filename,
    attachmentOriginalName: uploaded.originalName,
    resourceId: linkedResourceId,
    createdAt: new Date().toISOString(),
  };
  posts.push(post);
  await writeJson(FORUM_POSTS_FILE, posts);

  res.status(201).json({ ok: true, id: post.id });
});

app.delete('/api/forum/posts/:id', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const posts = await readJson(FORUM_POSTS_FILE, []);
  const post = posts.find((p) => p.id === id);
  if (!post) return res.status(404).json({ error: 'Question not found.' });

  if (!req.session.isAdmin && post.studentId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only delete your own questions.' });
  }

  deletePhotoIfExists(post.attachmentFilename);
  await writeJson(FORUM_POSTS_FILE, posts.filter((p) => p.id !== id));
  await deleteReactionsFor('post', id);

  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const repliesToDelete = replies.filter((r) => r.postId === id);
  repliesToDelete.forEach((r) => deletePhotoIfExists(r.attachmentFilename));
  await writeJson(FORUM_REPLIES_FILE, replies.filter((r) => r.postId !== id));
  await Promise.all(repliesToDelete.map((r) => deleteReactionsFor('reply', r.id)));

  res.json({ ok: true });
});

app.post('/api/forum/posts/:id/replies', requireStudentApi, fileUpload.single('attachment'), async (req, res) => {
  const postId = Number(req.params.id);
  const posts = await readJson(FORUM_POSTS_FILE, []);
  if (!posts.some((p) => p.id === postId)) {
    return res.status(404).json({ error: 'Question not found.' });
  }

  const { body, anonymous, resourceId } = req.body;
  if (!body) {
    return res.status(400).json({ error: 'A reply body is required.' });
  }

  let linkedResourceId;
  try {
    linkedResourceId = await resolveResourceLink(resourceId);
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.error || 'Invalid resource link.' });
  }

  const uploaded = await storeUploadedFile(req.file, ALLOWED_DOC_TYPES);

  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const reply = {
    id: nextId(replies),
    postId,
    studentId: req.session.studentId,
    body: String(body).trim(),
    anonymous: anonymous === true || anonymous === 'true' || anonymous === 'on',
    attachmentFilename: uploaded.filename,
    attachmentOriginalName: uploaded.originalName,
    resourceId: linkedResourceId,
    createdAt: new Date().toISOString(),
  };
  replies.push(reply);
  await writeJson(FORUM_REPLIES_FILE, replies);

  res.status(201).json({ ok: true, id: reply.id });
});

app.delete('/api/forum/replies/:id', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const reply = replies.find((r) => r.id === id);
  if (!reply) return res.status(404).json({ error: 'Reply not found.' });

  if (!req.session.isAdmin && reply.studentId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only delete your own replies.' });
  }

  deletePhotoIfExists(reply.attachmentFilename);
  await writeJson(FORUM_REPLIES_FILE, replies.filter((r) => r.id !== id));
  await deleteReactionsFor('reply', id);
  res.json({ ok: true });
});

// --- Resources (shared files, organised by Part) ---

app.get('/api/resources', requireMemberApi, async (req, res) => {
  const resources = await readJson(RESOURCES_FILE, []);
  const students = await readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

  const reactions = await readJson(REACTIONS_FILE, []);

  const enriched = resources
    .map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description || '',
      part: r.part,
      papers: r.papers || [],
      filename: r.filename,
      originalName: r.originalName,
      fileSize: r.fileSize,
      uploaderName: studentsById[r.studentId] ? studentsById[r.studentId].name : 'Deleted user',
      createdAt: r.createdAt,
      canDelete: req.session.isAdmin || r.studentId === req.session.studentId,
      reactions: reactionSummary('resource', r.id, reactions, req.session.studentId),
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json(enriched);
});

// Previewable types (PDF, image, plain text) get an inline disposition so the
// browser renders them in a new tab instead of downloading; other types
// (Word/PowerPoint) fall through to whatever the browser does with them.
const INLINE_PREVIEWABLE_EXTS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.txt']);

app.get('/api/resources/:id/view', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const resources = await readJson(RESOURCES_FILE, []);
  const resource = resources.find((r) => r.id === id);
  if (!resource) return res.status(404).end();
  if (!INLINE_PREVIEWABLE_EXTS.has(path.extname(resource.filename).toLowerCase())) {
    return res.status(415).json({ error: 'This file type has no preview - download it instead.' });
  }

  const buffer = await storage.readStoredFile(resource.filename);
  if (!buffer) return res.status(404).end();
  res.set('Content-Type', mimeForFilename(resource.filename));
  res.set('Content-Disposition', `inline; filename="${safeDownloadName(resource.originalName, resource.filename)}"`);
  res.send(buffer);
});

app.get('/api/resources/:id/download', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const resources = await readJson(RESOURCES_FILE, []);
  const resource = resources.find((r) => r.id === id);
  if (!resource) return res.status(404).end();

  const buffer = await storage.readStoredFile(resource.filename);
  if (!buffer) return res.status(404).end();
  res.set('Content-Type', mimeForFilename(resource.filename));
  res.set('Content-Disposition', `attachment; filename="${safeDownloadName(resource.originalName, resource.filename)}"`);
  res.send(buffer);
});

app.post('/api/resources', requireStudentApi, fileUpload.single('file'), async (req, res) => {
  const { title, description, part, papers } = req.body;
  if (!title || !part || !VALID_RESOURCE_PARTS.includes(part)) {
    return res.status(400).json({ error: !title || !part ? 'A title and Part are both required.' : 'Invalid Part.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'A file is required.' });
  }

  const uploaded = await storeUploadedFile(req.file, ALLOWED_DOC_TYPES);

  const resources = await readJson(RESOURCES_FILE, []);
  const resource = {
    id: nextId(resources),
    studentId: req.session.studentId,
    title: String(title).trim(),
    description: description ? String(description).trim() : '',
    part,
    papers: part === 'general' ? [] : sanitizePaperList(papers, allPapersCatalogueFor(part)),
    filename: uploaded.filename,
    originalName: uploaded.originalName,
    fileSize: uploaded.size,
    createdAt: new Date().toISOString(),
  };
  resources.push(resource);
  await writeJson(RESOURCES_FILE, resources);

  res.status(201).json({ ok: true, id: resource.id });
});

app.delete('/api/resources/:id', requireMemberApi, async (req, res) => {
  const id = Number(req.params.id);
  const resources = await readJson(RESOURCES_FILE, []);
  const resource = resources.find((r) => r.id === id);
  if (!resource) return res.status(404).json({ error: 'Resource not found.' });

  if (!req.session.isAdmin && resource.studentId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only delete your own uploads.' });
  }

  deletePhotoIfExists(resource.filename);
  await writeJson(RESOURCES_FILE, resources.filter((r) => r.id !== id));
  await deleteReactionsFor('resource', id);
  res.json({ ok: true });
});

// --- Reactions (emoji reactions on forum posts/replies and resources) ---

app.post('/api/reactions', requireStudentApi, async (req, res) => {
  const { targetType, emoji } = req.body;
  const targetId = Number(req.body.targetId);

  if (!VALID_REACTION_TARGETS.includes(targetType) || !VALID_REACTION_EMOJIS.includes(emoji) || !targetId) {
    return res.status(400).json({ error: 'Invalid reaction.' });
  }

  const targetFile = targetType === 'post' ? FORUM_POSTS_FILE : targetType === 'reply' ? FORUM_REPLIES_FILE : RESOURCES_FILE;
  const targets = await readJson(targetFile, []);
  if (!targets.some((t) => t.id === targetId)) {
    return res.status(404).json({ error: 'That no longer exists.' });
  }

  const reactions = await readJson(REACTIONS_FILE, []);
  const existingIndex = reactions.findIndex((r) =>
    r.targetType === targetType && r.targetId === targetId && r.studentId === req.session.studentId && r.emoji === emoji);

  let added;
  if (existingIndex === -1) {
    reactions.push({
      id: nextId(reactions),
      targetType,
      targetId,
      studentId: req.session.studentId,
      emoji,
      createdAt: new Date().toISOString(),
    });
    added = true;
  } else {
    reactions.splice(existingIndex, 1);
    added = false;
  }
  await writeJson(REACTIONS_FILE, reactions);

  res.json({ ok: true, added });
});

// --- Calendar (admin-managed events) ---

app.get('/api/events', requireMemberApi, async (req, res) => {
  const events = await readJson(EVENTS_FILE, []);
  res.json(events.sort((a, b) => a.date.localeCompare(b.date)));
});

app.post('/api/events', requireAdminApi, async (req, res) => {
  const { title, date, description } = req.body;
  if (!title || !date) {
    return res.status(400).json({ error: 'A title and date are both required.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Invalid date.' });
  }

  const events = await readJson(EVENTS_FILE, []);
  const event = {
    id: nextId(events),
    title: String(title).trim(),
    date,
    description: description ? String(description).trim() : '',
    createdAt: new Date().toISOString(),
  };
  events.push(event);
  await writeJson(EVENTS_FILE, events);

  res.status(201).json({ ok: true, id: event.id });
});

app.put('/api/events/:id', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const { title, date, description } = req.body;
  if (!title || !date) {
    return res.status(400).json({ error: 'A title and date are both required.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Invalid date.' });
  }

  const events = await readJson(EVENTS_FILE, []);
  const index = events.findIndex((e) => e.id === id);
  if (index === -1) return res.status(404).json({ error: 'Event not found.' });

  events[index] = { ...events[index], title: String(title).trim(), date, description: description ? String(description).trim() : '' };
  await writeJson(EVENTS_FILE, events);
  res.json({ ok: true });
});

app.delete('/api/events/:id', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const events = await readJson(EVENTS_FILE, []);
  if (!events.some((e) => e.id === id)) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  await writeJson(EVENTS_FILE, events.filter((e) => e.id !== id));
  res.json({ ok: true });
});

// --- Pokes (a fun, content-free "thinking of you" nudge between students) ---

app.get('/api/pokes', requireStudentApi, async (req, res) => {
  const pokes = await readJson(POKES_FILE, []);
  const students = await readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

  // Undismissed only - this feeds the banner/popup, not the permanent leaderboard record.
  const received = pokes
    .filter((p) => p.toId === req.session.studentId && !p.dismissed)
    .map((p) => ({
      id: p.id,
      fromId: p.fromId,
      fromName: studentsById[p.fromId] ? studentsById[p.fromId].name : 'Someone who has since left',
      createdAt: p.createdAt,
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json(received);
});

app.post('/api/pokes', requireStudentApi, async (req, res) => {
  const toId = Number(req.body.toId);
  if (!toId) {
    return res.status(400).json({ error: 'Who do you want to send grifflove to?' });
  }
  if (toId === req.session.studentId) {
    return res.status(400).json({ error: "You can't send yourself grifflove." });
  }

  const students = await readJson(STUDENTS_FILE, []);
  if (!students.some((s) => s.id === toId)) {
    return res.status(404).json({ error: 'That student could not be found.' });
  }

  const pokes = await readJson(POKES_FILE, []);
  if (pokes.some((p) => p.fromId === req.session.studentId && p.toId === toId && !p.dismissed)) {
    return res.status(409).json({ error: "You've already sent them grifflove - wait for them to respond." });
  }

  const poke = {
    id: nextId(pokes),
    fromId: req.session.studentId,
    toId,
    dismissed: false,
    createdAt: new Date().toISOString(),
  };
  pokes.push(poke);
  await writeJson(POKES_FILE, pokes);

  res.status(201).json({ ok: true, id: poke.id });
});

// Marks a received grifflove as seen/handled - kept on record (not deleted) so
// it still counts on the leaderboard; only the pending banner/popup hide it.
app.post('/api/pokes/:id/dismiss', requireStudentApi, async (req, res) => {
  const id = Number(req.params.id);
  const pokes = await readJson(POKES_FILE, []);
  const poke = pokes.find((p) => p.id === id);
  if (!poke) return res.status(404).json({ error: 'Grifflove not found.' });

  if (poke.toId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only dismiss grifflove sent to you.' });
  }

  poke.dismissed = true;
  await writeJson(POKES_FILE, pokes);
  res.json({ ok: true });
});

// --- Leaderboards ---

app.get('/api/leaderboard/contributions', requireMemberApi, async (req, res) => {
  const posts = await readJson(FORUM_POSTS_FILE, []);
  const replies = await readJson(FORUM_REPLIES_FILE, []);
  const students = await readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

  // Anonymous posts/replies are excluded entirely - counting them here would
  // out who's behind an anonymous post via their leaderboard total going up.
  const counts = {};
  posts.forEach((p) => {
    if (p.anonymous) return;
    if (!counts[p.studentId]) counts[p.studentId] = { posts: 0, replies: 0 };
    counts[p.studentId].posts++;
  });
  replies.forEach((r) => {
    if (r.anonymous) return;
    if (!counts[r.studentId]) counts[r.studentId] = { posts: 0, replies: 0 };
    counts[r.studentId].replies++;
  });

  // A deleted member is no longer part of the network, so they shouldn't hold
  // a rank. Their posts stay in the forum attributed to 'Deleted user', but
  // they drop off the ranking rather than sitting in it as a ghost row.
  const rows = Object.entries(counts)
    .filter(([studentId]) => studentsById[studentId])
    .map(([studentId, c]) => ({
      studentId: Number(studentId),
      name: studentsById[studentId].name,
      posts: c.posts,
      replies: c.replies,
      total: c.posts + c.replies,
    }))
    .sort((a, b) => b.total - a.total);

  res.json(rows);
});

app.get('/api/leaderboard/grifflove', requireMemberApi, async (req, res) => {
  const pokes = await readJson(POKES_FILE, []);
  const students = await readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

  const sentCounts = {};
  const receivedCounts = {};
  pokes.forEach((p) => {
    sentCounts[p.fromId] = (sentCounts[p.fromId] || 0) + 1;
    receivedCounts[p.toId] = (receivedCounts[p.toId] || 0) + 1;
  });

  // Deleted members drop off this ranking too - see the note above.
  const toRows = (counts) => Object.entries(counts)
    .filter(([id]) => studentsById[id])
    .map(([id, count]) => ({ studentId: Number(id), name: studentsById[id].name, count }))
    .sort((a, b) => b.count - a.count);

  res.json({ sent: toRows(sentCounts), received: toRows(receivedCounts) });
});

// Last resort: any error that reaches here (including ones caught by the
// async-handler wrapper above) gets a clean JSON response instead of
// crashing the server or hanging the request.
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// Vercel invokes the exported app directly per-request rather than listening
// on a port itself - only bind a real listener when run locally.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Cranworth Network running at http://localhost:${PORT}`);
  });
}

module.exports = app;
