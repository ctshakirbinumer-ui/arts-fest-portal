// point-rules.js - Separate Custom Point Rules (Individual, Group, General, Kulliyya) for Arts & Sports
(function () {
  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const rulesColumn = activeWing === 'Sports' ? 'sports_point_rules' : 'point_rules';

  const GROUPS = [
    {
      key: 'Individual',
      prefix: 'ind',
      title: `👤 Individual ${activeWing} Items`,
      cardClass: 'pr-card-ind bg-indigo-50/70 border border-indigo-100 rounded-xl p-4',
      titleClass: 'font-bold text-sm text-indigo-900 mb-3'
    },
    {
      key: 'Group',
      prefix: 'grp',
      title: `👥 Group / Team ${activeWing} Items`,
      cardClass: 'pr-card-grp bg-emerald-50/70 border border-emerald-100 rounded-xl p-4',
      titleClass: 'font-bold text-sm text-emerald-900 mb-3'
    },
    {
      key: 'General',
      prefix: 'gen',
      title: `🌐 General ${activeWing} Items`,
      cardClass: 'pr-card-gen bg-amber-50/70 border border-amber-100 rounded-xl p-4',
      titleClass: 'font-bold text-sm text-amber-900 mb-3'
    },
    {
      key: 'Kulliyya',
      prefix: 'kul',
      title: `🏛️ Kulliyya ${activeWing} Items`,
      cardClass: 'pr-card-kul bg-purple-50/70 border border-purple-100 rounded-xl p-4',
      titleClass: 'font-bold text-sm text-purple-900 mb-3'
    }
  ];

  const DEFAULT_RULES = activeWing === 'Sports'
    ? {
        Individual: { '1st': 5,  '2nd': 3, '3rd': 1, A: 0, B: 0, C: 0 },
        Group:      { '1st': 10, '2nd': 6, '3rd': 2, A: 0, B: 0, C: 0 },
        General:    { '1st': 10, '2nd': 6, '3rd': 2, A: 0, B: 0, C: 0 },
        Kulliyya:   { '1st': 10, '2nd': 6, '3rd': 2, A: 0, B: 0, C: 0 }
      }
    : {
        Individual: { '1st': 5,  '2nd': 3, '3rd': 1, A: 5, B: 3, C: 1 },
        Group:      { '1st': 10, '2nd': 6, '3rd': 2, A: 5, B: 3, C: 1 },
        General:    { '1st': 10, '2nd': 6, '3rd': 2, A: 5, B: 3, C: 1 },
        Kulliyya:   { '1st': 10, '2nd': 6, '3rd': 2, A: 5, B: 3, C: 1 }
      };

  let activeRules = JSON.parse(JSON.stringify(DEFAULT_RULES));
  let itemsLookup = {};
  let categoriesLookup = {};

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function injectDarkStyles() {
    if (document.getElementById('prExtraStyles')) return;
    const style = document.createElement('style');
    style.id = 'prExtraStyles';
    style.textContent = `
      body.fest-dark .pr-card-ind { background: rgba(49, 46, 129, 0.24) !important; border-color: rgba(99, 102, 241, 0.35) !important; }
      body.fest-dark .pr-card-grp { background: rgba(6, 78, 59, 0.24) !important; border-color: rgba(16, 185, 129, 0.35) !important; }
      body.fest-dark .pr-card-gen { background: rgba(120, 53, 15, 0.24) !important; border-color: rgba(245, 158, 11, 0.35) !important; }
      body.fest-dark .pr-card-kul { background: rgba(88, 28, 135, 0.24) !important; border-color: rgba(168, 85, 247, 0.35) !important; }
      body.fest-dark #customPointRulesBox h4 { color: #f8fafc !important; }
      #prActiveRuleHint {
        display: inline-block;
        margin-left: 6px;
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        background: #eef2ff;
        color: #4338ca;
      }
      body.fest-dark #prActiveRuleHint {
        background: rgba(99, 102, 241, 0.25);
        color: #c7d2fe;
      }
    `;
    document.head.appendChild(style);
  }

  function buildCardHtml(g) {
    const p = g.prefix;
    return `
      <div class="${g.cardClass}">
        <h4 class="${g.titleClass}">${g.title}</h4>
        <div class="grid grid-cols-3 gap-3 text-xs">
          <div>
            <label class="block font-semibold text-slate-600 mb-1">1st Prize</label>
            <input id="pr-${p}-1st" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">2nd Prize</label>
            <input id="pr-${p}-2nd" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">3rd Prize</label>
            <input id="pr-${p}-3rd" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">A Grade</label>
            <input id="pr-${p}-A" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">B Grade</label>
            <input id="pr-${p}-B" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-600 mb-1">C Grade</label>
            <input id="pr-${p}-C" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
          </div>
        </div>
      </div>
    `;
  }

  function injectPointRulesUI() {
    const festSection = document.getElementById('section-fest');
    if (!festSection || document.getElementById('customPointRulesBox')) return;

    injectDarkStyles();

    const icon = activeWing === 'Sports' ? '⚽' : '🎨';
    const badgeColor = activeWing === 'Sports'
      ? 'bg-emerald-50 text-emerald-700'
      : 'bg-indigo-50 text-indigo-700';

    const html = `
      <div id="customPointRulesBox" class="mt-8 pt-6 border-t border-slate-200">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="text-lg font-bold text-slate-800">${icon} ${activeWing} Custom Point Rules Setup</h3>
            <p class="text-xs text-slate-500">
              Set and save separate points for <strong>Individual, Group / Team, General, and Kulliyya</strong> ${activeWing} events. Enter <code>0</code> if not applicable.
            </p>
          </div>
          <span id="pointRulesBadge" class="text-xs font-semibold px-2.5 py-1 rounded-full ${badgeColor}">
            Loading...
          </span>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          ${GROUPS.map(buildCardHtml).join('')}
        </div>

        <div class="mt-4 flex flex-wrap items-center gap-3">
          <button id="savePointRulesBtn" type="button" onclick="saveCustomPointRules()"
            class="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-lg text-sm font-semibold">
            💾 Save ${activeWing} Point Rules
          </button>
          <button type="button" onclick="resetDefaultPointRules()"
            class="bg-slate-200 hover:bg-slate-300 text-slate-700 px-4 py-2 rounded-lg text-xs font-semibold">
            ↺ Default Reset
          </button>
        </div>
      </div>
    `;

    festSection.insertAdjacentHTML('beforeend', html);
  }

  function normalizeRules(raw) {
    const out = {};
    GROUPS.forEach(g => {
      const src = (raw && raw[g.key]) || DEFAULT_RULES[g.key];
      out[g.key] = {
        '1st': Number(src['1st']) || 0,
        '2nd': Number(src['2nd']) || 0,
        '3rd': Number(src['3rd']) || 0,
        A: Number(src.A) || 0,
        B: Number(src.B) || 0,
        C: Number(src.C) || 0
      };
    });
    return out;
  }

  function applyRulesToMemory(rules) {
    activeRules = normalizeRules(rules);
    if (typeof POINT_RULES !== 'undefined') {
      GROUPS.forEach(g => {
        const src = activeRules[g.key];
        if (!POINT_RULES[g.key]) POINT_RULES[g.key] = {};
        POINT_RULES[g.key]['1st'] = src['1st'];
        POINT_RULES[g.key]['2nd'] = src['2nd'];
        POINT_RULES[g.key]['3rd'] = src['3rd'];
        POINT_RULES[g.key]['None'] = 0;
        POINT_RULES[g.key]['A'] = src.A;
        POINT_RULES[g.key]['B'] = src.B;
        POINT_RULES[g.key]['C'] = src.C;
      });
    }
    try {
      if (typeof calculateAutoPoints === 'function') calculateAutoPoints();
    } catch (_) {}
  }

  function fillInputs(rules) {
    const norm = normalizeRules(rules);
    GROUPS.forEach(g => {
      const p = g.prefix;
      const r = norm[g.key];
      const map = {
        [`pr-${p}-1st`]: r['1st'],
        [`pr-${p}-2nd`]: r['2nd'],
        [`pr-${p}-3rd`]: r['3rd'],
        [`pr-${p}-A`]: r.A,
        [`pr-${p}-B`]: r.B,
        [`pr-${p}-C`]: r.C
      };
      Object.entries(map).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = Number(val) || 0;
      });
    });
  }

  function readInputs() {
    const num = id => Math.max(0, Number(document.getElementById(id)?.value) || 0);
    const out = {};
    GROUPS.forEach(g => {
      const p = g.prefix;
      out[g.key] = {
        '1st': num(`pr-${p}-1st`),
        '2nd': num(`pr-${p}-2nd`),
        '3rd': num(`pr-${p}-3rd`),
        A: num(`pr-${p}-A`),
        B: num(`pr-${p}-B`),
        C: num(`pr-${p}-C`)
      };
    });
    return out;
  }

  // Add General & Kulliyya options to the Item Type dropdown inside 4. Items
  function enhanceItemTypeDropdown() {
    const selects = document.querySelectorAll('#section-items select, select');
    selects.forEach(sel => {
      const values = Array.from(sel.options).map(o => o.value);
      if (values.includes('Individual') && values.includes('Group')) {
        if (!values.includes('General')) {
          const opt = document.createElement('option');
          opt.value = 'General';
          opt.textContent = 'General';
          sel.appendChild(opt);
        }
        if (!values.includes('Kulliyya')) {
          const opt = document.createElement('option');
          opt.value = 'Kulliyya';
          opt.textContent = 'Kulliyya';
          sel.appendChild(opt);
        }
      }
    });
  }

  // Cache Items & Categories using select('*') so it works regardless of item type column name
  async function refreshLookups() {
    if (typeof db === 'undefined') return;
    try {
      const [itemsRes, catsRes] = await Promise.all([
        db.from('items').select('*'),
        db.from('categories').select('id, name, code')
      ]);
      if (itemsRes.data) {
        const imap = {};
        itemsRes.data.forEach(it => { imap[String(it.id)] = it; });
        itemsLookup = imap;
      }
      if (catsRes.data) {
        const cmap = {};
        catsRes.data.forEach(c => { cmap[String(c.id)] = c; });
        categoriesLookup = cmap;
      }
    } catch (_) {}
  }

  function findResultFormControls() {
    const sec = document.getElementById('section-results');
    if (!sec) return null;

    const selects = Array.from(sec.querySelectorAll('select'));
    const posSel = selects.find(s => Array.from(s.options).some(o => o.value === '1st'));
    const gradeSel = selects.find(s => Array.from(s.options).some(o => o.value === 'A'));
    const itemSel = selects.find(s => s !== posSel && s !== gradeSel && (
      /item/i.test(s.id || '') ||
      Array.from(s.options).some(o => itemsLookup[String(o.value)])
    )) || selects[0];
    const ptsInput = sec.querySelector('input[type="number"]');

    if (!itemSel || !posSel || !ptsInput) return null;
    return { itemSel, posSel, gradeSel, ptsInput };
  }

  function resolveRuleKey(itemId, optionText) {
    const item = itemsLookup[String(itemId)];
    const rawType = item
      ? String(item.type || item.item_type || item.program_type || item.event_type || item.kind || '')
      : '';

    // 1. Direct Item Type match (General / Kulliyya)
    if (rawType === 'Kulliyya' || rawType === 'General') return rawType;

    // 2. Category name match (e.g. Category named "Kulliyya" or "General")
    const cat = item && item.category_id ? categoriesLookup[String(item.category_id)] : null;
    const catText = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`.trim();
    const optText = String(optionText || '');

    if (/kulliy|kuliy|കുല്ലിയ/i.test(catText) || /\bkulliy|\bkuliy|കുല്ലിയ/i.test(optText)) {
      return 'Kulliyya';
    }
    if (/\bgeneral\b|ജനറൽ|ജനറല്/i.test(catText) || /\(\s*general\b|\bgeneral\s*\)/i.test(optText)) {
      return 'General';
    }

    // 3. Standard Group / Individual fallback
    if (rawType === 'Group' || /\(group\)/i.test(optText)) return 'Group';
    return 'Individual';
  }

  function applySmartAutoPoints() {
    const ctrls = findResultFormControls();
    if (!ctrls) return;

    const { itemSel, posSel, gradeSel, ptsInput } = ctrls;
    const itemId = itemSel.value;
    if (!itemId) return;

    const optText = itemSel.options[itemSel.selectedIndex]?.textContent || '';
    const ruleKey = resolveRuleKey(itemId, optText);
    const rule = activeRules[ruleKey] || activeRules.Individual;

    const posVal = posSel.value;
    const gradeVal = gradeSel ? gradeSel.value : '';
    const total = (Number(rule[posVal]) || 0) + (Number(rule[gradeVal]) || 0);
    ptsInput.value = total;

    const parent = ptsInput.parentElement;
    const lbl = parent && parent.querySelector('label');
    if (lbl) {
      let badge = document.getElementById('prActiveRuleHint');
      if (!badge) {
        badge = document.createElement('span');
        badge.id = 'prActiveRuleHint';
        lbl.appendChild(badge);
      }
      badge.textContent = ruleKey + ' Rule';
    }
  }

  function patchAutoPoints() {
    if (typeof window.calculateAutoPoints === 'function' && !window.calculateAutoPoints.__prExtended) {
      const orig = window.calculateAutoPoints;
      window.calculateAutoPoints = function () {
        const res = orig.apply(this, arguments);
        try { applySmartAutoPoints(); } catch (_) {}
        return res;
      };
      window.calculateAutoPoints.__prExtended = true;
    }

    const ctrls = findResultFormControls();
    if (ctrls && !ctrls.itemSel.dataset.prBound) {
      ctrls.itemSel.dataset.prBound = '1';
      ctrls.itemSel.addEventListener('change', () => {
        refreshLookups().then(() => setTimeout(applySmartAutoPoints, 50));
      });
      ctrls.posSel.addEventListener('change', () => setTimeout(applySmartAutoPoints, 30));
      if (ctrls.gradeSel) {
        ctrls.gradeSel.addEventListener('change', () => setTimeout(applySmartAutoPoints, 30));
      }
    }
  }

  async function loadCustomPointRules() {
    injectPointRulesUI();
    enhanceItemTypeDropdown();
    const badge = document.getElementById('pointRulesBadge');

    try {
      const { data, error } = await db.from('fest_settings').select('id, ' + rulesColumn).limit(1);
      if (error) throw error;

      const saved = data && data.length > 0 && data[0][rulesColumn] ? data[0][rulesColumn] : DEFAULT_RULES;
      fillInputs(saved);
      applyRulesToMemory(saved);

      if (badge) {
        const hasAllFour = data && data.length > 0 && data[0][rulesColumn] &&
          data[0][rulesColumn].General && data[0][rulesColumn].Kulliyya;
        badge.textContent = hasAllFour
          ? `✅ Saved ${activeWing} Rules Active`
          : `⚙️ Set & Click Save (${activeWing})`;
      }
    } catch (_) {
      fillInputs(DEFAULT_RULES);
      applyRulesToMemory(DEFAULT_RULES);
      if (badge) badge.textContent = `⚙️ Default ${activeWing} Rules`;
    }

    await refreshLookups();
    patchAutoPoints();
  }

  window.saveCustomPointRules = async function () {
    const btn = document.getElementById('savePointRulesBtn');
    const rules = readInputs();
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

    try {
      const { data: existing, error: fetchErr } = await db.from('fest_settings').select('id').limit(1);
      if (fetchErr) throw fetchErr;

      let res;
      if (existing && existing.length > 0) {
        const updateData = { updated_at: new Date().toISOString() };
        updateData[rulesColumn] = rules;
        res = await db.from('fest_settings').update(updateData).eq('id', existing[0].id);
      } else {
        const insertData = {
          name: document.getElementById('festName')?.value.trim() || 'Arts & Sports Fest Portal',
          venue: document.getElementById('festVenue')?.value.trim() || '',
          year: document.getElementById('festYear')?.value.trim() || '',
          updated_at: new Date().toISOString()
        };
        insertData[rulesColumn] = rules;
        res = await db.from('fest_settings').insert(insertData);
      }

      if (res.error) throw res.error;

      applyRulesToMemory(rules);
      const badge = document.getElementById('pointRulesBadge');
      if (badge) badge.textContent = `✅ Saved ${activeWing} Rules Active`;

      if (typeof loadFestInfo === 'function') loadFestInfo();
      notify(`${activeWing} point rules (Individual, Group, General & Kulliyya) saved!`);
    } catch (err) {
      notify('Error: ' + err.message, true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = `💾 Save ${activeWing} Point Rules`; }
    }
  };

  window.resetDefaultPointRules = function () {
    fillInputs(DEFAULT_RULES);
    notify(`Default ${activeWing} points filled. Click "Save ${activeWing} Point Rules" to save.`);
  };

  function boot() {
    injectPointRulesUI();
    enhanceItemTypeDropdown();
    loadCustomPointRules();
    setTimeout(() => {
      enhanceItemTypeDropdown();
      patchAutoPoints();
    }, 500);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (btn && /results/i.test(btn.textContent || '')) {
        refreshLookups().then(patchAutoPoints);
      }
    });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) loadCustomPointRules();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();