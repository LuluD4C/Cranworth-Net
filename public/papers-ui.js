let PAPERS_CATALOGUE = null;

async function loadPapersCatalogue() {
  if (PAPERS_CATALOGUE) return PAPERS_CATALOGUE;
  PAPERS_CATALOGUE = await fetch('/api/papers-catalogue').then((r) => r.json());
  return PAPERS_CATALOGUE;
}

// Every real paper in a given Part, flattened - for tagging things (like a
// Resources upload) by which paper they're about, regardless of any one
// student's own sitting/taken choices.
function allPapersForPart(cat, part) {
  if (part === 'part_ia') return cat.partIaCompulsory;
  if (part === 'part_ib') return [...cat.partIbCompulsory, ...cat.partIbOptional];
  if (part === 'part_ii') return [...cat.partIiCompulsory, ...cat.partIiFullOptional, ...cat.partIiHalf, ...cat.partIiSeminar];
  return [];
}

function escapeAttr(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function paperCheckboxesHtml(name, list, checkedSet) {
  return `<div class="paper-grid">${list.map((p) => `
    <label><input type="checkbox" name="${name}" value="${escapeAttr(p)}" ${checkedSet && checkedSet.has(p) ? 'checked' : ''} /> ${escapeAttr(p)}</label>
  `).join('')}</div>`;
}

// Renders the paper-selection section into `container` for the given year,
// pre-checking anything in prefill = { sitting: [...], taken: [...] }.
async function renderPapersSection(container, year, prefill) {
  const cat = await loadPapersCatalogue();
  const sittingSet = new Set((prefill && prefill.sitting) || []);
  const takenSet = new Set((prefill && prefill.taken) || []);

  if (!year) {
    container.innerHTML = '<p class="hint">Choose your year above to select your papers.</p>';
    return;
  }

  if (year === 'part_ia') {
    container.innerHTML = `
      <div>
        <label>Papers you're sitting</label>
        <div class="paper-compulsory-note">Everyone in Part IA takes: ${cat.partIaCompulsory.join(', ')}. No selection needed.</div>
      </div>
    `;
    return;
  }

  if (year === 'part_ib') {
    container.innerHTML = `
      <div>
        <label>Papers you're sitting <span class="hint">Land Law and Contract are compulsory - tick any others you're taking</span></label>
        <div class="paper-compulsory-note">Compulsory: ${cat.partIbCompulsory.join(', ')}</div>
        ${paperCheckboxesHtml('papersSitting', cat.partIbOptional, sittingSet)}
      </div>
      <div style="margin-top:1rem;">
        <label>Papers you've taken</label>
        <div class="paper-compulsory-note">Everyone has taken (Part IA): ${cat.partIaCompulsory.join(', ')}</div>
      </div>
    `;
    return;
  }

  if (year === 'part_ii') {
    const sittingOptions = [...cat.partIiFullOptional, ...cat.partIiHalf, ...cat.partIiSeminar];
    container.innerHTML = `
      <div>
        <label>Papers you're sitting <span class="hint">European Union Law and Equity are compulsory - tick any others (full papers, half-papers, or seminar papers)</span></label>
        <div class="paper-compulsory-note">Compulsory: ${cat.partIiCompulsory.join(', ')}</div>
        ${paperCheckboxesHtml('papersSitting', sittingOptions, sittingSet)}
      </div>
      <div style="margin-top:1rem;">
        <label>Papers you took in Part IB <span class="hint">Land Law and Contract were compulsory - tick any others you took</span></label>
        <div class="paper-compulsory-note">Also counted automatically: ${cat.partIaCompulsory.join(', ')}, ${cat.partIbCompulsory.join(', ')}</div>
        ${paperCheckboxesHtml('papersTaken', cat.partIbOptional, takenSet)}
      </div>
    `;
    return;
  }

  // year_abroad / non_law: no fixed catalogue, free text
  container.innerHTML = `
    <div>
      <label for="papers-freetext">Papers / subjects <span class="hint">optional - no fixed list applies</span></label>
      <input type="text" id="papers-freetext" name="papersSitting" placeholder="e.g. modules taken abroad, or N/A" value="${escapeAttr((prefill && prefill.sitting || []).join(', '))}" />
    </div>
  `;
}
