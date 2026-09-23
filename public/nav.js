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

      insertLink({ id: 'directory-link', href: '/directory.html', text: 'Directory', activeOn: ['/directory.html'] });

      // "General Forum" is a dropdown - Leaderboard lives underneath it instead
      // of as its own top-level tab, or buried as a text link on the forum page.
      if (!document.getElementById('forum-dropdown')) {
        const forumPaths = ['/forum.html', '/forum-post.html'];
        const isForumActive = forumPaths.includes(window.location.pathname);
        const isLeaderboardActive = window.location.pathname === '/leaderboard.html';

        const dropdown = document.createElement('div');
        dropdown.className = 'nav-dropdown';
        dropdown.id = 'forum-dropdown';
        dropdown.innerHTML = `
          <a href="#" id="forum-dropdown-trigger" class="${isForumActive || isLeaderboardActive ? 'active' : ''}">General Forum &#9662;</a>
          <div class="nav-dropdown-menu">
            <a href="/forum.html" class="${isForumActive ? 'active' : ''}">General Forum</a>
            <a href="/leaderboard.html" class="${isLeaderboardActive ? 'active' : ''}">Leaderboard</a>
          </div>
        `;
        link.parentNode.insertBefore(dropdown, link);

        const trigger = dropdown.querySelector('#forum-dropdown-trigger');
        trigger.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropdown.classList.toggle('open');
        });
        document.addEventListener('click', (e) => {
          if (!dropdown.contains(e.target)) dropdown.classList.remove('open');
        });
      }

      insertLink({ id: 'resources-link', href: '/resources.html', text: 'Tripos Resources', activeOn: ['/resources.html'] });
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
  } catch {
    // Session check is best-effort; leave the default nav link in place.
  }
})();
