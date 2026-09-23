// Dismissible banner, admin-editable from /admin.html. Only shown to logged-in
// members/admin, never on the public-facing pages a logged-out visitor sees.
// Dismissing it is remembered per browser (localStorage) - if admin changes
// the text, it reappears, since the stored dismissal only matches the exact
// text it was shown for.
(async function () {
  try {
    const sessionRes = await fetch('/api/session');
    if (!sessionRes.ok) return;
    const session = await sessionRes.json();
    if (!session.isMember && !session.isAdmin) return;

    const res = await fetch('/api/banner');
    if (!res.ok) return;
    const { text } = await res.json();
    if (!text) return;

    let dismissed = '';
    try {
      dismissed = localStorage.getItem('cranworth-banner-dismissed') || '';
    } catch {
      // Private browsing / blocked storage - just always show it.
    }
    if (dismissed === text) return;

    const el = document.getElementById('site-banner');
    if (!el) return;

    const div = document.createElement('div');
    div.textContent = text;
    const escaped = div.innerHTML;

    el.innerHTML = `
      <div class="site-banner-bar">
        <span>&#128204; ${escaped}</span>
        <button type="button" class="site-banner-close" aria-label="Dismiss">&times;</button>
      </div>
    `;

    el.querySelector('.site-banner-close').addEventListener('click', () => {
      el.innerHTML = '';
      try {
        localStorage.setItem('cranworth-banner-dismissed', text);
      } catch {
        // Best-effort only.
      }
    });
  } catch {
    // Best-effort only - never block the rest of the page over this.
  }
})();
