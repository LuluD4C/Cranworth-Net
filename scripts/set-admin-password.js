const bcrypt = require('bcryptjs');
const db = require('../db');

const password = process.argv[2];

if (!password || password.length < 8) {
  console.error('Usage: node scripts/set-admin-password.js "yourpassword"');
  console.error('Password must be at least 8 characters.');
  process.exit(1);
}

const passwordHash = bcrypt.hashSync(password, 12);

// Writes via db.js, same as the app - to the local data/admin-config.json
// file normally, or to Postgres if DATABASE_URL is set in the environment
// this script runs in (e.g. after `vercel env pull`, to set the admin
// password for a deployed instance).
db.writeJson('admin-config', { passwordHash })
  .then(() => console.log('Admin password set. You can now log in at /admin-login.html'))
  .catch((err) => {
    console.error('Failed to set admin password:', err.message);
    process.exit(1);
  });
