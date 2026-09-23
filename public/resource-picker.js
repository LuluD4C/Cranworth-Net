// Shared "link a Tripos Resource" widget for the forum's ask/reply forms.
// Instead of a permanently-visible dropdown, a small button reveals a
// clickable list of resources grouped by Part; clicking one embeds it as a
// removable chip. Used by both forum.html and forum-post.html.

const RESOURCE_PART_LABELS = { part_ia: 'For Freshers', part_ib: 'For Second Years', part_ii: 'For Third Years', general: 'General' };

function resourcePickerEscapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function resourceQuoteHtml(linkedResource) {
  if (!linkedResource) return '';
  return `
    <a href="/api/resources/${linkedResource.id}/download" class="resource-quote">
      <span class="resource-quote-icon">&#128206;</span>
      <span>
        <strong>${resourcePickerEscapeHtml(linkedResource.title)}</strong>
        <span class="hint">${RESOURCE_PART_LABELS[linkedResource.part] || linkedResource.part} &middot; Tripos Resources</span>
      </span>
    </a>
  `;
}

// fieldEl: empty container the widget renders into.
// inputEl: hidden <input> whose value is submitted as resourceId.
// Returns { reset() } to clear the selection (e.g. after a successful post).
function initResourcePicker(fieldEl, inputEl) {
  let resourcesCache = null;

  function renderEmpty() {
    fieldEl.innerHTML = `
      <button type="button" class="small-btn resource-picker-toggle">&#128206; Link a Tripos Resource</button>
      <div class="resource-picker" style="display:none;"></div>
    `;
    fieldEl.querySelector('.resource-picker-toggle').addEventListener('click', togglePicker);
  }

  function renderChip(resource) {
    fieldEl.innerHTML = `
      <span class="resource-chip">
        &#128206; ${resourcePickerEscapeHtml(resource.title)}
        <button type="button" class="resource-chip-remove">&times;</button>
      </span>
    `;
    fieldEl.querySelector('.resource-chip-remove').addEventListener('click', () => {
      inputEl.value = '';
      renderEmpty();
    });
  }

  async function togglePicker() {
    const picker = fieldEl.querySelector('.resource-picker');
    if (picker.style.display === 'block') {
      picker.style.display = 'none';
      return;
    }

    if (!resourcesCache) {
      const res = await fetch('/api/resources');
      resourcesCache = res.ok ? await res.json() : [];
    }

    if (resourcesCache.length === 0) {
      picker.innerHTML = '<div class="resource-picker-empty">Nothing shared in Tripos Resources yet.</div>';
    } else {
      const byPart = {};
      resourcesCache.forEach((r) => {
        if (!byPart[r.part]) byPart[r.part] = [];
        byPart[r.part].push(r);
      });

      picker.innerHTML = Object.keys(RESOURCE_PART_LABELS)
        .filter((part) => byPart[part] && byPart[part].length)
        .map((part) => `
          <div class="resource-picker-group-label">${RESOURCE_PART_LABELS[part]}</div>
          ${byPart[part].map((r) => `<button type="button" class="resource-picker-item" data-resource-id="${r.id}">${resourcePickerEscapeHtml(r.title)}</button>`).join('')}
        `)
        .join('');

      picker.querySelectorAll('.resource-picker-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const resource = resourcesCache.find((r) => r.id === Number(btn.dataset.resourceId));
          inputEl.value = resource.id;
          renderChip(resource);
        });
      });
    }

    picker.style.display = 'block';
  }

  renderEmpty();

  return {
    reset() {
      inputEl.value = '';
      renderEmpty();
    },
  };
}
