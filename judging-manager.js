// judging-manager.js - Admin Judging List Downloader (PDF & Excel),
// Pre-Reg Song/Topic Config, and Bulk Concept Note Auto-Reader (Excel / PDF / Word / Paste)
// with Category + Program Matching & Automatic Judging Criteria Extraction
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const CRITERIA_PRESETS = {
    standard: 'Presentation (25), Skill / Content (25), Creativity (25), Overall (25)',
    song: 'Sruti / Pitch (30), Tala / Rhythm (30), Bhava / Feel (20), Overall (20)',
    speech: 'Content & Depth (30), Language & Style (25), Delivery & Confidence (25), Impact (20)',
    dance: 'Choreography (30), Rhythm & Sync (30), Expression & Costume (20), Impact (20)',
    writing: 'Theme & Originality (30), Language & Style (30), Structure (20), Neatness (20)',
    simple: 'Marks (100)'
  };

  // Semantic dimension rules for reading Concept Note prose (English + Malayalam)
  const SEMANTIC_CRITERIA_RULES = [
    { label: 'Tajweed & Pronunciation', rx: /tajweed|makhraj|qira|pronunciation|diction|articulation|phonetic|തജ്‌വീദ്|മഖ്റജ്|ഉച്ചാരണം/i },
    { label: 'Sruti / Voice & Melody', rx: /sruti|shruthi|pitch|melody|tune|voice|raga|vocal|singing|ശ്രുതി|രാഗം|ശബ്ദം|ആലാപനം|ഈണം/i },
    { label: 'Tala / Rhythm & Tempo', rx: /tala|thala|rhythm|beat|tempo|meter|metre|താളം|ലയം/i },
    { label: 'Content & Depth', rx: /content|theme|topic|subject|argument|points|message|knowledge|relevance|ഉള്ളടക്കം|വിഷയം|ആശയം|അറിവ്/i },
    { label: 'Language & Fluency', rx: /language|fluency|vocabulary|grammar|style|idiom|eloquence|diction|ഭാഷ|ശൈലി|വ്യാകരണം|ഒഴുക്ക്/i },
    { label: 'Creativity & Originality', rx: /creativ|original|imagination|unique|innovation|novelty|മൗലികത|ഭാവന|സർഗ്ഗാത്മകത/i },
    { label: 'Choreography & Formation', rx: /choreograph|formation|steps|movement|blocking|action|ചുവടുകൾ|ചലനം/i },
    { label: 'Coordination & Sync', rx: /coordinat|synchron|teamwork|unity|group\s*harmony|ഏകോപനം|ഒത്തൊരുമ/i },
    { label: 'Expression & Bhava', rx: /expression|bhava|emotion|feel|acting|abhinaya|ഭാവം|അഭിനയം/i },
    { label: 'Delivery & Confidence', rx: /delivery|confidence|body\s*language|eye\s*contact|stage\s*presence|posture|ആത്മവിശ്വാസം|അവതരണം/i },
    { label: 'Costume & Props', rx: /costume|makeup|dress|attire|props|decor|വേഷവിധാനം|ചമയം/i },
    { label: 'Structure & Organization', rx: /structure|organiz|coherence|flow|intro|conclusion|layout|ഘടന|ക്രമീകരണം/i },
    { label: 'Neatness & Aesthetics', rx: /neat|clean|handwriting|calligraph|legib|aesthetic|color|colour|shading|കയ്യക്ഷരം|വൃത്തി|ഭംഗി|നിറം/i },
    { label: 'Memory & Accuracy', rx: /memor|by\s*heart|accuracy|exact|recall|correctness|മനഃപാഠം|കൃത്യത/i },
    { label: 'Technique & Rules', rx: /technique|skill|form|stamina|speed|rules|discipline|സാങ്കേതികത|നിയമം|വേഗത/i }
  ];

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    schedules: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    loading: false
  };

  const ui = {
    search: '',
    catFilter: '',
    onlyPreReg: false,
    onlyWithConcept: false,
    selectedItemId: '',
    showTeamName: false,
    showCandidateName: false,
    includeItemDetails: true,
    includeConceptNote: true,
    criteriaPreset: 'standard',
    criteriaText: CRITERIA_PRESETS.standard,
    judgeCopies: 1,
    activeModalTab: 'download', // 'download' | 'concepts' | 'configure'
    // Configure Song/Topic tab
    cfgSearch: '',
    cfgCat: '',
    // Concept Notes Bulk Upload tab
    cnSearch: '',
    cnCat: '',
    cnMode: 'list', // 'list' | 'bulk'
    cnBulkSub: 'excel', // 'excel' | 'doc' | 'paste'
    cnParsed: [],
    cnPasteText: '',
    cnDefaultCatId: '',
    cnEditItemId: ''
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function getStudentCode(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getRegCodeLetter(r) {
    return String((r && (r.code_letter || r.code || r.code_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function parseCriteriaColumns(text) {
    const cols = String(text || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    return cols.length ? cols.slice(0, 7) : ['Marks (100)'];
  }

  function loadExternalScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load library: ' + src));
      document.head.appendChild(s);
    });
  }

  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await loadExternalScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
    return window.XLSX;
  }

  async function ensureMammoth() {
    if (window.mammoth) return window.mammoth;
    await loadExternalScript('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js');
    return window.mammoth;
  }

  async function ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await loadExternalScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }

  // =========================================================
  // 1. CONCEPT NOTE AUTO-ANALYZER (Extracts Criteria & Time Limit)
  // =========================================================
  function distributeMarks(labels) {
    const clean = labels.filter(Boolean).slice(0, 6);
    if (!clean.length) return '';
    const n = clean.length;
    const base = Math.floor(100 / n);
    let rem = 100 - base * n;
    // Prefer neat multiples of 5 when n is 3, 4, 5, 6
    const presets = {
      1: [100],
      2: [50, 50],
      3: [35, 35, 30],
      4: [25, 25, 25, 25],
      5: [20, 20, 20, 20, 20],
      6: [20, 20, 15, 15, 15, 15]
    };
    const weights = presets[n] || clean.map(() => {
      const v = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      return v;
    });
    return clean.map((lbl, idx) => `${lbl} (${weights[idx]})`).join(', ');
  }

  function extractTimeLimitFromNote(text) {
    const raw = String(text || '');
    if (!raw.trim()) return '';
    const explicit = raw.match(
      /(?:time(?:\s*limit)?|duration|max(?:imum)?\s*time|സമയം|ദൈർഘ്യം)\s*[:\-–=]?\s*([0-9]+(?:\.[0-9]+)?(?:\s*(?:to|\-|–)\s*[0-9]+)?\s*(?:mins?|minutes?|hrs?|hours?|secs?|seconds?|മിനിറ്റ്|മണിക്കൂർ))/i
    );
    if (explicit && explicit[1]) return explicit[1].replace(/\s+/g, ' ').trim();

    const inline = raw.match(
      /\b([0-9]{1,3}(?:\.[0-9]+)?\s*(?:minutes?|mins?|hours?|hrs?|മിനിറ്റ്|മണിക്കൂർ))\b/i
    );
    return inline && inline[1] ? inline[1].replace(/\s+/g, ' ').trim() : '';
  }

  function parseExplicitCriteriaBlock(text) {
    const raw = String(text || '');
    const m = raw.match(
      /(?:judging\s*criteria|evaluation\s*criteria|assessment\s*criteria|marking\s*(?:scheme|criteria|points)|criteria(?:\s*for\s*judg(?:ing|ment))?|basis\s*of\s*judg(?:ing|ment)|points?\s*(?:distribution|split)|മാനദണ്ഡങ്ങൾ|മൂല്യനിർണ്ണയ\s*മാനദണ്ഡങ്ങൾ|മൂല്യനിർണ്ണയം|മാർക്ക്\s*വിതരണം)\s*[:\-–]?\s*([\s\S]{3,650})/i
    );
    if (!m || !m[1]) return '';

    let block = m[1];
    // Cut off at the next unrelated heading
    const stopM = block.match(/\n\s*(?:rules|general\s*rules|note|notes|instructions|eligibility|time\s*limit|duration|participants|theme|topic|നിബന്ധനകൾ|കുറിപ്പ്)\s*[:\-–]/i);
    if (stopM) block = block.slice(0, stopM.index);
    const doubleBreak = block.indexOf('\n\n');
    if (doubleBreak > 12) block = block.slice(0, doubleBreak);

    // Split into individual criterion entries
    let parts = block
      .split(/\n+|;|•|▪|●|→/)
      .flatMap(seg => {
        // Also split comma-separated criteria on a single line if there are >= 2 commas
        const t = seg.trim();
        if (!t) return [];
        if ((t.match(/,/g) || []).length >= 1 && t.length < 180) {
          return t.split(',').map(x => x.trim()).filter(Boolean);
        }
        return [t];
      });

    const parsed = [];
    for (const seg of parts) {
      let line = seg
        .replace(/^[\-\*•▪●\d]+[.)\]:\-]?\s*/, '')
        .replace(/\.$/, '')
        .trim();
      if (line.length < 2 || line.length > 68) continue;
      if (/^(total|grand\s*total|ആകെ)\b/i.test(line)) continue;

      // Detect mark value in formats: "Content (30)", "Content - 30", "Content: 30 marks", "30% Content"
      let mark = null;
      let label = line;

      const mEndParen = line.match(/^(.+?)\s*\(\s*(\d{1,3})\s*(?:%|marks?|pts?|points?)?\s*\)$/i);
      const mEndDash = line.match(/^(.+?)\s*[:\-–=]\s*(\d{1,3})\s*(?:%|marks?|pts?|points?)?$/i);
      const mEndNum = line.match(/^(.+?)\s+(\d{1,3})\s*(?:%|marks?|pts?|points?)$/i);
      const mStartNum = line.match(/^(\d{1,3})\s*(?:%|marks?|pts?|points?)\s*[:\-–]?\s*(.+)$/i);

      if (mEndParen) {
        label = mEndParen[1].trim();
        mark = Number(mEndParen[2]);
      } else if (mEndDash) {
        label = mEndDash[1].trim();
        mark = Number(mEndDash[2]);
      } else if (mEndNum) {
        label = mEndNum[1].trim();
        mark = Number(mEndNum[2]);
      } else if (mStartNum) {
        mark = Number(mStartNum[1]);
        label = mStartNum[2].trim();
      }

      label = label.replace(/[:\-–]+$/, '').trim();
      if (label.length < 2 || label.length > 42) continue;
      parsed.push({ label, mark });
      if (parsed.length >= 6) break;
    }

    if (parsed.length < 2) return '';
    const hasMarks = parsed.some(p => p.mark !== null && p.mark > 0);
    if (hasMarks) {
      return parsed.map(p => (p.mark ? `${p.label} (${p.mark})` : p.label)).join(', ');
    }
    return distributeMarks(parsed.map(p => p.label));
  }

  function inferDefaultCriteriaByItemName(itemName) {
    const nm = String(itemName || '').toLowerCase();
    if (/song|pattu|paattu|mappila|ganam|music|poem|recit|kavitha|qira|madh|burda/i.test(nm)) return CRITERIA_PRESETS.song;
    if (/speech|elocution|debate|prasang|talk|extempore|quiz/i.test(nm)) return CRITERIA_PRESETS.speech;
    if (/oppana|duff|kolkali|arabana|dance|mime|skit|drama|group/i.test(nm)) return CRITERIA_PRESETS.dance;
    if (/essay|story|writing|drawing|painting|calligraphy|poster|cartoon/i.test(nm)) return CRITERIA_PRESETS.writing;
    return CRITERIA_PRESETS.standard;
  }

  function analyzeConceptNote(noteText, itemName) {
    const text = String(noteText || '').trim();
    const timeLimit = extractTimeLimitFromNote(text);

    // 1. Explicit Criteria list inside the Concept Note
    const explicit = parseExplicitCriteriaBlock(text);
    if (explicit) {
      return { criteria: explicit, timeLimit, source: 'explicit' };
    }

    // 2. Semantic Keyword Extraction directly from Concept Note prose
    if (text.length >= 12) {
      const matched = [];
      for (const rule of SEMANTIC_CRITERIA_RULES) {
        if (rule.rx.test(text)) matched.push(rule.label);
        if (matched.length >= 4) break;
      }
      if (matched.length >= 2) {
        if (matched.length < 4 && !matched.some(l => /overall|presentation|delivery/i.test(l))) {
          matched.push('Overall Impact');
        }
        return { criteria: distributeMarks(matched), timeLimit, source: 'inferred' };
      }
    }

    // 3. Smart fallback based on program name
    return { criteria: inferDefaultCriteriaByItemName(itemName), timeLimit, source: 'fallback' };
  }

  // =========================================================
  // 2. CATEGORY + PROGRAM MATCHER FOR BULK CONCEPT NOTES
  // =========================================================
  function normKey(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function findCategoryFromText(raw) {
    const q = normKey(raw);
    if (!q) return null;
    return (
      st.categories.find(c => normKey(c.code) === q && normKey(c.code).length > 0) ||
      st.categories.find(c => normKey(c.name) === q) ||
      st.categories.find(c => normKey(c.name).length > 2 && q.includes(normKey(c.name))) ||
      null
    );
  }

  function detectCategoryHeadingLine(line) {
    const clean = normKey(line);
    if (!clean || clean.length > 55) return null;
    // Strip prefixes like "Category:", "Section:", "1."
    const stripped = clean.replace(/^(category|section|wing|part|വിഭാഗം|കാറ്റഗറി)\s+/i, '').trim();
    const byExact = st.categories.find(c =>
      normKey(c.name) === stripped || (c.code && normKey(c.code) === stripped)
    );
    if (byExact) return byExact;

    // Also detect "Category: Aliya"
    if (/^(category|section|വിഭാഗം|കാറ്റഗറി)\b/i.test(line.trim())) {
      return findCategoryFromText(stripped);
    }
    return null;
  }

  // Detect if a line is a Program Heading (checks Item Code + Category + Item Name accurately)
  function matchLineToItems(line, currentCat) {
    const raw = String(line || '').trim();
    if (!raw || raw.length > 130) return null;
    const clean = normKey(raw);
    if (!clean) return null;

    // Avoid matching obvious body sentences
    if (/^(note|rule|rules|criteria|judging|time|duration|marks|total|instructions|നിബന്ധന|മാനദണ്ഡ)/i.test(raw)) {
      return null;
    }

    // 1. Exact Item Code match at start or in brackets (e.g. "A101 - Mappilappattu" or "[A101]")
    for (const it of st.items) {
      if (!it.item_code) continue;
      const code = String(it.item_code).trim();
      const escCode = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const codeRx = new RegExp(`(?:^|[\\[\\(])${escCode}(?:[\\]\\)\\s:\\-–]|$)`, 'i');
      if (codeRx.test(raw)) {
        return { items: [it], confidence: 'exact_code', detectedCat: st.catsById[String(it.category_id)] || currentCat };
      }
    }

    // Check if the heading line itself mentions a category (e.g. "Mappilappattu (Bidaya)" or "Aliya - Speech")
    let lineCat = currentCat;
    for (const c of st.categories) {
      const cName = normKey(c.name);
      const cCode = normKey(c.code);
      if (cName.length > 2 && new RegExp(`\\b${cName.replace(/\s+/g, '\\s+')}\\b`, 'i').test(clean)) {
        lineCat = c;
        break;
      }
      if (cCode.length >= 2 && new RegExp(`(?:\\(|\\b)${cCode}(?:\\)|\\b)`, 'i').test(clean)) {
        lineCat = c;
        break;
      }
    }

    // 2. Match by Program Name (sort longest names first so specific names win over generic substrings)
    const sortedByLen = [...st.items].sort((a, b) => String(b.name || '').length - String(a.name || '').length);
    const matchingNameItems = [];
    let matchedNameKey = '';

    for (const it of sortedByLen) {
      const nKey = normKey(it.name);
      if (nKey.length < 3) continue;
      const rx = new RegExp(`(^|\\s)${nKey.replace(/\s+/g, '\\s+')}(\\s|$)`, 'i');
      if (rx.test(clean)) {
        // Ensure the heading line isn't a long body paragraph that just happens to mention the word
        if (clean.length <= nKey.length + 38) {
          matchedNameKey = nKey;
          break;
        }
      }
    }

    if (!matchedNameKey) return null;

    st.items.forEach(it => {
      if (normKey(it.name) === matchedNameKey) matchingNameItems.push(it);
    });

    if (lineCat) {
      const exactCatItems = matchingNameItems.filter(it => String(it.category_id) === String(lineCat.id));
      if (exactCatItems.length > 0) {
        return { items: exactCatItems, confidence: 'exact_cat', detectedCat: lineCat };
      }
    }

    if (matchingNameItems.length === 1) {
      return { items: matchingNameItems, confidence: 'exact_name', detectedCat: st.catsById[String(matchingNameItems[0].category_id)] || null };
    }

    // Same program name exists in multiple categories & no category heading was specified above it
    return { items: matchingNameItems, confidence: 'multi_cat', detectedCat: null };
  }

  function parseDocumentTextIntoConceptNotes(fullText, defaultCatId) {
    const lines = String(fullText || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');

    let currentCat = defaultCatId ? (st.catsById[String(defaultCatId)] || null) : null;
    const sections = [];
    let activeSection = null;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine) {
        if (activeSection && activeSection.lines.length) activeSection.lines.push('');
        continue;
      }

      const catHead = detectCategoryHeadingLine(rawLine);
      if (catHead) {
        currentCat = catHead;
        if (activeSection) {
          sections.push(activeSection);
          activeSection = null;
        }
        continue;
      }

      const itemHit = matchLineToItems(rawLine, currentCat);
      if (itemHit) {
        if (activeSection) sections.push(activeSection);
        activeSection = {
          heading: rawLine,
          items: itemHit.items,
          confidence: itemHit.confidence,
          lines: []
        };
        // If concept note starts on the same line after a colon/dash (e.g. "A101 Mappilappattu: Time 5 min...")
        const afterSep = rawLine.match(/[:\-–]\s*(.{18,})$/);
        if (afterSep && afterSep[1] && !matchLineToItems(afterSep[1], currentCat)) {
          activeSection.lines.push(afterSep[1].trim());
        }
      } else if (activeSection) {
        activeSection.lines.push(rawLine);
      }
    }
    if (activeSection) sections.push(activeSection);

    // Flatten sections into per-item preview rows
    const results = [];
    const seenItemIds = new Set();

    sections.forEach(sec => {
      const noteText = sec.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!noteText) return;

      sec.items.forEach(item => {
        if (seenItemIds.has(String(item.id))) return;
        seenItemIds.add(String(item.id));
        const analyzed = analyzeConceptNote(noteText, item.name);
        results.push({
          uid: String(item.id),
          selected: true,
          item,
          cat: st.catsById[String(item.category_id)] || null,
          confidence: sec.confidence,
          conceptNote: noteText,
          criteria: analyzed.criteria,
          criteriaSource: analyzed.source,
          timeLimit: analyzed.timeLimit
        });
      });
    });

    return results;
  }

  function extractExcelCol(obj, patterns) {
    const keys = Object.keys(obj);
    for (const pat of patterns) {
      const k = keys.find(key => pat.test(String(key).trim()));
      if (k !== undefined && obj[k] !== undefined && String(obj[k]).trim() !== '') {
        return String(obj[k]).trim();
      }
    }
    return '';
  }

  function parseExcelRowsIntoConceptNotes(rawRows, defaultCatId) {
    const results = [];
    const seenItemIds = new Set();

    rawRows.forEach((obj, idx) => {
      const codeRaw = extractExcelCol(obj, [/^(item[\s_-]*code|program[\s_-]*code|code)$/i, /code/i]);
      const catRaw = extractExcelCol(obj, [/^(category|cat|category[\s_-]*name|category[\s_-]*code|section|വിഭാഗം|കാറ്റഗറി)$/i, /categor|cat/i]);
      const nameRaw = extractExcelCol(obj, [/^(item[\s_-]*name|program[\s_-]*name|program|item|name|പരിപാടി)$/i, /item|program/i]);
      const noteRaw = extractExcelCol(obj, [/^(concept[\s_-]*note|concept|rules|guidelines|description|instructions|note|കൺസപ്റ്റ്\s*നോട്ട്)$/i, /concept|rule|guideline|desc/i]);
      const critRaw = extractExcelCol(obj, [/^(judging[\s_-]*criteria|criteria|marking[\s_-]*scheme|marks|മാനദണ്ഡങ്ങൾ)$/i, /criteria|marking/i]);
      const timeRaw = extractExcelCol(obj, [/^(time[\s_-]*limit|duration|time|സമയം)$/i, /time|duration/i]);

      if (!codeRaw && !nameRaw && !noteRaw && !critRaw) return;

      const catObj = catRaw
        ? findCategoryFromText(catRaw)
        : (defaultCatId ? st.catsById[String(defaultCatId)] : null);

      let matchedItems = [];
      let confidence = 'not_found';

      if (codeRaw) {
        const byCode = st.items.find(it => String(it.item_code || '').trim().toLowerCase() === codeRaw.toLowerCase());
        if (byCode) {
          matchedItems = [byCode];
          confidence = 'exact_code';
        }
      }

      if (!matchedItems.length && nameRaw) {
        const nKey = normKey(nameRaw);
        const byName = st.items.filter(it => normKey(it.name) === nKey);
        if (catObj) {
          const exactCat = byName.filter(it => String(it.category_id) === String(catObj.id));
          if (exactCat.length) {
            matchedItems = exactCat;
            confidence = 'exact_cat';
          }
        }
        if (!matchedItems.length && byName.length === 1) {
          matchedItems = byName;
          confidence = 'exact_name';
        } else if (!matchedItems.length && byName.length > 1 && !catRaw) {
          matchedItems = byName;
          confidence = 'multi_cat';
        }
      }

      if (!matchedItems.length) {
        results.push({
          uid: 'err_' + idx,
          selected: false,
          item: null,
          rawLabel: `${codeRaw ? '[' + codeRaw + '] ' : ''}${nameRaw || 'Row ' + (idx + 1)}`,
          rawCat: catRaw,
          cat: catObj,
          confidence: 'not_found',
          conceptNote: noteRaw,
          criteria: critRaw,
          criteriaSource: 'manual',
          timeLimit: timeRaw
        });
        return;
      }

      matchedItems.forEach(item => {
        if (seenItemIds.has(String(item.id))) return;
        seenItemIds.add(String(item.id));
        const analyzed = analyzeConceptNote(noteRaw, item.name);
        results.push({
          uid: String(item.id),
          selected: true,
          item,
          cat: st.catsById[String(item.category_id)] || null,
          confidence,
          conceptNote: noteRaw,
          criteria: critRaw || analyzed.criteria,
          criteriaSource: critRaw ? 'excel' : analyzed.source,
          timeLimit: timeRaw || analyzed.timeLimit
        });
      });
    });

    return results;
  }

  async function extractTextFromPdfOrDocx(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext === 'txt' || ext === 'md') {
      return file.text();
    }
    if (ext === 'docx') {
      const mammoth = await ensureMammoth();
      const buf = await file.arrayBuffer();
      const res = await mammoth.extractRawText({ arrayBuffer: buf });
      return res.value || '';
    }
    if (ext === 'pdf') {
      const pdfjs = await ensurePdfJs();
      const buf = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
      let out = '';
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        let lastY = null;
        let pageText = '';
        for (const item of content.items) {
          const y = item.transform ? Math.round(item.transform[5]) : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
            pageText += '\n';
          } else if (pageText && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
            pageText += ' ';
          }
          pageText += item.str;
          lastY = y;
        }
        out += pageText + '\n\n';
      }
      return out;
    }
    throw new Error('Unsupported document type. Use .xlsx, .csv, .pdf, .docx, or .txt');
  }

  async function downloadSampleConceptExcel() {
    try {
      const XLSX = await ensureSheetJS();
      const rows = st.items.length > 0
        ? st.items.map(it => {
            const c = st.catsById[String(it.category_id)];
            return {
              'Item Code': it.item_code || '',
              'Category': c ? c.name : '',
              'Program Name': it.name,
              'Concept Note': it.concept_note || '',
              'Judging Criteria (Auto if blank)': it.judging_criteria || '',
              'Time Limit (Auto if blank)': it.time_limit || ''
            };
          })
        : [
            {
              'Item Code': 'A101',
              'Category': 'Bidaya',
              'Program Name': 'Mappilappattu',
              'Concept Note': 'Time Limit: 5 Minutes. Traditional Mappilappattu only. Judging Criteria: Sruti & Melody (30), Tala & Rhythm (25), Pronunciation & Language (25), Overall Expression (20).',
              'Judging Criteria (Auto if blank)': '',
              'Time Limit (Auto if blank)': ''
            },
            {
              'Item Code': 'A102',
              'Category': 'Aliya',
              'Program Name': 'Arabic Speech',
              'Concept Note': 'Duration: 7 Minutes. Topic given 10 minutes before stage. Evaluated on content depth, Arabic fluency, pronunciation, confidence and stage delivery.',
              'Judging Criteria (Auto if blank)': '',
              'Time Limit (Auto if blank)': ''
            }
          ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 24 }, { wch: 52 }, { wch: 38 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Concept_Notes`);

      const guide = [
        { Column: 'Item Code', Notes: 'Exact program code (helps exact matching)' },
        { Column: 'Category', Notes: 'Exact Category Name or Code (ensures each category gets its own Concept Note)' },
        { Column: 'Program Name', Notes: 'Exact Program Name as added in 4. Items' },
        { Column: 'Concept Note', Notes: 'Paste full Concept Note / Rules here. System automatically reads Criteria & Time Limit from this text!' },
        { Column: 'Judging Criteria (Auto if blank)', Notes: 'Leave BLANK to auto-extract from Concept Note, or enter manually like: Content (30), Fluency (30), Delivery (40)' },
        { Column: 'Time Limit (Auto if blank)', Notes: 'Leave BLANK to auto-detect from Concept Note, or type e.g. 5 Minutes' }
      ];
      const ws2 = XLSX.utils.json_to_sheet(guide);
      ws2['!cols'] = [{ wch: 30 }, { wch: 68 }];
      XLSX.utils.book_append_sheet(wb, ws2, 'Instructions');

      XLSX.writeFile(wb, `${activeWing}_Concept_Notes_Template.xlsx`);
      notify(`✅ ${activeWing} Concept Notes Excel template downloaded (pre-filled with your programs)!`);
    } catch (err) {
      notify('Error: ' + err.message, true);
    }
  }

  // =========================================================
  // 3. FETCH INTERCEPTOR (Attach requires_item_details & Auto-Sync)
  // =========================================================
  const prevFetch = window.fetch.bind(window);

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await prevFetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (method === 'POST' && rawUrl.includes('/rest/v1/items') && init && typeof init.body === 'string') {
      try {
        const chk = document.getElementById('jmNewItemPreReg');
        if (chk) {
          const reqVal = Boolean(chk.checked);
          const body = JSON.parse(init.body);
          if (Array.isArray(body)) {
            body.forEach(r => { if (r && r.requires_item_details === undefined) r.requires_item_details = reqVal; });
          } else if (body && typeof body === 'object' && body.requires_item_details === undefined) {
            body.requires_item_details = reqVal;
          }
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(items|registrations|stage_schedules|teams|categories|participants)/.test(rawUrl)) {
      if (method === 'POST' && rawUrl.includes('/rest/v1/items')) {
        const chk = document.getElementById('jmNewItemPreReg');
        if (chk) chk.checked = false;
      }
      clearTimeout(window.__jmReloadTimer);
      window.__jmReloadTimer = setTimeout(() => loadJudgingData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 4. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('jmManagerStyles')) return;
    const style = document.createElement('style');
    style.id = 'jmManagerStyles';
    style.textContent = `
      .jm-prereg-pill {
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #475569;
        font-size: 11px;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 999px;
        cursor: pointer;
        margin-right: 6px;
        white-space: nowrap;
        transition: all 0.14s ease;
      }
      .jm-prereg-pill.on {
        background: #fef3c7;
        border-color: #f59e0b;
        color: #92400e;
      }
      .jm-prereg-pill:hover { filter: brightness(0.95); }

      .jm-new-prereg-lbl {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 11px;
        border-radius: 10px;
        border: 1.5px solid #cbd5e1;
        background: #fffbeb;
        color: #92400e;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
      }

      .jm-panel {
        margin-top: 20px;
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.97);
        box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body.fest-dark .jm-panel {
        background: rgba(15, 23, 42, 0.94);
        border-color: #334155;
        color: #f8fafc;
      }
      .jm-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10115;
        background: rgba(2, 6, 23, 0.78);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .jm-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 1120px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
      }
      body.fest-dark .jm-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .jm-modal-head {
        padding: 16px 22px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }
      body.fest-dark .jm-modal-head { border-color: #1e293b; }
      .jm-modal-body {
        padding: 18px 22px 24px;
        overflow-y: auto;
        flex: 1;
      }

      .jm-inp, .jm-sel, .jm-txt {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 8px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
        box-sizing: border-box;
        font-family: inherit;
      }
      body.fest-dark .jm-inp, body.fest-dark .jm-sel, body.fest-dark .jm-txt {
        background: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      html body button.jm-btn[type="button"] {
        border: 1px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
        padding: 8px 13px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
        transition: all 0.15s ease;
      }
      body.fest-dark button.jm-btn[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.jm-btn.primary[type="button"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.jm-btn.primary[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
      }
      html body button.jm-btn.pdf[type="button"] {
        border: none !important;
        background-color: #e11d48 !important;
        background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.jm-btn.excel[type="button"] {
        border: none !important;
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #047857) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.jm-btn.amber[type="button"] {
        border: none !important;
        background-color: #d97706 !important;
        background-image: linear-gradient(135deg, #d97706, #b45309) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.jm-btn:disabled { opacity: 0.45; cursor: not-allowed; }

      .jm-workspace {
        display: grid;
        grid-template-columns: 315px minmax(0, 1fr);
        gap: 16px;
        align-items: start;
      }
      @media (max-width: 860px) {
        .jm-workspace { grid-template-columns: 1fr; }
      }

      .jm-item-picker {
        border: 1px solid #e2e8f0;
        border-radius: 15px;
        background: #f8fafc;
        overflow: hidden;
      }
      body.fest-dark .jm-item-picker {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .jm-item-list {
        max-height: 460px;
        overflow-y: auto;
        padding: 7px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .jm-pick-row {
        padding: 9px 11px;
        border-radius: 11px;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        text-align: left;
        transition: all 0.14s ease;
      }
      .jm-pick-row:hover { border-color: #6366f1; }
      .jm-pick-row.active {
        border-color: #4f46e5;
        background: #eef2ff;
        box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.28);
      }
      body[data-fest-wing="Sports"] .jm-pick-row.active {
        border-color: #059669;
        background: #ecfdf5;
      }
      body.fest-dark .jm-pick-row {
        background: #0f172a;
        border-color: #334155;
      }
      body.fest-dark .jm-pick-row.active {
        background: rgba(79, 70, 229, 0.25);
        border-color: #818cf8;
      }

      .jm-preview-card {
        border: 1.5px solid #e2e8f0;
        border-radius: 16px;
        padding: 16px;
        background: #ffffff;
      }
      body.fest-dark .jm-preview-card {
        background: #0f172a;
        border-color: #334155;
      }

      .jm-concept-preview {
        margin-top: 10px;
        padding: 10px 13px;
        border-radius: 12px;
        background: #f5f3ff;
        border: 1px solid #ddd6fe;
        font-size: 12px;
        line-height: 1.48;
      }
      body.fest-dark .jm-concept-preview {
        background: rgba(76, 29, 149, 0.24);
        border-color: rgba(167, 139, 250, 0.35);
      }

      .jm-options-box {
        padding: 12px 14px;
        border-radius: 13px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin: 12px 0;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      body.fest-dark .jm-options-box {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      .jm-dropzone {
        border: 2px dashed #cbd5e1;
        border-radius: 15px;
        padding: 20px 16px;
        text-align: center;
        background: #f8fafc;
        cursor: pointer;
      }
      body.fest-dark .jm-dropzone {
        background: rgba(30, 41, 59, 0.55);
        border-color: #475569;
      }

      .jm-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        white-space: nowrap;
      }
      .jm-b-amber { background: #fef3c7; color: #92400e; }
      .jm-b-blue { background: #dbeafe; color: #1d4ed8; }
      .jm-b-purple { background: #f3e8ff; color: #6b21a8; }
      .jm-b-green { background: #dcfce7; color: #166534; }
      .jm-b-red { background: #fee2e2; color: #b91c1c; }
      .jm-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .jm-b-slate { background: #1e293b; color: #cbd5e1; }

      .jm-table-wrap { width: 100%; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 12px; }
      body.fest-dark .jm-table-wrap { border-color: #334155; }
      .jm-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .jm-table th {
        background: #f1f5f9; padding: 8px 10px; text-align: left;
        font-size: 10.5px; font-weight: 800; text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
      }
      .jm-table td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      body.fest-dark .jm-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .jm-table td { border-color: rgba(51, 65, 85, 0.5); }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 5. DATA LOADER
  // =========================================================
  async function loadJudgingData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, scheds] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`stage_schedules?select=*&wing=eq.${activeWing}`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.schedules = Array.isArray(scheds) ? scheds : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      enhanceItemsTabPreRegControl();
      renderInlineJudgingPanel();
      if (document.getElementById('jmModalWrap')) {
        renderJudgingModalBody();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 6. ENHANCE 4. ITEMS TAB WITH "🎵 Song/Topic" TOGGLE
  // =========================================================
  function enhanceItemsTabPreRegControl() {
    const sec = document.getElementById('section-items');
    if (!sec) return;

    if (!document.getElementById('jmNewItemPreReg')) {
      const anchor = document.getElementById('srNewItemSlots') ||
        document.getElementById('racItemStageType') ||
        Array.from(sec.querySelectorAll('select')).find(s => Array.from(s.options).some(o => o.value === 'Individual'));
      if (anchor && anchor.parentElement) {
        const lbl = document.createElement('label');
        lbl.className = 'jm-new-prereg-lbl';
        lbl.title = 'Enable if teams must pre-register Song / Poem / Speech Topic for Judging Sheet';
        lbl.innerHTML = `<input id="jmNewItemPreReg" type="checkbox" style="width:14px;height:14px;accent-color:#d97706;" /> 🎵 Song/Topic`;
        anchor.insertAdjacentElement('afterend', lbl);
      }
    }

    const delBtns = Array.from(sec.querySelectorAll('button')).filter(b =>
      /deleteItem/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
    );

    delBtns.forEach(delBtn => {
      const m = (delBtn.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
      if (!m) return;
      const item = st.itemsById[String(m[1])];
      if (!item) return;

      const row = delBtn.closest('tr, li, .flex');
      if (!row) return;

      const isOn = Boolean(item.requires_item_details);
      let pill = row.querySelector('.jm-prereg-pill');
      if (!pill) {
        pill = document.createElement('button');
        pill.type = 'button';
        const host = row.querySelector('.sr-slots-pill') || row.querySelector('.rac-stage-pill') || delBtn.closest('.ae-btn-group') || delBtn;
        host.parentElement.insertBefore(pill, host);
      }

      pill.className = 'jm-prereg-pill ' + (isOn ? 'on' : '');
      pill.textContent = isOn ? '🎵 Song/Topic: ON' : '🎵 Song/Topic: OFF';
      pill.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const nextVal = !item.requires_item_details;
        item.requires_item_details = nextVal;
        pill.className = 'jm-prereg-pill ' + (nextVal ? 'on' : '');
        pill.textContent = nextVal ? '🎵 Song/Topic: ON' : '🎵 Song/Topic: OFF';
        try {
          const { error } = await db.from('items').update({ requires_item_details: nextVal }).eq('id', item.id);
          if (error) throw error;
          notify(`"${item.name}" — Pre-Reg Song/Topic ${nextVal ? 'ENABLED' : 'DISABLED'}!`);
        } catch (err) {
          item.requires_item_details = !nextVal;
          enhanceItemsTabPreRegControl();
          notify('Error: ' + err.message, true);
        }
      };
    });
  }

  // =========================================================
  // 7. JUDGING ENTRIES & SMART DEFAULTS (CONCEPT-NOTE FIRST!)
  // =========================================================
  function getEntriesForItem(item) {
    if (!item) return [];
    const regs = st.registrations.filter(r => String(r.item_id) === String(item.id));
    const titleCounts = {};

    const rows = regs.map(r => {
      const part = st.partsById[String(r.participant_id)] || null;
      const team = st.teamsById[String(r.team_id || (part && part.team_id))] || null;
      const codeLetter = getRegCodeLetter(r);
      const title = String(r.item_title || '').trim();
      const details = String(r.item_details || '').trim();
      if (title) {
        const key = title.toLowerCase();
        titleCounts[key] = (titleCounts[key] || 0) + 1;
      }
      return {
        reg: r,
        part,
        team,
        codeLetter,
        studentCode: part ? getStudentCode(part) : '',
        title,
        details
      };
    });

    rows.forEach(r => {
      r.isDuplicateTitle = Boolean(r.title && titleCounts[r.title.toLowerCase()] > 1);
    });

    rows.sort((a, b) => {
      if (a.codeLetter && b.codeLetter) return a.codeLetter.localeCompare(b.codeLetter, undefined, { numeric: true });
      if (a.codeLetter && !b.codeLetter) return -1;
      if (!a.codeLetter && b.codeLetter) return 1;
      return String(a.studentCode).localeCompare(String(b.studentCode), undefined, { numeric: true });
    });

    return rows;
  }

  function resolveCriteriaForItem(item) {
    if (!item) return { preset: 'standard', text: CRITERIA_PRESETS.standard, fromConcept: false };

    // 1. Saved judging_criteria from Concept Note (highest priority!)
    if (item.judging_criteria && String(item.judging_criteria).trim()) {
      return { preset: 'concept', text: String(item.judging_criteria).trim(), fromConcept: true };
    }
    // 2. If concept_note exists without saved judging_criteria, analyze it on the fly!
    if (item.concept_note && String(item.concept_note).trim()) {
      const analyzed = analyzeConceptNote(item.concept_note, item.name);
      return { preset: 'concept', text: analyzed.criteria, fromConcept: true };
    }
    // 3. Smart fallback based on program name
    const nm = String(item.name || '').toLowerCase();
    if (/song|pattu|paattu|mappila|ganam|music|poem|recit|kavitha|qira|madh|burda/i.test(nm)) {
      return { preset: 'song', text: CRITERIA_PRESETS.song, fromConcept: false };
    }
    if (/speech|elocution|debate|prasang|talk|extempore|quiz/i.test(nm)) {
      return { preset: 'speech', text: CRITERIA_PRESETS.speech, fromConcept: false };
    }
    if (/oppana|duff|kolkali|arabana|dance|mime|skit|drama|group/i.test(nm)) {
      return { preset: 'dance', text: CRITERIA_PRESETS.dance, fromConcept: false };
    }
    if (/essay|story|writing|drawing|painting|calligraphy|poster|cartoon/i.test(nm)) {
      return { preset: 'writing', text: CRITERIA_PRESETS.writing, fromConcept: false };
    }
    return { preset: 'standard', text: CRITERIA_PRESETS.standard, fromConcept: false };
  }

  function selectItemAndApplySmartDefaults(itemId) {
    ui.selectedItemId = String(itemId || '');
    const item = st.itemsById[ui.selectedItemId];
    if (!item) return;

    const needsDetails = Boolean(item.requires_item_details);
    ui.includeItemDetails = needsDetails;
    ui.showTeamName = needsDetails;
    ui.showCandidateName = false;
    ui.includeConceptNote = Boolean(item.concept_note && String(item.concept_note).trim());

    const resolved = resolveCriteriaForItem(item);
    ui.criteriaPreset = resolved.preset;
    ui.criteriaText = resolved.text;
  }

  // =========================================================
  // 8. PDF & EXCEL JUDGING SHEET GENERATORS (CONCEPT-NOTE DRIVEN)
  // =========================================================
  function buildJudgingSheetPageHtml(item, entries, opts, judgeIndex, totalJudges) {
    const f = st.fest || {};
    const festName = isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest');
    const festSub = [
      isSports ? (f.sports_venue || f.venue) : f.venue,
      isSports ? (f.sports_year || f.year) : f.year
    ].filter(Boolean).join(' • ');
    const logo = isSports ? (f.sports_logo || '') : (f.arts_logo || '');
    const cat = st.catsById[String(item.category_id)];
    const sched = st.schedules.find(s => String(s.item_id) === String(item.id)) || null;
    const criteria = parseCriteriaColumns(opts.criteriaText);
    const detailHeading = item.item_detail_label || 'Song / Poem / Speech Topic';
    const timeLimit = String(item.time_limit || extractTimeLimitFromNote(item.concept_note) || '').trim();
    const conceptText = String(item.concept_note || '').trim();

    const showDetails = Boolean(opts.includeItemDetails);
    const showTeam = Boolean(opts.showTeamName);
    const showCand = Boolean(opts.showCandidateName);
    const showConcept = Boolean(opts.includeConceptNote && conceptText);

    const displayRows = entries.length > 0
      ? entries
      : Array.from({ length: 8 }, () => ({ empty: true }));

    return `
      <div class="sheet-page">
        <div class="sheet-hdr">
          <div class="hdr-left">
            ${logo ? `<img src="${logo}" class="hdr-logo" alt="Logo" />` : ''}
            <div>
              <div class="fest-name">${esc(festName)}</div>
              ${festSub ? `<div class="fest-sub">${esc(festSub)}</div>` : ''}
            </div>
          </div>
          <div class="hdr-right">
            <div class="doc-badge">OFFICIAL JUDGING SHEET${totalJudges > 1 ? ` — JUDGE ${judgeIndex}` : ''}</div>
            <div class="wing-tag">${wingIcon} ${activeWing} Competition${showDetails ? ' • With Item Details' : ''}</div>
          </div>
        </div>

        <div class="meta-grid">
          <div class="meta-cell">
            <span class="m-lbl">Program Code &amp; Name</span>
            <span class="m-val">${item.item_code ? `[${esc(item.item_code)}] ` : ''}${esc(item.name)}</span>
          </div>
          <div class="meta-cell">
            <span class="m-lbl">Category &amp; Type</span>
            <span class="m-val">${cat ? esc(cat.name) : 'General'} • ${esc(getItemType(item))}${!isSports ? ` (${item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage'})` : ''}</span>
          </div>
          <div class="meta-cell">
            <span class="m-lbl">Stage / Schedule</span>
            <span class="m-val">${sched ? esc([sched.stage, sched.date, sched.time].filter(Boolean).join(' • ')) : 'Stage: ________ • Time: _____'}</span>
          </div>
          <div class="meta-cell">
            <span class="m-lbl">${timeLimit ? 'Time Limit / Entries' : 'Total Entries'}</span>
            <span class="m-val">${timeLimit ? `⏱️ ${esc(timeLimit)} • ` : ''}${entries.length} Entries</span>
          </div>
        </div>

        ${showConcept ? `
          <div class="concept-box">
            <div class="cb-lbl">📖 Concept Note &amp; Jury Guidelines (${cat ? esc(cat.name) + ' — ' : ''}${esc(item.name)})</div>
            <div class="cb-txt">${esc(conceptText.length > 520 ? conceptText.slice(0, 520) + '…' : conceptText)}</div>
          </div>
        ` : ''}

        <table class="judge-tbl">
          <thead>
            <tr>
              <th style="width:38px;text-align:center;">Sl.</th>
              <th style="width:72px;text-align:center;">Code Letter</th>
              ${showTeam ? `<th style="min-width:100px;">Team</th>` : ''}
              ${showCand ? `<th style="min-width:125px;">Candidate (Adm No)</th>` : ''}
              ${showDetails ? `<th style="min-width:180px;">${esc(detailHeading)}</th>` : ''}
              ${criteria.map(c => `<th style="text-align:center;min-width:64px;">${esc(c)}</th>`).join('')}
              <th style="width:62px;text-align:center;">Total</th>
              <th style="width:52px;text-align:center;">Grade</th>
              <th style="min-width:80px;">Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${displayRows.map((r, i) => {
              if (r.empty) {
                return `
                  <tr>
                    <td style="text-align:center;">${i + 1}</td>
                    <td></td>
                    ${showTeam ? '<td></td>' : ''}
                    ${showCand ? '<td></td>' : ''}
                    ${showDetails ? '<td></td>' : ''}
                    ${criteria.map(() => '<td></td>').join('')}
                    <td></td><td></td><td></td>
                  </tr>
                `;
              }
              return `
                <tr>
                  <td style="text-align:center;font-weight:700;">${i + 1}</td>
                  <td style="text-align:center;font-weight:900;font-size:15px;">
                    ${r.codeLetter ? esc(r.codeLetter) : `<span style="font-size:11px;font-weight:700;color:#64748b;">Adm #${esc(r.studentCode || (i + 1))}</span>`}
                  </td>
                  ${showTeam ? `<td style="font-weight:800;">${esc(r.team ? r.team.name : '—')}${r.team && r.team.code ? ` <span style="font-size:10px;color:#475569;">(${esc(r.team.code)})</span>` : ''}</td>` : ''}
                  ${showCand ? `<td><strong>${esc(r.part ? r.part.name : '—')}</strong>${r.studentCode ? `<div style="font-size:10px;color:#475569;">Adm #${esc(r.studentCode)}</div>` : ''}</td>` : ''}
                  ${showDetails ? `
                    <td>
                      ${r.title
                        ? `<div style="font-weight:800;font-size:12px;">${esc(r.title)}</div>`
                        : `<span style="font-size:10.5px;color:#94a3b8;font-style:italic;">Not submitted</span>`
                      }
                      ${r.details ? `<div style="font-size:10.5px;color:#475569;margin-top:2px;">${esc(r.details)}</div>` : ''}
                    </td>
                  ` : ''}
                  ${criteria.map(() => '<td></td>').join('')}
                  <td></td>
                  <td></td>
                  <td></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div class="grade-note">
          <strong>Grading Guide:</strong> A Grade (80% &amp; above) &nbsp;•&nbsp; B Grade (70% – 79%) &nbsp;•&nbsp; C Grade (60% – 69%) &nbsp;&nbsp;|&nbsp;&nbsp;
          <em>Please ensure no ties for 1st, 2nd &amp; 3rd places where applicable.</em>
        </div>

        <div class="sig-row">
          <div class="sig-box">
            <div class="sig-line"></div>
            <div><strong>Judge Name:</strong> ________________________________</div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div><strong>Judge Signature &amp; Date</strong></div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div><strong>Stage Controller / Verified By</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  function downloadJudgingPDF(itemsToPrint) {
    if (!itemsToPrint.length) {
      notify('Select at least one program first.', true);
      return;
    }

    const accent = isSports ? '#065f46' : '#1e1b4b';
    const copies = Math.max(1, Math.min(5, parseInt(ui.judgeCopies, 10) || 1));
    const single = itemsToPrint.length === 1;
    const useLandscape = single
      ? (ui.includeItemDetails || ui.showTeamName || ui.showCandidateName || parseCriteriaColumns(ui.criteriaText).length >= 4)
      : true;

    let pagesHtml = '';
    itemsToPrint.forEach(item => {
      const entries = getEntriesForItem(item);
      const itemCrit = single ? ui.criteriaText : resolveCriteriaForItem(item).text;
      const itemOpts = {
        includeItemDetails: single ? ui.includeItemDetails : Boolean(item.requires_item_details),
        showTeamName: single ? ui.showTeamName : Boolean(item.requires_item_details || ui.showTeamName),
        showCandidateName: ui.showCandidateName,
        includeConceptNote: single ? ui.includeConceptNote : Boolean(item.concept_note && String(item.concept_note).trim()),
        criteriaText: itemCrit
      };
      for (let c = 1; c <= copies; c++) {
        pagesHtml += buildJudgingSheetPageHtml(item, entries, itemOpts, c, copies);
      }
    });

    const w = window.open('', '_blank');
    if (!w) {
      notify('Please allow pop-ups in your browser to download/print the PDF.', true);
      return;
    }

    const titleDoc = single
      ? `Judging_Sheet_${itemsToPrint[0].item_code || ''}_${itemsToPrint[0].name}`
      : `${activeWing}_Judging_Sheets_${itemsToPrint.length}_Programs`;

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(titleDoc)}</title>
        <style>
          @page { size: A4 ${useLandscape ? 'landscape' : 'portrait'}; margin: 10mm; }
          * { box-sizing: border-box; }
          body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; }
          .sheet-page { page-break-after: always; padding-bottom: 4px; }
          .sheet-page:last-child { page-break-after: auto; }
          .sheet-hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${accent}; padding-bottom: 8px; margin-bottom: 9px; gap: 12px; }
          .hdr-left { display: flex; align-items: center; gap: 12px; }
          .hdr-logo { height: 48px; max-width: 110px; object-fit: contain; }
          .fest-name { font-size: 18px; font-weight: 900; color: ${accent}; text-transform: uppercase; letter-spacing: 0.4px; }
          .fest-sub { font-size: 11px; color: #475569; font-weight: 600; margin-top: 2px; }
          .hdr-right { text-align: right; }
          .doc-badge { display: inline-block; background: ${accent}; color: #ffffff; padding: 4px 12px; border-radius: 6px; font-size: 11px; font-weight: 900; letter-spacing: 0.5px; }
          .wing-tag { font-size: 10.5px; font-weight: 700; color: #475569; margin-top: 4px; }

          .meta-grid { display: grid; grid-template-columns: 1.45fr 1.1fr 1.15fr 0.85fr; gap: 7px; margin-bottom: 9px; }
          .meta-cell { border: 1px solid #cbd5e1; border-radius: 7px; padding: 5px 8px; background: #f8fafc; }
          .m-lbl { display: block; font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b; }
          .m-val { display: block; font-size: 12px; font-weight: 800; color: #0f172a; margin-top: 2px; }

          .concept-box { border: 1px solid #a5b4fc; border-left: 4px solid ${accent}; background: #f8fafc; border-radius: 7px; padding: 7px 10px; margin-bottom: 10px; }
          .cb-lbl { font-size: 9.5px; font-weight: 900; text-transform: uppercase; color: ${accent}; margin-bottom: 3px; }
          .cb-txt { font-size: 10.5px; line-height: 1.42; color: #1e293b; white-space: pre-line; }

          .judge-tbl { width: 100%; border-collapse: collapse; font-size: 11px; }
          .judge-tbl th, .judge-tbl td { border: 1.2px solid #334155; padding: 7px 6px; }
          .judge-tbl th { background: #e2e8f0; font-size: 10px; font-weight: 900; text-transform: uppercase; color: #0f172a; }
          .judge-tbl td { height: 32px; vertical-align: middle; }

          .grade-note { margin-top: 8px; font-size: 10px; color: #334155; padding: 5px 9px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; }
          .sig-row { display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: 22px; margin-top: 26px; font-size: 11px; }
          .sig-box { text-align: center; }
          .sig-line { border-bottom: 1.2px solid #0f172a; margin-bottom: 5px; height: 20px; }
        </style>
      </head>
      <body>
        ${pagesHtml}
        <script>window.onload=function(){setTimeout(function(){window.print();},350);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function downloadJudgingExcel(item) {
    if (!item) return;
    try {
      const XLSX = await ensureSheetJS();
      const entries = getEntriesForItem(item);
      const cat = st.catsById[String(item.category_id)];
      const sched = st.schedules.find(s => String(s.item_id) === String(item.id)) || null;
      const criteria = parseCriteriaColumns(ui.criteriaText);
      const detailHeading = item.item_detail_label || 'Song / Poem / Speech Topic';
      const timeLimit = item.time_limit || extractTimeLimitFromNote(item.concept_note) || '—';

      const headerBlock = [
        ['OFFICIAL JUDGING LIST', `${activeWing} Competition`],
        ['Program Code', item.item_code || '—', 'Program Name', item.name],
        ['Category', cat ? cat.name : 'General', 'Time Limit', timeLimit],
        ['Stage / Date / Time', sched ? [sched.stage, sched.date, sched.time].filter(Boolean).join(' • ') : 'TBA', 'Total Entries', entries.length]
      ];
      if (ui.includeConceptNote && item.concept_note) {
        headerBlock.push(['Concept Note', String(item.concept_note).replace(/\s+/g, ' ').trim()]);
      }
      headerBlock.push([]);

      const colHeaders = ['Sl.No', 'Code Letter'];
      if (ui.showTeamName) colHeaders.push('Team');
      if (ui.showCandidateName) colHeaders.push('Admission No', 'Candidate Name');
      if (ui.includeItemDetails) colHeaders.push(detailHeading, 'Additional Details');
      criteria.forEach(c => colHeaders.push(c));
      colHeaders.push('Total Marks', 'Grade', 'Remarks');

      const dataRows = (entries.length ? entries : Array.from({ length: 8 }, () => ({ empty: true }))).map((r, i) => {
        if (r.empty) return [i + 1];
        const row = [i + 1, r.codeLetter || (r.studentCode ? `Adm #${r.studentCode}` : '')];
        if (ui.showTeamName) row.push(r.team ? `${r.team.name}${r.team.code ? ' (' + r.team.code + ')' : ''}` : '');
        if (ui.showCandidateName) row.push(r.studentCode, r.part ? r.part.name : '');
        if (ui.includeItemDetails) row.push(r.title || 'Not submitted', r.details || '');
        criteria.forEach(() => row.push(''));
        row.push('', '', '');
        return row;
      });

      const ws = XLSX.utils.aoa_to_sheet([...headerBlock, colHeaders, ...dataRows]);
      ws['!cols'] = colHeaders.map(h => ({
        wch: /Song|Topic|Poem|Details|Candidate/i.test(h) ? 28 : (/Team|Remarks/i.test(h) ? 18 : 14)
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Judging_List');
      const safeName = `${item.item_code ? item.item_code + '_' : ''}${item.name}`.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
      XLSX.writeFile(wb, `Judging_List_${safeName}.xlsx`);
      notify('✅ Judging List Excel (.xlsx) downloaded!');
    } catch (err) {
      notify('Excel export error: ' + err.message, true);
    }
  }

  // =========================================================
  // 9. TAB 2: CONCEPT NOTES MANAGER & BULK AUTO-READER UI
  // =========================================================
  function renderConceptNotesTabHtml() {
    const withConceptCnt = st.items.filter(it => it.concept_note || it.judging_criteria).length;

    if (ui.cnMode === 'bulk') {
      const okRows = ui.cnParsed.filter(r => r.item);
      const selectedRows = okRows.filter(r => r.selected);

      return `
        <div class="jm-preview-card">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
            <div>
              <h4 style="margin:0;font-size:16px;font-weight:900;">📤 Bulk Upload Concept Notes (Auto-Reads Criteria &amp; Time Limit)</h4>
              <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
                Upload your <strong>Excel / CSV</strong>, <strong>PDF / Word (.docx)</strong> booklet, or <strong>Copy-Paste</strong> — the system checks <strong>Category + Program</strong> and extracts exact Judging Criteria automatically.
              </p>
            </div>
            <button type="button" id="jmCnBackList" class="jm-btn">← Back to Saved Notes (${withConceptCnt})</button>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="jm-btn ${ui.cnBulkSub === 'excel' ? 'primary' : ''}" data-cnsub="excel">📊 Excel / CSV</button>
              <button type="button" class="jm-btn ${ui.cnBulkSub === 'doc' ? 'primary' : ''}" data-cnsub="doc">📄 PDF / Word (.docx)</button>
              <button type="button" class="jm-btn ${ui.cnBulkSub === 'paste' ? 'primary' : ''}" data-cnsub="paste">📋 Paste Concept Note Text</button>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:11.5px;font-weight:700;opacity:0.8;">Default Category (if blank):</span>
              <select id="jmCnDefaultCat" class="jm-sel" style="padding:6px 9px!important;">
                <option value="">Auto-detect from file</option>
                ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cnDefaultCatId === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
          </div>

          ${ui.cnBulkSub === 'excel' ? `
            <div id="jmCnDropExcel" class="jm-dropzone">
              <input id="jmCnExcelFile" type="file" accept=".xlsx,.xls,.csv" style="display:none;" />
              <div style="font-size:28px;margin-bottom:4px;">📊</div>
              <div style="font-weight:800;font-size:13.5px;">Upload Concept Notes Excel / CSV</div>
              <div style="font-size:11.5px;opacity:0.75;margin-top:3px;">
                Columns: <code>Item Code</code>, <code>Category</code>, <code>Program Name</code>, <code>Concept Note</code> — leave Criteria &amp; Time blank to auto-extract!
              </div>
              <div style="margin-top:11px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
                <button type="button" id="jmCnPickExcelBtn" class="jm-btn primary">📁 Select Excel / CSV</button>
                <button type="button" id="jmCnDlSampleBtn" class="jm-btn excel">⬇️ Sample Concept Note Excel</button>
              </div>
            </div>
          ` : ui.cnBulkSub === 'doc' ? `
            <div id="jmCnDropDoc" class="jm-dropzone">
              <input id="jmCnDocFile" type="file" accept=".pdf,.docx,.txt" style="display:none;" />
              <div style="font-size:28px;margin-bottom:4px;">📄</div>
              <div style="font-weight:800;font-size:13.5px;">Upload Fest Manual / Concept Note Booklet (PDF, Word .docx, or .txt)</div>
              <div style="font-size:11.5px;opacity:0.75;margin-top:3px;">
                System reads the document, identifies Category headings &amp; Program Names/Codes, and extracts Judging Criteria + Time Limit for each program!
              </div>
              <div style="margin-top:11px;">
                <button type="button" id="jmCnPickDocBtn" class="jm-btn primary">📁 Select PDF / Word / Text File</button>
              </div>
            </div>
          ` : `
            <div>
              <div style="font-size:11.5px;opacity:0.8;margin-bottom:6px;">
                Paste Concept Notes for multiple programs below (include Category name &amp; Program Code/Name headings — English or Malayalam):
              </div>
              <textarea id="jmCnPasteArea" class="jm-txt" rows="6" style="width:100%;"
                placeholder="Bidaya&#10;Mappilappattu&#10;Time Limit: 5 Minutes. Traditional Mappilappattu only. Judging Criteria: Sruti (30), Tala (25), Pronunciation (25), Expression (20).&#10;&#10;Aliya&#10;Arabic Speech&#10;Duration: 7 Minutes. Evaluated on content depth, Arabic fluency, pronunciation and confident delivery.">${esc(ui.cnPasteText)}</textarea>
              <div style="display:flex;justify-content:flex-end;margin-top:8px;">
                <button type="button" id="jmCnParsePasteBtn" class="jm-btn primary">🧠 Auto-Read &amp; Match Programs</button>
              </div>
            </div>
          `}

          ${ui.cnParsed.length > 0 ? `
            <div style="margin-top:16px;">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;font-weight:800;">
                  <span>Detected: ${ui.cnParsed.length}</span>
                  <span class="jm-badge jm-b-green">✅ Matched: ${okRows.length}</span>
                  ${ui.cnParsed.length - okRows.length > 0 ? `<span class="jm-badge jm-b-red">❌ Unmatched: ${ui.cnParsed.length - okRows.length}</span>` : ''}
                </div>
                <button type="button" id="jmCnSaveBatchBtn" class="jm-btn primary" ${selectedRows.length === 0 ? 'disabled' : ''}>
                  💾 Save ${selectedRows.length} Concept Notes &amp; Criteria
                </button>
              </div>

              <div class="jm-table-wrap" style="max-height:360px;overflow-y:auto;">
                <table class="jm-table">
                  <thead>
                    <tr>
                      <th style="width:36px;text-align:center;">✓</th>
                      <th>Category &amp; Program</th>
                      <th>Match</th>
                      <th>Time</th>
                      <th>Auto-Extracted Judging Criteria (Editable)</th>
                      <th>Concept Note Preview</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${ui.cnParsed.map((r, idx) => {
                      const confLabel = r.confidence === 'exact_code' ? '✅ Code Match'
                        : (r.confidence === 'exact_cat' ? '✅ Cat + Name'
                        : (r.confidence === 'exact_name' ? '✅ Exact Name'
                        : (r.confidence === 'multi_cat' ? '⚠️ Multi-Cat' : '❌ Not Found')));
                      const confCls = r.confidence === 'not_found' ? 'jm-b-red'
                        : (r.confidence === 'multi_cat' ? 'jm-b-amber' : 'jm-b-green');
                      return `
                        <tr>
                          <td style="text-align:center;">
                            ${r.item ? `<input type="checkbox" data-cn-chk="${idx}" ${r.selected ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />` : '—'}
                          </td>
                          <td>
                            ${r.item
                              ? `<div style="font-weight:800;">${r.item.item_code ? `<span class="jm-badge jm-b-blue">${esc(r.item.item_code)}</span> ` : ''}${esc(r.item.name)}</div>
                                 <div style="font-size:11px;opacity:0.72;">${r.cat ? esc(r.cat.name) : '—'}</div>`
                              : `<div style="font-weight:700;color:#b91c1c;">${esc(r.rawLabel)}</div>
                                 <div style="font-size:11px;opacity:0.7;">Cat: ${esc(r.rawCat || '—')}</div>`
                            }
                          </td>
                          <td><span class="jm-badge ${confCls}">${confLabel}</span></td>
                          <td>
                            <input type="text" class="jm-inp" data-cn-time="${idx}" value="${esc(r.timeLimit)}"
                              placeholder="e.g. 5 Min" style="width:92px;padding:5px 7px!important;font-size:11.5px!important;" ${r.item ? '' : 'disabled'} />
                          </td>
                          <td>
                            <input type="text" class="jm-inp" data-cn-crit="${idx}" value="${esc(r.criteria)}"
                              style="width:100%;min-width:220px;padding:5px 7px!important;font-size:11.5px!important;" ${r.item ? '' : 'disabled'} />
                            ${r.item ? `<div style="font-size:10px;opacity:0.65;margin-top:2px;">Source: ${r.criteriaSource === 'explicit' ? 'Exact criteria in note' : (r.criteriaSource === 'inferred' ? 'Auto-read from note text' : (r.criteriaSource === 'excel' ? 'Excel column' : 'Smart default'))}</div>` : ''}
                          </td>
                          <td style="max-width:200px;font-size:11px;opacity:0.8;">
                            ${esc(String(r.conceptNote || '').slice(0, 110))}${String(r.conceptNote || '').length > 110 ? '…' : ''}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }

    // Default View: Saved Concept Notes Directory + Single-Item Quick Editor
    const q = ui.cnSearch.trim().toLowerCase();
    const list = st.items.filter(it => {
      if (ui.cnCat && String(it.category_id) !== ui.cnCat) return false;
      if (q) {
        const c = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${c ? c.name : ''} ${it.concept_note || ''} ${it.judging_criteria || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const editItem = ui.cnEditItemId ? st.itemsById[ui.cnEditItemId] : null;

    return `
      <div class="jm-preview-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h4 style="margin:0;font-size:16px;font-weight:900;">📖 Program Concept Notes &amp; Auto-Criteria (${withConceptCnt} / ${st.items.length} Configured)</h4>
            <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
              Upload Concept Notes in bulk (Excel / PDF / Word / Paste) — the Judging Sheet automatically uses each program's exact criteria &amp; rules.
            </p>
          </div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;">
            <button type="button" id="jmCnDlSampleTop" class="jm-btn excel">⬇️ Sample Excel</button>
            <button type="button" id="jmCnOpenBulkBtn" class="jm-btn primary">📤 Bulk Upload Concept Notes</button>
          </div>
        </div>

        ${editItem ? `
          <div style="padding:14px;border-radius:14px;border:1.5px solid #a5b4fc;background:rgba(238,242,255,0.4);margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong style="font-size:13.5px;">✏️ Edit Concept Note — ${editItem.item_code ? `[${esc(editItem.item_code)}] ` : ''}${esc(editItem.name)} (${esc(st.catsById[String(editItem.category_id)]?.name || '')})</strong>
              <button type="button" id="jmCnCloseEdit" class="jm-btn" style="padding:4px 9px;font-size:11px;">✕ Close</button>
            </div>
            <textarea id="jmCnSingleNote" class="jm-txt" rows="4" style="width:100%;margin-bottom:8px;"
              placeholder="Paste this program's Concept Note here...">${esc(editItem.concept_note || '')}</textarea>
            <div style="display:grid;grid-template-columns:140px 1fr auto auto;gap:8px;align-items:center;">
              <input id="jmCnSingleTime" class="jm-inp" type="text" value="${esc(editItem.time_limit || '')}" placeholder="Time (e.g. 5 Min)" />
              <input id="jmCnSingleCrit" class="jm-inp" type="text" value="${esc(editItem.judging_criteria || '')}" placeholder="Criteria: Content (30), Fluency (30), Delivery (40)" />
              <button type="button" id="jmCnAutoExtractBtn" class="jm-btn amber" title="Read Concept Note above and auto-fill Criteria & Time">🧠 Auto-Read</button>
              <button type="button" id="jmCnSaveSingleBtn" class="jm-btn primary">💾 Save</button>
            </div>
          </div>
        ` : ''}

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <input id="jmCnSearchInp" class="jm-inp" type="text" value="${esc(ui.cnSearch)}"
            placeholder="Search program code, name, category, or criteria..." style="flex:1;min-width:200px;" />
          <select id="jmCnCatFlt" class="jm-sel">
            <option value="">All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cnCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        <div class="jm-table-wrap" style="max-height:410px;overflow-y:auto;">
          <table class="jm-table">
            <thead>
              <tr>
                <th>Program &amp; Category</th>
                <th>Time</th>
                <th>Judging Criteria (Used on Sheet)</th>
                <th>Concept Note</th>
                <th style="text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${list.length === 0
                ? `<tr><td colspan="5" style="text-align:center;padding:22px;opacity:0.7;">No ${activeWing} programs found.</td></tr>`
                : list.map(it => {
                    const c = st.catsById[String(it.category_id)];
                    const hasNote = Boolean(it.concept_note || it.judging_criteria);
                    return `
                      <tr style="${hasNote ? 'background:rgba(245,243,255,0.4);' : ''}">
                        <td>
                          <div style="font-weight:800;">
                            ${it.item_code ? `<span class="jm-badge jm-b-blue">${esc(it.item_code)}</span> ` : ''}
                            ${esc(it.name)}
                          </div>
                          <div style="font-size:11px;opacity:0.72;">${c ? esc(c.name) : '—'}</div>
                        </td>
                        <td style="white-space:nowrap;font-weight:700;">${esc(it.time_limit || '—')}</td>
                        <td style="font-size:11.5px;font-weight:700;">
                          ${it.judging_criteria
                            ? `<span style="color:#4f46e5;">${esc(it.judging_criteria)}</span>`
                            : `<span style="opacity:0.5;">Default preset</span>`
                          }
                        </td>
                        <td style="max-width:220px;font-size:11px;opacity:0.78;">
                          ${it.concept_note
                            ? esc(String(it.concept_note).slice(0, 95)) + (String(it.concept_note).length > 95 ? '…' : '')
                            : '<span style="opacity:0.5;">Not uploaded</span>'
                          }
                        </td>
                        <td style="text-align:center;white-space:nowrap;">
                          <button type="button" class="jm-btn" data-cn-edit="${esc(it.id)}" style="padding:5px 9px;font-size:11px;">
                            ${hasNote ? '✏️ Edit' : '+ Add'}
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindConceptNotesEvents(container, rerender) {
    container.querySelector('#jmCnOpenBulkBtn')?.addEventListener('click', () => {
      ui.cnMode = 'bulk';
      rerender();
    });
    container.querySelector('#jmCnBackList')?.addEventListener('click', () => {
      ui.cnMode = 'list';
      rerender();
    });
    container.querySelector('#jmCnDlSampleTop')?.addEventListener('click', downloadSampleConceptExcel);
    container.querySelector('#jmCnDlSampleBtn')?.addEventListener('click', downloadSampleConceptExcel);

    if (ui.cnMode === 'bulk') {
      container.querySelectorAll('[data-cnsub]').forEach(btn => {
        btn.onclick = () => { ui.cnBulkSub = btn.dataset.cnsub; rerender(); };
      });
      container.querySelector('#jmCnDefaultCat')?.addEventListener('change', e => {
        ui.cnDefaultCatId = e.target.value;
      });

      // Excel Bulk Upload
      const xlsInp = container.querySelector('#jmCnExcelFile');
      container.querySelector('#jmCnPickExcelBtn')?.addEventListener('click', e => { e.stopPropagation(); xlsInp?.click(); });
      container.querySelector('#jmCnDropExcel')?.addEventListener('click', () => xlsInp?.click());
      xlsInp?.addEventListener('change', async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const XLSX = await ensureSheetJS();
          const buf = await f.arrayBuffer();
          const wb = XLSX.read(buf, { type: 'array' });
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
          if (!rows.length) { notify('No rows found in Excel file.', true); return; }
          ui.cnParsed = parseExcelRowsIntoConceptNotes(rows, ui.cnDefaultCatId);
          rerender();
        } catch (err) {
          notify('Excel read error: ' + err.message, true);
        }
        e.target.value = '';
      });

      // PDF / Word (.docx) / TXT Upload
      const docInp = container.querySelector('#jmCnDocFile');
      container.querySelector('#jmCnPickDocBtn')?.addEventListener('click', e => { e.stopPropagation(); docInp?.click(); });
      container.querySelector('#jmCnDropDoc')?.addEventListener('click', () => docInp?.click());
      docInp?.addEventListener('change', async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        const pickBtn = container.querySelector('#jmCnPickDocBtn');
        if (pickBtn) { pickBtn.disabled = true; pickBtn.textContent = 'Reading document...'; }
        try {
          const text = await extractTextFromPdfOrDocx(f);
          ui.cnPasteText = text;
          ui.cnParsed = parseDocumentTextIntoConceptNotes(text, ui.cnDefaultCatId);
          if (!ui.cnParsed.length) {
            notify('No matching Program Names/Codes detected in this file. Try the Excel template or check program names.', true);
          } else {
            notify(`🧠 Read document & matched ${ui.cnParsed.length} program(s)! Review and click Save.`);
          }
          rerender();
        } catch (err) {
          notify('Document read error: ' + err.message, true);
          if (pickBtn) { pickBtn.disabled = false; pickBtn.textContent = '📁 Select PDF / Word / Text File'; }
        }
        e.target.value = '';
      });

      // Copy-Paste Parse
      container.querySelector('#jmCnParsePasteBtn')?.addEventListener('click', () => {
        const txt = container.querySelector('#jmCnPasteArea')?.value || '';
        ui.cnPasteText = txt;
        if (!txt.trim()) { notify('Please paste Concept Note text first.', true); return; }
        ui.cnParsed = parseDocumentTextIntoConceptNotes(txt, ui.cnDefaultCatId);
        if (!ui.cnParsed.length) {
          notify('No matching Program Names or Codes found in pasted text. Make sure program names match 4. Items.', true);
        }
        rerender();
      });

      // Preview Inline Edits
      container.querySelectorAll('[data-cn-chk]').forEach(cb => {
        cb.onchange = () => {
          const r = ui.cnParsed[Number(cb.dataset.cnChk)];
          if (r) r.selected = cb.checked;
          rerender();
        };
      });
      container.querySelectorAll('[data-cn-time]').forEach(inp => {
        inp.oninput = () => {
          const r = ui.cnParsed[Number(inp.dataset.cnTime)];
          if (r) r.timeLimit = inp.value;
        };
      });
      container.querySelectorAll('[data-cn-crit]').forEach(inp => {
        inp.oninput = () => {
          const r = ui.cnParsed[Number(inp.dataset.cnCrit)];
          if (r) r.criteria = inp.value;
        };
      });

      // Save All Selected to Supabase
      container.querySelector('#jmCnSaveBatchBtn')?.addEventListener('click', async function () {
        const targets = ui.cnParsed.filter(r => r.item && r.selected);
        if (!targets.length) return;
        this.disabled = true;
        this.textContent = `Saving ${targets.length}...`;

        try {
          await Promise.all(
            targets.map(async r => {
              const patch = {
                concept_note: String(r.conceptNote || '').trim(),
                judging_criteria: String(r.criteria || '').trim(),
                time_limit: String(r.timeLimit || '').trim()
              };
              const { error } = await db.from('items').update(patch).eq('id', r.item.id);
              if (error) throw error;
              Object.assign(r.item, patch);
            })
          );
          notify(`✅ Saved Concept Notes & Judging Criteria for ${targets.length} program(s)!`);
          ui.cnParsed = [];
          ui.cnMode = 'list';
          // Refresh active item's criteria immediately if currently selected
          if (ui.selectedItemId) selectItemAndApplySmartDefaults(ui.selectedItemId);
          rerender();
        } catch (err) {
          notify('Save failed: ' + err.message, true);
          this.disabled = false;
          this.textContent = `💾 Save ${targets.length} Concept Notes & Criteria`;
        }
      });

      return;
    }

    // List View & Single Item Edit Events
    const sInp = container.querySelector('#jmCnSearchInp');
    if (sInp) {
      sInp.oninput = e => {
        ui.cnSearch = e.target.value;
        rerender();
        const fresh = container.querySelector('#jmCnSearchInp');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    container.querySelector('#jmCnCatFlt')?.addEventListener('change', e => { ui.cnCat = e.target.value; rerender(); });
    container.querySelectorAll('[data-cn-edit]').forEach(btn => {
      btn.onclick = () => { ui.cnEditItemId = btn.dataset.cnEdit; rerender(); };
    });
    container.querySelector('#jmCnCloseEdit')?.addEventListener('click', () => { ui.cnEditItemId = ''; rerender(); });

    container.querySelector('#jmCnAutoExtractBtn')?.addEventListener('click', () => {
      const it = st.itemsById[ui.cnEditItemId];
      const note = container.querySelector('#jmCnSingleNote')?.value || '';
      const analyzed = analyzeConceptNote(note, it ? it.name : '');
      const critEl = container.querySelector('#jmCnSingleCrit');
      const timeEl = container.querySelector('#jmCnSingleTime');
      if (critEl) critEl.value = analyzed.criteria;
      if (timeEl && analyzed.timeLimit) timeEl.value = analyzed.timeLimit;
      notify('🧠 Auto-extracted Judging Criteria & Time Limit from Concept Note!');
    });

    container.querySelector('#jmCnSaveSingleBtn')?.addEventListener('click', async function () {
      const it = st.itemsById[ui.cnEditItemId];
      if (!it) return;
      const note = (container.querySelector('#jmCnSingleNote')?.value || '').trim();
      let crit = (container.querySelector('#jmCnSingleCrit')?.value || '').trim();
      let time = (container.querySelector('#jmCnSingleTime')?.value || '').trim();
      if (note && !crit) {
        const analyzed = analyzeConceptNote(note, it.name);
        crit = analyzed.criteria;
        if (!time) time = analyzed.timeLimit;
      }
      this.disabled = true;
      this.textContent = 'Saving...';
      try {
        const patch = { concept_note: note, judging_criteria: crit, time_limit: time };
        const { error } = await db.from('items').update(patch).eq('id', it.id);
        if (error) throw error;
        Object.assign(it, patch);
        if (String(ui.selectedItemId) === String(it.id)) selectItemAndApplySmartDefaults(it.id);
        ui.cnEditItemId = '';
        notify(`✅ Concept Note & Judging Criteria saved for "${it.name}"!`);
        rerender();
      } catch (err) {
        notify('Error: ' + err.message, true);
        this.disabled = false;
        this.textContent = '💾 Save';
      }
    });
  }

  // =========================================================
  // 10. SHARED JUDGING WORKSPACE (3 TABS: DOWNLOAD | CONCEPT NOTES | SONG/TOPIC)
  // =========================================================
  function getFilteredItemsForPicker() {
    const q = ui.search.trim().toLowerCase();
    return st.items.filter(it => {
      if (ui.catFilter && String(it.category_id) !== ui.catFilter) return false;
      if (ui.onlyPreReg && !it.requires_item_details) return false;
      if (ui.onlyWithConcept && !it.concept_note && !it.judging_criteria) return false;
      if (q) {
        const cat = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${cat ? cat.name : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderJudgingWorkspaceInto(container, rerender) {
    if (!container) return;

    const filteredItems = getFilteredItemsForPicker();
    if (!ui.selectedItemId && filteredItems.length > 0) {
      selectItemAndApplySmartDefaults(filteredItems[0].id);
    } else if (ui.selectedItemId && !st.itemsById[ui.selectedItemId] && filteredItems.length > 0) {
      selectItemAndApplySmartDefaults(filteredItems[0].id);
    }

    const selItem = st.itemsById[ui.selectedItemId] || null;
    const entries = selItem ? getEntriesForItem(selItem) : [];
    const selCat = selItem ? st.catsById[String(selItem.category_id)] : null;
    const selSched = selItem ? st.schedules.find(s => String(s.item_id) === String(selItem.id)) : null;
    const preRegCount = st.items.filter(it => it.requires_item_details).length;
    const conceptCount = st.items.filter(it => it.concept_note || it.judging_criteria).length;
    const selHasConcept = Boolean(selItem && (selItem.concept_note || selItem.judging_criteria));

    const missingDetailsCount = (selItem && selItem.requires_item_details)
      ? entries.filter(e => !e.title).length
      : 0;
    const dupDetailsCount = (selItem && selItem.requires_item_details)
      ? entries.filter(e => e.isDuplicateTitle).length
      : 0;
    const missingCodesCount = entries.filter(e => !e.codeLetter).length;

    container.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="jm-btn ${ui.activeModalTab === 'download' ? 'primary' : ''}" data-jm-tab="download">
            ⚖️ Download Judging List
          </button>
          <button type="button" class="jm-btn ${ui.activeModalTab === 'concepts' ? 'primary' : ''}" data-jm-tab="concepts">
            📖 Concept Notes (Bulk: ${conceptCount})
          </button>
          <button type="button" class="jm-btn ${ui.activeModalTab === 'configure' ? 'primary' : ''}" data-jm-tab="configure">
            🎵 Song / Topic Items (${preRegCount})
          </button>
        </div>
        <button type="button" class="jm-btn" data-jm-sync="1">🔄 Sync Live</button>
      </div>

      ${ui.activeModalTab === 'concepts'
        ? renderConceptNotesTabHtml()
        : ui.activeModalTab === 'configure'
          ? renderConfigurePreRegHtml()
          : `
            <div class="jm-workspace">
              <!-- LEFT: SEARCH BY CODE OR NAME -->
              <div class="jm-item-picker">
                <div style="padding:11px;border-bottom:1px solid #e2e8f0;display:flex;flex-direction:column;gap:7px;">
                  <input id="jmSearchInp" class="jm-inp" type="text" value="${esc(ui.search)}"
                    placeholder="Type Program Code (e.g. A101) or Name..." style="width:100%;" />
                  <select id="jmCatFlt" class="jm-sel" style="width:100%;">
                    <option value="">All Categories</option>
                    ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                  </select>
                  <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                    <label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;cursor:pointer;">
                      <input id="jmOnlyPreChk" type="checkbox" ${ui.onlyPreReg ? 'checked' : ''} style="width:14px;height:14px;accent-color:#d97706;" />
                      🎵 Song/Topic
                    </label>
                    <label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;cursor:pointer;">
                      <input id="jmOnlyCnChk" type="checkbox" ${ui.onlyWithConcept ? 'checked' : ''} style="width:14px;height:14px;accent-color:#7c3aed;" />
                      📖 With Concept Note
                    </label>
                  </div>
                  ${filteredItems.length > 1 ? `
                    <button type="button" id="jmBatchPdfBtn" class="jm-btn" style="width:100%;font-size:11.5px;padding:6px 10px;">
                      📦 Print All ${filteredItems.length} Filtered Sheets (Auto-Criteria PDF)
                    </button>
                  ` : ''}
                </div>

                <div class="jm-item-list">
                  ${filteredItems.length === 0
                    ? `<div style="text-align:center;padding:24px 10px;font-size:12px;opacity:0.7;">No matching ${activeWing} programs found.</div>`
                    : filteredItems.map(it => {
                        const c = st.catsById[String(it.category_id)];
                        const regCnt = st.registrations.filter(r => String(r.item_id) === String(it.id)).length;
                        const active = String(it.id) === String(ui.selectedItemId);
                        return `
                          <button type="button" class="jm-pick-row ${active ? 'active' : ''}" data-jm-pick="${esc(it.id)}">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                              <span style="font-weight:800;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                                ${it.item_code ? `<span style="font-family:ui-monospace,monospace;color:#4f46e5;margin-right:4px;">${esc(it.item_code)}</span>` : ''}
                                ${esc(it.name)}
                              </span>
                              <span class="jm-badge jm-b-slate">${regCnt}</span>
                            </div>
                            <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">
                              ${c ? `<span style="font-size:10.5px;opacity:0.75;font-weight:700;">${esc(c.name)}</span>` : ''}
                              ${(it.concept_note || it.judging_criteria) ? `<span class="jm-badge jm-b-purple">📖 Concept</span>` : ''}
                              ${it.requires_item_details ? `<span class="jm-badge jm-b-amber">🎵 Song/Topic</span>` : ''}
                            </div>
                          </button>
                        `;
                      }).join('')
                  }
                </div>
              </div>

              <!-- RIGHT: LIVE JUDGING LIST PREVIEW & DOWNLOAD CONTROLS -->
              <div class="jm-preview-card">
                ${!selItem
                  ? `<div style="text-align:center;padding:38px 14px;opacity:0.7;">Type a Program Code or Name on the left to preview &amp; download its Judging List.</div>`
                  : `
                    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;">
                      <div>
                        <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:4px;">
                          ${selItem.item_code ? `<span class="jm-badge jm-b-blue">${esc(selItem.item_code)}</span>` : ''}
                          ${selCat ? `<span class="jm-badge jm-b-slate">${esc(selCat.name)}</span>` : ''}
                          <span class="jm-badge jm-b-slate">${esc(getItemType(selItem))}</span>
                          ${selHasConcept
                            ? `<span class="jm-badge jm-b-purple">📖 Auto-Criteria from Concept Note</span>`
                            : `<span class="jm-badge jm-b-green">📋 Standard Judging Sheet</span>`
                          }
                          ${selItem.time_limit ? `<span class="jm-badge jm-b-blue">⏱️ ${esc(selItem.time_limit)}</span>` : ''}
                        </div>
                        <h3 style="margin:0;font-size:18px;font-weight:900;">${esc(selItem.name)}</h3>
                        <div style="font-size:11.5px;opacity:0.75;margin-top:2px;">
                          ${entries.length} Registered Entries
                          ${selSched ? ` • 📍 ${esc([selSched.stage, selSched.date, selSched.time].filter(Boolean).join(' • '))}` : ''}
                        </div>
                      </div>
                      <div style="display:flex;gap:7px;flex-wrap:wrap;">
                        <button type="button" id="jmDlPdfBtn" class="jm-btn pdf">📄 Download / Print PDF</button>
                        <button type="button" id="jmDlExcelBtn" class="jm-btn excel">📊 Download Excel</button>
                      </div>
                    </div>

                    ${selItem.concept_note ? `
                      <div class="jm-concept-preview">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                          <strong style="font-size:11.5px;color:#5b21b6;">📖 Concept Note (${esc(selCat ? selCat.name : '')} — ${esc(selItem.name)})</strong>
                          <button type="button" id="jmEditSelConceptBtn" class="jm-btn" style="padding:3px 8px;font-size:10.5px;">✏️ Edit Note</button>
                        </div>
                        <div style="white-space:pre-line;opacity:0.9;">${esc(String(selItem.concept_note).slice(0, 340))}${String(selItem.concept_note).length > 340 ? '…' : ''}</div>
                      </div>
                    ` : `
                      <div style="margin-top:9px;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 11px;border-radius:10px;background:#f8fafc;border:1px dashed #cbd5e1;font-size:11.5px;">
                        <span style="opacity:0.78;">No Concept Note uploaded for <strong>${esc(selItem.name)}</strong> yet.</span>
                        <button type="button" id="jmAddSelConceptBtn" class="jm-btn" style="padding:4px 9px;font-size:11px;">+ Add / Bulk Upload Note</button>
                      </div>
                    `}

                    ${(missingCodesCount > 0 || missingDetailsCount > 0 || dupDetailsCount > 0) ? `
                      <div style="display:flex;flex-direction:column;gap:5px;margin-top:9px;">
                        ${missingCodesCount > 0 ? `<div style="font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:9px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;">ℹ️ ${missingCodesCount} entry/entries do not have Code Letters (A, B, C...) yet — Admission No. will be used as fallback.</div>` : ''}
                        ${missingDetailsCount > 0 ? `<div style="font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:9px;background:#fffbeb;color:#92400e;border:1px solid #fde68a;">⏳ ${missingDetailsCount} team(s) have not yet submitted their ${esc(selItem.item_detail_label || 'Song / Topic')} in Team Portal.</div>` : ''}
                        ${dupDetailsCount > 0 ? `<div style="font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:9px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">⚠️ Duplicate Song / Topic detected! Two or more entries submitted the exact same title.</div>` : ''}
                      </div>
                    ` : ''}

                    <!-- Sheet Customization Options -->
                    <div class="jm-options-box">
                      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
                        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                          <input id="jmOptConcept" type="checkbox" ${ui.includeConceptNote ? 'checked' : ''} style="width:15px;height:15px;accent-color:#7c3aed;" />
                          📖 Print Concept Note on Sheet
                        </label>
                        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                          <input id="jmOptDetails" type="checkbox" ${ui.includeItemDetails ? 'checked' : ''} style="width:15px;height:15px;accent-color:#d97706;" />
                          🎵 Song / Topic Column
                        </label>
                        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                          <input id="jmOptTeam" type="checkbox" ${ui.showTeamName ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
                          👥 Team Name
                        </label>
                        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                          <input id="jmOptCand" type="checkbox" ${ui.showCandidateName ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
                          👤 Candidate Name
                        </label>
                      </div>

                      <div style="display:grid;grid-template-columns:180px 1fr 122px;gap:8px;align-items:center;">
                        <select id="jmPresetSel" class="jm-sel">
                          ${selHasConcept ? `<option value="concept" ${ui.criteriaPreset === 'concept' ? 'selected' : ''}>📖 Concept Note Criteria</option>` : ''}
                          <option value="standard" ${ui.criteriaPreset === 'standard' ? 'selected' : ''}>Standard Marks</option>
                          <option value="song" ${ui.criteriaPreset === 'song' ? 'selected' : ''}>🎵 Song / Music</option>
                          <option value="speech" ${ui.criteriaPreset === 'speech' ? 'selected' : ''}>🎤 Speech / Debate</option>
                          <option value="dance" ${ui.criteriaPreset === 'dance' ? 'selected' : ''}>💃 Dance / Stage</option>
                          <option value="writing" ${ui.criteriaPreset === 'writing' ? 'selected' : ''}>✍️ Writing / Art</option>
                          <option value="simple" ${ui.criteriaPreset === 'simple' ? 'selected' : ''}>Single Column (100)</option>
                        </select>
                        <input id="jmCriteriaInp" class="jm-inp" type="text" value="${esc(ui.criteriaText)}"
                          placeholder="Marking criteria separated by comma..." />
                        <select id="jmCopiesSel" class="jm-sel" title="Number of Judge Copies to Print">
                          <option value="1" ${ui.judgeCopies == 1 ? 'selected' : ''}>1 Judge Copy</option>
                          <option value="2" ${ui.judgeCopies == 2 ? 'selected' : ''}>2 Judge Copies</option>
                          <option value="3" ${ui.judgeCopies == 3 ? 'selected' : ''}>3 Judge Copies</option>
                        </select>
                      </div>
                    </div>

                    <!-- Live Preview Table -->
                    <div class="jm-table-wrap">
                      <table class="jm-table">
                        <thead>
                          <tr>
                            <th style="text-align:center;">Sl.</th>
                            <th style="text-align:center;">Code</th>
                            ${ui.showTeamName ? `<th>Team</th>` : ''}
                            ${ui.showCandidateName ? `<th>Candidate</th>` : ''}
                            ${ui.includeItemDetails ? `<th>${esc(selItem.item_detail_label || 'Song / Topic Details')}</th>` : ''}
                            ${parseCriteriaColumns(ui.criteriaText).map(c => `<th style="text-align:center;">${esc(c)}</th>`).join('')}
                          </tr>
                        </thead>
                        <tbody>
                          ${entries.length === 0
                            ? `<tr><td colspan="${4 + parseCriteriaColumns(ui.criteriaText).length}" style="text-align:center;padding:20px;opacity:0.7;">No participants registered yet — PDF/Excel will generate 8 blank rows with these exact criteria columns.</td></tr>`
                            : entries.map((r, i) => `
                                <tr style="${r.isDuplicateTitle && ui.includeItemDetails ? 'background:rgba(254,226,226,0.45);' : ''}">
                                  <td style="text-align:center;font-weight:700;">${i + 1}</td>
                                  <td style="text-align:center;font-weight:900;font-size:14px;color:#4f46e5;">
                                    ${r.codeLetter ? esc(r.codeLetter) : `<span style="font-size:11px;opacity:0.65;">Adm #${esc(r.studentCode || (i + 1))}</span>`}
                                  </td>
                                  ${ui.showTeamName ? `<td style="font-weight:800;">${esc(r.team ? r.team.name : '—')}</td>` : ''}
                                  ${ui.showCandidateName ? `<td><strong>${esc(r.part ? r.part.name : '—')}</strong> ${r.studentCode ? `<span style="opacity:0.65;font-size:11px;">(Adm #${esc(r.studentCode)})</span>` : ''}</td>` : ''}
                                  ${ui.includeItemDetails ? `
                                    <td>
                                      ${r.title
                                        ? `<div style="font-weight:800;">${esc(r.title)} ${r.isDuplicateTitle ? '<span class="jm-badge jm-b-red">⚠️ Duplicate</span>' : ''}</div>`
                                        : `<span class="jm-badge jm-b-amber">⏳ Pending from Team</span>`
                                      }
                                      ${r.details ? `<div style="font-size:11px;opacity:0.75;margin-top:2px;">${esc(r.details)}</div>` : ''}
                                    </td>
                                  ` : ''}
                                  ${parseCriteriaColumns(ui.criteriaText).map(() => `<td style="text-align:center;opacity:0.35;">___</td>`).join('')}
                                </tr>
                              `).join('')
                          }
                        </tbody>
                      </table>
                    </div>
                  `
                }
              </div>
            </div>
          `
      }
    `;

    // Bind Top Tabs & Sync
    container.querySelectorAll('[data-jm-tab]').forEach(b => {
      b.onclick = () => { ui.activeModalTab = b.dataset.jmTab; rerender(); };
    });
    container.querySelector('[data-jm-sync]')?.addEventListener('click', () => loadJudgingData(false));

    if (ui.activeModalTab === 'concepts') {
      bindConceptNotesEvents(container, rerender);
      return;
    }
    if (ui.activeModalTab === 'configure') {
      bindConfigureEvents(container, rerender);
      return;
    }

    // Download Tab Events
    const sInp = container.querySelector('#jmSearchInp');
    if (sInp) {
      sInp.oninput = e => {
        ui.search = e.target.value;
        const exact = st.items.find(it =>
          it.item_code && String(it.item_code).trim().toLowerCase() === ui.search.trim().toLowerCase()
        );
        if (exact) selectItemAndApplySmartDefaults(exact.id);
        rerender();
        const fresh = container.querySelector('#jmSearchInp');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
      sInp.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const list = getFilteredItemsForPicker();
          if (list.length > 0) {
            selectItemAndApplySmartDefaults(list[0].id);
            rerender();
          }
        }
      };
    }

    container.querySelector('#jmCatFlt')?.addEventListener('change', e => { ui.catFilter = e.target.value; rerender(); });
    container.querySelector('#jmOnlyPreChk')?.addEventListener('change', e => { ui.onlyPreReg = e.target.checked; rerender(); });
    container.querySelector('#jmOnlyCnChk')?.addEventListener('change', e => { ui.onlyWithConcept = e.target.checked; rerender(); });

    container.querySelectorAll('[data-jm-pick]').forEach(btn => {
      btn.onclick = () => {
        selectItemAndApplySmartDefaults(btn.dataset.jmPick);
        rerender();
      };
    });

    container.querySelector('#jmEditSelConceptBtn')?.addEventListener('click', () => {
      ui.activeModalTab = 'concepts';
      ui.cnMode = 'list';
      ui.cnEditItemId = ui.selectedItemId;
      rerender();
    });
    container.querySelector('#jmAddSelConceptBtn')?.addEventListener('click', () => {
      ui.activeModalTab = 'concepts';
      ui.cnMode = 'list';
      ui.cnEditItemId = ui.selectedItemId;
      rerender();
    });

    container.querySelector('#jmOptConcept')?.addEventListener('change', e => { ui.includeConceptNote = e.target.checked; rerender(); });
    container.querySelector('#jmOptDetails')?.addEventListener('change', e => { ui.includeItemDetails = e.target.checked; rerender(); });
    container.querySelector('#jmOptTeam')?.addEventListener('change', e => { ui.showTeamName = e.target.checked; rerender(); });
    container.querySelector('#jmOptCand')?.addEventListener('change', e => { ui.showCandidateName = e.target.checked; rerender(); });

    container.querySelector('#jmPresetSel')?.addEventListener('change', e => {
      ui.criteriaPreset = e.target.value;
      if (ui.criteriaPreset === 'concept' && selItem) {
        ui.criteriaText = resolveCriteriaForItem(selItem).text;
      } else {
        ui.criteriaText = CRITERIA_PRESETS[ui.criteriaPreset] || CRITERIA_PRESETS.standard;
      }
      rerender();
    });
    container.querySelector('#jmCriteriaInp')?.addEventListener('change', e => {
      ui.criteriaText = e.target.value;
      rerender();
    });
    container.querySelector('#jmCopiesSel')?.addEventListener('change', e => {
      ui.judgeCopies = parseInt(e.target.value, 10) || 1;
    });

    container.querySelector('#jmDlPdfBtn')?.addEventListener('click', () => {
      if (selItem) downloadJudgingPDF([selItem]);
    });
    container.querySelector('#jmDlExcelBtn')?.addEventListener('click', () => {
      if (selItem) downloadJudgingExcel(selItem);
    });
    container.querySelector('#jmBatchPdfBtn')?.addEventListener('click', () => {
      if (confirm(`Generate combined PDF Judging Sheets for all ${filteredItems.length} filtered programs using each program's Concept Note & Criteria?`)) {
        downloadJudgingPDF(filteredItems);
      }
    });
  }

  // =========================================================
  // 11. TAB 3: CONFIGURE SONG / TOPIC ITEMS
  // =========================================================
  function renderConfigurePreRegHtml() {
    const q = ui.cfgSearch.trim().toLowerCase();
    const list = st.items.filter(it => {
      if (ui.cfgCat && String(it.category_id) !== ui.cfgCat) return false;
      if (q) {
        const c = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${c ? c.name : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return `
      <div class="jm-preview-card">
        <div style="margin-bottom:12px;">
          <h4 style="margin:0;font-size:15.5px;font-weight:900;">🎵 Select Programs Requiring Advance Song / Speech Topic Registration</h4>
          <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
            Tick programs like <strong>Song, Mappilappattu, Poem, Speech</strong> below. Teams will submit those titles in Team Portal and they appear directly on the Judging Sheet.
          </p>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <input id="jmCfgSearch" class="jm-inp" type="text" value="${esc(ui.cfgSearch)}"
            placeholder="Search program code or name..." style="flex:1;min-width:190px;" />
          <select id="jmCfgCat" class="jm-sel">
            <option value="">All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cfgCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        <div class="jm-table-wrap" style="max-height:420px;overflow-y:auto;">
          <table class="jm-table">
            <thead>
              <tr>
                <th style="width:52px;text-align:center;">Enable</th>
                <th>Program</th>
                <th>Category</th>
                <th>Detail Field Label (Shown to Teams &amp; Judges)</th>
              </tr>
            </thead>
            <tbody>
              ${list.length === 0
                ? `<tr><td colspan="4" style="text-align:center;padding:20px;opacity:0.7;">No ${activeWing} programs found.</td></tr>`
                : list.map(it => {
                    const c = st.catsById[String(it.category_id)];
                    const checked = Boolean(it.requires_item_details);
                    return `
                      <tr style="${checked ? 'background:rgba(254,243,199,0.28);' : ''}">
                        <td style="text-align:center;">
                          <input type="checkbox" data-cfg-toggle="${esc(it.id)}" ${checked ? 'checked' : ''}
                            style="width:18px;height:18px;accent-color:#d97706;cursor:pointer;" />
                        </td>
                        <td style="font-weight:800;">
                          ${it.item_code ? `<span class="jm-badge jm-b-blue" style="margin-right:5px;">${esc(it.item_code)}</span>` : ''}
                          ${esc(it.name)}
                        </td>
                        <td>${c ? esc(c.name) : '—'}</td>
                        <td>
                          <div style="display:flex;gap:6px;align-items:center;">
                            <input type="text" class="jm-inp" data-cfg-label="${esc(it.id)}"
                              value="${esc(it.item_detail_label || 'Song / Poem / Speech Topic')}"
                              placeholder="e.g. Song Name / Speech Topic" style="flex:1;padding:5px 8px!important;font-size:12px!important;" />
                            <button type="button" class="jm-btn" data-cfg-savelbl="${esc(it.id)}" style="padding:5px 9px;font-size:11px;">Save</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindConfigureEvents(container, rerender) {
    const cInp = container.querySelector('#jmCfgSearch');
    if (cInp) {
      cInp.oninput = e => {
        ui.cfgSearch = e.target.value;
        rerender();
        const fresh = container.querySelector('#jmCfgSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    container.querySelector('#jmCfgCat')?.addEventListener('change', e => { ui.cfgCat = e.target.value; rerender(); });

    container.querySelectorAll('[data-cfg-toggle]').forEach(cb => {
      cb.onchange = async () => {
        const it = st.itemsById[cb.dataset.cfgToggle];
        if (!it) return;
        const nextVal = cb.checked;
        it.requires_item_details = nextVal;
        try {
          const { error } = await db.from('items').update({ requires_item_details: nextVal }).eq('id', it.id);
          if (error) throw error;
          enhanceItemsTabPreRegControl();
          rerender();
          notify(`"${it.name}" ${nextVal ? 'enabled' : 'disabled'} for advance Song/Topic registration.`);
        } catch (err) {
          it.requires_item_details = !nextVal;
          rerender();
          notify('Error: ' + err.message, true);
        }
      };
    });

    container.querySelectorAll('[data-cfg-savelbl]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.cfgSavelbl;
        const it = st.itemsById[id];
        const val = (container.querySelector(`[data-cfg-label="${id}"]`)?.value || '').trim() || 'Song / Poem / Speech Topic';
        if (!it) return;
        btn.disabled = true;
        try {
          const { error } = await db.from('items').update({ item_detail_label: val }).eq('id', it.id);
          if (error) throw error;
          it.item_detail_label = val;
          notify(`Label saved for "${it.name}"!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
        } finally {
          btn.disabled = false;
        }
      };
    });
  }

  // =========================================================
  // 12. MOUNT MODAL, INLINE PANEL & POWER BAR BUTTON
  // =========================================================
  function renderJudgingModalBody() {
    const body = document.getElementById('jmModalBody');
    if (body) renderJudgingWorkspaceInto(body, renderJudgingModalBody);
  }

  window.jmOpenJudgingModal = async function (initialTab = 'download') {
    document.getElementById('jmModalWrap')?.remove();
    ui.activeModalTab = initialTab;

    const wrap = document.createElement('div');
    wrap.id = 'jmModalWrap';
    wrap.className = 'jm-backdrop';
    wrap.innerHTML = `
      <div class="jm-modal">
        <div class="jm-modal-head">
          <div>
            <h3 style="margin:0;font-size:19px;font-weight:900;">⚖️ ${wingIcon} ${activeWing} Judging List &amp; Concept Note Center</h3>
            <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
              Bulk upload Concept Notes (Excel / PDF / Word) to auto-generate exact Judging Criteria per Category &amp; Program
            </p>
          </div>
          <button type="button" id="jmCloseModal"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div id="jmModalBody" class="jm-modal-body">Loading...</div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('jmCloseModal').onclick = () => wrap.remove();

    await loadJudgingData(true);
    renderJudgingModalBody();
    if (initialTab === 'download') setTimeout(() => document.getElementById('jmSearchInp')?.focus(), 80);
  };

  function renderInlineJudgingPanel() {
    const sec = document.getElementById('section-registrations');
    if (!sec) return;

    let panel = document.getElementById('jmInlinePanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'jmInlinePanel';
      panel.className = 'jm-panel';
      panel.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">⚖️ ${wingIcon} ${activeWing} Judging List &amp; Concept Note Center</h3>
            <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
              Upload Concept Notes in bulk to auto-extract Criteria &amp; Time Limit, and download PDF / Excel Judging Sheets
            </p>
          </div>
        </div>
        <div id="jmInlineMount"></div>
      `;
      sec.appendChild(panel);
    }

    const mount = document.getElementById('jmInlineMount');
    if (mount && !document.getElementById('jmModalWrap')) {
      renderJudgingWorkspaceInto(mount, renderInlineJudgingPanel);
    }
  }

  function mountPowerBarButton() {
    const bar = document.getElementById('msAdminPowerBar');
    if (!bar || document.getElementById('jmPowerJudgingBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'jmPowerJudgingBtn';
    btn.type = 'button';
    btn.textContent = '⚖️ Judging List';
    btn.style.cssText = 'padding:7px 13px;border:none;border-radius:10px;background:#d97706;color:#fff;font-size:12px;font-weight:800;cursor:pointer;';
    btn.onclick = () => window.jmOpenJudgingModal('download');
    bar.insertBefore(btn, bar.firstChild);
  }

  // =========================================================
  // 13. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadJudgingData(true);
    setTimeout(() => {
      mountPowerBarButton();
      enhanceItemsTabPreRegControl();
      renderInlineJudgingPanel();
    }, 700);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      if (/4\.\s*Items|6\.\s*Registrations/i.test(btn.textContent || '')) {
        loadJudgingData(true);
      }
    });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadJudgingData(true), 450);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();