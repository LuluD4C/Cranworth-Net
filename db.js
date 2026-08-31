const fs = require('fs');
const path = require('path');

// Local JSON files when running on your own machine; a single JSONB-per-key
// Postgres table when DATABASE_URL is set in production (Vercel). Every call
// site in server.js just does readJson(key, fallback) / writeJson(key, data),
// unchanged from the original file-based version - only this module knows
// which backend is actually storing the data.
const USE_POSTGRES = !!process.env.DATABASE_URL;

const DATA_DIR = path.join(__dirname, 'data');
if (!USE_POSTGRES && !fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

let sql = null;
let tableReady = null;

function getSql() {
  if (!sql) {
    const { neon } = require('@neondatabase/serverless');
    sql = neon(process.env.DATABASE_URL);
  }
  return sql;
}

async function ensureTable() {
  if (!tableReady) {
    tableReady = getSql()`CREATE TABLE IF NOT EXISTS app_data (key TEXT PRIMARY KEY, value JSONB NOT NULL)`;
  }
  await tableReady;
}

async function readJson(key, fallback) {
  if (USE_POSTGRES) {
    await ensureTable();
    const rows = await getSql()`SELECT value FROM app_data WHERE key = ${key}`;
    return rows.length ? rows[0].value : fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${key}.json`), 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(key, data) {
  if (USE_POSTGRES) {
    await ensureTable();
    const json = JSON.stringify(data);
    await getSql()`
      INSERT INTO app_data (key, value) VALUES (${key}, ${json}::jsonb)
      ON CONFLICT (key) DO UPDATE SET value = ${json}::jsonb
    `;
    return;
  }
  fs.writeFileSync(path.join(DATA_DIR, `${key}.json`), JSON.stringify(data, null, 2));
}

module.exports = { readJson, writeJson, USE_POSTGRES };
