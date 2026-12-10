// lang-en.js - Complete Automatic Malayalam-to-English UI Translator across All Pages & Dynamic Views
(function () {
  const ML_REGEX = /[\u0D00-\u0D7F]/;

  // Ordered from longest/most-specific phrases to shorter terms
  const PHRASE_RULES = [
    // Team Leader Portal Tabs, Headings & Empty States
    [/1\.\s*മത്സരാർത്ഥികൾ/g, '1. Participants'],
    [/2\.\s*പ്രോഗ്രാം\s*രജിസ്ട്രേഷൻ/g, '2. Program Registration'],
    [/3\.\s*ഞങ്ങളുടെ\s*റിസൾട്ടുകൾ/g, '3. Our Results'],
    [/ടീമിലെ\s*മത്സരാർത്ഥികളെ\s*ചേർക്കുക/g, 'Add Team Participants'],
    [/പുതിയ\s*മത്സരാർത്ഥിയെ\s*ചേർക്കുക/g, 'Add New Participant'],
    [/മത്സരാർത്ഥികളെ\s*ചേർക്കുക/g, 'Add Participants'],
    [/മത്സരാർത്ഥികളെ\s*ഇതുവരെ\s*ചേർത്തിട്ടില്ല\.?/g, 'No participants added yet.'],
    [/രജിസ്ട്രേഷനുകൾ\s*ഇതുവരെ\s*ചേർത്തിട്ടില്ല\.?/g, 'No registrations added yet.'],
    [/പ്രോഗ്രാമുകൾ\s*ഇതുവരെ\s*രജിസ്റ്റർ\s*ചെയ്തിട്ടില്ല\.?/g, 'No programs registered yet.'],
    [/പരിപാടികൾ\s*ഇതുവരെ\s*രജിസ്റ്റർ\s*ചെയ്തിട്ടില്ല\.?/g, 'No programs registered yet.'],
    [/റിസൾട്ടുകൾ\s*ഇതുവരെ\s*പ്രസിദ്ധീകരിച്ചിട്ടില്ല\.?/g, 'No results published yet.'],
    [/റിസൾട്ടുകൾ\s*ഇതുവരെ\s*വന്നിട്ടില്ല\.?/g, 'No results available yet.'],
    [/റിസൾട്ടുകൾ\s*ഇതുവരെ\s*ചേർത്തിട്ടില്ല\.?/g, 'No results added yet.'],
    [/റിസൾട്ടുകൾ\s*ലഭ്യമല്ല\.?/g, 'No results available.'],
    [/ഇനങ്ങൾ\s*ഇതുവരെ\s*ചേർത്തിട്ടില്ല\.?/g, 'No items added yet.'],
    [/ടീമുകൾ\s*ഇതുവരെ\s*ചേർത്തിട്ടില്ല\.?/g, 'No teams added yet.'],
    [/കാറ്റഗറികൾ\s*ഇതുവരെ\s*ചേർത്തിട്ടില്ല\.?/g, 'No categories added yet.'],
    [/ഞങ്ങളുടെ\s*റിസൾട്ടുകൾ/g, 'Our Results'],
    [/ഞങ്ങളുടെ\s*രജിസ്ട്രേഷനുകൾ/g, 'Our Registrations'],
    [/ഞങ്ങളുടെ\s*പോയിന്റുകൾ/g, 'Our Points'],
    [/ടീം\s*ലീഡർ\s*പോർട്ടൽ/g, 'Team Leader Portal'],
    [/ടീം\s*ലീഡർ\s*ലോഗിൻ/g, 'Team Leader Login'],
    [/ടീം\s*ലീഡർ/g, 'Team Leader'],
    [/പ്രോഗ്രാം\s*രജിസ്ട്രേഷൻ/g, 'Program Registration'],
    [/പരിപാടി\s*രജിസ്ട്രേഷൻ/g, 'Program Registration'],
    [/രജിസ്ട്രേഷൻ\s*ലോക്ക്\s*ചെയ്തിരിക്കുന്നു\.?/g, 'Registration is locked.'],
    [/രജിസ്ട്രേഷൻ\s*തുറന്നിരിക്കുന്നു\.?/g, 'Registration is open.'],
    [/രജിസ്ട്രേഷൻ\s*അടച്ചിരിക്കുന്നു\.?/g, 'Registration is closed.'],

    // Validation & Alert Messages (Smart Registration)
    [/മറ്റൊരു\s*ടീമിലെ\s*കുട്ടി!/g, 'Student belongs to another team!'],
    [/കാറ്റഗറി\s*മാറി!/g, 'Category mismatch!'],
    [/ഈ\s*പരിപാടിയിൽ\s*ഇതിനകം\s*രജിസ്റ്റർ\s*ചെയ്തിട്ടുണ്ട്!/g, 'is already registered for this program!'],
    [/ആകെ\s*പരിധി\s*കഴിഞ്ഞു!/g, 'Total limit exceeded!'],
    [/പരിധി\s*കഴിഞ്ഞു!/g, 'Limit exceeded!'],
    [/പരിപാടികൾ\s*രജിസ്റ്റർ\s*ചെയ്തു\.?/g, 'programs.'],
    [/കണ്ടെത്തിയില്ല!/g, 'not found!'],
    [/ഇതിനകം/g, 'has already registered'],

    // Public Portal & Admin Headings
    [/ടീം\s*പോയിന്റ്\s*നില/g, 'Team Standings'],
    [/വ്യക്തിഗത\s*പോയിന്റ്\s*നില/g, 'Individual Champions'],
    [/ടോപ്\s*സ്കോറേഴ്സ്/g, 'Top Scorers'],
    [/സ്റ്റേജ്\s*ഷെഡ്യൂൾ/g, 'Stage Schedule'],
    [/പ്രസിദ്ധീകരിച്ച\s*റിസൾട്ടുകൾ/g, 'Published Results'],
    [/ആകെ\s*മത്സരാർത്ഥികൾ/g, 'Total Participants'],
    [/ആകെ\s*രജിസ്ട്രേഷനുകൾ/g, 'Total Registrations'],
    [/ആകെ\s*പ്രോഗ്രാമുകൾ/g, 'Total Programs'],
    [/ആകെ\s*പരിപാടികൾ/g, 'Total Programs'],
    [/ആകെ\s*പോയിന്റുകൾ/g, 'Total Points'],
    [/ആകെ\s*പോയിന്റ്/g, 'Total Points'],
    [/ആകെ\s*ടീമുകൾ/g, 'Total Teams'],

    // Form Labels, Placeholders & Selects
    [/മത്സരാർത്ഥിയുടെ\s*പേര്/g, 'Participant Name'],
    [/മത്സരാർത്ഥിയെ\s*തിരഞ്ഞെടുക്കുക/g, 'Select Participant'],
    [/കാറ്റഗറി\s*തിരഞ്ഞെടുക്കുക/g, 'Select Category'],
    [/വിഭാഗം\s*തിരഞ്ഞെടുക്കുക/g, 'Select Category'],
    [/പ്രോഗ്രാം\s*തിരഞ്ഞെടുക്കുക/g, 'Select Program'],
    [/പരിപാടി\s*തിരഞ്ഞെടുക്കുക/g, 'Select Program'],
    [/ഇനം\s*തിരഞ്ഞെടുക്കുക/g, 'Select Item'],
    [/ടീം\s*തിരഞ്ഞെടുക്കുക/g, 'Select Team'],
    [/ചെസ്റ്റ്\s*നമ്പർ/g, 'Chest No'],
    [/അഡ്മിഷൻ\s*നമ്പർ/g, 'Admission No'],
    [/ലീഡർ\s*പിൻ/g, 'Leader PIN'],
    [/ടീം\s*പിൻ/g, 'Team PIN'],
    [/ടീം\s*കോഡ്/g, 'Team Code'],
    [/ടീമിന്റെ\s*പേര്/g, 'Team Name'],
    [/എല്ലാ\s*കാറ്റഗറികളും/g, 'All Categories'],
    [/എല്ലാ\s*ടീമുകളും/g, 'All Teams'],
    [/എല്ലാ\s*പരിപാടികളും/g, 'All Programs'],
    [/എല്ലാ\s*ഇനങ്ങളും/g, 'All Items'],

    // Prizes & Grades
    [/ഒന്നാം\s*സ്ഥാനം|1-ാം\s*സ്ഥാനം/g, '1st Prize'],
    [/രണ്ടാം\s*സ്ഥാനം|2-ാം\s*സ്ഥാനം/g, '2nd Prize'],
    [/മൂന്നാം\s*സ്ഥാനം|3-ാം\s*സ്ഥാനം/g, '3rd Prize'],

    // Actions & Status Messages
    [/വിജയകരമായി\s*ചേർത്തു\.?/g, 'Added successfully.'],
    [/വിജയകരമായി\s*സേവ്\s*ചെയ്തു\.?/g, 'Saved successfully.'],
    [/വിജയകരമായി\s*നീക്കം\s*ചെയ്തു\.?/g, 'Removed successfully.'],
    [/വിജയകരമായി\s*രജിസ്റ്റർ\s*ചെയ്തു\.?/g, 'Registered successfully.'],
    [/തെറ്റായ\s*പിൻ\.?/g, 'Invalid PIN.'],
    [/ലോഡ്\s*ചെയ്യുന്നു\.{0,3}/g, 'Loading...'],
    [/രജിസ്റ്റർ\s*ചെയ്യുക/g, 'Register'],
    [/രജിസ്റ്റർ\s*ചെയ്തവ/g, 'Registered'],
    [/പ്രവേശിക്കുക|ലോഗിൻ\s*ചെയ്യുക/g, 'Login'],
    [/പുറത്തുകടക്കുക/g, 'Logout'],
    [/നീക്കം\s*ചെയ്യുക|ഡിലീറ്റ്\s*ചെയ്യുക/g, 'Delete'],
    [/സേവ്\s*ചെയ്യുക/g, 'Save'],
    [/പ്രിന്റ്\s*ചെയ്യുക/g, 'Print'],
    [/ഡൗൺലോഡ്\s*ചെയ്യുക/g, 'Download'],
    [/നോൺ[\s-]*സ്റ്റേജ്/g, 'Non-Stage'],

    // Common Single-Word Fallbacks
    [/മത്സരാർത്ഥികൾ/g, 'Participants'],
    [/മത്സരാർത്ഥി/g, 'Participant'],
    [/രജിസ്ട്രേഷനുകൾ/g, 'Registrations'],
    [/രജിസ്ട്രേഷൻ/g, 'Registration'],
    [/റിസൾട്ടുകൾ/g, 'Results'],
    [/റിസൾട്ട്/g, 'Result'],
    [/പ്രോഗ്രാമുകൾ/g, 'Programs'],
    [/പ്രോഗ്രാം/g, 'Program'],
    [/പരിപാടികൾ/g, 'Programs'],
    [/പരിപാടി/g, 'Program'],
    [/ഇനങ്ങൾ/g, 'Items'],
    [/ഇനം/g, 'Item'],
    [/കാറ്റഗറികൾ/g, 'Categories'],
    [/കാറ്റഗറി/g, 'Category'],
    [/വിഭാഗം/g, 'Category'],
    [/ടീമുകൾ/g, 'Teams'],
    [/ടീം/g, 'Team'],
    [/പോയിന്റുകൾ/g, 'Points'],
    [/പോയിന്റ്/g, 'Points'],
    [/സർട്ടിഫിക്കറ്റുകൾ/g, 'Certificates'],
    [/സർട്ടിഫിക്കറ്റ്/g, 'Certificate'],
    [/വിജയികൾ/g, 'Winners'],
    [/വിജയി/g, 'Winner'],
    [/സ്ഥാനം/g, 'Position'],
    [/ഗ്രേഡ്/g, 'Grade'],
    [/റാങ്ക്/g, 'Rank'],
    [/സമ്മാനം/g, 'Prize'],
    [/സ്റ്റേജ്/g, 'Stage'],
    [/ആർട്സ്/g, 'Arts'],
    [/സ്പോർട്സ്/g, 'Sports'],
    [/ലോഗിൻ/g, 'Login'],
    [/ലോഗൗട്ട്/g, 'Logout'],
    [/ഡിലീറ്റ്/g, 'Delete'],
    [/എഡിറ്റ്|തിരുത്തുക/g, 'Edit'],
    [/സേവ്/g, 'Save'],
    [/ചേർക്കുക/g, 'Add'],
    [/തിരയുക/g, 'Search'],
    [/പ്രിന്റ്/g, 'Print'],
    [/ഡൗൺലോഡ്/g, 'Download'],
    [/പേര്/g, 'Name'],
    [/ആക്ഷൻ/g, 'Action'],
    [/ആകെ/g, 'Total']
  ];

  function translateString(str) {
    if (!str || !ML_REGEX.test(str)) return str;
    let out = String(str);
    for (let i = 0; i < PHRASE_RULES.length; i++) {
      out = out.replace(PHRASE_RULES[i][0], PHRASE_RULES[i][1]);
    }
    return out;
  }

  let translating = false;

  function translateElementAttributes(el) {
    if (!el || el.nodeType !== 1) return;
    ['placeholder', 'title', 'aria-label'].forEach(attr => {
      const val = el.getAttribute(attr);
      if (val && ML_REGEX.test(val)) {
        const next = translateString(val);
        if (next !== val) el.setAttribute(attr, next);
      }
    });
    if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit')) {
      if (el.value && ML_REGEX.test(el.value)) {
        const next = translateString(el.value);
        if (next !== el.value) el.value = next;
      }
    }
  }

  function translateTree(root) {
    if (!root || translating) return;
    translating = true;
    try {
      if (root.nodeType === 3) {
        if (ML_REGEX.test(root.nodeValue)) {
          const next = translateString(root.nodeValue);
          if (next !== root.nodeValue) root.nodeValue = next;
        }
        return;
      }

      if (root.nodeType === 1) {
        const tag = root.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') return;
        translateElementAttributes(root);
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.nodeType === 3) {
          const parentTag = node.parentElement && node.parentElement.tagName;
          if (parentTag === 'SCRIPT' || parentTag === 'STYLE' || parentTag === 'NOSCRIPT' || parentTag === 'TEXTAREA') {
            continue;
          }
          if (node.nodeValue && ML_REGEX.test(node.nodeValue)) {
            const next = translateString(node.nodeValue);
            if (next !== node.nodeValue) node.nodeValue = next;
          }
        } else if (node.nodeType === 1) {
          translateElementAttributes(node);
        }
      }
    } finally {
      translating = false;
    }
  }

  // Also translate native alert / confirm popups if any Malayalam text is passed
  const origAlert = window.alert.bind(window);
  window.alert = function (msg) {
    return origAlert(translateString(String(msg ?? '')));
  };
  const origConfirm = window.confirm.bind(window);
  window.confirm = function (msg) {
    return origConfirm(translateString(String(msg ?? '')));
  };

  function boot() {
    if (document.title && ML_REGEX.test(document.title)) {
      document.title = translateString(document.title);
    }
    if (document.body) {
      translateTree(document.body);
      setTimeout(() => translateTree(document.body), 350);
      setTimeout(() => translateTree(document.body), 1000);

      let timer = null;
      const obs = new MutationObserver(() => {
        if (translating) return;
        clearTimeout(timer);
        timer = setTimeout(() => translateTree(document.body), 60);
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();