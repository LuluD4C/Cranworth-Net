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

      const memberLinks = [
        { id: 'directory-link', href: '/directory.html', text: 'Directory', activeOn: ['/directory.html'] },
        { id: 'forum-link', href: '/forum.html', text: 'General Forum', activeOn: ['/forum.html', '/forum-post.html'] },
        { id: 'leaderboard-link', href: '/leaderboard.html', text: 'Leaderboard', activeOn: ['/leaderboard.html'] },
        { id: 'resources-link', href: '/resources.html', text: 'Tripos Resources', activeOn: ['/resources.html'] },
        { id: 'calendar-link', href: '/calendar.html', text: 'Calendar', activeOn: ['/calendar.html'] },
      ];

      memberLinks.forEach(({ id, href, text, activeOn }) => {
        if (document.getElementById(id)) return;
        const a = document.createElement('a');
        a.id = id;
        a.href = href;
        a.textContent = text;
        if (activeOn.includes(window.location.pathname)) a.className = 'active';
        link.parentNode.insertBefore(a, link);
      });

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
