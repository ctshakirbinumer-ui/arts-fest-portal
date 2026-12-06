// point-rules.js - Custom Point Rules Setup for admin.html
(function () {
  const DEFAULT_RULES = {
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

    const html = `
      <div id="customPointRulesBox" class="mt-8 pt-6 border-t border-slate-200">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="text-lg font-bold text-slate-800">🏆 കസ്റ്റം പോയിന്റ് നിയമങ്ങൾ (Point Rules Setup)</h3>
            <p class="text-xs text-slate-500">
              ഫെസ്റ്റ് തുടങ്ങുന്നതിന് മുൻപ് ഓരോ സ്ഥാനത്തിനും ഗ്രേഡിനുമുള്ള പോയിന്റ് ഇവിടെ ടൈപ്പ് ചെയ്ത് സേവ് ചെയ്യുക. ഏതെങ്കിലും വിഭാഗത്തിന് പോയിന്റ് വേണ്ടെങ്കിൽ <code>0</code> നൽകുക.
            </p>
          </div>
          <span id="pointRulesBadge" class="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
            ലോഡ് ചെയ്യുന്നു...
          </span>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <!-- Individual Rules -->
          <div class="bg-indigo-50/70 border border-indigo-100 rounded-xl p-4">
            <h4 class="font-bold text-sm text-indigo-900 mb-3">👤 വ്യക്തിഗത ഇനങ്ങൾ (Individual)</h4>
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

          <!-- Group Rules -->
          <div class="bg-emerald-50/70 border border-emerald-100 rounded-xl p-4">
            <h4 class="font-bold text-sm text-emerald-900 mb-3">👥 ഗ്രൂപ്പ് ഇനങ്ങൾ (Group)</h4>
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
            💾 Save Point Rules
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
      const { data, error } = await db.from('fest_settings').select('id, point_rules').limit(1);
      if (error) throw error;

      const saved = data && data.length > 0 && data[0].point_rules ? data[0].point_rules : DEFAULT_RULES;
      fillInputs(saved);
      applyRulesToMemory(saved);

      if (badge) {
        badge.textContent = (data && data.length > 0 && data[0].point_rules)
          ? '✅ Saved Rules Active'
          : '⚙️ Default Rules (Save ചെയ്യാം)';
      }
    } catch (_) {
      fillInputs(DEFAULT_RULES);
      applyRulesToMemory(DEFAULT_RULES);
      if (badge) badge.textContent = '⚙️ Default Rules';
    }
  }

  window.saveCustomPointRules = async function () {
    const btn = document.getElementById('savePointRulesBtn');
    const rules = readInputs();
    if (btn) { btn.disabled = true; btn.textContent = 'സേവ് ചെയ്യുന്നു...'; }

    try {
      const { data: existing, error: fetchErr } = await db.from('fest_settings').select('id').limit(1);
      if (fetchErr) throw fetchErr;

      let res;
      if (existing && existing.length > 0) {
        res = await db
          .from('fest_settings')
          .update({ point_rules: rules, updated_at: new Date().toISOString() })
          .eq('id', existing[0].id);
      } else {
        const festName = document.getElementById('festName')?.value.trim() || 'Arts Fest Portal';
        const festVenue = document.getElementById('festVenue')?.value.trim() || '';
        const festYear = document.getElementById('festYear')?.value.trim() || '';
        res = await db
          .from('fest_settings')
          .insert({
            name: festName,
            venue: festVenue,
            year: festYear,
            point_rules: rules,
            updated_at: new Date().toISOString()
          });
      }

      if (res.error) throw res.error;

      applyRulesToMemory(rules);
      const badge = document.getElementById('pointRulesBadge');
      if (badge) badge.textContent = '✅ Saved Rules Active';

      if (typeof loadFestInfo === 'function') loadFestInfo();
      notify('കസ്റ്റം പോയിന്റ് നിയമങ്ങൾ വിജയകരമായി സേവ് ചെയ്തു!');
    } catch (err) {
      notify('പിശക്: ' + err.message, true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '💾 Save Point Rules'; }
    }
  };

  window.resetDefaultPointRules = function () {
    fillInputs(DEFAULT_RULES);
    notify('ഡിഫോൾട്ട് പോയിന്റുകൾ നിറച്ചു. സേവ് ചെയ്യാൻ "Save Point Rules" അമർത്തുക.');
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