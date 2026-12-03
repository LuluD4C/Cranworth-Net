# Cranworth Network

A small peer network for Cranworth Law Society members: find people who've sat the papers you're choosing, ask questions, and share Tripos resources.

## Features

- **Member directory.** Searchable profiles with year, papers sat or being sat, career interest, a short bio and whether you're open to questions. Visible to logged-in members only.
- **Paper catalogue.** Papers follow the real Cambridge Law Tripos structure by Part, with compulsory papers filled in automatically.
- **Forum.** Ask questions, reply, attach files, and post anonymously to other members.
- **Tripos Resources.** A shared-files library split by year, optionally tagged by paper.
- **Leaderboards.** Forum contribution and "grifflove" (a bit of society fun).
- **Society pages.** Public pages for the committee and the society tie.
- **Admin tools.** Sign-up overview, pairings, moderation and password resets.

## Tech

Node and Express, with bcrypt-hashed passwords and cookie sessions. The same code runs in two modes, chosen automatically from environment variables:

| | Local (no env vars) | Vercel |
| --- | --- | --- |
| Data | JSON files in `data/` | Postgres (Neon) |
| Uploads | `uploads/` | Vercel Blob (private) |
| Sessions | reset on restart | persist via `SESSION_SECRET` |

See `db.js` and `storage.js` for how each backend is selected. Uploaded files and profile pictures are only served to logged-in members.

## Run it locally

```bash
npm install
npm start
```

Open http://localhost:3000.

To use the admin pages, set an admin password (8+ characters). Only a bcrypt hash is stored:

```bash
node scripts/set-admin-password.js "your-password-here"
```

## Deploy your own copy

1. Import the repo into [Vercel](https://vercel.com).
2. In the project's **Storage** tab, add a **Postgres** database (sets `DATABASE_URL`) and a **Blob** store (sets `BLOB_READ_WRITE_TOKEN`).
3. Add a `SESSION_SECRET` environment variable containing a long random string.
4. Deploy. After that, every push to `main` redeploys.
5. Set the admin password against the live database by pulling the env vars (`vercel link`, then `vercel env pull .env.local`) and running the script above.

Keep `.env*`, `data/` and `uploads/` out of git. They're already in `.gitignore`.

## Layout

| Path | Purpose |
| --- | --- |
| `server.js` | Express app, routes and the paper catalogue |
| `db.js` | Data layer (JSON files locally, Postgres on Vercel) |
| `storage.js` | File storage (disk locally, Blob on Vercel) |
| `api/index.js` | Vercel serverless entry point |
| `public/` | Pages anyone can see, plus shared scripts and styles |
| `protected/` | Pages that require a member or admin login |
| `scripts/` | Admin tooling |

## Updating the paper catalogue

Edit the `PART_*` constants in `server.js`. The sign-up and profile forms load the list from `/api/papers-catalogue`, so nothing on the front end needs to change.

## Accounts

Members sign up with their CRSID and a password they choose. The CRSID is self-reported rather than verified through Raven, which is a deliberate trade-off for a small, trusted society. There is no email-based password reset, so forgotten passwords are reset by an admin.
