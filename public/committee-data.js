// Single source of truth for the committee roster - update here and both
// /committee.html and the directory badge pick it up automatically.
const COMMITTEE_ROSTER = [
  { name: 'Max Stephenson', role: 'President', year: '3rd year' },
  { name: 'Lulu Moors', role: 'President', year: '3rd year' },
  { name: 'Alex Garth', role: 'Secretary', year: '2nd year' },
  { name: 'Alishba Sujawal', role: 'Secretary', year: '2nd year' },
  { name: 'Rizah Khan', role: 'Treasurer', year: '2nd year' },
];

function findCommitteeRole(name) {
  if (!name) return null;
  const clean = name.trim().toLowerCase();
  const match = COMMITTEE_ROSTER.find((m) => m.name.toLowerCase() === clean);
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
          <div class="avatar avatar-placeholder committee-photo">${escapeHtml(m.name.trim().charAt(0).toUpperCase())}</div>
          <strong>${escapeHtml(m.name)}</strong>
          <p class="hint">${escapeHtml(m.role)} &middot; ${escapeHtml(m.year)}</p>
        </div>
      `).join('')}
    </div>
  `).join('');
}
