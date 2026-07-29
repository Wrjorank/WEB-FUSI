// ═══════════════════════════════════════════════════════════════════════
// Data Loader — fetch and cache all JSON data
// ═══════════════════════════════════════════════════════════════════════

const DB = {
  personas: [],
  skills: {},
  fusionChart: {},
  specialRecipes: {},
  inheritance: {},
  slots: [],
  arcana: { short: [], full: [] },
  byName: {},
  ready: false
};

async function loadData() {
  const base = 'data/';
  const files = ['personas', 'skills', 'fusion-chart', 'special-recipes', 'inheritance', 'slots', 'arcana'];
  const keys  = ['personas', 'skills', 'fusionChart', 'specialRecipes', 'inheritance', 'slots', 'arcana'];

  try {
    const results = await Promise.all(
      files.map(f => fetch(base + f + '.json').then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status} on ${f}.json`);
        return r.json();
      }))
    );

    keys.forEach((k, i) => DB[k] = results[i]);

    // Build lookup map
    DB.byName = {};
    DB.personas.forEach(p => {
      DB.byName[p.name.toLowerCase()] = p;
    });

    // Sort slots
    if (Array.isArray(DB.slots)) {
      DB.slots.sort((a, b) => a.total - b.total);
    }

    DB.ready = true;
  } catch (err) {
    console.error('Failed to load JSON data:', err);
  }

  return DB;
}

// Arcana helpers
const ARC_SHORT_TO_FULL = {};
const ARC_FULL_TO_SHORT = {};

function initArcanaMap() {
  if (!DB.arcana || !DB.arcana.short) return;
  DB.arcana.short.forEach((s, i) => {
    ARC_SHORT_TO_FULL[s] = DB.arcana.full[i];
    ARC_FULL_TO_SHORT[DB.arcana.full[i]] = s;
  });
}

// Get unique arcana list from personas
function getArcanaList() {
  if (!DB.personas || !DB.arcana) return [];
  const set = new Set(DB.personas.map(p => p.arcana));
  return (DB.arcana.full || []).filter(a => set.has(a));
}

// Get element types from skills
function getElementTypes() {
  if (!DB.skills) return [];
  const set = new Set();
  Object.values(DB.skills).forEach(s => set.add(s.elem));
  return [...set].sort();
}

// Element display names
const ELEM_NAMES = {
  sla: 'Slash', str: 'Strike', pie: 'Pierce',
  fir: 'Fire', ice: 'Ice', ele: 'Electric', win: 'Wind',
  alm: 'Almighty', lig: 'Light', dar: 'Dark',
  rec: 'Recovery', sup: 'Support', pas: 'Passive',
  ail: 'Ailment', spe: 'Special'
};

// Element icons
const ELEM_ICONS = {
  sla: '⚔️', str: '👊', pie: '🏹',
  fir: '🔥', ice: '❄️', ele: '⚡', win: '🌪️',
  alm: '✨', lig: '☀️', dar: '🌑',
  rec: '💚', sup: '🛡️', pas: '💎',
  ail: '💀', spe: '🔮'
};

// Resist display
const RESIST_LABELS = {
  sl: 'Slash', st: 'Strike', pi: 'Pierce',
  fi: 'Fire', ic: 'Ice', el: 'Elec', wi: 'Wind',
  li: 'Light', da: 'Dark'
};

const RESIST_DISPLAY = {
  '-': { text: '–', cls: '' },
  'w': { text: 'Wk', cls: 'resist-chip--weak' },
  'n': { text: 'Nul', cls: 'resist-chip--null' },
  'r': { text: 'Rpl', cls: 'resist-chip--repel' },
  'd': { text: 'Drn', cls: 'resist-chip--drain' },
  's': { text: 'Str', cls: 'resist-chip--strong' }
};
