# Cranworth Network

A small peer network for Cranworth Law members to connect over paper choices and advice.

## Running locally

```bash
npm install
npm start
```

Then open http://localhost:3000

## Setting the admin password

Before you can log in to `/admin.html`, set a password (at least 8 characters):

```bash
node scripts/set-admin-password.js "yourpassword"
```

This hashes the password with bcrypt and stores only the hash in `data/admin-config.json` - the plaintext is never saved or logged. Re-run the script any time to change the password. Locally, admin sessions reset whenever the server restarts (you'll just need to log in again) - on Vercel, once `SESSION_SECRET` is set (see below), sessions survive restarts/deploys normally.

## Deploying to Vercel

The app runs equally well two ways, chosen automatically by which environment variables are set - nothing to change in the code either way:

- **Locally** (no env vars set): data lives in `data/*.json`, uploaded files live in `uploads/`, sessions reset on restart. Exactly what running it on your own machine has always done.
- **On Vercel**: data lives in a Postgres database, uploaded files live in Vercel Blob storage (private access - never a public URL, same login-gated privacy model as local), and sessions survive restarts via a fixed secret. This is necessary because Vercel's serverless functions have no persistent local disk and no shared memory between requests - see `db.js` and `storage.js` for how each backend is selected.

Steps to deploy:

1. **Import the project.** On [vercel.com](https://vercel.com), sign in (GitHub login is easiest), click "Add New... > Project", and import this repo (`LuluD4C/Cranworth-Net`).
2. **Add a Postgres database.** In the project's "Storage" tab, click "Create Database" and choose Postgres (this provisions a Neon-backed database and automatically adds a `DATABASE_URL` environment variable to your project - nothing to copy/paste).
3. **Add Blob storage.** Same "Storage" tab, "Create Database" again, choose Blob (this automatically adds `BLOB_READ_WRITE_TOKEN`).
4. **Set a session secret.** In "Settings > Environment Variables", add `SESSION_SECRET` with any long random string (e.g. generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` on your own machine, then paste the output in). This keeps everyone logged in across deploys instead of everyone being signed out every time.
5. **Deploy.** Vercel deploys automatically on every push to `main` once connected - the first deploy happens as soon as you import the project.
6. **Set the admin password against the live database.** From your own machine, with the Vercel CLI (`npm i -g vercel`, then `vercel link` once to connect this folder to the project, then `vercel env pull .env.local` to pull down the production env vars locally), run:
   ```bash
   set -a; source .env.local; set +a
   node scripts/set-admin-password.js "yourpassword"
   ```
   This writes the password hash straight into the production Postgres database, the same script used locally.

To update the live site after this, just `git push` - no separate deploy step needed.

## Pages

- `/` - home page
- `/ties.html` - **Cranworth Ties**, a public page (no login needed - alumni included) about the society's tie: photo, price, and how to order. Content is currently placeholder text - fill in the real details.
- `/signup.html` - sign-up form (name, CRSID, a personal password, year, papers, career interest, optional profile picture, bio, open-to-questions). Year includes Part IA/IB/II, Year Abroad, and Non-Law. Submitting logs you straight in.
  - **Papers** are the real Cambridge Law Tripos catalogue (see below), not free text - selected via checkboxes, split into "papers you're sitting" and "papers taken", both scoped to what's possible for the chosen year. Year Abroad / Non-Law fall back to a single free-text field, since there's no fixed catalogue for them.
- `/member-login.html` - log in with your CRSID + password to view the directory
- `/profile.html` - edit your own directory listing (name, year, papers, career interest, bio, open-to-questions, contact method, profile picture). Requires being logged in as that student - you can't edit anyone else's.
- `/directory.html` - searchable directory of everyone on the network. Requires being logged in (as a student or as admin). CRSID is shown (it doubles as a contact handle - `crsid@cam.ac.uk`); passwords are never shown anywhere.
- `/admin-login.html` - admin password login
- `/admin.html` - view all sign-ups (including CRSID) and record pairings. Requires the separate admin login.
- `/forum.html` - ask a question, browse recent questions (each shown with a "Reply" button linking into the question's own page, where the reply form lives). Requires being logged in (as a student or as admin).
- `/forum-post.html?id=N` - a single question and its replies, with a reply form.
- `/leaderboard.html` - **Leaderboard**, linked from the General Forum. Two tabs: "Contribution Leaderboard" (ranks students by forum posts + replies combined - anonymous posts/replies are excluded from these counts entirely, so contributing anonymously never risks indirectly outing who you are) and "Grifflove Leaderboard" (most grifflove sent, most received - counts include dismissed/answered grifflove, since those are still real history, just no longer pending).
- **Grifflove**: on the directory, a lighthearted, content-free "poke" between students (branded as "grifflove", complete with a Downing griffin graphic) - click the grifflove button on someone's card, and next time they visit the directory it pops up an animated griffin-holding-a-heart graphic plus a banner at the top ("X sent you grifflove ❤️") with "Grifflove back" or "Dismiss". No message content, just the gesture. Each student can only have one un-responded-to grifflove pending to the same person at a time (prevents spamming); sending it back automatically dismisses the original. The griffin graphic is `public/images/griffin-poke.png`.
- `/calendar.html` - **Calendar**. A month-grid view of Cranworth Law Society events. Anyone logged in (student or admin) can browse months and click a day to see what's on; only admin can add, edit, or delete events (from the day panel, after clicking a day). Seeded with one event: Freshers' Picnic, 4 October 2026.
- `/resources.html` - **Tripos Resources**. Members upload and browse shared files (notes, past papers, slides), split into four tabs: "For Freshers" (Part IA), "For Second Years" (Part IB), "For Third Years" (Part II), and "General". Requires being logged in as a student to upload; browsing requires being logged in (student or admin). `/freshers-guide.html` redirects here for anyone with the old link bookmarked (its written content was removed at the user's request - to be replaced with something else later).

## Papers

The paper catalogue (`server.js`) is the real Cambridge Law Tripos structure, by Part:

- **Part IA**: fully compulsory (Constitutional Law, Law of Tort, Civil Law, Criminal Law) - no choice, so there's nothing to select. Once a student moves past Part IA, these are auto-counted as "taken".
- **Part IB**: Law of Contract and Land Law are compulsory (auto-assigned); students additionally tick which of the 11 optional Part IB papers they're sitting.
- **Part II**: European Union Law and Equity are compulsory (auto-assigned); students additionally tick from the Part II full papers, half-papers, and seminar papers for what they're sitting, plus which optional Part IB papers they took.

Compulsory papers are enforced server-side (`compulsorySittingFor` / `compulsoryTakenFor` in `server.js`) - they're added automatically regardless of what's submitted, and any submitted paper not in the relevant year's catalogue is silently dropped. To update the catalogue itself (e.g. a paper is renamed or the options change), edit the `PART_*` constants in `server.js` - the sign-up/profile forms pull the list live from `/api/papers-catalogue`, so there's nothing to change on the frontend.

## Directory profile

What you sign up with is just a starting point - everyone can go to `/profile.html` afterward and change anything that appears in the directory: their year, papers, career interest (undecided / commercial / bar / postgraduate study / escaping law), the "what can you help with" paragraph, whether they're marked open to questions, their contact method, and their profile picture.

Profile pictures are optional (JPG/PNG/WebP, max 2MB), stored via `storage.js` (locally in `uploads/`, gitignored; on Vercel in private Blob storage), and only served to logged-in members via `/api/photo/:studentId` - same login gate as the rest of the directory.

Before upload, both sign-up and profile editing show a circular crop preview (`avatar-cropper.js`, no external library) - drag to reposition, use the slider to zoom, and what's inside the circle is what gets uploaded (rendered client-side to a 400x400 square via canvas). If cropping fails for any reason, the original file uploads uncropped instead of blocking the submission.

## Identity and accounts

Each student has their own account: CRSID + a password they choose at sign-up (hashed with bcrypt, same as the admin password - no plaintext is ever stored). Signing up logs you in immediately; later visits go through `/member-login.html`. Accounts are independent - one student can't log into another's, which matters if this grows into something with individual profiles or a forum later.

CRSID itself is self-reported, not verified against Raven/University SSO - harder to casually fake than an arbitrary email, and it lets the site derive a Cambridge email (`crsid@cam.ac.uk`) as the default contact method, but someone could still type in a CRSID that isn't theirs. That's an acceptable trade-off for a small, trusted network; real Cambridge SSO (Raven or the University's Google Workspace OAuth) would verify identity properly but requires registering the app and a user consent screen on every login - worth it only once self-reporting stops being good enough.

**Forgotten passwords:** there's no self-service reset (that needs an email-sending service, which isn't set up). The protocol is: the student contacts the admin however you normally reach each other, and the admin uses the "Reset password" button next to their name in `/admin.html` to set a new one - then tells them what it is directly. The old password stops working the moment it's reset.

## Forum

A minimal question-and-answer forum: any logged-in student can post a question, and any logged-in student can reply. Posting and replying requires a real student account (not just the admin login, since posts need an author); browsing the forum is open to admin too, for moderation. Anyone can delete their own question or reply; admin can delete anyone's. Deleting a question also deletes its replies.

Posts and replies can be marked "anonymous" - other students then see "Anonymous" instead of a name. This is display-only: the post is still tied to the author's account server-side (`studentId` is always stored), so the admin view (and the author's own view) still shows the real name. The UI intentionally doesn't say this to users - worth knowing if you're explaining the feature to anyone.

Questions and replies can optionally include a file attachment (PDF, Word, PowerPoint, text, or image, up to 15MB) - useful for sharing a specific document alongside a question. Anyone can delete their own post/reply attachment along with the post/reply itself; deleting a question also removes its replies' attachments.

## Tripos Resources

A shared-files page, separate from the forum, split into "For Freshers" (Part IA), "For Second Years" (Part IB), "For Third Years" (Part II), and "General" tabs. Any logged-in student can upload a file (title + which tab it belongs in + the file itself, same type/size limits as forum attachments); if it belongs to a Part with a paper catalogue, they can optionally tag it with which paper(s) it's about, using the same paper-catalogue checkboxes as sign-up/profile (`allPapersForPart` in `papers-ui.js` / `allPapersCatalogueFor` in `server.js` - the flat list of every real paper in that Part, not scoped to what any one student is sitting or has taken). Anyone can delete their own upload, admin can delete anyone's. Files are stored the same way as forum attachments and profile pictures (see `storage.js`), served only to logged-in members via `/api/resources/:id/download`.

## Data

Sign-ups, pairings, forum posts/replies, resources, calendar events, and grifflove all go through `db.js` (see "Deploying to Vercel" above) - locally that's JSON files in `data/`, no setup required; on Vercel it's Postgres. Every route in `server.js` calls the same `readJson`/`writeJson` either way.
