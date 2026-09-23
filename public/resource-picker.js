// "Reference in Forum" support for the ask-form on forum.html.
// There's no picker in the compose form itself - you start from Tripos
// Resources, click "Reference in Forum" on a file, and land here with
// ?resourceId=N already embedded as a removable chip.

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

// fieldEl: empty container the chip (or nothing) renders into.
// inputEl: hidden <input> whose value is submitted as resourceId.
// Returns { reset(), preselect(resourceId) }.
function initResourceLinkField(fieldEl, inputEl) {
  function renderChip(resource) {
    fieldEl.innerHTML = `
      <span class="resource-chip">
        &#128206; ${resourcePickerEscapeHtml(resource.title)}
        <button type="button" class="resource-chip-remove">&times;</button>
      </span>
    `;
    fieldEl.querySelector('.resource-chip-remove').addEventListener('click', () => {
      inputEl.value = '';
      fieldEl.innerHTML = '';
    });
  }

  async function preselect(resourceId) {
    const res = await fetch('/api/resources');
    if (!res.ok) return;
    const resources = await res.json();
    const resource = resources.find((r) => r.id === Number(resourceId));
    if (!resource) return;
    inputEl.value = resource.id;
    renderChip(resource);
  }

  return {
    reset() {
      inputEl.value = '';
      fieldEl.innerHTML = '';
    },
    preselect,
  };
}
