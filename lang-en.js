// lang-en.js - Converts all Arts & Sports Fest Portal UI text to English across every page
(function () {
  const ML_REGEX = /[\u0D00-\u0D7F]/;

  // Exact-match translations for short labels / table headers (protects user-entered data)
  const EXACT_MAP = {
    'പേര്': 'Name',
    'ടീം': 'Team',
    'കാറ്റഗറി': 'Category',
    'ഇനം': 'Item',
    'വിഭാഗം': 'Type',
    'സ്റ്റേജ്': 'Stage',
    'സ്ഥാനം': 'Position',
    'ഗ്രേഡ്': 'Grade',
    'പോയിന്റ്': 'Points',
    'വർഷം': 'Year',
    'തീയതി': 'Date',
    'സമയം': 'Time',
    'സ്റ്റാറ്റസ്': 'Status',
    'ആകെ': 'Total',
    'തിരയുക': 'Search',
    'തിരികെ': 'Back',
    'റീഫ്രഷ്': 'Refresh',
    'ഡൗൺലോഡ്': 'Download',
    'പ്രിന്റ്': 'Print',
    'ലോഗിൻ': 'Login',
    'ലോഗൗട്ട്': 'Logout',
    'സേവ്': 'Save',
    'ഒപ്പ്': 'Signature',
    'മാർക്ക്': 'Marks',
    'റിമാർക്സ്': 'Remarks',
    'നൽകുക.': 'if not applicable.',
    // Added short UI labels for Team Portal & Admin tables
    'മത്സരാർത്ഥികൾ': 'Participants',
    'മത്സരാർത്ഥി': 'Participant',
    'റിസൾട്ടുകൾ': 'Results',
    'റിസൾട്ട്': 'Result',
    'രജിസ്ട്രേഷനുകൾ': 'Registrations',
    'രജിസ്ട്രേഷൻ': 'Registration',
    'പ്രോഗ്രാമുകൾ': 'Programs',
    'പ്രോഗ്രാം': 'Program',
    'പരിപാടികൾ': 'Programs',
    'പരിപാടി': 'Program',
    'വിജയികൾ': 'Winners',
    'ചേർക്കുക': 'Add',
    'ഡിലീറ്റ്': 'Delete',
    'എഡിറ്റ്': 'Edit',
    'ആക്ഷൻ': 'Action',
    'നീക്കം ചെയ്യുക': 'Remove'
  };

  // Phrase translations (longest phrases are automatically matched first)
  const PHRASE_MAP = {
    // Public Portal (index.html)
    '🏆 പോയിന്റ് ടേബിൾ': '🏆 Point Table',
    '📋 റിസൾട്ടുകൾ': '📋 Results',
    '📅 സ്റ്റേജ് ഷെഡ്യൂൾ': '📅 Stage Schedule',
    '⭐ ടോപ് സ്കോറേഴ്സ്': '⭐ Top Scorers',
    'ഡാറ്റ ലോഡ് ചെയ്യുന്നു...': 'Loading data...',
    'ടീം പോയിന്റ് നില (Team Standings)': 'Team Standings',
    'വ്യക്തിഗത പോയിന്റ് നില (Individual Champions)': 'Individual Champions',
    'ഇനം, പേര്, ചെസ്റ്റ് നമ്പർ തിരയുക...': 'Search item, name, or chest number...',
    'ലൈവ് സ്റ്റേജ് ഷെഡ്യൂൾ': 'Live Stage Schedule',
    'എല്ലാ കാറ്റഗറികളും': 'All Categories',
    'എല്ലാ സ്റ്റേജുകളും': 'All Stages',
    'എല്ലാ സ്റ്റാറ്റസും': 'All Statuses',
    'എല്ലാ ടീമുകളും': 'All Teams',
    'എല്ലാ ഇനങ്ങളും': 'All Items',
    'ആകെ പോയിന്റ്': 'Total Points',
    'ആകെ പോയിന്റുകൾ': 'Total Points',
    'ആകെ മത്സരാർത്ഥികൾ': 'Total Participants',
    'ആകെ രജിസ്ട്രേഷനുകൾ': 'Total Registrations',
    'ആകെ പ്രോഗ്രാമുകൾ': 'Total Programs',
    'പ്രസിദ്ധീകരിച്ച ഇനങ്ങൾ:': 'Published Items:',
    'ടീമുകൾ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No teams added yet.',
    'റിസൾട്ടുകൾ ഒന്നും കണ്ടെത്തിയില്ല.': 'No results found.',
    'സ്റ്റേജ് ഷെഡ്യൂൾ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No stage schedules added yet.',
    'വ്യക്തിഗത റിസൾട്ടുകൾ ഇതുവരെ ലഭ്യമല്ല.': 'No individual results available yet.',
    'കാത്തിരിക്കൂ...': 'please wait...',

    // Admin Login & Warnings
    'ഫയലിൽ നിങ്ങളുടെ Supabase Publishable Key ചേർത്തിട്ടില്ല!': 'is missing your Supabase Publishable Key!',
    'തുടരാൻ അഡ്മിൻ അക്കൗണ്ട് ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക': 'Sign in with your admin account to continue',
    'ഇമെയിൽ (Email)': 'Email',
    'പാസ്‌വേഡ് (Password)': 'Password',
    'ലോഗിൻ ചെയ്യുന്നു...': 'Signing in...',
    'ലോഗിൻ ചെയ്യുക': 'Sign In',
    'ലോഗിൻ പരാജയപ്പെട്ടു:': 'Login failed:',
    'വിജയകരമായി ലോഗിൻ ചെയ്തു!': 'Logged in successfully!',
    'ലോഗൗട്ട് ചെയ്തു.': 'Logged out.',
    'ശ്രദ്ധിക്കുക:': 'Note:',

    // Tab 1: Fest Info
    'ഫെസ്റ്റ് അടിസ്ഥാന വിവരങ്ങൾ': 'Festival Basic Details',
    'ഫെസ്റ്റിന്റെ പേര്': 'Festival Name',
    'ഉദാ: കലോത്സവം 2026': 'e.g. Arts Fest 2026',
    'സ്ഥലം / സ്ഥാപനം': 'Venue / Institution',
    'ഉദാ: Nilambur Campus': 'e.g. Nilambur Campus',
    'ഫെസ്റ്റ് വിവരങ്ങൾ സേവ് ചെയ്തു!': 'Festival details saved!',

    // Tab 2: Teams & PIN
    'ടീമുകളും ലീഡർ ലോഗിൻ PIN-ഉം (Teams & Leader Access)': 'Teams & Leader Access (PIN)',
    'ഓരോ ടീമിനും ഒരു PIN നൽകിയാൽ ടീം ലീഡർക്ക്': 'Assign a PIN so each team leader can log in via',
    'വഴി ലോഗിൻ ചെയ്ത് സ്വന്തം ടീമിലെ മത്സരാർത്ഥികളെ രജിസ്റ്റർ ചെയ്യാം.': 'and register participants for their team.',
    'ടീമിന്റെ പേര് (ഉദാ: Team Alpha)': 'Team Name (e.g. Team Alpha)',
    'കോഡ് (ALP)': 'Code (ALP)',
    'Leader PIN (ഉദാ: 1234)': 'Leader PIN (e.g. 1234)',
    'ടീമിന്റെ പേരും കോഡും നൽകുക.': 'Please enter team name and code.',
    'ഒരു PIN നൽകുക (ഉദാ: 1234).': 'Please enter a PIN (e.g. 1234).',
    'ആദ്യം ഈ ടീമിന് ഒരു PIN സേവ് ചെയ്യുക.': 'Please save a PIN for this team first.',
    'ടീം ലീഡർ PIN സേവ് ചെയ്തു!': 'Team Leader PIN saved!',
    'ടീം രജിസ്ട്രേഷൻ തുറന്നു.': 'Team registration opened.',
    'ടീം രജിസ്ട്രേഷൻ ലോക്ക് ചെയ്തു.': 'Team registration locked.',
    'ഈ ടീമിനെ ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this team?',
    'ടീം ഡിലീറ്റ് ചെയ്തു.': 'Team deleted.',
    'ടീം ചേർത്തു!': 'Team added!',

    // Tab 3: Categories
    'കാറ്റഗറികൾ (Categories)': 'Categories',
    'കാറ്റഗറി (ഉദാ: Sub-Junior, Junior)': 'Category (e.g. Sub-Junior, Junior)',
    'കോഡ് (ഉദാ: SJ, JR)': 'Code (e.g. SJ, JR)',
    'കാറ്റഗറികൾ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No categories added yet.',
    'കാറ്റഗറിയുടെ പേരും കോഡും നൽകുക.': 'Please enter category name and code.',
    'കാറ്റഗറി തിരഞ്ഞെടുക്കുക': 'Select Category',
    'ഈ കാറ്റഗറി ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this category?',
    'കാറ്റഗറി ഡിലീറ്റ് ചെയ്തു.': 'Category deleted.',
    'കാറ്റഗറി ചേർത്തു!': 'Category added!',

    // Tab 4: Items
    'മത്സര ഇനങ്ങൾ (Items / Programs)': 'Competition Items / Programs',
    'ഇനത്തിന്റെ പേരും കാറ്റഗറിയും തിരഞ്ഞെടുക്കുക.': 'Please enter item name and select a category.',
    'മത്സര ഇനങ്ങൾ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No items added yet.',
    'ഒരു ടീമിൽ നിന്ന് പരമാവധി': 'Max entries per team',
    'ഇനത്തിന്റെ പേര്': 'Item Name',
    'മത്സര ഇനം ചേർത്തു!': 'Item added!',
    'ഈ ഇനം ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this item?',
    'ഇനം ഡിലീറ്റ് ചെയ്തു.': 'Item deleted.',

    // Tab 5: Participants
    'മത്സരാർത്ഥികളുടെ രജിസ്ട്രേഷൻ (Participants & Chest No)': 'Participant Registration (Chest No)',
    'പേര് അല്ലെങ്കിൽ ചെസ്റ്റ് നമ്പർ തിരയുക...': 'Search by name or chest number...',
    'ഈ ചെസ്റ്റ് നമ്പർ ഇതിനകം ഉപയോഗിച്ചിട്ടുണ്ട്!': 'This chest number is already in use!',
    'ഈ മത്സരാർത്ഥിയെ ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this participant?',
    'മത്സരാർത്ഥിയെ ഡിലീറ്റ് ചെയ്തു.': 'Participant deleted.',
    'മത്സരാർത്ഥികളെ കണ്ടെത്തിയില്ല.': 'No participants found.',
    'മത്സരാർത്ഥിയെ ചേർത്തു': 'Participant added',
    'മത്സരാർത്ഥിയുടെ പേര്': 'Participant Name',
    'ടീം തിരഞ്ഞെടുക്കുക': 'Select Team',
    'എല്ലാ വിവരങ്ങളും നൽകുക.': 'Please fill in all fields.',

    // Tab 6: Registrations & Code Letters
    'ഇനം തിരഞ്ഞെടുത്ത് മത്സരാർത്ഥികളെ ചേർക്കുക, ശേഷം റാൻഡം കോഡ് ലെറ്റർ (A, B, C...) നൽകുക.': 'Select an item to register participants, then generate random code letters (A, B, C...).',
    'പ്രോഗ്രാം രജിസ്ട്രേഷൻ & കോഡ് ലെറ്റർ': 'Program Registration & Code Letters',
    'കോഡ് ലെറ്റർ നൽകാൻ ആദ്യം ഒരു ഇനം തിരഞ്ഞെടുക്കുക.': 'Select an item first to generate code letters.',
    'ഈ കാറ്റഗറിയിൽ മത്സരാർത്ഥികളില്ല': 'No participants in this category',
    '1. മത്സര ഇനം തിരഞ്ഞെടുക്കുക': '1. Select Competition Item',
    '2. മത്സരാർത്ഥി (Chest No)': '2. Participant (Chest No)',
    '2. ടീം (Group Item)': '2. Team (Group Item)',
    'മത്സരാർത്ഥി / ചെസ്റ്റ് നമ്പർ': 'Participant / Chest No',
    'മത്സരാർത്ഥിയെ തിരഞ്ഞെടുക്കുക': 'Select Participant',
    'രജിസ്ട്രേഷനുകൾ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No registrations yet.',
    'ഈ ഇനത്തിൽ രജിസ്ട്രേഷനുകൾ ഒന്നുമില്ല.': 'No registrations for this item.',
    'രജിസ്ട്രേഷൻ ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this registration?',
    'രജിസ്ട്രേഷൻ ഡിലീറ്റ് ചെയ്തു.': 'Registration deleted.',
    'രജിസ്ട്രേഷൻ ചേർത്തു!': 'Registration added!',
    'കോഡ് ലെറ്ററുകൾ നൽകി!': 'Code letters generated!',
    'ആദ്യം ഇനം തിരഞ്ഞെടുക്കുക': 'Select an item first',
    'ഇനം തിരഞ്ഞെടുക്കുക': 'Select Item',
    'ആകെ എൻട്രികൾ:': 'Total Entries:',

    // Tab 7: Results Entry
    'റിസൾട്ട് എൻട്രി (Publish Results)': 'Publish Results',
    '1. മത്സര ഇനം (Item)': '1. Competition Item',
    '2. മത്സരാർത്ഥി (Code Letter / Chest No)': '2. Participant (Code Letter / Chest No)',
    '2. വിജയിച്ച ടീം (Code Letter / Team)': '2. Winning Team (Code Letter / Team)',
    'സ്ഥാനം (Position)': 'Position',
    'ഗ്രേഡ് (Grade)': 'Grade',
    'പോയിന്റ് (Auto / Edit)': 'Points (Auto / Edit)',
    'എല്ലാ ഇനങ്ങളുടെയും റിസൾട്ടുകൾ': 'Results for All Items',
    'ഇനം (കാറ്റഗറി)': 'Item (Category)',
    'മത്സരാർത്ഥി / ടീം': 'Participant / Team',
    'ഈ റിസൾട്ട് ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this result?',
    'റിസൾട്ട് ഡിലീറ്റ് ചെയ്തു.': 'Result deleted.',
    'റിസൾട്ട് പ്രസിദ്ധീകരിച്ചു!': 'Result published!',
    'റിസൾട്ടുകൾ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No results published yet.',

    // Tab 8: Stage Schedule
    'ഇവിടെ ചേർക്കുന്ന ഷെഡ്യൂളും സ്റ്റാറ്റസും (Upcoming / Ongoing / Completed) പബ്ലിക് പോർട്ടലിൽ തത്സമയം കാണിക്കും.': 'Schedules and statuses (Upcoming / Ongoing / Completed) added here appear live on the public portal.',
    'സ്റ്റേജ് ഷെഡ്യൂൾ (Stage Schedule & Live Status)': 'Stage Schedule & Live Status',
    'ലൈവ് സ്റ്റാറ്റസ് (മാറ്റാം)': 'Live Status (Editable)',
    'സ്റ്റേജ് & സമയം': 'Stage & Time',
    'സ്റ്റേജ് / ഹാൾ': 'Stage / Hall',
    'ഉദാ: Stage 1': 'e.g. Stage 1',
    'തീയതി (Date)': 'Date',
    'ഉദാ: Day 1 / Dec 15': 'e.g. Day 1 / Dec 15',
    'സമയം (Time)': 'Time',
    'ഉദാ: 10:00 AM': 'e.g. 10:00 AM',
    'ഈ ഷെഡ്യൂൾ ഡിലീറ്റ് ചെയ്യണോ?': 'Delete this schedule?',
    'ഷെഡ്യൂൾ ഡിലീറ്റ് ചെയ്തു.': 'Schedule deleted.',
    'ഷെഡ്യൂൾ ചേർത്തു!': 'Schedule added!',
    'സ്റ്റാറ്റസ് അപ്‌ഡേറ്റ് ചെയ്തു!': 'Status updated!',

    // Bulk Import (bulk-import.js)
    '📊 Excel / CSV ബൾക്ക് അപ്‌ലോഡ് (Bulk Import)': '📊 Excel / CSV Bulk Import',
    '(ഒഴിച്ചിട്ടാൽ ഓട്ടോ നമ്പർ വരും).': '(auto-generated if left blank).',
    '(നിർബന്ധമില്ല — ഒഴിച്ചിട്ടാൽ ഓട്ടോ നമ്പർ വരും).': '(optional — auto-generated if left blank).',
    '(കോഡ് അല്ലെങ്കിൽ പേര്)': '(Code or Name)',
    '(കോഡ്/പേര്)': '(Code/Name)',
    'കോളങ്ങൾ:': 'Columns:',
    'Excel ലൈബ്രറി ലോഡ് ആയിട്ടില്ല. ഇന്റർനെറ്റ് പരിശോധിച്ച് റീഫ്രഷ് ചെയ്യുക.': 'Excel library failed to load. Check internet and refresh.',
    'Excel ലൈബ്രറി ലോഡ് ആയിട്ടില്ല. പേജ് റീഫ്രഷ് ചെയ്യുക.': 'Excel library failed to load. Please refresh the page.',
    'ആദ്യം Teams, Categories ടാബുകളിൽ ടീമുകളും കാറ്റഗറികളും ചേർക്കുക!': 'Please add Teams and Categories first!',
    'മത്സരാർത്ഥികളെ വിജയകരമായി അപ്‌ലോഡ് ചെയ്തു!': 'participants uploaded successfully!',
    'ഫയൽ വായിക്കുന്നതിൽ പിശക്:': 'Error reading file:',
    'ഫയലിൽ ഡാറ്റ ഒന്നും കണ്ടെത്തിയില്ല.': 'No data found in the file.',
    'എന്ന കാറ്റഗറി കണ്ടെത്തിയില്ല.': 'category not found.',
    'എന്ന ടീം കണ്ടെത്തിയില്ല.': 'team not found.',
    'ഇതിനകം നിലവിലുണ്ട്.': 'already exists.',
    'പേര് നൽകിയിട്ടില്ല.': 'Name is missing.',
    'ശരിയായ എൻട്രികൾ:': 'Valid Entries:',
    'അപ്‌ലോഡ് ചെയ്യുന്നു...': 'Uploading...',
    'പേർ സേവ് ആയി': 'saved',
    '...കൂടാതെ': '...and',
    'പേർ കൂടി': 'more',
    'പിശകുകൾ:': 'Errors:',

    // Point Rules (point-rules.js)
    'ഫെസ്റ്റ് തുടങ്ങുന്നതിന് മുൻപ് ഓരോ സ്ഥാനത്തിനും ഗ്രേഡിനുമുള്ള പോയിന്റ് ഇവിടെ ടൈപ്പ് ചെയ്ത് സേവ് ചെയ്യുക. ഏതെങ്കിലും വിഭാഗത്തിന് പോയിന്റ് വേണ്ടെങ്കിൽ': 'Enter and save points for each position and grade before the fest begins. Enter',
    'ഡിഫോൾട്ട് പോയിന്റുകൾ നിറച്ചു. സേവ് ചെയ്യാൻ "Save Point Rules" അമർത്തുക.': 'Default points filled. Click "Save Point Rules" to save.',
    'കസ്റ്റം പോയിന്റ് നിയമങ്ങൾ വിജയകരമായി സേവ് ചെയ്തു!': 'Custom point rules saved successfully!',
    '🏆 കസ്റ്റം പോയിന്റ് നിയമങ്ങൾ (Point Rules Setup)': '🏆 Custom Point Rules Setup',
    '👤 വ്യക്തിഗത ഇനങ്ങൾ (Individual)': '👤 Individual Items',
    '👥 ഗ്രൂപ്പ് ഇനങ്ങൾ (Group)': '👥 Group Items',
    '⚙️ Default Rules (Save ചെയ്യാം)': '⚙️ Default Rules (Click Save)',
    'സേവ് ചെയ്യുന്നു...': 'Saving...',
    'ലോഡ് ചെയ്യുന്നു...': 'Loading...',

    // Certificates Page (certificates.html)
    'വിജയികൾക്കും പങ്കെടുത്തവർക്കും ഒറ്റ ക്ലിക്കിൽ A4 Landscape സർട്ടിഫിക്കറ്റ് പ്രിന്റ് / PDF സേവ് ചെയ്യാം': 'Print or save A4 Landscape certificates for winners and participants in one click',
    'തിരഞ്ഞെടുത്ത ഫിൽട്ടർ പ്രകാരം സർട്ടിഫിക്കറ്റുകൾ ഒന്നും ലഭ്യമല്ല.': 'No certificates found for the selected filter.',
    'ഇടതുവശത്തെ ഒപ്പ് (Signatory 1)': 'Signatory 1 (Left)',
    'വലതുവശത്തെ ഒപ്പ് (Signatory 2)': 'Signatory 2 (Right)',
    'തീയതി (Issue Date)': 'Issue Date',
    'ചെസ്റ്റ് നമ്പർ / പേര് തിരയുക': 'Search Chest Number / Name',
    'ഉദാ: 101 അല്ലെങ്കിൽ പേര്...': 'e.g. 101 or name...',
    'സർട്ടിഫിക്കറ്റ് തരം': 'Certificate Type',
    'മത്സര ഇനം ഫിൽട്ടർ': 'Competition Item Filter',
    'ടീം ഫിൽട്ടർ': 'Team Filter',
    'ഇനം ഫിൽട്ടർ': 'Item Filter',
    '(വിജയികൾക്ക്)': '(Winners)',
    '(പങ്കെടുത്തവർക്ക്)': '(Participants)',
    '(വിജയികൾ)': '(Winners)',
    '(പങ്കെടുത്തവർ)': '(Participants)',
    '(എല്ലാവർക്കും)': '(All)',
    'സർട്ടിഫിക്കറ്റ് ഡൗൺലോഡ്': 'Download Certificate',
    'സർട്ടിഫിക്കറ്റുകൾ': 'Certificates',

    // Team Portal Page (team-portal.html)
    '1. മത്സരാർത്ഥികൾ': '1. Participants',
    '2. പ്രോഗ്രാം രജിസ്ട്രേഷൻ': '2. Program Registration',
    '3. ഞങ്ങളുടെ റിസൾട്ടുകൾ': '3. Our Results',
    'ടീമിലെ മത്സരാർത്ഥികളെ ചേർക്കുക': 'Add Team Participants',
    'മത്സരാർത്ഥികളെ ഇതുവരെ ചേർത്തിട്ടില്ല.': 'No participants added yet.',
    'മത്സരാർത്ഥികളെ ഇതുവരെ ചേർത്തിട്ടില്ല': 'No participants added yet',
    'പ്രോഗ്രാമുകൾ ഇതുവരെ രജിസ്റ്റർ ചെയ്തിട്ടില്ല.': 'No programs registered yet.',
    'പരിപാടികൾ ഇതുവരെ രജിസ്റ്റർ ചെയ്തിട്ടില്ല.': 'No programs registered yet.',
    'റിസൾട്ടുകൾ ഇതുവരെ പ്രസിദ്ധീകരിച്ചിട്ടില്ല.': 'No results published yet.',
    'റിസൾട്ടുകൾ ഇതുവരെ വന്നിട്ടില്ല.': 'No results available yet.',
    'റിസൾട്ടുകൾ ലഭ്യമല്ല.': 'No results available.',
    'ഞങ്ങളുടെ റിസൾട്ടുകൾ': 'Our Results',
    'ഞങ്ങളുടെ രജിസ്ട്രേഷനുകൾ': 'Our Registrations',
    'ഞങ്ങളുടെ പോയിന്റുകൾ': 'Our Points',
    'അഡ്മിൻ നൽകിയ ടീം കോഡും PIN-ഉം ഉപയോഗിച്ച് കയറുക': 'Sign in using the Team Code and PIN provided by the admin',
    '← പബ്ലിക് പോർട്ടലിലേക്ക് മടങ്ങുക': '← Back to Public Portal',
    'പബ്ലിക് പോർട്ടലിലേക്ക് മടങ്ങുക': 'Back to Public Portal',
    'ടീം കോഡ് (Team Code)': 'Team Code',
    'ലീഡർ PIN': 'Leader PIN',
    'ടീം ലീഡർ പോർട്ടൽ': 'Team Leader Portal',
    'ടീം ലീഡർ ലോഗിൻ': 'Team Leader Login',
    'അഡ്മിൻ രജിസ്ട്രേഷൻ ലോക്ക് ചെയ്തിരിക്കുകയാണ്.': 'Admin has locked registration.',
    'രജിസ്ട്രേഷൻ ലോക്ക് ചെയ്തിരിക്കുകയാണ്': 'Registration is currently locked',
    'രജിസ്ട്രേഷൻ ലോക്ക് ചെയ്തിരിക്കുന്നു.': 'Registration is locked.',
    'രജിസ്ട്രേഷൻ തുറന്നിരിക്കുന്നു': 'Registration Open',
    'ടീം കോഡും PIN-ഉം നൽകുക.': 'Please enter Team Code and PIN.',
    'തെറ്റായ ടീം കോഡ് അല്ലെങ്കിൽ PIN!': 'Invalid Team Code or PIN!',
    'ടീം കോഡോ PIN-ഓ തെറ്റാണ്.': 'Incorrect Team Code or PIN.',
    'പുതിയ മത്സരാർത്ഥിയെ ചേർക്കുക': 'Add New Participant',
    'എന്റെ ടീമിലെ മത്സരാർത്ഥികൾ': 'My Team Participants',
    'ടീം മത്സരാർത്ഥികൾ': 'Team Participants',
    'പ്രോഗ്രാം രജിസ്ട്രേഷൻ': 'Program Registration',
    'ഇനങ്ങളിലേക്ക് രജിസ്റ്റർ ചെയ്യുക': 'Register for Items',
    'രജിസ്റ്റർ ചെയ്ത ഇനങ്ങൾ': 'Registered Items',
    'രജിസ്റ്റർ ചെയ്യുക': 'Register',
    'ഇതിനകം രജിസ്റ്റർ ചെയ്തിട്ടുണ്ട്': 'is already registered',
    'പരമാവധി പരിധി': 'Maximum limit',
    'വിജയകരമായി ചേർത്തു!': 'Added successfully!',
    'വിജയകരമായി രജിസ്റ്റർ ചെയ്തു!': 'Registered successfully!',
    'വിജയകരമായി നീക്കം ചെയ്തു!': 'Removed successfully!',
    'വിജയകരമായി സേവ് ചെയ്തു!': 'Saved successfully!',
    'പേരും കാറ്റഗറിയും നൽകുക.': 'Please enter name and select a category.',
    'ഇനവും മത്സരാർത്ഥിയും തിരഞ്ഞെടുക്കുക.': 'Please select an item and participant.',

    // Smart Registration Validation & Alerts (smart-registration.js)
    'ഈ പരിപാടിയിൽ ഇതിനകം രജിസ്റ്റർ ചെയ്തിട്ടുണ്ട്!': 'is already registered for this program!',
    'മറ്റൊരു ടീമിലെ കുട്ടി!': 'Student belongs to another team!',
    'കാറ്റഗറി മാറി!': 'Category mismatch!',
    'ആകെ പരിധി കഴിഞ്ഞു!': 'Total limit exceeded!',
    'പരിധി കഴിഞ്ഞു!': 'Limit exceeded!',
    'പരിപാടികൾ രജിസ്റ്റർ ചെയ്തു.': 'programs.',
    'കണ്ടെത്തിയില്ല!': 'not found!',
    'ഇതിനകം': 'has already registered',

    // Print Center Page (print.html)
    'ആവശ്യമുള്ള ഷീറ്റ് തിരഞ്ഞെടുത്ത് Print / Save as PDF അമർത്തുക': 'Select the required sheet and click Print / Save as PDF',
    'മുകളിൽ നിന്ന് ഒരു മത്സര ഇനം തിരഞ്ഞെടുക്കുക.': 'Please select a competition item from above.',
    'മുകളിൽ നിന്ന് ഒരു ഇനം തിരഞ്ഞെടുക്കുക.': 'Please select an item from above.',
    'ഈ ഇനത്തിൽ ഇതുവരെ ആരും രജിസ്റ്റർ ചെയ്തിട്ടില്ല.': 'No participants registered for this item yet.',
    'ഈ ഇനത്തിന്റെ റിസൾട്ട് ഇതുവരെ പ്രസിദ്ധീകരിച്ചിട്ടില്ല.': 'Results for this item have not been published yet.',
    'കോഡ് ലെറ്റർ ഇതുവരെ നൽകിയിട്ടില്ല.': 'Code letters have not been assigned yet.',
    'ഷീറ്റിന്റെ തരം (Document Type)': 'Document Type',
    'ഷീറ്റിന്റെ തരം': 'Document Type',
    'മത്സര ഇനം (Item)': 'Competition Item',
    '(കോഡ് ലെറ്റർ മാത്രം)': '(Code Letter Only)',
    '(ചെസ്റ്റ് നമ്പറും പേരും)': '(Chest No & Name)',
    '(പേരും ചെസ്റ്റ് നമ്പറും)': '(Name & Chest No)',
    '(പേരും ടീമും)': '(Name & Team)',
    '(കോഡ് ലെറ്റർ + പേര്)': '(Code Letter + Name)',
    '(ഓഫീസ് ആവശ്യത്തിന് മാത്രം)': '(Office Use Only)',
    '(രഹസ്യ ലിസ്റ്റ്)': '(Confidential List)',
    '(കോൾ ഷീറ്റ്)': '(Call Sheet)',
    '(റിസൾട്ട് ഷീറ്റ്)': '(Result Sheet)',
    '(റിസൾട്ട് ലിസ്റ്റ്)': '(Result List)',
    '(പോയിന്റ് ടേബിൾ)': '(Point Table)',
    'പ്രിന്റ് സെന്റർ': 'Print Center',
    'ജഡ്ജസ് ഷീറ്റ്': 'Judges Sheet',
    'കോൾ ഷീറ്റ്': 'Call Sheet',
    'ടാബുലേഷൻ ഷീറ്റ്': 'Tabulation Sheet',
    'കോഡ് ലെറ്റർ': 'Code Letter',
    'ക്രമ നമ്പർ': 'Sl. No',

    // General Fallbacks
    'ചെസ്റ്റ് നമ്പർ അല്ലെങ്കിൽ പേര്': 'Chest Number or Name',
    'ചെസ്റ്റ് നമ്പർ നൽകുക': 'Enter Chest Number',
    'ചെസ്റ്റ് നമ്പർ': 'Chest Number',
    'അഡ്മിഷൻ നമ്പർ': 'Admission Number',
    'മത്സര ഇനം': 'Competition Item',
    'ടീം കോഡ്': 'Team Code',
    'ഡൗൺലോഡ് ചെയ്യുക': 'Download',
    'പ്രിന്റ് ചെയ്യുക': 'Print',
    'അഡ്മിൻ ലോഗിൻ': 'Admin Login',
    'പബ്ലിക് പോർട്ടൽ': 'Public Portal',
    'ഫിൽട്ടർ': 'Filter',
    'അല്ലെങ്കിൽ': 'or',
    'പിശക്:': 'Error:',
    'ഉദാ:': 'e.g.'
  };

  // Sort longest phrases first so longer matches take priority
  const PHRASE_LIST = Object.entries(PHRASE_MAP).sort((a, b) => b[0].length - a[0].length);

  function translateText(str) {
    if (!str || !ML_REGEX.test(str)) return str;

    const collapsed = str.replace(/\s+/g, ' ').trim();
    if (Object.prototype.hasOwnProperty.call(EXACT_MAP, collapsed)) {
      return EXACT_MAP[collapsed];
    }

    let out = str.includes('\n') ? str.replace(/\s+/g, ' ') : str;
    for (let i = 0; i < PHRASE_LIST.length; i++) {
      const [ml, en] = PHRASE_LIST[i];
      if (out.includes(ml)) {
        out = out.split(ml).join(en);
        if (!ML_REGEX.test(out)) break;
      }
    }
    return out;
  }

  function translateElementAttrs(el) {
    if (!el || el.nodeType !== 1) return;
    ['placeholder', 'title', 'aria-label'].forEach(attr => {
      const val = el.getAttribute(attr);
      if (val && ML_REGEX.test(val)) {
        const next = translateText(val);
        if (next !== val) el.setAttribute(attr, next);
      }
    });
    if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit')) {
      if (el.value && ML_REGEX.test(el.value)) {
        const next = translateText(el.value);
        if (next !== el.value) el.value = next;
      }
    }
  }

  let isUpdating = false;

  function translateNode(root) {
    if (!root || isUpdating) return;
    isUpdating = true;
    try {
      if (root.nodeType === 3) {
        const parentTag = root.parentNode && root.parentNode.nodeName;
        if (parentTag !== 'SCRIPT' && parentTag !== 'STYLE' && parentTag !== 'TEXTAREA' && ML_REGEX.test(root.nodeValue)) {
          const next = translateText(root.nodeValue);
          if (next !== root.nodeValue) root.nodeValue = next;
        }
        return;
      }

      if (root.nodeType === 1) {
        if (root.nodeName === 'SCRIPT' || root.nodeName === 'STYLE' || root.nodeName === 'TEXTAREA') return;
        translateElementAttrs(root);
        root.querySelectorAll('[placeholder], [title], [aria-label], input[type="button"], input[type="submit"]').forEach(translateElementAttrs);
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const tag = node.parentNode && node.parentNode.nodeName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') continue;
        if (ML_REGEX.test(node.nodeValue)) {
          const next = translateText(node.nodeValue);
          if (next !== node.nodeValue) node.nodeValue = next;
        }
      }
    } finally {
      isUpdating = false;
    }
  }

  // Translate browser alert() and confirm() popups automatically
  const nativeAlert = window.alert.bind(window);
  const nativeConfirm = window.confirm.bind(window);
  window.alert = function (msg) {
    return nativeAlert(typeof msg === 'string' ? translateText(msg) : msg);
  };
  window.confirm = function (msg) {
    return nativeConfirm(typeof msg === 'string' ? translateText(msg) : msg);
  };

  function startTranslator() {
    document.documentElement.lang = 'en';
    if (document.body) {
      translateNode(document.body);
      setTimeout(() => translateNode(document.body), 400);
    }

    const observer = new MutationObserver(mutations => {
      if (isUpdating) return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          translateNode(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach(n => translateNode(n));
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startTranslator);
  } else {
    startTranslator();
  }
})();