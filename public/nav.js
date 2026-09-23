(async function () {
  try {
    const res = await fetch('/api/session');
    const data = await res.json();
    const link = document.getElementById('session-link');
    if (!link) return;

    const loggedIn = data.isMember || data.isAdmin;

    if (loggedIn) {
      const signupLink = document.getElementById('signup-link');
      if (signupLink) signupLink.remove();

      link.textContent = 'Log out';
      link.href = '#';
      link.addEventListener('click', async (e) => {
        e.preventDefault();
        await fetch('/api/logout', { method: 'POST' });
        window.location.href = '/index.html';
      });

      function insertLink({ id, href, text, activeOn }) {
        if (document.getElementById(id)) return;
        const a = document.createElement('a');
        a.id = id;
        a.href = href;
        a.textContent = text;
        if (activeOn.includes(window.location.pathname)) a.className = 'active';
        link.parentNode.insertBefore(a, link);
      }

      // A nav item that opens a small menu of sub-links instead of navigating
      // directly - used for "General Forum" (Leaderboard underneath) and
      // "Tripos Resources" (each year group underneath), so those pages keep
      // their own in-page tabs while also being reachable straight from the nav.
      function insertDropdown({ id, triggerText, triggerActive, items }) {
        if (document.getElementById(id)) return;

        const dropdown = document.createElement('div');
        dropdown.className = 'nav-dropdown';
        dropdown.id = id;
        dropdown.innerHTML = `
          <a href="#" id="${id}-trigger" class="${triggerActive ? 'active' : ''}">${triggerText} &#9662;</a>
          <div class="nav-dropdown-menu">
            ${items.map((i) => `<a href="${i.href}" class="${i.active ? 'active' : ''}">${i.text}</a>`).join('')}
          </div>
        `;
        link.parentNode.insertBefore(dropdown, link);

        const trigger = dropdown.querySelector(`#${id}-trigger`);
        trigger.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropdown.classList.toggle('open');
        });
        document.addEventListener('click', (e) => {
          if (!dropdown.contains(e.target)) dropdown.classList.remove('open');
        });
      }

      insertLink({ id: 'directory-link', href: '/directory.html', text: 'Directory', activeOn: ['/directory.html'] });

      const forumPaths = ['/forum.html', '/forum-post.html'];
      const isForumActive = forumPaths.includes(window.location.pathname);
      const isLeaderboardActive = window.location.pathname === '/leaderboard.html';
      insertDropdown({
        id: 'forum-dropdown',
        triggerText: 'General Forum',
        triggerActive: isForumActive || isLeaderboardActive,
        items: [
          { href: '/forum.html', text: 'General Forum', active: isForumActive },
          { href: '/leaderboard.html', text: 'Leaderboard', active: isLeaderboardActive },
        ],
      });

      const isResourcesPage = window.location.pathname === '/resources.html';
      const activePart = isResourcesPage ? new URLSearchParams(window.location.search).get('part') : null;
      insertDropdown({
        id: 'resources-dropdown',
        triggerText: 'Tripos Resources',
        triggerActive: isResourcesPage,
        items: [
          { href: '/resources.html', text: 'Tripos Resources', active: isResourcesPage && !activePart },
          { href: '/resources.html?part=part_ia', text: 'For Freshers (Part IA)', active: activePart === 'part_ia' },
          { href: '/resources.html?part=part_ib', text: 'For Second Years (Part IB)', active: activePart === 'part_ib' },
          { href: '/resources.html?part=part_ii', text: 'For Third Years (Part II)', active: activePart === 'part_ii' },
          { href: '/resources.html?part=general', text: 'General', active: activePart === 'general' },
        ],
      });

      insertLink({ id: 'calendar-link', href: '/calendar.html', text: 'Calendar', activeOn: ['/calendar.html'] });

      if (data.isMember && !document.getElementById('profile-link')) {
        const profileLink = document.createElement('a');
        profileLink.id = 'profile-link';
        profileLink.href = '/profile.html';
        profileLink.textContent = 'My Profile';
        if (window.location.pathname === '/profile.html') profileLink.className = 'active';
        link.parentNode.insertBefore(profileLink, link);
      }
    } else {
      link.textContent = 'Log in';
      link.href = '/member-login.html';
    }

    // "Cranworth Ties" is the least important link, but every page hardcodes
    // it right after Home - move it to the end (just before Log in/out) here
    // instead of editing every page's header.
    const tiesLink = document.querySelector('nav a[href$="ties.html"]');
    if (tiesLink) link.parentNode.insertBefore(tiesLink, link);
  } catch {
    // Session check is best-effort; leave the default nav link in place.
  }
})();
