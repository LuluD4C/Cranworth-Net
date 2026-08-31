const fs = require('fs');
const path = require('path');

// Local disk when running on your own machine; Vercel Blob (private access -
// never a public URL) when connected in production. Either way, callers get
// back the same kind of opaque filename to store on the record and pass
// straight back into readStoredFile/deleteStoredFile - they never need to
// know which backend is actually active.
//
// Vercel's Blob integration doesn't always inject BLOB_READ_WRITE_TOKEN - its
// newer OIDC-based auth instead provides BLOB_STORE_ID plus a short-lived
// VERCEL_OIDC_TOKEN that the @vercel/blob SDK picks up on its own. Either
// credential style means Blob is connected, so check for both.
const USE_BLOB = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const UPLOADS_DIR = path.join(__dirname, 'uploads');

if (!USE_BLOB && !fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

async function saveFile(buffer, filename, mimetype) {
  if (USE_BLOB) {
    const { put } = require('@vercel/blob');
    await put(filename, buffer, { access: 'private', contentType: mimetype, addRandomSuffix: false });
    return filename;
  }
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return filename;
}

async function readStoredFile(filename) {
  if (!filename) return null;
  if (USE_BLOB) {
    const { get } = require('@vercel/blob');
    const result = await get(filename, { access: 'private' });
    if (!result) return null;
    const chunks = [];
    for await (const chunk of result.stream) chunks.push(chunk);
    return Buffer.concat(chunks);
  }
  try {
    return fs.readFileSync(path.join(UPLOADS_DIR, filename));
  } catch {
    return null;
  }
}

function deleteStoredFile(filename) {
  if (!filename) return;
  if (USE_BLOB) {
    const { del } = require('@vercel/blob');
    del(filename).catch(() => {});
    return;
  }
  fs.unlink(path.join(UPLOADS_DIR, filename), () => {});
}

module.exports = { saveFile, readStoredFile, deleteStoredFile, USE_BLOB };
