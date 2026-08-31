const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

const password = process.argv[2];

if (!password || password.length < 8) {
  console.error('Usage: node scripts/set-admin-password.js "yourpassword"');
  console.error('Password must be at least 8 characters.');
  process.exit(1);
}

const configPath = path.join(__dirname, '..', 'data', 'admin-config.json');
const passwordHash = bcrypt.hashSync(password, 12);

fs.writeFileSync(configPath, JSON.stringify({ passwordHash }, null, 2));

console.log('Admin password set. You can now log in at /admin-login.html');
