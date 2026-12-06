// bulk-import.js - Excel & CSV Bulk Participant Importer for admin.html
(function () {
  let pendingBulkRows = [];

  function initBulkImportUI() {
    const form = document.getElementById('participantForm');
    if (!form || document.getElementById('bulkUploadCard')) return;

    const cardHTML = `
      <div id="bulkUploadCard" class="bg-emerald-50 border border-emerald-200 rounded-xl p-4 my-6 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-sm text-emerald-900">📊 Excel / CSV ബൾക്ക് അപ്‌ലോഡ് (Bulk Import)</h3>
            <p class="text-xs text-emerald-800">
              കോളങ്ങൾ: <code>Name</code>, <code>Team</code> (കോഡ്/പേര്), <code>Category</code> (കോഡ്/പേര്), <code>ChestNo</code> (ഒഴിച്ചിട്ടാൽ ഓട്ടോ നമ്പർ വരും).
            </p>
          </div>
          <button type="button" onclick="downloadSampleExcel()" class="bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-1.5 rounded-lg text-xs font-bold">
            ⬇ Download Sample Excel (.xlsx)
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <input id="bulkFileInput" type="file" accept=".xlsx,.xls,.csv" onchange="handleBulkFile(event)"
            class="text-xs bg-white border border-emerald-300 rounded-lg p-2 flex-1 min-w-[220px]" />
          <button id="bulkConfirmBtn" type="button" onclick="confirmBulkUpload()" class="hidden bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-bold">
            ✅ Upload to Supabase
          </button>
          <button id="bulkClearBtn" type="button" onclick="clearBulkPreview()" class="hidden bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-2 rounded-lg text-xs font-semibold">
            Cancel
          </button>
        </div>

        <div id="bulkPreviewBox" class="hidden bg-white border border-emerald-200 rounded-lg p-3 space-y-2 text-xs">
          <div id="bulkSummary" class="font-bold text-slate-800"></div>
          <div id="bulkErrors" class="hidden max-h-28 overflow-y-auto bg-red-50 text-red-700 p-2 rounded border border-red-200 space-y-1"></div>
          <div class="max-h-44 overflow-y-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-100 border-b">
                  <th class="p-1.5">Chest No</th>
                  <th class="p-1.5">പേര്</th>
                  <th class="p-1.5">ടീം</th>
                  <th class="p-1.5">കാറ്റഗറി</th>
                </tr>
              </thead>
              <tbody id="bulkPreviewBody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    form.insertAdjacentHTML('afterend', cardHTML);
  }

  function pickField(row, keys) {
    const normalized = {};
    Object.keys(row).forEach(k => {
      normalized[k.toLowerCase().replace(/[\s_-]+/g, '')] = row[k];
    });
    for (const k of keys) {
      if (normalized[k] !== undefined && String(normalized[k]).trim() !== '') {
        return String(normalized[k]).trim();
      }
    }
    return '';
  }

  window.downloadSampleExcel = function () {
    if (typeof XLSX === 'undefined') return showToast('Excel ലൈബ്രറി ലോഡ് ആയിട്ടില്ല. പേജ് റീഫ്രഷ് ചെയ്യുക.', true);
    const t1 = allTeams[0]?.code || 'ALP';
    const t2 = allTeams[1]?.code || t1;
    const c1 = allCategories[0]?.code || 'JR';
    const c2 = allCategories[1]?.code || c1;

    const sampleData = [
      { Name: 'Muhammed Ameen', Team: t1, Category: c1, ChestNo: '' },
      { Name: 'Fathima Nida', Team: t2, Category: c2, ChestNo: '' }
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Participants');
    XLSX.writeFile(wb, 'participants-template.xlsx');
  };

  window.handleBulkFile = async function (event) {
    const file = event.target.files[0];
    if (!file) return;

    if (typeof XLSX === 'undefined') {
      return showToast('Excel ലൈബ്രറി ലോഡ് ആയിട്ടില്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് റീഫ്രഷ് ചെയ്യുക.', true);
    }
    if (!allTeams.length || !allCategories.length) {
      event.target.value = '';
      return showToast('ആദ്യം Teams, Categories ടാബുകളിൽ ടീമുകളും കാറ്റഗറികളും ചേർക്കുക!', true);
    }

    try {
      let workbook;
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        workbook = XLSX.read(text, { type: 'string' });
      } else {
        const buf = await file.arrayBuffer();
        workbook = XLSX.read(buf, { type: 'array' });
      }

      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (!rows.length) return showToast('ഫയലിൽ ഡാറ്റ ഒന്നും കണ്ടെത്തിയില്ല.', true);

      const usedChests = new Set(allParticipants.map(p => String(p.chest_no).trim().toUpperCase()));
      let nextNum = parseInt(suggestNextChestNo(), 10) || 101;

      pendingBulkRows = [];
      const errors = [];

      rows.forEach((raw, idx) => {
        const rowNo = idx + 2;
        const name = pickField(raw, ['name', 'participant', 'participantname', 'student', 'studentname', 'പേര്']);
        const teamVal = pickField(raw, ['team', 'teamcode', 'teamname', 'group', 'ടീം']);
        const catVal = pickField(raw, ['category', 'categorycode', 'categoryname', 'cat', 'കാറ്റഗറി']);
        let chestNo = pickField(raw, ['chestno', 'chestnumber', 'chest', 'ചെസ്റ്റ്നമ്പർ']).toUpperCase();

        if (!name && !teamVal && !catVal) return;
        if (!name) return errors.push(`Row ${rowNo}: പേര് നൽകിയിട്ടില്ല.`);

        const team = allTeams.find(t =>
          t.code.toLowerCase() === teamVal.toLowerCase() || t.name.toLowerCase() === teamVal.toLowerCase()
        );
        if (!team) return errors.push(`Row ${rowNo} (${name}): "${teamVal}" എന്ന ടീം കണ്ടെത്തിയില്ല.`);

        const cat = allCategories.find(c =>
          c.code.toLowerCase() === catVal.toLowerCase() || c.name.toLowerCase() === catVal.toLowerCase()
        );
        if (!cat) return errors.push(`Row ${rowNo} (${name}): "${catVal}" എന്ന കാറ്റഗറി കണ്ടെത്തിയില്ല.`);

        if (!chestNo) {
          while (usedChests.has(String(nextNum))) nextNum++;
          chestNo = String(nextNum);
          nextNum++;
        } else if (usedChests.has(chestNo)) {
          return errors.push(`Row ${rowNo} (${name}): ചെസ്റ്റ് നമ്പർ "${chestNo}" ഇതിനകം നിലവിലുണ്ട്.`);
        }

        usedChests.add(chestNo);
        pendingBulkRows.push({
          name,
          team_id: team.id,
          category_id: cat.id,
          chest_no: chestNo,
          _teamName: team.name,
          _catName: cat.name
        });
      });

      document.getElementById('bulkPreviewBox').classList.remove('hidden');
      document.getElementById('bulkClearBtn').classList.remove('hidden');
      document.getElementById('bulkSummary').textContent =
        `ശരിയായ എൻട്രികൾ: ${pendingBulkRows.length} | പിശകുകൾ: ${errors.length}`;

      const errBox = document.getElementById('bulkErrors');
      if (errors.length) {
        errBox.classList.remove('hidden');
        errBox.innerHTML = errors.map(e => `<p>• ${esc(e)}</p>`).join('');
      } else {
        errBox.classList.add('hidden');
        errBox.innerHTML = '';
      }

      document.getElementById('bulkPreviewBody').innerHTML = pendingBulkRows.slice(0, 50).map(r => `
        <tr class="border-b">
          <td class="p-1.5 font-bold text-purple-700">${esc(r.chest_no)}</td>
          <td class="p-1.5 font-medium">${esc(r.name)}</td>
          <td class="p-1.5">${esc(r._teamName)}</td>
          <td class="p-1.5">${esc(r._catName)}</td>
        </tr>
      `).join('') + (pendingBulkRows.length > 50
        ? `<tr><td colspan="4" class="p-2 text-center text-slate-500">...കൂടാതെ ${pendingBulkRows.length - 50} പേർ കൂടി</td></tr>`
        : '');

      const btn = document.getElementById('bulkConfirmBtn');
      if (pendingBulkRows.length > 0) {
        btn.classList.remove('hidden');
        btn.textContent = `✅ Upload ${pendingBulkRows.length} Participants`;
      } else {
        btn.classList.add('hidden');
      }
    } catch (err) {
      showToast('ഫയൽ വായിക്കുന്നതിൽ പിശക്: ' + err.message, true);
    }
  };

  window.confirmBulkUpload = async function () {
    if (!pendingBulkRows.length) return;
    const btn = document.getElementById('bulkConfirmBtn');
    btn.disabled = true;
    btn.textContent = 'അപ്‌ലോഡ് ചെയ്യുന്നു...';

    const payload = pendingBulkRows.map(({ name, team_id, category_id, chest_no }) => ({
      name, team_id, category_id, chest_no
    }));

    const CHUNK = 100;
    let uploaded = 0;
    for (let i = 0; i < payload.length; i += CHUNK) {
      const batch = payload.slice(i, i + CHUNK);
      const { error } = await db.from('participants').insert(batch);
      if (error) {
        btn.disabled = false;
        btn.textContent = `✅ Upload ${pendingBulkRows.length} Participants`;
        return showToast(`പിശക് (${uploaded} പേർ സേവ് ആയി): ${error.message}`, true);
      }
      uploaded += batch.length;
    }

    btn.disabled = false;
    showToast(`${uploaded} മത്സരാർത്ഥികളെ വിജയകരമായി അപ്‌ലോഡ് ചെയ്തു!`);
    clearBulkPreview();
    loadParticipants();
  };

  window.clearBulkPreview = function () {
    pendingBulkRows = [];
    document.getElementById('bulkFileInput').value = '';
    document.getElementById('bulkPreviewBox').classList.add('hidden');
    document.getElementById('bulkConfirmBtn').classList.add('hidden');
    document.getElementById('bulkClearBtn').classList.add('hidden');
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBulkImportUI);
  } else {
    initBulkImportUI();
  }
})();