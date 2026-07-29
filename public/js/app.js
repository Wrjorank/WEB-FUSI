// ═══════════════════════════════════════════════════════════════════════
// App.js — Main Application Controller
// ═══════════════════════════════════════════════════════════════════════

const App = (() => {
  // ── State ──
  let currentTab = 'compendium';
  let personaPage = 0;
  let skillPage = 0;
  const PAGE_SIZE = 24;
  const SKILL_PAGE_SIZE = 30;
  let personaFilter = { search: '', arcana: '', unlock: '' };
  let personaSort = { field: 'arcana', direction: 'desc' };
  let skillFilter = { search: '', element: '' };
  let viewMode = 'visual'; // 'visual' | 'text'

  // ── Init ──
  async function init() {
    showLoading();
    await loadData();
    initArcanaMap();
    hideLoading();
    setupTabs();
    setupCalcForm();
    renderCompendium();
    renderSkills();
    renderFusionChart();
    renderSpecialRecipes();
    switchTab('compendium');
  }

  function showLoading() {
    const loader = document.getElementById('loading');
    if (loader) loader.style.display = 'block';
    document.querySelectorAll('.tab-content').forEach(el => el.style.display = 'none');
  }

  function hideLoading() {
    const loader = document.getElementById('loading');
    if (loader) loader.style.display = 'none';
    document.querySelectorAll('.tab-content').forEach(el => el.style.display = '');
  }

  // ── Tabs ──
  function setupTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === `tab-${tab}`));
  }

  // ══════════════════════════════════════════════════════════════════
  // TAB 1: PERSONA COMPENDIUM
  // ══════════════════════════════════════════════════════════════════
  function renderCompendium() {
    const container = document.getElementById('compendium-content');
    if (!container) return;
    const searchBar = buildSearchBar('persona');
    const pagination = document.createElement('div');
    pagination.id = 'persona-pagination';
    pagination.className = 'pagination';

    container.innerHTML = '';
    container.appendChild(searchBar);

    const tableWrapper = document.createElement('div');
    tableWrapper.className = 'persona-grid';
    const table = document.createElement('table');
    table.id = 'persona-table';
    table.className = 'persona-table';
    table.innerHTML = `
      <thead>
        <tr class="persona-table-header">
          <th><button type="button" class="sort-btn" data-sort="name">Nama</button></th>
          <th><button type="button" class="sort-btn" data-sort="arcana">Arcana</button></th>
          <th><button type="button" class="sort-btn" data-sort="level">Level</button></th>
          <th>Inherits</th>
          <th>Status</th>
          <th>Skills</th>
          <th>Aksi</th>
        </tr>
      </thead>
      <tbody id="persona-tbody"></tbody>
    `;
    tableWrapper.appendChild(table);

    table.querySelectorAll('.sort-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.sort;
        if (personaSort.field === field) {
          personaSort.direction = personaSort.direction === 'asc' ? 'desc' : 'asc';
        } else {
          personaSort.field = field;
          personaSort.direction = field === 'level' ? 'desc' : 'asc';
        }
        personaPage = 0;
        updateHeaderSortIndicators(table.querySelector('.persona-table-header'));
        updatePersonaGrid();
      });
    });

    container.appendChild(tableWrapper);
    container.appendChild(pagination);

    updateHeaderSortIndicators(table.querySelector('.persona-table-header'));

    updatePersonaGrid();
  }

  function buildSearchBar(type) {
    const bar = document.createElement('div');
    bar.className = 'search-bar';

    const wrapper = document.createElement('div');
    wrapper.className = 'search-wrapper';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'search-input';
    input.id = `${type}-search`;
    input.placeholder = type === 'persona' ? 'Cari persona...' : 'Cari skill...';
    wrapper.appendChild(input);
    bar.appendChild(wrapper);

    const select = document.createElement('select');
    select.className = 'filter-select';
    select.id = `${type}-filter`;

    if (type === 'persona') {
      select.innerHTML = '<option value="">Semua Arcana</option>';
      getArcanaList().forEach(a => {
        select.innerHTML += `<option value="${a}">${a}</option>`;
      });
      const unlockSelect = document.createElement('select');
      unlockSelect.className = 'filter-select';
      unlockSelect.id = 'persona-unlock-filter';
      unlockSelect.innerHTML = '<option value="">Semua Status</option>' +
        '<option value="normal">Normal</option>' +
        '<option value="dlc">DLC</option>' +
        '<option value="enggan">Enggan</option>';

      input.addEventListener('input', () => { personaFilter.search = input.value; personaPage = 0; updatePersonaGrid(); });
      select.addEventListener('change', () => { personaFilter.arcana = select.value; personaPage = 0; updatePersonaGrid(); });
      unlockSelect.addEventListener('change', () => { personaFilter.unlock = unlockSelect.value; personaPage = 0; updatePersonaGrid(); });

      bar.appendChild(unlockSelect);
    } else {
      select.innerHTML = '<option value="">Semua Tipe</option>';
      getElementTypes().forEach(e => {
        select.innerHTML += `<option value="${e}">${ELEM_NAMES[e] || e}</option>`;
      });
      input.addEventListener('input', () => { skillFilter.search = input.value; skillPage = 0; updateSkillTable(); });
      select.addEventListener('change', () => { skillFilter.element = select.value; skillPage = 0; updateSkillTable(); });
    }

    bar.appendChild(select);
    return bar;
  }

  function getFilteredPersonas() {
    let list = DB.personas;
    if (personaFilter.arcana) list = list.filter(p => p.arcana === personaFilter.arcana);
    if (personaFilter.unlock) {
      if (personaFilter.unlock === 'dlc') {
        list = list.filter(p => p.unlock && p.unlock.toLowerCase() === 'dlc');
      } else if (personaFilter.unlock === 'normal') {
        list = list.filter(p => !p.unlock || p.unlock === '-');
      } else if (personaFilter.unlock === 'enggan') {
        list = list.filter(p => p.unlock && p.unlock.toLowerCase() !== 'dlc' && p.unlock !== '-');
      }
    }
    if (personaFilter.search) {
      const q = personaFilter.search.toLowerCase();
      list = list.filter(p => p.name.toLowerCase().includes(q) || p.arcana.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      const dir = personaSort.direction === 'asc' ? 1 : -1;
      const cmp = (x, y) => x.localeCompare(y, undefined, { sensitivity: 'base' });

      if (personaSort.field === 'name') {
        const res = cmp(a.name, b.name);
        if (res !== 0) return res * dir;
        return a.arcana.localeCompare(b.arcana);
      }

      if (personaSort.field === 'arcana') {
        const res = cmp(a.arcana, b.arcana);
        if (res !== 0) return res * dir;
        return b.level - a.level;
      }

      if (personaSort.field === 'level') {
        const res = a.level - b.level;
        if (res !== 0) return res * dir;
        return a.name.localeCompare(b.name);
      }

      return 0;
    });
  }

  function updatePersonaGrid() {
    const filtered = getFilteredPersonas();
    const tbody = document.getElementById('persona-tbody');
    const pagination = document.getElementById('persona-pagination');
    const table = document.getElementById('persona-table');
    if (!tbody) return;

    const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
    const start = personaPage * PAGE_SIZE;
    const pageData = filtered.slice(start, start + PAGE_SIZE);

    tbody.innerHTML = '';
    if (!pageData.length) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="7"><div class="empty-state"><div class="empty-state__icon">🔍</div><div class="empty-state__text">Tidak ada persona yang cocok</div></div></td></tr>`;
      if (pagination) pagination.innerHTML = '';
      updateHeaderSortIndicators(table);
      return;
    }

    updateHeaderSortIndicators(document.querySelector('.persona-table-header'));

    pageData.forEach(p => {
      const allSkills = [...p.innate, ...p.learned.map(s => s.name)];
      const skillTags = allSkills.slice(0, 4).map(s =>
        `<span class="persona-card__skill-tag">${s}</span>`
      ).join('');
      const moreCount = allSkills.length > 4 ? `<span class="persona-card__skill-tag">+${allSkills.length - 4}</span>` : '';

      const rawUnlock = p.unlock && p.unlock !== '-' ? p.unlock : '';
      let statusLabel = 'Normal';
      let statusClass = 'persona-card__status persona-card__status--normal';
      let statusTitle = '';

      if (rawUnlock) {
        if (rawUnlock.toLowerCase() === 'dlc') {
          statusLabel = 'DLC';
          statusClass = 'persona-card__status persona-card__status--dlc';
        } else {
          statusLabel = 'Enggan';
          statusClass = 'persona-card__status persona-card__status--enggan';
          statusTitle = rawUnlock;
        }
      }

      const row = document.createElement('tr');
      row.innerHTML = `
        <td><span class="persona-card__name">${p.name}</span></td>
        <td>${p.arcana}</td>
        <td><span class="persona-card__level">Lv ${p.level}</span></td>
        <td>${p.inherits}</td>
        <td><span class="${statusClass}" title="${statusTitle}">${statusLabel}</span></td>
        <td><div class="persona-card__skills">${skillTags}${moreCount}</div></td>
        <td><button type="button" class="btn-primary persona-card__action-btn">Detail</button></td>
      `;

      const actionBtn = row.querySelector('.persona-card__action-btn');
      if (actionBtn) {
        actionBtn.addEventListener('click', () => showPersonaDetail(p));
      }

      tbody.appendChild(row);
    });

    // Pagination
    if (pagination) {
      pagination.innerHTML = '';
      if (totalPages > 1) {
        const prev = document.createElement('button');
        prev.className = 'pagination__btn';
        prev.textContent = '← Prev';
        prev.disabled = personaPage === 0;
        prev.onclick = () => { personaPage--; updatePersonaGrid(); };
        pagination.appendChild(prev);

        const info = document.createElement('span');
        info.className = 'pagination__info';
        info.textContent = `${personaPage + 1} / ${totalPages}  (${filtered.length} persona)`;
        pagination.appendChild(info);

        const next = document.createElement('button');
        next.className = 'pagination__btn';
        next.textContent = 'Next →';
        next.disabled = personaPage >= totalPages - 1;
        next.onclick = () => { personaPage++; updatePersonaGrid(); };
        pagination.appendChild(next);
      }
    }

    const countEl = document.getElementById('persona-count');
    if (countEl) countEl.textContent = filtered.length;
    updateHeaderSortIndicators(document.querySelector('.persona-table-header'));
  }

  function updateHeaderSortIndicators(header) {
    if (!header) return;
    header.querySelectorAll('.sort-btn').forEach(btn => {
      const field = btn.dataset.sort;
      const isActive = personaSort.field === field;
      btn.classList.toggle('sort-btn--active', isActive);
      btn.dataset.direction = isActive ? personaSort.direction : '';
      btn.textContent = `${btn.textContent.replace(/\s*[↑↓]$/, '')} ${isActive ? (personaSort.direction === 'asc' ? '↑' : '↓') : ''}`.trim();
    });
  }

  // ── Persona Detail Modal ──
  function showPersonaDetail(p) {
    const overlay = document.getElementById('modal-overlay');
    const modal = document.getElementById('modal');

    // Stats
    const statsHtml = p.stats ? `
      <div class="section-title">Stats</div>
      <div class="stats-row">
        <div class="stat-item"><div class="stat-item__label">St</div><div class="stat-item__value">${p.stats.st}</div></div>
        <div class="stat-item"><div class="stat-item__label">Ma</div><div class="stat-item__value">${p.stats.ma}</div></div>
        <div class="stat-item"><div class="stat-item__label">En</div><div class="stat-item__value">${p.stats.en}</div></div>
        <div class="stat-item"><div class="stat-item__label">Ag</div><div class="stat-item__value">${p.stats.ag}</div></div>
        <div class="stat-item"><div class="stat-item__label">Lu</div><div class="stat-item__value">${p.stats.lu}</div></div>
      </div>
    ` : '';

    // Resists
    let resistsHtml = '';
    if (p.resists) {
      const chips = Object.entries(RESIST_LABELS).map(([key, label]) => {
        const val = p.resists[key] || '-';
        const info = RESIST_DISPLAY[val] || RESIST_DISPLAY['-'];
        return `<div class="resist-chip ${info.cls}">
          <span class="resist-chip__label">${label}</span>
          <span class="resist-chip__val">${info.text}</span>
        </div>`;
      }).join('');
      resistsHtml = `<div class="section-title">Affinities</div><div class="resist-grid">${chips}</div>`;
    }

    // Skills
    const innateHtml = p.innate.map(s => `
      <div class="modal-skill-item">
        <span class="modal-skill-item__name">${s}</span>
        <span class="modal-skill-item__level">Innate</span>
        ${DB.skills[s] ? `<span class="elem-badge elem-${DB.skills[s].elem}">${ELEM_NAMES[DB.skills[s].elem] || DB.skills[s].elem}</span>` : ''}
      </div>
    `).join('');

    const learnedHtml = p.learned.map(s => `
      <div class="modal-skill-item">
        <span class="modal-skill-item__name">${s.name}</span>
        <span class="modal-skill-item__level">Lv ${s.level}</span>
        ${DB.skills[s.name] ? `<span class="elem-badge elem-${DB.skills[s.name].elem}">${ELEM_NAMES[DB.skills[s.name].elem] || DB.skills[s.name].elem}</span>` : ''}
      </div>
    `).join('');

    // Special recipe?
    let recipeHtml = '';
    if (DB.specialRecipes[p.name]) {
      recipeHtml = `<div class="section-title">Special Fusion</div>
        <div class="recipe-card__ingredients" style="margin-bottom:16px;">
          ${DB.specialRecipes[p.name].map((n, i) =>
            `${i > 0 ? '<span class="recipe-card__x">×</span>' : ''}<span class="recipe-card__ingredient">${n}</span>`
          ).join('')}
        </div>`;
    }

    modal.innerHTML = `
      <button class="modal__close" onclick="document.getElementById('modal-overlay').classList.remove('active')">&times;</button>
      <h2>${p.name}</h2>
      <div class="modal__meta">
        ${p.arcana} · Level ${p.level} · Inherit: ${p.inherits}
        ${p.unlock !== '-' ? ` · ${p.unlock}` : ''}
      </div>
      ${statsHtml}
      ${resistsHtml}
      ${recipeHtml}
      <div class="section-title">Skills</div>
      <div class="modal-skills">
        ${innateHtml}
        ${learnedHtml}
      </div>
    `;

    overlay.classList.add('active');
  }

  // ══════════════════════════════════════════════════════════════════
  // TAB 2: SKILL LIST
  // ══════════════════════════════════════════════════════════════════
  function renderSkills() {
    const container = document.getElementById('skills-content');
    if (!container) return;
    const searchBar = buildSearchBar('skill');
    const tableWrapper = document.createElement('div');
    tableWrapper.style.overflowX = 'auto';
    tableWrapper.id = 'skill-table-wrapper';
    const pagination = document.createElement('div');
    pagination.id = 'skill-pagination';
    pagination.className = 'pagination';

    container.innerHTML = '';
    container.appendChild(searchBar);
    container.appendChild(tableWrapper);
    container.appendChild(pagination);

    updateSkillTable();
  }

  function getFilteredSkills() {
    let entries = Object.entries(DB.skills);
    if (skillFilter.element) entries = entries.filter(([, s]) => s.elem === skillFilter.element);
    if (skillFilter.search) {
      const q = skillFilter.search.toLowerCase();
      entries = entries.filter(([name]) => name.toLowerCase().includes(q));
    }
    return entries;
  }

  function updateSkillTable() {
    const filtered = getFilteredSkills();
    const wrapper = document.getElementById('skill-table-wrapper');
    const pagination = document.getElementById('skill-pagination');
    if (!wrapper) return;

    const totalPages = Math.ceil(filtered.length / SKILL_PAGE_SIZE);
    const start = skillPage * SKILL_PAGE_SIZE;
    const pageData = filtered.slice(start, start + SKILL_PAGE_SIZE);

    if (!pageData.length) {
      wrapper.innerHTML = '<div class="empty-state"><div class="empty-state__icon">⚡</div><div class="empty-state__text">Tidak ada skill yang cocok</div></div>';
      if (pagination) pagination.innerHTML = '';
      return;
    }

    let html = `<table class="skill-table">
      <thead><tr>
        <th>Name</th>
        <th>Type</th>
        <th>Rank</th>
        <th>Cost</th>
        <th>Description</th>
        <th>Upgrade</th>
      </tr></thead><tbody>`;

    for (const [name, s] of pageData) {
      html += `<tr>
        <td><strong>${name}</strong></td>
        <td><span class="elem-badge elem-${s.elem}">${ELEM_NAMES[s.elem] || s.elem}</span></td>
        <td>${s.rank === 99 ? 'Unique' : s.rank}</td>
        <td>${s.cost || '-'}</td>
        <td style="max-width:300px;font-size:0.82rem;color:var(--text-secondary)">${s.description || '-'}</td>
        <td>${s.upgrade ? `${s.upgrade}${s.limit ? ` (Lv${s.limit})` : ''}` : '-'}</td>
      </tr>`;
    }

    html += '</tbody></table>';
    wrapper.innerHTML = html;

    // Pagination
    if (pagination) {
      pagination.innerHTML = '';
      if (totalPages > 1) {
        const prev = document.createElement('button');
        prev.className = 'pagination__btn';
        prev.textContent = '← Prev';
        prev.disabled = skillPage === 0;
        prev.onclick = () => { skillPage--; updateSkillTable(); };
        pagination.appendChild(prev);

        const info = document.createElement('span');
        info.className = 'pagination__info';
        info.textContent = `${skillPage + 1} / ${totalPages}  (${filtered.length} skills)`;
        pagination.appendChild(info);

        const next = document.createElement('button');
        next.className = 'pagination__btn';
        next.textContent = 'Next →';
        next.disabled = skillPage >= totalPages - 1;
        next.onclick = () => { skillPage++; updateSkillTable(); };
        pagination.appendChild(next);
      }
    }

    const countEl = document.getElementById('skill-count');
    if (countEl) countEl.textContent = filtered.length;
  }

  // ══════════════════════════════════════════════════════════════════
  // TAB 3: FUSION CHART
  // ══════════════════════════════════════════════════════════════════
  function renderFusionChart() {
    const container = document.getElementById('chart-content');
    if (!container) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'fusion-chart-wrapper';

    const arcanas = DB.arcana.full;
    const shorts = DB.arcana.short;

    let html = '<table class="fusion-chart-table"><thead><tr><th></th>';
    shorts.forEach(s => { html += `<th>${s}</th>`; });
    html += '</tr></thead><tbody>';

    arcanas.forEach((rowArc) => {
      html += `<tr><td><strong>${rowArc}</strong></td>`;
      shorts.forEach((colShort, ci) => {
        const result = DB.fusionChart[`${rowArc}|${colShort}`];
        const colArc = arcanas[ci];
        let cls = '';
        if (!result || result === 'None') cls = 'fc-none';
        if (rowArc === colArc) cls = 'fc-self';
        html += `<td class="${cls}" title="${rowArc} × ${colArc} = ${result || 'None'}">${result || '—'}</td>`;
      });
      html += '</tr>';
    });

    html += '</tbody></table>';
    wrapper.innerHTML = html;
    container.innerHTML = '';
    container.appendChild(wrapper);
  }

  // ══════════════════════════════════════════════════════════════════
  // TAB 4: SPECIAL RECIPES
  // ══════════════════════════════════════════════════════════════════
  function renderSpecialRecipes() {
    const container = document.getElementById('recipes-content');
    if (!container) return;
    const list = document.createElement('div');
    list.className = 'recipe-list';

    const recipes = Object.entries(DB.specialRecipes);

    recipes.forEach(([result, ingredients]) => {
      const card = document.createElement('div');
      card.className = 'recipe-card';
      card.innerHTML = `
        <div class="recipe-card__result">${result}</div>
        <div class="recipe-card__ingredients">
          ${ingredients.map((ing, i) =>
            `${i > 0 ? '<span class="recipe-card__x">×</span>' : ''}<span class="recipe-card__ingredient">${ing}</span>`
          ).join('')}
        </div>
      `;
      card.style.cursor = 'pointer';
      card.onclick = () => {
        const p = DB.byName[result.toLowerCase()];
        if (p) showPersonaDetail(p);
      };
      list.appendChild(card);
    });

    container.innerHTML = '';
    container.appendChild(list);

    const countEl = document.getElementById('recipe-count');
    if (countEl) countEl.textContent = recipes.length;
  }

  // ══════════════════════════════════════════════════════════════════
  // TAB 5: FUSION CALCULATOR & VISUAL RECIPE GENERATOR
  // ══════════════════════════════════════════════════════════════════
  function setupCalcForm() {
    const targetInput = document.getElementById('calc-target');
    const submitBtn = document.getElementById('calc-submit');
    if (!targetInput || !submitBtn) return;

    // Autocomplete for target
    setupAutocomplete(targetInput, () =>
      DB.personas.map(p => ({ label: p.name, meta: `${p.arcana} Lv${p.level}`, value: p.name }))
    );

    // Autocomplete for skill inputs
    for (let i = 1; i <= 8; i++) {
      const input = document.getElementById(`calc-skill${i}`);
      if (input) {
        setupAutocomplete(input, () =>
          Object.keys(DB.skills).map(s => ({ label: s, meta: ELEM_NAMES[DB.skills[s].elem] || DB.skills[s].elem, value: s }))
        );
      }
    }

    submitBtn.addEventListener('click', runCalculator);
  }

  function setupAutocomplete(input, getItems) {
    const wrapper = input.parentElement;
    wrapper.classList.add('autocomplete-wrapper');

    const list = document.createElement('div');
    list.className = 'autocomplete-list';
    wrapper.appendChild(list);

    let highlighted = -1;

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (q.length < 1) { list.classList.remove('active'); return; }

      const items = getItems().filter(item => item.label.toLowerCase().includes(q)).slice(0, 10);
      if (!items.length) { list.classList.remove('active'); return; }

      list.innerHTML = items.map((item, i) =>
        `<div class="autocomplete-item" data-idx="${i}" data-value="${item.value}">
          ${item.label}<span class="autocomplete-item__meta">${item.meta}</span>
        </div>`
      ).join('');

      list.classList.add('active');
      highlighted = -1;

      list.querySelectorAll('.autocomplete-item').forEach(el => {
        el.addEventListener('click', () => {
          input.value = el.dataset.value;
          list.classList.remove('active');
        });
      });
    });

    input.addEventListener('keydown', (e) => {
      const items = list.querySelectorAll('.autocomplete-item');
      if (!items.length) return;

      if (e.key === 'ArrowDown') { e.preventDefault(); highlighted = Math.min(highlighted + 1, items.length - 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlighted = Math.max(highlighted - 1, 0); }
      else if (e.key === 'Enter' && highlighted >= 0) {
        e.preventDefault();
        input.value = items[highlighted].dataset.value;
        list.classList.remove('active');
        return;
      } else if (e.key === 'Escape') { list.classList.remove('active'); return; }

      items.forEach((el, i) => el.classList.toggle('highlighted', i === highlighted));
    });

    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target)) list.classList.remove('active');
    });
  }

  function runCalculator() {
    const target = document.getElementById('calc-target').value.trim();
    const skills = [];
    for (let i = 1; i <= 8; i++) {
      const v = document.getElementById(`calc-skill${i}`).value.trim();
      if (v) skills.push(v);
    }
    const statusEl = document.getElementById('calc-status');
    const outputEl = document.getElementById('calc-output');
    const visualEl = document.getElementById('calc-visual-result');

    if (!target) {
      statusEl.className = 'result-status error';
      statusEl.textContent = 'Masukkan nama persona target.';
      if (outputEl) outputEl.textContent = '';
      if (visualEl) visualEl.innerHTML = '';
      return;
    }

    const persona = DB.byName[target.toLowerCase()];
    if (!persona) {
      const suggestions = DB.personas.filter(p => p.name.toLowerCase().includes(target.toLowerCase())).slice(0, 5);
      statusEl.className = 'result-status error';
      statusEl.textContent = `Persona "${target}" tidak ditemukan.${suggestions.length ? ' Maksudmu: ' + suggestions.map(p => p.name).join(', ') + '?' : ''}`;
      if (outputEl) outputEl.textContent = '';
      if (visualEl) visualEl.innerHTML = '';
      return;
    }

    // Validate skills
    for (const s of skills) {
      if (!DB.skills[s]) {
        const suggestions = Object.keys(DB.skills).filter(k => k.toLowerCase().includes(s.toLowerCase())).slice(0, 5);
        statusEl.className = 'result-status error';
        statusEl.textContent = `Skill "${s}" tidak ditemukan.${suggestions.length ? ' Maksudmu: ' + suggestions.join(', ') + '?' : ''}`;
        if (outputEl) outputEl.textContent = '';
        if (visualEl) visualEl.innerHTML = '';
        return;
      }
    }

    statusEl.className = 'result-status';
    statusEl.textContent = '⏳ Menghitung jalur fusi step-by-step...';
    if (outputEl) outputEl.textContent = '';
    if (visualEl) visualEl.innerHTML = '';

    setTimeout(() => {
      try {
        const res = FusionEngine.solve(persona, skills);
        statusEl.className = `result-status ${res.success ? 'success' : 'error'}`;
        statusEl.textContent = res.success
          ? `✔ Selesai — ${res.fusionsCount} fusi total, ${res.nodesVisited} node dicari, ${res.ms}ms`
          : '✗ Tidak ditemukan jalur fusion yang memenuhi syarat';

        // Plain text log fallback
        if (outputEl) outputEl.textContent = res.output;

        // Visual Recipe Guide
        renderVisualRecipeResult(res, visualEl);
      } catch (err) {
        statusEl.className = 'result-status error';
        statusEl.textContent = '✗ Error: ' + err.message;
        if (outputEl) outputEl.textContent = err.stack || '';
      }
    }, 50);
  }

  // ══════════════════════════════════════════════════════════════════
  // VISUAL RECIPE RENDERER
  // ══════════════════════════════════════════════════════════════════
  function renderVisualRecipeResult(res, container) {
    if (!container) return;
    if (!res || !res.target) return;

    const t = res.target;
    const wanted = res.wantedSkills || [];
    const free = res.freeSkills || [];
    const toInherit = res.toInheritSkills || [];
    const rejected = res.rejectedSkills || [];
    const steps = res.structuredSteps || [];
    const sim = res.simulation;

    // 1. Target Overview Card
    let html = `
      <div class="recipe-guide">
        <!-- Target Overview Header -->
        <div class="recipe-target-card">
          <div class="recipe-target-card__header">
            <div>
              <span class="recipe-target-card__arcana">${t.arcana}</span>
              <h3 class="recipe-target-card__title">${t.name}</h3>
            </div>
            <div class="recipe-target-card__level">Level Base: Lv ${t.level} · Inherit: ${t.inherits}</div>
          </div>

          <div class="section-title" style="margin-top:12px;">Skill Set Target (8 Slot)</div>
          <div class="recipe-skills-grid">
    `;

    // Render 8 skill slots
    wanted.forEach((sName, idx) => {
      const sk = DB.skills[sName];
      const isFree = free.includes(sName);
      const isInherit = toInherit.includes(sName);
      const elem = sk ? sk.elem : 'pas';
      const icon = ELEM_ICONS[elem] || '✨';
      const typeLabel = isFree
        ? (t.innate.includes(sName) ? 'Bawaan (Innate)' : `Dipelajari Lv ${t.learned.find(l => l.name === sName)?.level || ''}`)
        : (isInherit ? 'Warisan (Inherited)' : 'Skill Card');

      const tagClass = isFree ? 'skill-tag--free' : (isInherit ? 'skill-tag--inherit' : 'skill-tag--card');

      html += `
        <div class="recipe-skill-slot">
          <div class="recipe-skill-slot__num">#${idx + 1}</div>
          <div class="recipe-skill-slot__main">
            <span class="elem-badge elem-${elem}">${icon} ${sName}</span>
            <span class="recipe-skill-slot__type ${tagClass}">${typeLabel}</span>
          </div>
        </div>
      `;
    });

    html += `</div></div>`; // End Target Card

    // 2. Step-by-Step Step Instructions (Bahan Dasar -> Fusi -> Result)
    if (steps.length > 0) {
      html += `
        <div class="section-title" style="font-size:1.1rem;margin-top:24px;color:var(--accent-cyan)">
          📋 Panduan Langkah Pembuatan Dari Awal (Step-by-Step Fusion Guide)
        </div>
        <div class="recipe-steps-list">
      `;

      let stepNum = 1;
      steps.forEach((st) => {
        if (st.kind === 'get') {
          const p = st.persona;
          html += `
            <div class="recipe-step-card recipe-step-card--get">
              <div class="recipe-step-card__badge">Langkah ${stepNum++}</div>
              <div class="recipe-step-card__content">
                <div class="recipe-step-card__title">🔹 Dapatkan <strong>${p.name}</strong> (${p.arcana} Lv ${p.level})</div>
                <div class="recipe-step-card__desc">
                  Ambil dari Shuffle Time / Tartarus, atau panggil dari Compendium.
                  ${st.grindNeeded ? `<div class="recipe-warning">⚠️ <strong>Level Up Required:</strong> Naikkan ${p.name} ke <strong>Lv ${st.level}</strong> untuk membuka skill: ${st.skillsToLearn.map(s => s.s).join(', ')}</div>` : ''}
                </div>
              </div>
            </div>
          `;
        } else if (st.kind === 'reuse') {
          const p = st.persona;
          html += `
            <div class="recipe-step-card recipe-step-card--reuse">
              <div class="recipe-step-card__badge">Langkah ${stepNum++}</div>
              <div class="recipe-step-card__content">
                <div class="recipe-step-card__title">🔄 Gunakan Kembali <strong>${p.name}</strong> (Lv ${st.level})</div>
                <div class="recipe-step-card__desc">Panggil ulang dari Compendium persona yang sudah Anda fusi sebelumnya.</div>
              </div>
            </div>
          `;
        } else if (st.kind === 'fuse') {
          const res = st.result;
          const ings = st.ingredients || [];

          const formulaStr = ings.map(i => `<strong>${i.persona.name}</strong> (Lv ${i.level})`).join('  ×  ');

          let inheritDetails = '';
          ings.forEach(i => {
            if (i.inheritedSkills && i.inheritedSkills.length > 0) {
              inheritDetails += `<div class="recipe-inherit-line">🔹 Warisi dari ${i.persona.name}: <strong>${i.inheritedSkills.join(', ')}</strong></div>`;
            }
          });

          html += `
            <div class="recipe-step-card recipe-step-card--fuse">
              <div class="recipe-step-card__badge">Langkah ${stepNum++}</div>
              <div class="recipe-step-card__content">
                <div class="recipe-step-card__title">🔮 FUSI: ${formulaStr}  ➔  <span style="color:var(--accent-gold);font-weight:700">${res.name}</span> (Lv ${st.resultLevel})</div>
                <div class="recipe-step-card__desc">
                  ${inheritDetails || '<div class="recipe-inherit-line">Tanpa warisan khusus, gunakan sebagai bahan fusi selanjutnya.</div>'}
                  ${st.grindNeeded ? `<div class="recipe-warning">⚠️ Naikkan ${res.name} ke <strong>Lv ${st.resultLevel}</strong> setelah fusi.</div>` : ''}
                </div>
              </div>
            </div>
          `;
        }
      });

      html += `</div>`; // End steps list
    }

    // 3. Level-up Timeline Schedule
    if (sim && sim.log && sim.log.length > 0) {
      html += `
        <div class="section-title" style="font-size:1.1rem;margin-top:24px;color:var(--accent-cyan)">
          📈 Jadwal Level-Up & Penataan Skill
        </div>
        <div class="recipe-timeline">
      `;

      sim.log.forEach(item => {
        const actionCls = item.action === 'DIPELAJARI' || item.action === 'TIMPA' ? 'timeline-action--good' : 'timeline-action--bad';
        html += `
          <div class="recipe-timeline-item">
            <div class="recipe-timeline-item__lv">Lv ${item.level}</div>
            <div class="recipe-timeline-item__content">
              <strong>${item.skill}</strong> — <span class="${actionCls}">${item.action}</span> (${item.detail})
            </div>
          </div>
        `;
      });

      html += `</div>`;
    }

    // 4. Final Verdict Badge
    if (res.success && sim && sim.ok) {
      html += `
        <div class="recipe-verdict recipe-verdict--success">
          <div class="recipe-verdict__icon">🎉</div>
          <div>
            <h4>Semua 8 Skill Berhasil Dicapai!</h4>
            <p>${t.name} mencapai skill set lengkap di Level ${sim.lastNeeded}.</p>
          </div>
        </div>
      `;
    } else if (rejected.length > 0) {
      html += `
        <div class="recipe-verdict recipe-verdict--warning">
          <div class="recipe-verdict__icon">⚠️</div>
          <div>
            <h4>Hasil Sebagian (${wanted.length - rejected.length} / ${wanted.length} Skill)</h4>
            <p>Skill yang tidak bisa diwariskan via fusi:</p>
            <ul>${rejected.map(r => `<li><strong>${r.skill}</strong>: ${r.reason}</li>`).join('')}</ul>
          </div>
        </div>
      `;
    }

    html += `</div>`; // End recipe guide

    container.innerHTML = html;
  }

  // ── Close modal on overlay click ──
  document.addEventListener('DOMContentLoaded', () => {
    const overlay = document.getElementById('modal-overlay');
    if (overlay) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('active');
      });
    }
  });

  // ── Close modal on Escape ──
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.getElementById('modal-overlay')?.classList.remove('active');
    }
  });

  return { init };
})();

// Boot
document.addEventListener('DOMContentLoaded', () => App.init());
