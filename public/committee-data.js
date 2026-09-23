// Single source of truth for the committee roster - update here and both
// /committee.html and the directory badge pick it up automatically.
const COMMITTEE_ROSTER = [
  { name: 'Max Stephenson', role: 'President', year: '3rd year', photo: '/images/committee/max-stephenson.png' },
  { name: 'Lulu Moors', role: 'President', year: '3rd year', photo: '/images/committee/lulu-moors.png' },
  { name: 'Alexandra Garth', role: 'Secretary', year: '2nd year', photo: '/images/committee/alexandra-garth.png' },
  { name: 'Alishba Sujawal', role: 'Secretary', year: '2nd year', photo: '/images/committee/alishba-sujawal.png' },
  { name: 'Rizah Khan', role: 'Treasurer', year: '2nd year', photo: '/images/committee/rizah-khan.png' },
];

// Matches loosely, not just exact - someone might sign up with just their
// first name (like "Rizah" instead of "Rizah Khan"), or with a fuller name
// than what's on the roster. Length-guarded so a very short name can't
// accidentally substring-match a roster entry.
function findCommitteeRole(name) {
  if (!name) return null;
  const clean = name.trim().toLowerCase();
  if (clean.length < 3) return null;
  const match = COMMITTEE_ROSTER.find((m) => {
    const rosterName = m.name.toLowerCase();
    return rosterName === clean || rosterName.includes(clean) || clean.includes(rosterName);
  });
  return match ? match.role : null;
}

// Shared markup for the committee roster, grouped by role in encounter order -
// used on the Home page and (if linked directly) committee.html.
function committeeRowsHtml() {
  const escapeHtml = (str) => {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
  };

  const rolesInOrder = [];
  COMMITTEE_ROSTER.forEach((m) => { if (!rolesInOrder.includes(m.role)) rolesInOrder.push(m.role); });

  return rolesInOrder.map((role) => `
    <div class="committee-row">
      ${COMMITTEE_ROSTER.filter((m) => m.role === role).map((m) => `
        <div class="card committee-member">
          ${m.photo
            ? `<img src="${escapeHtml(m.photo)}" alt="${escapeHtml(m.name)}" class="avatar committee-photo" />`
            : `<div class="avatar avatar-placeholder committee-photo">${escapeHtml(m.name.trim().charAt(0).toUpperCase())}</div>`}
          <strong>${escapeHtml(m.name)}</strong>
          <p class="hint">${escapeHtml(m.role)} &middot; ${escapeHtml(m.year)}</p>
        </div>
      `).join('')}
    </div>
  `).join('');
}
