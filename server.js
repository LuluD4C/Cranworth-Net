const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const STUDENTS_FILE = path.join(__dirname, 'data', 'students.json');
const PAIRINGS_FILE = path.join(__dirname, 'data', 'pairings.json');
const ADMIN_CONFIG_FILE = path.join(__dirname, 'data', 'admin-config.json');
const FORUM_POSTS_FILE = path.join(__dirname, 'data', 'forum-posts.json');
const FORUM_REPLIES_FILE = path.join(__dirname, 'data', 'forum-replies.json');
const RESOURCES_FILE = path.join(__dirname, 'data', 'resources.json');
const EVENTS_FILE = path.join(__dirname, 'data', 'events.json');
const POKES_FILE = path.join(__dirname, 'data', 'pokes.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

const VALID_YEARS = ['part_ia', 'part_ib', 'part_ii', 'year_abroad', 'non_law'];
const VALID_CAREER_INTERESTS = ['undecided', 'commercial', 'bar', 'postgrad', 'escaping_law'];
const VALID_RESOURCE_PARTS = ['part_ia', 'part_ib', 'part_ii', 'general'];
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

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const photoUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + ALLOWED_PHOTO_TYPES[file.mimetype]),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED_PHOTO_TYPES[file.mimetype])),
});

// Forum attachments and Resources uploads - notes, past papers, slides. Bigger
// size allowance than a profile photo since these are often scanned documents.
const fileUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + ALLOWED_DOC_TYPES[file.mimetype]),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED_DOC_TYPES[file.mimetype])),
});

function deletePhotoIfExists(filename) {
  if (!filename) return;
  const filePath = path.join(UPLOADS_DIR, filename);
  fs.unlink(filePath, () => {});
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function nextId(items) {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function stripPasswordHash({ passwordHash, ...rest }) {
  return rest;
}

app.use(express.json());
app.use(session({
  secret: crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 8 },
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

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  const config = readJson(ADMIN_CONFIG_FILE, {});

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
  req.session.destroy(() => res.json({ ok: true }));
});

// --- Member (student) auth ---

app.post('/api/login', (req, res) => {
  const { crsid, password } = req.body;
  if (!crsid || !password) {
    return res.status(400).json({ error: 'CRSID and password are required.' });
  }

  const students = readJson(STUDENTS_FILE, []);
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
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/session', (req, res) => {
  let name = null;
  if (req.session && req.session.isMember && req.session.studentId) {
    const students = readJson(STUDENTS_FILE, []);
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

app.use(express.static(path.join(__dirname, 'public')));

// Profile photos are behind login too, same as everything else in the directory.
app.get('/api/photo/:filename', requireMemberApi, (req, res) => {
  const { filename } = req.params;
  if (!/^[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
    return res.status(400).end();
  }
  res.sendFile(path.join(UPLOADS_DIR, filename), (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// Forum attachments and Resources files - one shared, authenticated download
// route. ?name= sets the downloaded filename; the on-disk name is always a
// random UUID, validated below, so it can't be used to read anything else.
app.get('/api/file/:filename', requireMemberApi, (req, res) => {
  const { filename } = req.params;
  if (!/^[a-f0-9-]+\.(pdf|docx?|pptx?|txt|jpe?g|png|webp)$/i.test(filename)) {
    return res.status(400).end();
  }
  const downloadName = req.query.name ? String(req.query.name) : filename;
  res.download(path.join(UPLOADS_DIR, filename), downloadName, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// --- Students ---

app.get('/api/students', requireMemberApi, (req, res) => {
  const students = readJson(STUDENTS_FILE, []);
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

app.post('/api/signup', photoUpload.single('photo'), (req, res) => {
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

  const students = readJson(STUDENTS_FILE, []);
  const crsidClean = String(crsid).trim().toLowerCase();

  if (students.some((s) => s.crsid === crsidClean)) {
    return res.status(409).json({ error: 'That CRSID is already registered. Log in instead.' });
  }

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
    photoFilename: req.file ? req.file.filename : null,
    createdAt: new Date().toISOString(),
  };

  students.push(student);
  writeJson(STUDENTS_FILE, students);

  req.session.isMember = true;
  req.session.studentId = student.id;

  res.status(201).json({ ok: true, id: student.id });
});

// --- Student's own profile (edit what appears in the directory) ---

app.get('/api/profile', requireStudentApi, (req, res) => {
  const students = readJson(STUDENTS_FILE, []);
  const student = students.find((s) => s.id === req.session.studentId);
  if (!student) return res.status(404).json({ error: 'Profile not found.' });
  res.json(stripPasswordHash(student));
});

app.put('/api/profile', requireStudentApi, photoUpload.single('photo'), (req, res) => {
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

  const students = readJson(STUDENTS_FILE, []);
  const index = students.findIndex((s) => s.id === req.session.studentId);
  if (index === -1) return res.status(404).json({ error: 'Profile not found.' });

  const existing = students[index];

  let photoFilename = existing.photoFilename;
  if (req.file) {
    deletePhotoIfExists(existing.photoFilename);
    photoFilename = req.file.filename;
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

  writeJson(STUDENTS_FILE, students);
  res.json({ ok: true });
});

// --- Admin: full listing (includes CRSID, excludes password hashes) ---

app.get('/api/admin/students', requireAdminApi, (req, res) => {
  res.json(readJson(STUDENTS_FILE, []).map(stripPasswordHash));
});

app.delete('/api/admin/students/:id', requireAdminApi, (req, res) => {
  const id = Number(req.params.id);
  const students = readJson(STUDENTS_FILE, []);
  const removed = students.find((s) => s.id === id);
  if (removed) deletePhotoIfExists(removed.photoFilename);
  writeJson(STUDENTS_FILE, students.filter((s) => s.id !== id));
  res.json({ ok: true });
});

// A student who forgets their password has no self-service reset (no email
// sending is set up). The protocol is: they contact the admin, who sets a new
// password for them here and tells them what it is out of band.
app.post('/api/admin/students/:id/reset-password', requireAdminApi, (req, res) => {
  const id = Number(req.params.id);
  const { password } = req.body;

  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const students = readJson(STUDENTS_FILE, []);
  const index = students.findIndex((s) => s.id === id);
  if (index === -1) return res.status(404).json({ error: 'Student not found.' });

  students[index].passwordHash = bcrypt.hashSync(String(password), 12);
  writeJson(STUDENTS_FILE, students);

  res.json({ ok: true });
});

// --- Pairings ---

app.get('/api/pairings', requireAdminApi, (req, res) => {
  const pairings = readJson(PAIRINGS_FILE, []);
  const students = readJson(STUDENTS_FILE, []).map(stripPasswordHash);
  const byId = Object.fromEntries(students.map((s) => [s.id, s]));

  const enriched = pairings.map((p) => ({
    ...p,
    studentA: byId[p.studentAId] || null,
    studentB: byId[p.studentBId] || null,
  }));

  res.json(enriched);
});

app.post('/api/pairings', requireAdminApi, (req, res) => {
  const { studentAId, studentBId, note } = req.body;
  if (!studentAId || !studentBId) {
    return res.status(400).json({ error: 'Both students are required.' });
  }

  const pairings = readJson(PAIRINGS_FILE, []);
  const pairing = {
    id: nextId(pairings),
    studentAId: Number(studentAId),
    studentBId: Number(studentBId),
    note: note ? String(note).trim() : '',
    createdAt: new Date().toISOString(),
  };
  pairings.push(pairing);
  writeJson(PAIRINGS_FILE, pairings);

  res.status(201).json({ ok: true, id: pairing.id });
});

app.delete('/api/pairings/:id', requireAdminApi, (req, res) => {
  const id = Number(req.params.id);
  const pairings = readJson(PAIRINGS_FILE, []).filter((p) => p.id !== id);
  writeJson(PAIRINGS_FILE, pairings);
  res.json({ ok: true });
});

// --- Forum ---

function authorSummary(studentId, isAnonymous, studentsById, session) {
  const student = studentsById[studentId];
  if (!student) return { id: null, name: 'Deleted user', photoFilename: null, isAnonymous: false };

  const canSeeIdentity = !isAnonymous || session.isAdmin || session.studentId === studentId;
  if (!canSeeIdentity) {
    return { id: null, name: 'Anonymous', photoFilename: null, isAnonymous: true };
  }
  return { id: student.id, name: student.name, photoFilename: student.photoFilename, isAnonymous: !!isAnonymous };
}

app.get('/api/forum/posts', requireMemberApi, (req, res) => {
  const posts = readJson(FORUM_POSTS_FILE, []);
  const replies = readJson(FORUM_REPLIES_FILE, []);
  const students = readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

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
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json(enriched);
});

app.get('/api/forum/posts/:id', requireMemberApi, (req, res) => {
  const id = Number(req.params.id);
  const posts = readJson(FORUM_POSTS_FILE, []);
  const post = posts.find((p) => p.id === id);
  if (!post) return res.status(404).json({ error: 'Question not found.' });

  const replies = readJson(FORUM_REPLIES_FILE, []);
  const students = readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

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
    replies: postReplies,
  });
});

app.post('/api/forum/posts', requireStudentApi, fileUpload.single('attachment'), (req, res) => {
  const { title, body, anonymous } = req.body;
  if (!title) {
    deletePhotoIfExists(req.file && req.file.filename);
    return res.status(400).json({ error: 'A title is required.' });
  }

  const posts = readJson(FORUM_POSTS_FILE, []);
  const post = {
    id: nextId(posts),
    studentId: req.session.studentId,
    title: String(title).trim(),
    body: body ? String(body).trim() : '',
    anonymous: anonymous === true || anonymous === 'true' || anonymous === 'on',
    attachmentFilename: req.file ? req.file.filename : null,
    attachmentOriginalName: req.file ? req.file.originalname : null,
    createdAt: new Date().toISOString(),
  };
  posts.push(post);
  writeJson(FORUM_POSTS_FILE, posts);

  res.status(201).json({ ok: true, id: post.id });
});

app.delete('/api/forum/posts/:id', requireMemberApi, (req, res) => {
  const id = Number(req.params.id);
  const posts = readJson(FORUM_POSTS_FILE, []);
  const post = posts.find((p) => p.id === id);
  if (!post) return res.status(404).json({ error: 'Question not found.' });

  if (!req.session.isAdmin && post.studentId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only delete your own questions.' });
  }

  deletePhotoIfExists(post.attachmentFilename);
  writeJson(FORUM_POSTS_FILE, posts.filter((p) => p.id !== id));

  const replies = readJson(FORUM_REPLIES_FILE, []);
  replies.filter((r) => r.postId === id).forEach((r) => deletePhotoIfExists(r.attachmentFilename));
  writeJson(FORUM_REPLIES_FILE, replies.filter((r) => r.postId !== id));

  res.json({ ok: true });
});

app.post('/api/forum/posts/:id/replies', requireStudentApi, fileUpload.single('attachment'), (req, res) => {
  const postId = Number(req.params.id);
  const posts = readJson(FORUM_POSTS_FILE, []);
  if (!posts.some((p) => p.id === postId)) {
    deletePhotoIfExists(req.file && req.file.filename);
    return res.status(404).json({ error: 'Question not found.' });
  }

  const { body, anonymous } = req.body;
  if (!body) {
    deletePhotoIfExists(req.file && req.file.filename);
    return res.status(400).json({ error: 'A reply body is required.' });
  }

  const replies = readJson(FORUM_REPLIES_FILE, []);
  const reply = {
    id: nextId(replies),
    postId,
    studentId: req.session.studentId,
    body: String(body).trim(),
    anonymous: anonymous === true || anonymous === 'true' || anonymous === 'on',
    attachmentFilename: req.file ? req.file.filename : null,
    attachmentOriginalName: req.file ? req.file.originalname : null,
    createdAt: new Date().toISOString(),
  };
  replies.push(reply);
  writeJson(FORUM_REPLIES_FILE, replies);

  res.status(201).json({ ok: true, id: reply.id });
});

app.delete('/api/forum/replies/:id', requireMemberApi, (req, res) => {
  const id = Number(req.params.id);
  const replies = readJson(FORUM_REPLIES_FILE, []);
  const reply = replies.find((r) => r.id === id);
  if (!reply) return res.status(404).json({ error: 'Reply not found.' });

  if (!req.session.isAdmin && reply.studentId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only delete your own replies.' });
  }

  deletePhotoIfExists(reply.attachmentFilename);
  writeJson(FORUM_REPLIES_FILE, replies.filter((r) => r.id !== id));
  res.json({ ok: true });
});

// --- Resources (shared files, organised by Part) ---

app.get('/api/resources', requireMemberApi, (req, res) => {
  const resources = readJson(RESOURCES_FILE, []);
  const students = readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));

  const enriched = resources
    .map((r) => ({
      id: r.id,
      title: r.title,
      part: r.part,
      papers: r.papers || [],
      filename: r.filename,
      originalName: r.originalName,
      fileSize: r.fileSize,
      uploaderName: studentsById[r.studentId] ? studentsById[r.studentId].name : 'Deleted user',
      createdAt: r.createdAt,
      canDelete: req.session.isAdmin || r.studentId === req.session.studentId,
    }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json(enriched);
});

app.post('/api/resources', requireStudentApi, fileUpload.single('file'), (req, res) => {
  const { title, part, papers } = req.body;
  if (!title || !part || !VALID_RESOURCE_PARTS.includes(part)) {
    deletePhotoIfExists(req.file && req.file.filename);
    return res.status(400).json({ error: !title || !part ? 'A title and Part are both required.' : 'Invalid Part.' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'A file is required.' });
  }

  const resources = readJson(RESOURCES_FILE, []);
  const resource = {
    id: nextId(resources),
    studentId: req.session.studentId,
    title: String(title).trim(),
    part,
    papers: part === 'general' ? [] : sanitizePaperList(papers, allPapersCatalogueFor(part)),
    filename: req.file.filename,
    originalName: req.file.originalname,
    fileSize: req.file.size,
    createdAt: new Date().toISOString(),
  };
  resources.push(resource);
  writeJson(RESOURCES_FILE, resources);

  res.status(201).json({ ok: true, id: resource.id });
});

app.delete('/api/resources/:id', requireMemberApi, (req, res) => {
  const id = Number(req.params.id);
  const resources = readJson(RESOURCES_FILE, []);
  const resource = resources.find((r) => r.id === id);
  if (!resource) return res.status(404).json({ error: 'Resource not found.' });

  if (!req.session.isAdmin && resource.studentId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only delete your own uploads.' });
  }

  deletePhotoIfExists(resource.filename);
  writeJson(RESOURCES_FILE, resources.filter((r) => r.id !== id));
  res.json({ ok: true });
});

// --- Calendar (admin-managed events) ---

app.get('/api/events', requireMemberApi, (req, res) => {
  const events = readJson(EVENTS_FILE, []);
  res.json(events.sort((a, b) => a.date.localeCompare(b.date)));
});

app.post('/api/events', requireAdminApi, (req, res) => {
  const { title, date, description } = req.body;
  if (!title || !date) {
    return res.status(400).json({ error: 'A title and date are both required.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Invalid date.' });
  }

  const events = readJson(EVENTS_FILE, []);
  const event = {
    id: nextId(events),
    title: String(title).trim(),
    date,
    description: description ? String(description).trim() : '',
    createdAt: new Date().toISOString(),
  };
  events.push(event);
  writeJson(EVENTS_FILE, events);

  res.status(201).json({ ok: true, id: event.id });
});

app.put('/api/events/:id', requireAdminApi, (req, res) => {
  const id = Number(req.params.id);
  const { title, date, description } = req.body;
  if (!title || !date) {
    return res.status(400).json({ error: 'A title and date are both required.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Invalid date.' });
  }

  const events = readJson(EVENTS_FILE, []);
  const index = events.findIndex((e) => e.id === id);
  if (index === -1) return res.status(404).json({ error: 'Event not found.' });

  events[index] = { ...events[index], title: String(title).trim(), date, description: description ? String(description).trim() : '' };
  writeJson(EVENTS_FILE, events);
  res.json({ ok: true });
});

app.delete('/api/events/:id', requireAdminApi, (req, res) => {
  const id = Number(req.params.id);
  const events = readJson(EVENTS_FILE, []);
  if (!events.some((e) => e.id === id)) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  writeJson(EVENTS_FILE, events.filter((e) => e.id !== id));
  res.json({ ok: true });
});

// --- Pokes (a fun, content-free "thinking of you" nudge between students) ---

app.get('/api/pokes', requireStudentApi, (req, res) => {
  const pokes = readJson(POKES_FILE, []);
  const students = readJson(STUDENTS_FILE, []);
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

app.post('/api/pokes', requireStudentApi, (req, res) => {
  const toId = Number(req.body.toId);
  if (!toId) {
    return res.status(400).json({ error: 'Who do you want to send grifflove to?' });
  }
  if (toId === req.session.studentId) {
    return res.status(400).json({ error: "You can't send yourself grifflove." });
  }

  const students = readJson(STUDENTS_FILE, []);
  if (!students.some((s) => s.id === toId)) {
    return res.status(404).json({ error: 'That student could not be found.' });
  }

  const pokes = readJson(POKES_FILE, []);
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
  writeJson(POKES_FILE, pokes);

  res.status(201).json({ ok: true, id: poke.id });
});

// Marks a received grifflove as seen/handled - kept on record (not deleted) so
// it still counts on the leaderboard; only the pending banner/popup hide it.
app.post('/api/pokes/:id/dismiss', requireStudentApi, (req, res) => {
  const id = Number(req.params.id);
  const pokes = readJson(POKES_FILE, []);
  const poke = pokes.find((p) => p.id === id);
  if (!poke) return res.status(404).json({ error: 'Grifflove not found.' });

  if (poke.toId !== req.session.studentId) {
    return res.status(403).json({ error: 'You can only dismiss grifflove sent to you.' });
  }

  poke.dismissed = true;
  writeJson(POKES_FILE, pokes);
  res.json({ ok: true });
});

// --- Leaderboards ---

app.get('/api/leaderboard/contributions', requireMemberApi, (req, res) => {
  const posts = readJson(FORUM_POSTS_FILE, []);
  const replies = readJson(FORUM_REPLIES_FILE, []);
  const students = readJson(STUDENTS_FILE, []);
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

  const rows = Object.entries(counts)
    .map(([studentId, c]) => ({
      studentId: Number(studentId),
      name: studentsById[studentId] ? studentsById[studentId].name : 'Deleted user',
      posts: c.posts,
      replies: c.replies,
      total: c.posts + c.replies,
    }))
    .sort((a, b) => b.total - a.total);

  res.json(rows);
});

app.get('/api/leaderboard/grifflove', requireMemberApi, (req, res) => {
  const pokes = readJson(POKES_FILE, []);
  const students = readJson(STUDENTS_FILE, []);
  const studentsById = Object.fromEntries(students.map((s) => [s.id, s]));
  const nameFor = (id) => (studentsById[id] ? studentsById[id].name : 'Deleted user');

  const sentCounts = {};
  const receivedCounts = {};
  pokes.forEach((p) => {
    sentCounts[p.fromId] = (sentCounts[p.fromId] || 0) + 1;
    receivedCounts[p.toId] = (receivedCounts[p.toId] || 0) + 1;
  });

  const toRows = (counts) => Object.entries(counts)
    .map(([id, count]) => ({ studentId: Number(id), name: nameFor(Number(id)), count }))
    .sort((a, b) => b.count - a.count);

  res.json({ sent: toRows(sentCounts), received: toRows(receivedCounts) });
});

app.listen(PORT, () => {
  console.log(`Cranworth Network running at http://localhost:${PORT}`);
});
