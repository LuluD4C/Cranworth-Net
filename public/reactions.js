// Shared emoji-reaction widget for forum posts/replies and Resources files.
// Each target (a post, reply, or resource) gets a row of toggle buttons;
// clicking one calls POST /api/reactions and lets the caller re-fetch to
// show the updated counts (matching this app's existing pattern of always
// reloading from the server after a mutation, rather than optimistic UI).

// "heart" reuses the griffin-holding-a-heart image from grifflove instead of
// a plain emoji, so reacting stays on-theme with the rest of the site.
const REACTION_EMOJIS = [
  { key: 'heart', img: '/images/griffin-poke.png', alt: 'Grifflove' },
  { key: 'thumbsup', emoji: '👍' },
  { key: 'thumbsdown', emoji: '👎' },
  { key: 'thinking', emoji: '🤔' },
];

// reactions: { heart: { count, reacted }, thumbsup: { ... }, ... } from the API.
function reactionBarHtml(targetType, targetId, reactions) {
  if (!reactions) return '';
  return `
    <div class="reaction-bar">
      ${REACTION_EMOJIS.map(({ key, emoji, img, alt }) => {
        const r = reactions[key] || { count: 0, reacted: false };
        const icon = img ? `<img src="${img}" class="reaction-emoji-img" alt="${alt}" />` : emoji;
        return `
          <button type="button" class="reaction-btn ${r.reacted ? 'active' : ''}" data-reaction-target-type="${targetType}" data-reaction-target-id="${targetId}" data-reaction-emoji="${key}">
            ${icon}${r.count ? ` <span class="reaction-count">${r.count}</span>` : ''}
          </button>
        `;
      }).join('')}
    </div>
  `;
}

// Wires up a single delegated click handler for every ".reaction-btn" on the
// page. onChange is called after a successful toggle so the caller can
// re-render (e.g. loadPosts(), loadResources()).
function initReactionHandler(onChange) {
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.reaction-btn');
    if (!btn) return;

    btn.disabled = true;
    try {
      await fetch('/api/reactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: btn.dataset.reactionTargetType,
          targetId: Number(btn.dataset.reactionTargetId),
          emoji: btn.dataset.reactionEmoji,
        }),
      });
      onChange();
    } finally {
      btn.disabled = false;
    }
  });
}
