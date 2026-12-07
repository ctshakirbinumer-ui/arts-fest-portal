// point-rules.js - Separate Custom Point Rules for Arts & Sports in admin.html
(function () {
  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const rulesColumn = activeWing === 'Sports' ? 'sports_point_rules' : 'point_rules';

  const DEFAULT_RULES = activeWing === 'Sports'
    ? {
        Individual: { '1st': 5, '2nd': 3, '3rd': 1, A: 0, B: 0, C: 0 },
        Group:      { '1st': 10, '2nd': 6, '3rd': 2, A: 0, B: 0, C: 0 }
      }
    : {
        Individual: { '1st': 5, '2nd': 3, '3rd': 1, A: 5, B: 3, C: 1 },
        Group:      { '1st': 10, '2nd': 6, '3rd': 2, A: 5, B: 3, C: 1 }
      };

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function injectPointRulesUI() {
    const festSection = document.getElementById('section-fest');
    if (!festSection || document.getElementById('customPointRulesBox')) return;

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
              Set and save points for <strong>${activeWing}</strong> events before the fest begins. Enter <code>0</code> for any position or grade not used.
            </p>
          </div>
          <span id="pointRulesBadge" class="text-xs font-semibold px-2.5 py-1 rounded-full ${badgeColor}">
            Loading...
          </span>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <div class="bg-indigo-50/70 border border-indigo-100 rounded-xl p-4">
            <h4 class="font-bold text-sm text-indigo-900 mb-3">👤 Individual ${activeWing} Items</h4>
            <div class="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 mb-1">1st Prize</label>
                <input id="pr-ind-1st" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">2nd Prize</label>
                <input id="pr-ind-2nd" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">3rd Prize</label>
                <input id="pr-ind-3rd" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">A Grade</label>
                <input id="pr-ind-A" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">B Grade</label>
                <input id="pr-ind-B" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">C Grade</label>
                <input id="pr-ind-C" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
            </div>
          </div>

          <div class="bg-emerald-50/70 border border-emerald-100 rounded-xl p-4">
            <h4 class="font-bold text-sm text-emerald-900 mb-3">👥 Group / Team ${activeWing} Items</h4>
            <div class="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 mb-1">1st Prize</label>
                <input id="pr-grp-1st" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">2nd Prize</label>
                <input id="pr-grp-2nd" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">3rd Prize</label>
                <input id="pr-grp-3rd" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">A Grade</label>
                <input id="pr-grp-A" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">B Grade</label>
                <input id="pr-grp-B" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
              <div>
                <label class="block font-semibold text-slate-600 mb-1">C Grade</label>
                <input id="pr-grp-C" type="number" min="0" step="any" class="w-full border rounded-lg px-2.5 py-2 bg-white font-bold text-sm" />
              </div>
            </div>
          </div>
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

  function applyRulesToMemory(rules) {
    if (typeof POINT_RULES === 'undefined' || !rules) return;
    ['Individual', 'Group'].forEach(type => {
      const src = rules[type] || DEFAULT_RULES[type];
      POINT_RULES[type]['1st'] = Number(src['1st']) || 0;
      POINT_RULES[type]['2nd'] = Number(src['2nd']) || 0;
      POINT_RULES[type]['3rd'] = Number(src['3rd']) || 0;
      POINT_RULES[type]['None'] = 0;
      POINT_RULES[type]['A'] = Number(src['A']) || 0;
      POINT_RULES[type]['B'] = Number(src['B']) || 0;
      POINT_RULES[type]['C'] = Number(src['C']) || 0;
    });
    try {
      if (typeof calculateAutoPoints === 'function') calculateAutoPoints();
    } catch (_) {}
  }

  function fillInputs(rules) {
    const ind = (rules && rules.Individual) || DEFAULT_RULES.Individual;
    const grp = (rules && rules.Group) || DEFAULT_RULES.Group;

    const map = {
      'pr-ind-1st': ind['1st'], 'pr-ind-2nd': ind['2nd'], 'pr-ind-3rd': ind['3rd'],
      'pr-ind-A': ind['A'],     'pr-ind-B': ind['B'],     'pr-ind-C': ind['C'],
      'pr-grp-1st': grp['1st'], 'pr-grp-2nd': grp['2nd'], 'pr-grp-3rd': grp['3rd'],
      'pr-grp-A': grp['A'],     'pr-grp-B': grp['B'],     'pr-grp-C': grp['C']
    };

    Object.entries(map).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el) el.value = Number(val) || 0;
    });
  }

  function readInputs() {
    const num = id => Math.max(0, Number(document.getElementById(id)?.value) || 0);
    return {
      Individual: {
        '1st': num('pr-ind-1st'), '2nd': num('pr-ind-2nd'), '3rd': num('pr-ind-3rd'),
        A: num('pr-ind-A'),       B: num('pr-ind-B'),       C: num('pr-ind-C')
      },
      Group: {
        '1st': num('pr-grp-1st'), '2nd': num('pr-grp-2nd'), '3rd': num('pr-grp-3rd'),
        A: num('pr-grp-A'),       B: num('pr-grp-B'),       C: num('pr-grp-C')
      }
    };
  }

  async function loadCustomPointRules() {
    injectPointRulesUI();
    const badge = document.getElementById('pointRulesBadge');

    try {
      const { data, error } = await db.from('fest_settings').select('id, ' + rulesColumn).limit(1);
      if (error) throw error;

      const saved = data && data.length > 0 && data[0][rulesColumn] ? data[0][rulesColumn] : DEFAULT_RULES;
      fillInputs(saved);
      applyRulesToMemory(saved);

      if (badge) {
        badge.textContent = (data && data.length > 0 && data[0][rulesColumn])
          ? `✅ Saved ${activeWing} Rules Active`
          : `⚙️ Default ${activeWing} Rules (Click Save)`;
      }
    } catch (_) {
      fillInputs(DEFAULT_RULES);
      applyRulesToMemory(DEFAULT_RULES);
      if (badge) badge.textContent = `⚙️ Default ${activeWing} Rules`;
    }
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
      notify(`${activeWing} point rules saved successfully!`);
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
    loadCustomPointRules();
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