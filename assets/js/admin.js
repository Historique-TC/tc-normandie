/**
 * TC Normandie - Administrator Control Center v2.0
 * Comprehensive CRUD & Management for:
 * 1. Vehicles (Specs, Equipments, History, Operators, Photos, Deletion)
 * 2. Bus Lines & Route Plans (Indices, Categories, Colors, Stops Thermometer, Dates, PDFs)
 * 3. Photo Gallery (Captions, Authors, Locations, Image URLs, Deletion)
 * 4. News & Movements (MAG Articles, Fleet Transfers & Deliveries)
 * 5. Users & Access Permissions (User Accounts, Roles, Passwords, Team Bios)
 * 6. Brands & Presets (Manufacturers, Models, Operators, Standard Equipment)
 * 7. Backups & Data Center (JSON Exports, Full Backup, Restore/Import)
 */

let activeAdminTab = 'vehicle'; // 'vehicle', 'line', 'photo', 'news', 'users', 'presets', 'backup'
let editingVehicleId = null;
let editingLineId = null;
let editingPhotoId = null;
let editingNewsId = null;
let editingMovementId = null;
let editingUserId = null;

// Sub-view state
let vehicleAdminSubView = 'list'; // 'list' or 'form'
let lineAdminSubView = 'list'; // 'list' or 'form'
let newsAdminSubView = 'articles'; // 'articles' or 'movements'

// Temporary state for editing vehicle/line arrays
let tempVehicleFeatures = [];
let tempVehicleHistory = [];
let tempVehicleLineAssignments = []; // [{ lines, period, status: 'current'|'past' }]
let tempVehiclePastOperators = [];   // [{ operator, depot, period }]
let tempVehicleCurrentOpPeriod = '';
let tempVehicleExtraPhotos = [];     // [{ url, author, line, date, network, info }]
let tempMainPhotoMeta = { line: '', date: '', network: '', info: '', author: '' };
let showLineAssignmentsCopyPanel = false;
let showLineAssignmentsImportPanel = false;
let lineAssignmentsImportSearch = '';
let lineAssignmentsCopyMode = 'replace';
let lineAssignmentsCopySearch = '';
let selectedCopyTargetVehicleIds = new Set();
let showOperatorsCopyPanel = false;
let showOperatorsImportPanel = false;
let operatorsImportSearch = '';
let operatorsCopySearch = '';
let operatorsCopyIncludePast = true;
let operatorsCopyMode = 'replace';
let selectedOpCopyTargetVehicleIds = new Set();
let tempVehicleEngine = '';
let tempVehicleGearbox = '';
let tempVehicleBattery = '';
let tempVehicleVin = '';
let tempVehicleAltNumbers = [];      // [{ number, label }]
let tempVehiclePassengerInfo = { siv: '', girouettes: [] }; // { siv, girouettes: [{ position, label, style }] }
let tempVehicleReformInfo = { date: '', note: '' };
let tempPhotoEditMeta = { network: '', line: '', lineBg: '', lineText: '#FFFFFF', info: '' };
let tempNewsMeta = {
  color: '#059669',
  subtitle: '',
  tags: '',
  externalUrl: '',
  featured: false,
  extraImages: [],
  editedAt: null,
  editedBy: ''
};
let tempLineStops = [];
let tempLinePastOperators = [];      // [{ operator, period }]
let tempLineRollingStock = [];       // ['Iveco Urbanway 12 GNV', ...]
let tempLineOldPlans = [];           // [{ date, operator, info, stops }]

const ACCOUNTS_STORAGE_KEY = 'histo14_admin_accounts_v2';
const PRESETS_STORAGE_KEY = 'histo14_vehicle_presets_v1';

function setAdminStorageItemSafe(key, value) {
  if (typeof safeSetLocalStorageItem === 'function') {
    return safeSetLocalStorageItem(key, value);
  }
  try {
    localStorage.setItem(key, String(value));
    return true;
  } catch (e) {
    return false;
  }
}

function cacheAdminJsonSafe(key, data) {
  if (typeof safeCacheJsonToLocalStorage === 'function') {
    return safeCacheJsonToLocalStorage(key, data);
  }
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

function normalizeDateInputValue(val) {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix) return isoPrefix[1];
  const fr = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (fr) return `${fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}`;
  return '';
}

// Cache des comptes admin (évite les appels async répétés dans le rendu)
let _cachedAdminAccounts = null;

function sha256Hex(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const utf8 = unescape(encodeURIComponent(String(ascii)));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const words = [];
  const asciiBitLength = utf8.length * 8;
  let hash = (sha256Hex._h = sha256Hex._h || []);
  let k = (sha256Hex._k = sha256Hex._k || []);
  if (!k.length) {
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
  }
  hash = hash.slice(0);
  let msg = utf8 + '\x80';
  while ((msg.length % 64) - 56) msg += '\x00';
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & hash[5]) ^ ((~e) & hash[6]))
        + k[i]
        + (w[i] = i < 16 ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

function maskIdentifier(str) {
  return String(str || '').trim() ? '••••' : '••••';
}

const LOGIN_GUARD_KEY = 'histo14_login_guard_v1';
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;       // 8 heures max
const SESSION_INACTIVITY_MS = 2 * 60 * 60 * 1000;    // 2 heures d'inactivité max

function timingSafeEqualHex(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function randomHex(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16) || 0;
  }
  return out;
}

function isLegacyPasswordHash(stored) {
  const s = String(stored || '').trim();
  return !!s && !s.startsWith('pbkdf2$') && !s.startsWith('iter256$');
}

async function hashPasswordSecure(password) {
  const pwd = String(password || '');
  const saltHex = randomHex(16);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const iterations = 100000;
      const enc = new TextEncoder();
      const keyMat = await crypto.subtle.importKey('raw', enc.encode(pwd), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations, hash: 'SHA-256' },
        keyMat,
        256
      );
      const derivedHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
      return `pbkdf2$${iterations}$${saltHex}$${derivedHex}`;
    } catch (e) {}
  }
  const iterations = 12000;
  let acc = sha256Hex(`${saltHex}:${pwd}`);
  for (let i = 0; i < iterations; i++) {
    acc = sha256Hex(`${acc}:${saltHex}:${pwd}`);
  }
  return `iter256$${iterations}$${saltHex}$${acc}`;
}

async function verifyPasswordAgainstHash(password, storedHash) {
  const pwd = String(password || '');
  const stored = String(storedHash || '').trim();
  if (!pwd || !stored) return false;

  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!iterations || !saltHex || !expectedHex || typeof crypto === 'undefined' || !crypto.subtle) return false;
    try {
      const enc = new TextEncoder();
      const keyMat = await crypto.subtle.importKey('raw', enc.encode(pwd), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations, hash: 'SHA-256' },
        keyMat,
        256
      );
      const derivedHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
      return timingSafeEqualHex(derivedHex, expectedHex);
    } catch (e) {
      return false;
    }
  }

  if (stored.startsWith('iter256$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!iterations || !saltHex || !expectedHex) return false;
    let acc = sha256Hex(`${saltHex}:${pwd}`);
    for (let i = 0; i < iterations; i++) {
      acc = sha256Hex(`${acc}:${saltHex}:${pwd}`);
    }
    return timingSafeEqualHex(acc, expectedHex);
  }

  return timingSafeEqualHex(sha256Hex(pwd), stored);
}

function getLoginGuardState() {
  try {
    const raw = localStorage.getItem(LOGIN_GUARD_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') return { count: Number(p.count) || 0, lockedUntil: Number(p.lockedUntil) || 0 };
    }
  } catch (e) {}
  return { count: 0, lockedUntil: 0 };
}

function recordFailedLoginAttempt() {
  const st = getLoginGuardState();
  const nextCount = st.count + 1;
  let lockMs = 0;
  if (nextCount >= 12) lockMs = 15 * 60 * 1000;
  else if (nextCount >= 8) lockMs = 5 * 60 * 1000;
  else if (nextCount >= 5) lockMs = 60 * 1000;
  const nextState = { count: nextCount, lockedUntil: lockMs > 0 ? Date.now() + lockMs : 0 };
  try { localStorage.setItem(LOGIN_GUARD_KEY, JSON.stringify(nextState)); } catch (e) {}
  return nextState;
}

function resetLoginGuardState() {
  try { localStorage.removeItem(LOGIN_GUARD_KEY); } catch (e) {}
}

function computeSessionProof(user, expiresAt, nonce) {
  const secretSeed = (user && Array.isArray(user.passHashes) && user.passHashes[0]) ? user.passHashes[0] : '';
  if (!user || !secretSeed) return '';
  return sha256Hex(`${user.id}|${user.loginHash}|${user.role}|${expiresAt}|${nonce}|${secretSeed}`);
}

const MAIN_ADMIN_LOGIN_HASH = 'b868ace685b64e6e46b020d51752cd125fb7422d681d9866ffbb2c01513c88f7';

/* =========================================================================
   PRESETS MANAGEMENT
   ========================================================================= */

function getDefaultPresets() {
  return {
    brands: [
      "Iveco Bus", "Mercedes-Benz", "Alstom", "Heuliez Bus", "Irisbus",
      "Dietrich", "Setra", "MAN", "Solaris", "Bolloré", "Renault", "Scania", "Van Hool"
    ],
    models: [
      "Urbanway 12 GNV", "Urbanway 18 GNV", "Urbanway 12 Diesel", "Citadis 302", "Citadis 305",
      "Citaro C2", "Citaro C2 Hybrid", "Citaro G C2", "GX 337", "GX 337 GNV", "GX 337 Elec",
      "GX 327", "GX 137", "Citelis 12", "Citelis 18", "Agora S", "Agora L", "City 21",
      "City 23", "Crossway Line GNV", "Crossway LE GNV", "Intouro", "Bluebus 6m", "Bluebus 12", "Lion's City 12 G"
    ],
    operators: [
      "Keolis Caen la mer", "Keolis Pays Normands", "RATP Dev Caen", "TCAR / Métropole Rouen Normandie",
      "Transdev Le Havre", "Keolis Normandie", "Transdev Normandie Interurbain", "Voyages Robert", "Affrété Twisto"
    ],
    standardFeatures: [
      "Climatisation intégrale", "Accès PMR / Rampe UFR motorisée", "Prises de recharge USB passagers",
      "Vidéoprotection embarquée", "Écrans TFT SAEIV dynamiques", "Annonces sonores & visuelles",
      "Plancher bas intégral", "Rétroviseurs Caméras", "Wi-Fi 4G à bord", "Éclairage Full LED", "Girouettes diode couleur"
    ],
    engines: [
      "Cursor 8", "Cursor 9", "Tector 7", "1.5 dCi", "2.0 dCi", "OM 936", "OM 936 LA",
      "OM 470", "OM 906 LA", "MAN D0836", "Scania DC09", "Alstom OptONIX"
    ],
    gearboxes: [
      "ZF EcoLife", "ZF EcoLife 2", "Voith DIWA.6", "Voith DIWA.5", "Voith DIWA NXT",
      "Allison T280R", "Allison T375R", "Mercedes GO 250-8", "Boîte automatique",
      "Transmission directe électrique", "Manuelle 6 rapports"
    ],
    batteries: [
      "LFP 350 kWh", "Lithium-Ion NMC 422 kWh", "Forsee Power ZEN 400 kWh",
      "Bolloré LMP 441 kWh", "Lithium-Ion 385 kWh", "Supercondensateurs",
      "Hybride Mild (48V)", "Captage 750V (Sans batterie)"
    ],
    networks: [
      "Twisto", "Astuce (Rouen)", "LiA (Le Havre)", "Nomad Car (Normandie)",
      "Fil Bleu (Tours)", "Cap Cotentin", "Astro (Lisieux)", "Mantois"
    ],
    energies: [
      "Gaz Naturel (BioGNV)", "Électrique batterie", "Électrique caténaire (750V)",
      "Électrique", "Hydrogène", "Hybride (Diesel-Élec)",
      "Diesel (Euro VI)", "Diesel (Euro V)", "Diesel (Euro IV)", "Diesel (Euro III)", "Diesel"
    ],
    girouettePositions: [
      "Girouette frontale",
      "Girouette latérale",
      "Girouette arrière",
      "Girouette intérieure",
      "Girouette frontale / latérale",
      "Girouette frontale / latérale / arrière",
      "Toutes girouettes (frontale, latérale, arrière)",
      "Indice de ligne arrière"
    ],
    girouettes: [
      "Hanover Displays LED Polychromes Oranges", "Hanover Displays LED Polychromes Blanches",
      "Hanover Displays LED Oranges", "Hanover Displays LED Blanches",
      "Hanover LED Polychromes Oranges", "Hanover LED Polychromes Blanches",
      "Hanover LED Oranges", "Hanover LED Blanches",
      "AESYS LED Blanches", "AESYS LED Oranges", "Duhamel LED Couleur",
      "Girouette à pastilles (Flip-Dot)", "Film / Bandeau"
    ],
    sivs: [
      "Écran LCD", "Écran TFT double", "Écrans TFT SAEIV dynamiques",
      "Bandeau LED", "Annonces sonores & visuelles", "Aucun"
    ],
    vehicleTypes: [
      "Bus Standard (12m)", "Bus Articulé (18m)", "Bus Standard", "Bus Articulé",
      "Midibus", "Minibus", "Minibus / Navette", "Tramway", "Autocar", "Autocar Interurbain"
    ]
  };
}

function getPresets() {
  const defaults = getDefaultPresets();
  const saved = localStorage.getItem(PRESETS_STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      Object.keys(defaults).forEach(k => {
        if (!Array.isArray(parsed[k])) parsed[k] = defaults[k];
      });
      return parsed;
    } catch (e) { console.error(e); }
  }
  cacheAdminJsonSafe(PRESETS_STORAGE_KEY, defaults);
  return defaults;
}

function savePresets(presets) {
  cacheAdminJsonSafe(PRESETS_STORAGE_KEY, presets);
}

function addPresetItem(category, value) {
  const val = value.trim();
  if (!val) return;
  const presets = getPresets();
  if (!presets[category]) presets[category] = [];
  if (!presets[category].includes(val)) {
    presets[category].push(val);
    presets[category].sort();
    savePresets(presets);
    showToast(`"${val}" ajouté aux presets !`);
  }
}

let editingPresetTarget = null; // { category, index }

function renderAdminModalPreservingPresetsScroll(focusEditInput = false) {
  const scrollBox = document.getElementById('presets-scroll-container');
  const prevScroll = scrollBox ? scrollBox.scrollTop : 0;
  renderAdminModalContent();
  const nextBox = document.getElementById('presets-scroll-container');
  if (nextBox) nextBox.scrollTop = prevScroll;
  if (focusEditInput) {
    const inp = document.getElementById('edit-preset-input');
    if (inp) {
      inp.focus();
      inp.select();
    }
  }
}

function deletePresetItem(category, item) {
  const presets = getPresets();
  if (presets[category]) {
    presets[category] = presets[category].filter(i => i !== item);
    savePresets(presets);
    showToast(`"${item}" supprimé.`);
    renderAdminModalPreservingPresetsScroll();
  }
}

function deletePresetByIndex(category, index) {
  const presets = getPresets();
  if (!Array.isArray(presets[category]) || index < 0 || index >= presets[category].length) return;
  const removed = presets[category][index];
  presets[category].splice(index, 1);
  if (editingPresetTarget && editingPresetTarget.category === category) {
    editingPresetTarget = null;
  }
  savePresets(presets);
  showToast(`"${removed}" supprimé.`);
  renderAdminModalPreservingPresetsScroll();
}

function startEditPreset(category, index) {
  editingPresetTarget = { category, index };
  renderAdminModalPreservingPresetsScroll(true);
}

function cancelEditPreset() {
  editingPresetTarget = null;
  renderAdminModalPreservingPresetsScroll();
}

function saveEditPreset(category, index) {
  const inp = document.getElementById('edit-preset-input');
  if (!inp) return;
  const newVal = inp.value.trim();
  if (!newVal) {
    showToast('La valeur ne peut pas être vide.');
    inp.focus();
    return;
  }
  const presets = getPresets();
  if (!Array.isArray(presets[category]) || index < 0 || index >= presets[category].length) return;
  const oldVal = presets[category][index];
  presets[category][index] = newVal;
  presets[category] = Array.from(new Set(presets[category])).sort();
  editingPresetTarget = null;
  savePresets(presets);
  showToast(oldVal === newVal ? 'Aucune modification.' : `"${oldVal}" modifié en "${newVal}" !`);
  renderAdminModalPreservingPresetsScroll();
}

function handleEditPresetKeydown(e, category, index) {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveEditPreset(category, index);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cancelEditPreset();
  }
}

/* =========================================================================
   ADMIN ACCOUNTS & AUTHENTICATION (IDENTIFIANTS & MOTS DE PASSE HACHÉS)
   ========================================================================= */

function getDefaultAdminAccounts() {
  return [
    {
      id: 'usr-nolhanbj',
      loginHash: 'b868ace685b64e6e46b020d51752cd125fb7422d681d9866ffbb2c01513c88f7',
      maskedLogin: '••••',
      displayName: 'Nolhanbj',
      role: 'Super Administrateur (Développeur Web)',
      passHashes: [
        '6aefc8c2f15c52a5b148a4b133bde2adddb896b1537a68c40eb654ffbc601d52',
        'a8d93cb261332a8b17b49248426ca057260dff895d74254c6acc5fdbe983e68a'
      ],
      bio: 'Conception intégrale du portail TC Normandie.',
      createdAt: '2026-08-29',
      isMain: true,
      autonomyLevel: 'gold',
      onboardingCompleted: true,
      onboardingScore: 10,
      onboardingTotal: 10,
      onboardingCompletedAt: '2026-08-29'
    },
    {
      id: 'usr-alexs14',
      loginHash: 'c009069dca8443ca10595dbed314f771bcecdeb971cbce6d1000191e47e37e39',
      maskedLogin: '••••',
      displayName: 'Alexs_14',
      role: 'Gestionnaire Flotte & Infos Réseau',
      passHashes: ['1c87c7e0d7cfe2a7bfa6ba23d1eae8ccfcf317bb0b554fc07d73325424377e8f'],
      bio: 'Relevés de parc et actualités livraisons.',
      createdAt: '2026-08-29',
      isMain: false,
      autonomyLevel: 'silver',
      onboardingCompleted: true,
      onboardingScore: 10,
      onboardingTotal: 10,
      onboardingCompletedAt: '2026-08-29'
    },
    {
      id: 'usr-alexis',
      loginHash: '8c4fd8b2c24ffcc223dbf09088bd79734e8404cd4d9e90fc418ecb490622d1ca',
      maskedLogin: '••••',
      displayName: 'Alexis',
      role: 'Photographe Spotteur & Veille',
      passHashes: ['086cb4a2f9b3988559d3ecf3843fc9d04ba49030118a1f164dbcdd42c2a79cb0'],
      bio: 'Photothèque haute définition Normandie.',
      createdAt: '2026-08-29',
      isMain: false,
      autonomyLevel: 'silver',
      onboardingCompleted: true,
      onboardingScore: 10,
      onboardingTotal: 10,
      onboardingCompletedAt: '2026-08-29'
    }
  ];
}

function normalizeAutonomyLevel(raw, isMainFlag = false) {
  if (isMainFlag) return 'gold';
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'gold' || v === 'or') return 'gold';
  if (v === 'silver' || v === 'argent') return 'silver';
  return 'bronze';
}

function sanitizeStoredAccount(a, defaultsList) {
  if (!a || typeof a !== 'object') return null;
  const def = defaultsList.find(d => d.id === a.id) || null;
  const loginHash = a.loginHash || (a.username ? sha256Hex(String(a.username).trim().toLowerCase()) : (def ? def.loginHash : ''));
  const maskedLogin = '••••';
  let passHashes = Array.isArray(a.passHashes) ? [...a.passHashes] : [];
  if (a.passHash && !passHashes.includes(a.passHash)) passHashes.push(a.passHash);
  if (a.password) {
    const h = sha256Hex(String(a.password));
    if (!passHashes.includes(h)) passHashes.push(h);
  }
  if (passHashes.length === 0 && def && Array.isArray(def.passHashes)) {
    passHashes = [...def.passHashes];
  }
  const isMain = !!(a.isMain || loginHash === MAIN_ADMIN_LOGIN_HASH);
  const autonomyLevel = normalizeAutonomyLevel(a.autonomyLevel || (def ? def.autonomyLevel : 'bronze'), isMain);
  const onboardingCompleted = isMain ? true : (typeof a.onboardingCompleted === 'boolean' ? a.onboardingCompleted : (def ? !!def.onboardingCompleted : false));
  const onboardingScore = typeof a.onboardingScore === 'number' ? a.onboardingScore : (def && typeof def.onboardingScore === 'number' ? def.onboardingScore : null);
  const onboardingTotal = typeof a.onboardingTotal === 'number' ? a.onboardingTotal : 10;
  const onboardingCompletedAt = a.onboardingCompletedAt || (def ? def.onboardingCompletedAt || null : null);
  return {
    id: a.id || `usr-${Date.now()}`,
    loginHash,
    maskedLogin,
    displayName: a.displayName || (def ? def.displayName : 'Membre'),
    role: a.role || (def ? def.role : 'Modérateur / Contributeur'),
    passHashes,
    bio: a.bio || '',
    createdAt: a.createdAt || '2026-08-29',
    isMain,
    autonomyLevel,
    onboardingCompleted,
    onboardingScore,
    onboardingTotal,
    onboardingCompletedAt
  };
}

function getAdminAccountsSync() {
  if (_cachedAdminAccounts) return _cachedAdminAccounts;
  const defaults = getDefaultAdminAccounts();
  const saved = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        let needsResave = false;
        _cachedAdminAccounts = parsed.map(raw => {
          if (raw.username || raw.password) needsResave = true;
          return sanitizeStoredAccount(raw, defaults);
        }).filter(Boolean);
        if (needsResave) {
          cacheAdminJsonSafe(ACCOUNTS_STORAGE_KEY, _cachedAdminAccounts);
        }
        return _cachedAdminAccounts;
      }
    } catch (e) { console.error(e); }
  }
  _cachedAdminAccounts = defaults;
  return _cachedAdminAccounts;
}

async function getPublicTeamMembers() {
  if (typeof fetchAdminConfigFromSupabase === 'function') {
    try {
      const cfg = await fetchAdminConfigFromSupabase();
      if (cfg && Array.isArray(cfg.accounts) && cfg.accounts.length > 0) {
        return cfg.accounts.map(a => ({
          displayName: String(a.displayName || 'Membre Équipe'),
          role: String(a.role || 'Membre Équipe'),
          bio: String(a.bio || '')
        }));
      }
    } catch (e) {}
  }
  return getDefaultAdminAccounts().map(a => ({
    displayName: a.displayName,
    role: a.role,
    bio: a.bio
  }));
}

function getAdminAccounts() {
  return syncAdminConfigFromSupabase().then(() => getAdminAccountsSync());
}

let _adminConfigSyncedFromSupabase = false;
let _adminConfigSyncPromise = null;

async function syncAdminConfigFromSupabase(force = false) {
  if (_adminConfigSyncedFromSupabase && !force) return true;
  if (_adminConfigSyncPromise && !force) return _adminConfigSyncPromise;
  _adminConfigSyncPromise = (async () => {
    if (typeof fetchAdminConfigFromSupabase !== 'function') return false;
    try {
      const cfg = await fetchAdminConfigFromSupabase();
      if (cfg && Array.isArray(cfg.accounts) && cfg.accounts.length > 0) {
        const defaults = getDefaultAdminAccounts();
        const clean = cfg.accounts.map(a => sanitizeStoredAccount(a, defaults)).filter(Boolean);
        // Garantir que le compte principal Nolhanbj existe toujours
        const mainDef = defaults.find(d => d.isMain || d.loginHash === MAIN_ADMIN_LOGIN_HASH);
        if (mainDef && !clean.some(a => a.isMain || a.loginHash === MAIN_ADMIN_LOGIN_HASH)) {
          clean.unshift(mainDef);
        }
        if (clean.length > 0) {
          _cachedAdminAccounts = clean;
          cacheAdminJsonSafe(ACCOUNTS_STORAGE_KEY, clean);
          if (typeof renderTeam === 'function') {
            teamData = clean;
            renderTeam();
          }
        }
      }
      if (cfg && cfg.roles && typeof cfg.roles === 'object') {
        const merged = { ...cfg.roles };
        Object.keys(DEFAULT_ROLES_PERMISSIONS).forEach(r => {
          if (!Array.isArray(merged[r])) merged[r] = [...DEFAULT_ROLES_PERMISSIONS[r]];
        });
        setAdminStorageItemSafe('histo14_roles_perm_chat_seeded_v1', '1');
        cacheAdminJsonSafe(ROLES_PERMISSIONS_STORAGE_KEY, merged);
      }
      _adminConfigSyncedFromSupabase = true;
      return true;
    } catch (e) {
      console.warn('[Admin] Erreur sync config Supabase:', e);
      return false;
    } finally {
      _adminConfigSyncPromise = null;
    }
  })();
  return _adminConfigSyncPromise;
}

function saveAdminAccounts(accounts) {
  const defaults = getDefaultAdminAccounts();
  const clean = (accounts || []).map(a => sanitizeStoredAccount(a, defaults)).filter(Boolean);
  _cachedAdminAccounts = clean;
  cacheAdminJsonSafe(ACCOUNTS_STORAGE_KEY, clean);
  if (typeof renderTeam === 'function') {
    teamData = clean;
    renderTeam();
  }
  if (typeof saveAdminAccountsToSupabase === 'function') {
    saveAdminAccountsToSupabase(clean).then(ok => {
      if (!ok && typeof showToast === 'function') {
        showToast('⚠️ Sauvegarde locale OK, mais erreur de synchronisation cloud (comptes).');
      }
    });
  }
}

function findAccountByLogin(usernameInput) {
  const clean = String(usernameInput || '').trim().toLowerCase();
  if (!clean) return null;
  const h = sha256Hex(clean);
  const accounts = getAdminAccountsSync();
  return accounts.find(a => a.loginHash === h || (a.username && a.username.toLowerCase() === clean)) || null;
}

async function verifyUserPassword(user, password) {
  if (!user || !password) return { ok: false, needsUpgrade: false };
  const hashes = [];
  if (Array.isArray(user.passHashes)) hashes.push(...user.passHashes);
  if (user.passHash && !hashes.includes(user.passHash)) hashes.push(user.passHash);
  for (const h of hashes) {
    if (await verifyPasswordAgainstHash(String(password), h)) {
      const hasStrong = hashes.some(x => !isLegacyPasswordHash(x));
      return { ok: true, needsUpgrade: !hasStrong };
    }
  }
  if (user.password && timingSafeEqualHex(sha256Hex(user.password), sha256Hex(String(password)))) {
    return { ok: true, needsUpgrade: true };
  }
  return { ok: false, needsUpgrade: false };
}

const ROLES_PERMISSIONS_STORAGE_KEY = 'histo14_roles_permissions_v1';
const ADMIN_PERMISSIONS_CATALOG = [
  { key: 'vehicle', label: 'Info Bus & Véhicules', icon: 'bus' },
  { key: 'line', label: 'Lignes & Infos Réseau', icon: 'route' },
  { key: 'plan_editor', label: 'Plans de Ligne', icon: 'pen-tool' },
  { key: 'photo', label: 'Galerie Photos', icon: 'camera' },
  { key: 'news', label: 'Le MAG & Mouvements', icon: 'newspaper' },
  { key: 'chat', label: 'Chat & Archives', icon: 'message-square' },
  { key: 'presets', label: 'Marques & Presets', icon: 'tag' },
  { key: 'backup', label: 'Sauvegardes / JSON', icon: 'database' },
  { key: 'site', label: 'Site & Navigation', icon: 'settings' },
  { key: 'appearance', label: 'Apparence', icon: 'palette' }
];

const DEFAULT_ROLES_PERMISSIONS = {
  'Super Administrateur (Développeur Web)': ['vehicle', 'line', 'plan_editor', 'photo', 'news', 'chat', 'presets', 'backup', 'site', 'appearance', 'users'],
  'Gestionnaire Flotte & Infos Réseau': ['vehicle', 'line', 'plan_editor', 'news', 'chat', 'presets'],
  'Photographe Spotteur & Veille': ['photo', 'vehicle', 'chat'],
  'Rédacteur Le MAG & Actualités': ['news', 'photo', 'chat'],
  'Modérateur / Contributeur': ['vehicle', 'photo', 'chat']
};

let _pendingAdminContext = null;

function getRolesPermissionsMap() {
  try {
    const saved = localStorage.getItem(ROLES_PERMISSIONS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        let changed = false;
        Object.keys(DEFAULT_ROLES_PERMISSIONS).forEach(r => {
          if (!Array.isArray(parsed[r])) {
            parsed[r] = [...DEFAULT_ROLES_PERMISSIONS[r]];
            changed = true;
          }
        });
        if (!localStorage.getItem('histo14_roles_perm_chat_seeded_v1')) {
          Object.keys(parsed).forEach(r => {
            if (Array.isArray(parsed[r]) && !parsed[r].includes('chat')) {
              parsed[r].push('chat');
              changed = true;
            }
          });
          setAdminStorageItemSafe('histo14_roles_perm_chat_seeded_v1', '1');
        }
        if (changed) cacheAdminJsonSafe(ROLES_PERMISSIONS_STORAGE_KEY, parsed);
        return parsed;
      }
    }
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_ROLES_PERMISSIONS));
}

function saveRolesPermissionsMap(map) {
  setAdminStorageItemSafe('histo14_roles_perm_chat_seeded_v1', '1');
  cacheAdminJsonSafe(ROLES_PERMISSIONS_STORAGE_KEY, map);
  if (typeof saveRolesPermissionsToSupabase === 'function') {
    saveRolesPermissionsToSupabase(map).then(ok => {
      if (!ok && typeof showToast === 'function') {
        showToast('⚠️ Sauvegarde locale OK, mais erreur de synchronisation cloud (droits).');
      }
    });
  }
}

function getCurrentAdminAccount() {
  if (!isAdminAuthenticated()) return null;
  const uid = sessionStorage.getItem('histo14_admin_uid') || '';
  const loginHash = sessionStorage.getItem('histo14_admin_login_hash') || '';
  const rawDisplay = sessionStorage.getItem('histo14_admin_user') || '';
  const accounts = getAdminAccountsSync();
  return accounts.find(a =>
    (uid && a.id === uid) ||
    (loginHash && a.loginHash === loginHash) ||
    (a.displayName && a.displayName.toLowerCase() === rawDisplay.toLowerCase())
  ) || null;
}

function isMainAdminNolhanbj() {
  if (!isAdminAuthenticated()) return false;
  const acct = getCurrentAdminAccount();
  if (acct) return !!(acct.isMain || acct.loginHash === MAIN_ADMIN_LOGIN_HASH);
  return sessionStorage.getItem('histo14_admin_login_hash') === MAIN_ADMIN_LOGIN_HASH;
}

function getPermissionsForRole(roleName) {
  const map = getRolesPermissionsMap();
  if (Array.isArray(map[roleName])) return map[roleName];
  if (roleName && /super\s*administrateur/i.test(roleName)) {
    return ADMIN_PERMISSIONS_CATALOG.map(p => p.key).concat(['users']);
  }
  return ['vehicle'];
}

function getCurrentAutonomyLevel() {
  if (!isAdminAuthenticated()) return 'bronze';
  if (isMainAdminNolhanbj()) return 'gold';
  const acct = getCurrentAdminAccount();
  return normalizeAutonomyLevel(acct ? acct.autonomyLevel : 'bronze', false);
}

function isGoldOrMainAdmin() {
  if (!isAdminAuthenticated()) return false;
  return isMainAdminNolhanbj() || getCurrentAutonomyLevel() === 'gold';
}

function isOnboardingRequiredForCurrentUser() { return false; }

function hasAdminPermission(permKey) {
  if (!isAdminAuthenticated()) return false;
  if (permKey === 'guide') return true; // Accessible à tout le personnel connecté
  if (permKey === 'validations') return isGoldOrMainAdmin(); // File de validation Bronze + contrôles 20 % Argent
  if (isMainAdminNolhanbj()) return true;
  if (permKey === 'users' || permKey === 'audit' || permKey === 'instagram') return false; // Seul Nolhanbj peut modifier les rôles/droits, consulter l'historique global ou utiliser le Studio Instagram
  const acct = getCurrentAdminAccount();
  const role = acct ? acct.role : getAdminRole();
  const perms = getPermissionsForRole(role);
  return perms.includes(permKey);
}

function requireAdminPermission(permKey) {
  if (!hasAdminPermission(permKey)) {
    if (typeof showToast === 'function') {
      showToast('Action refusée : votre rôle ne dispose pas des droits requis.');
    }
    return false;
  }
  return true;
}

function isAdminAuthenticated() {
  if (sessionStorage.getItem('histo14_admin_auth') !== 'true') return false;
  const uid = sessionStorage.getItem('histo14_admin_uid') || '';
  const loginHash = sessionStorage.getItem('histo14_admin_login_hash') || '';
  const role = sessionStorage.getItem('histo14_admin_role') || '';
  const exp = Number(sessionStorage.getItem('histo14_admin_exp') || '0');
  const lastActive = Number(sessionStorage.getItem('histo14_admin_last_active') || '0');
  const nonce = sessionStorage.getItem('histo14_admin_nonce') || '';
  const proof = sessionStorage.getItem('histo14_admin_proof') || '';
  const now = Date.now();
  if (!uid || !loginHash || !exp || !nonce || !proof || now > exp || (lastActive && (now - lastActive) > SESSION_INACTIVITY_MS)) {
    clearAdminSessionKeys();
    return false;
  }
  const accounts = getAdminAccountsSync();
  const acct = accounts.find(a => a.id === uid && a.loginHash === loginHash);
  if (!acct) {
    clearAdminSessionKeys();
    return false;
  }
  const expectedProof = computeSessionProof(acct, exp, nonce);
  if (!timingSafeEqualHex(proof, expectedProof)) {
    clearAdminSessionKeys();
    return false;
  }
  try { sessionStorage.setItem('histo14_admin_last_active', String(now)); } catch (e) {}
  return true;
}

function clearAdminSessionKeys() {
  sessionStorage.removeItem('histo14_admin_auth');
  sessionStorage.removeItem('histo14_admin_uid');
  sessionStorage.removeItem('histo14_admin_login_hash');
  sessionStorage.removeItem('histo14_admin_user');
  sessionStorage.removeItem('histo14_admin_role');
  sessionStorage.removeItem('histo14_admin_exp');
  sessionStorage.removeItem('histo14_admin_last_active');
  sessionStorage.removeItem('histo14_admin_nonce');
  sessionStorage.removeItem('histo14_admin_proof');
}

function getAdminUsername() {
  return sessionStorage.getItem('histo14_admin_user') || 'Administrateur';
}

function getAdminRole() {
  const acct = getCurrentAdminAccount();
  if (acct && acct.role) return acct.role;
  return sessionStorage.getItem('histo14_admin_role') || 'Super Administrateur';
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const usernameInput = document.getElementById('login-username')?.value.trim() || '';
  const passwordInput = document.getElementById('login-password')?.value || '';
  const errorMsg = document.getElementById('login-error-msg');

  if (!usernameInput || !passwordInput) return;

  const guard = getLoginGuardState();
  if (guard.lockedUntil && Date.now() < guard.lockedUntil) {
    const secs = Math.max(1, Math.ceil((guard.lockedUntil - Date.now()) / 1000));
    if (errorMsg) {
      errorMsg.textContent = `Trop de tentatives échouées. Réessayez dans ${secs} seconde(s).`;
      errorMsg.classList.remove('hidden');
    }
    return;
  }

  await syncAdminConfigFromSupabase(true);

  const user = findAccountByLogin(usernameInput);
  const verifyRes = user ? await verifyUserPassword(user, passwordInput) : { ok: false, needsUpgrade: false };

  if (user && verifyRes.ok) {
    resetLoginGuardState();
    if (verifyRes.needsUpgrade) {
      try {
        const strongHash = await hashPasswordSecure(passwordInput);
        const accounts = getAdminAccountsSync();
        const target = accounts.find(a => a.id === user.id);
        if (target) {
          target.passHashes = [strongHash];
          user.passHashes = [strongHash];
          saveAdminAccounts(accounts);
        }
      } catch (upErr) {}
    }

    const now = Date.now();
    const exp = now + SESSION_MAX_AGE_MS;
    const nonce = randomHex(16);
    const proof = computeSessionProof(user, exp, nonce);

    sessionStorage.setItem('histo14_admin_auth', 'true');
    sessionStorage.setItem('histo14_admin_uid', user.id);
    sessionStorage.setItem('histo14_admin_login_hash', user.loginHash || sha256Hex(usernameInput.toLowerCase()));
    sessionStorage.setItem('histo14_admin_user', user.displayName || 'Administrateur');
    sessionStorage.setItem('histo14_admin_role', user.role);
    sessionStorage.setItem('histo14_admin_exp', String(exp));
    sessionStorage.setItem('histo14_admin_last_active', String(now));
    sessionStorage.setItem('histo14_admin_nonce', nonce);
    sessionStorage.setItem('histo14_admin_proof', proof);

    if (_pendingAdminContext) {
      const ctx = _pendingAdminContext;
      _pendingAdminContext = null;
      if (hasAdminPermission(ctx.tab)) {
        activeAdminTab = ctx.tab;
        if (ctx.tab === 'vehicle' && ctx.vehicleId) {
          vehicleAdminSubView = 'form';
          editingVehicleId = ctx.vehicleId;
          loadVehicleForEdit(ctx.vehicleId);
        } else if (ctx.tab === 'line' && ctx.lineId) {
          lineAdminSubView = 'form';
          editingLineId = ctx.lineId;
          loadLineForEdit(ctx.lineId);
        } else if (ctx.tab === 'plan_editor' && ctx.planLineId) {
          selectedPlanLineId = ctx.planLineId;
          _planEditorLoadedLineId = null;
        }
      } else if (typeof showToast === 'function') {
        showToast('Connecté, mais votre rôle ne permet pas d\'accéder à cette section.');
      }
    }

    updateAdminUI();
    renderAdminModalContent();
    if (typeof showToast === 'function') showToast(`Connexion réussie ! Bienvenue ${user.displayName || 'Administrateur'}.`);
  } else {
    const nextGuard = recordFailedLoginAttempt();
    if (errorMsg) {
      if (nextGuard.lockedUntil && Date.now() < nextGuard.lockedUntil) {
        const secs = Math.max(1, Math.ceil((nextGuard.lockedUntil - Date.now()) / 1000));
        errorMsg.textContent = `Identifiant ou mot de passe incorrect. Accès temporairement bloqué (${secs} s).`;
      } else {
        errorMsg.textContent = 'Identifiant ou mot de passe incorrect.';
      }
      errorMsg.classList.remove('hidden');
    }
  }
}

function handleAdminLogout() {
  clearAdminSessionKeys();
  _pendingAdminContext = null;
  updateAdminUI();
  renderAdminModalContent();
  if (typeof showToast === 'function') showToast('Vous êtes maintenant déconnecté.');
}

/* =========================================================================
   MODAL CONTROLLER & OPENING
   ========================================================================= */

function openAdminModal(vehicleIdToEdit = null) {
  const modal = document.getElementById('admin-modal');
  if (!modal) return;

  if (vehicleIdToEdit) {
    if (!isAdminAuthenticated()) {
      _pendingAdminContext = { tab: 'vehicle', vehicleId: vehicleIdToEdit };
    } else if (hasAdminPermission('vehicle')) {
      activeAdminTab = 'vehicle';
      vehicleAdminSubView = 'form';
      editingVehicleId = vehicleIdToEdit;
      loadVehicleForEdit(editingVehicleId);
    } else {
      if (typeof showToast === 'function') showToast('Accès refusé : votre rôle ne permet pas de modifier les véhicules.');
      return;
    }
  }

  renderAdminModalContent();
  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  lucide.createIcons();

  if (activeAdminTab === 'audit' && typeof loadAdminAuditLog === 'function') {
    loadAdminAuditLog(true);
  }
  if (!_adminConfigSyncedFromSupabase && typeof syncAdminConfigFromSupabase === 'function') {
    syncAdminConfigFromSupabase().then(updated => {
      if (updated && !modal.classList.contains('hidden')) {
        updateAdminUI();
        if (activeAdminTab === 'users' && !document.getElementById('adm-usr-username')?.value) {
          renderAdminModalContent();
        }
      }
    });
  }
}

function closeAdminModal() {
  const modal = document.getElementById('admin-modal');
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('overflow-hidden');
  editingVehicleId = null;
  editingLineId = null;
  editingPhotoId = null;
  editingNewsId = null;
  editingMovementId = null;
  editingUserId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession();
}

function switchAdminTab(tab) {
  if (isAdminAuthenticated() && !hasAdminPermission(tab)) {
    if (typeof showToast === 'function') showToast('Accès refusé pour votre rôle.');
    return;
  }
  activeAdminTab = tab;
  if (tab === 'vehicle') vehicleAdminSubView = 'list';
  if (tab === 'line') lineAdminSubView = 'list';
  editingVehicleId = null;
  editingLineId = null;
  editingPhotoId = null;
  editingNewsId = null;
  editingMovementId = null;
  editingUserId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession();
  if (tab === 'audit' && typeof loadAdminAuditLog === 'function') {
    loadAdminAuditLog(true);
  }
  renderAdminModalContent();
}

function openEditVehicleModal(id) {
  if (!isAdminAuthenticated()) {
    _pendingAdminContext = { tab: 'vehicle', vehicleId: id };
    openAdminModal();
    return;
  }
  if (!hasAdminPermission('vehicle')) {
    if (typeof showToast === 'function') showToast('Accès refusé : votre rôle ne permet pas de modifier les véhicules (Info Bus).');
    return;
  }
  openAdminModal(id);
}

function openEditLineModal(id) {
  if (!isAdminAuthenticated()) {
    if (typeof closeLineModal === 'function') closeLineModal();
    _pendingAdminContext = { tab: 'line', lineId: id };
    openAdminModal();
    return;
  }
  if (!hasAdminPermission('line')) {
    if (typeof showToast === 'function') showToast('Accès refusé : votre rôle ne permet pas de modifier les lignes.');
    return;
  }
  if (typeof closeLineModal === 'function') closeLineModal();
  activeAdminTab = 'line';
  lineAdminSubView = 'form';
  editingLineId = id;
  loadLineForEdit(id);
  openAdminModal();
}

let _seenPendingProposalIds = null;

function getPendingPhotoProposals() {
  if (typeof galleryData === 'undefined' || !Array.isArray(galleryData)) return [];
  return galleryData
    .map(raw => typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw)
    .filter(p => p && p.status === 'pending');
}

function getPendingPhotoProposalsCount() {
  return getPendingPhotoProposals().length;
}

function requestPhotoProposalDesktopNotif() {
  if (typeof Notification === 'undefined') {
    if (typeof showToast === 'function') showToast('Votre navigateur ne supporte pas les notifications bureau.', 'alert-triangle');
    return;
  }
  if (Notification.permission === 'granted') {
    if (typeof showToast === 'function') showToast('Notifications bureau déjà activées !', 'check-circle-2');
    return;
  }
  Notification.requestPermission().then(perm => {
    if (perm === 'granted') {
      if (typeof showToast === 'function') showToast('Notifications bureau activées pour les nouvelles photos !', 'check-circle-2');
      try {
        new Notification('TC Normandie — Notifications activées', {
          body: 'Vous serez averti dès qu\'une nouvelle photo est proposée.'
        });
      } catch (e) {}
    } else if (perm === 'denied') {
      if (typeof showToast === 'function') showToast('Notifications bloquées dans les réglages du navigateur.', 'alert-triangle');
    }
    if (typeof renderAdminModalContent === 'function') renderAdminModalContent();
  });
}

function checkPendingPhotoProposalsNotification() {
  if (!isAdminAuthenticated() || !hasAdminPermission('photo')) return;
  const pending = getPendingPhotoProposals();
  const currentIds = new Set(pending.map(p => p.id).filter(Boolean));

  if (_seenPendingProposalIds === null) {
    _seenPendingProposalIds = currentIds;
    if (pending.length > 0 && typeof showToast === 'function') {
      const s = pending.length > 1 ? 's' : '';
      showToast(`${pending.length} proposition${s} de photo en attente de validation`, 'camera');
    }
    return;
  }

  const newlyArrived = pending.filter(p => p.id && !_seenPendingProposalIds.has(p.id));
  _seenPendingProposalIds = currentIds;
  if (newlyArrived.length === 0) return;

  const first = newlyArrived[0];
  const label = newlyArrived.length === 1
    ? `Nouvelle photo proposée (${first.vehicleNumber ? 'N°' + first.vehicleNumber : first.title || 'véhicule'}${first.author ? ' par ' + first.author : ''})`
    : `${newlyArrived.length} nouvelles photos proposées en attente !`;

  if (typeof showToast === 'function') {
    showToast(label, 'camera');
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification('TC Normandie — Nouvelle proposition de photo', {
        body: label
      });
      n.onclick = () => {
        window.focus();
        openAdminModal();
        switchAdminTab('photo');
      };
    } catch (e) {}
  }
}

function updateAdminUI() {
  const isAuth = isAdminAuthenticated();
  const authBtn = document.getElementById('admin-auth-btn');

  if (authBtn) {
    if (isAuth) {
      const user = escapeMagAttr(getAdminUsername());
      const pendingCount = hasAdminPermission('photo') ? getPendingPhotoProposalsCount() : 0;
      const badgeHtml = pendingCount > 0
        ? `<span class="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center shadow ring-2 ring-white dark:ring-slate-900 animate-pulse" title="${pendingCount} proposition${pendingCount > 1 ? 's' : ''} de photo en attente">${pendingCount}</span>`
        : '';
      authBtn.className = "relative px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-emerald-600/20 whitespace-nowrap flex-shrink-0";
      authBtn.title = pendingCount > 0
        ? `Espace Admin — ${pendingCount} proposition${pendingCount > 1 ? 's' : ''} de photo en attente`
        : "Espace Admin";
      authBtn.innerHTML = `
        <i data-lucide="shield-check" class="w-4 h-4 flex-shrink-0"></i>
        <span class="hidden sm:inline max-w-[140px] truncate">Admin (${user})</span>
        ${badgeHtml}
      `;
    } else {
      authBtn.className = "px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 shadow-sm whitespace-nowrap flex-shrink-0";
      authBtn.title = "Espace réservé aux administrateurs";
      authBtn.innerHTML = `
        <i data-lucide="lock" class="w-4 h-4 text-emerald-600 flex-shrink-0"></i>
        <span class="hidden sm:inline">Espace Admin</span>
      `;
    }
  }

  if (typeof applyLinesDisplayConfig === 'function') {
    applyLinesDisplayConfig();
  }
  lucide.createIcons();
}

/* =========================================================================
   MAIN ADMIN MODAL RENDERER
   ========================================================================= */

let _lastRenderedAdminViewKey = '';

function renderAdminModalPreservingScroll() {
  const container = document.getElementById('admin-form-container');
  const savedTop = container ? container.scrollTop : 0;
  renderAdminModalContent();
  if (container) container.scrollTop = savedTop;
}

function renderAdminModalContent() {
  const container = document.getElementById('admin-form-container');
  const modalTitle = document.getElementById('admin-modal-title');
  if (!container) return;

  const accounts = getAdminAccountsSync();
  const presets = getPresets();

  // LOGIN SCREEN IF NOT AUTHENTICATED
  if (!isAdminAuthenticated()) {
    if (modalTitle) modalTitle.textContent = "Connexion Espace Administrateur";
    container.innerHTML = `
      <form onsubmit="handleAdminLogin(event)" class="space-y-4 max-w-md mx-auto py-6">
        <div class="text-center mb-6">
          <div class="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center mx-auto mb-3 shadow-sm">
            <i data-lucide="shield-check" class="w-7 h-7"></i>
          </div>
          <h4 class="font-black text-xl text-slate-900 dark:text-white">Authentification Administrateur</h4>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            Connectez-vous pour modifier l'intégralité du site : véhicules, lignes, plans, photos, actualités et gestion des accès.
          </p>
        </div>

        <div id="login-error-msg" class="hidden p-3 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-bold border border-red-300 dark:border-red-800 text-center"></div>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Identifiant administrateur *</label>
          <input type="text" id="login-username" autocomplete="off" required placeholder="Votre identifiant" class="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Mot de passe *</label>
          <input type="password" id="login-password" autocomplete="current-password" required placeholder="••••••••" class="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-mono" />
        </div>

        <div class="pt-3">
          <button type="submit" class="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl transition shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2">
            <i data-lucide="log-in" class="w-4 h-4"></i> Se Connecter
          </button>
        </div>
      </form>
    `;
    lucide.createIcons();
    return;
  }

  if (modalTitle) modalTitle.textContent = "Espace Administrateur Global TC Normandie";

  const adminTabsConfig = [
    { id: 'vehicle', label: 'Véhicules &amp; Flotte', icon: 'bus' },
    { id: 'line', label: 'Lignes &amp; Plans', icon: 'route' },
    { id: 'plan_editor', label: 'Éditeur de Plans', icon: 'pen-tool', accent: 'emerald' },
    { id: 'photo', label: 'Photos Galerie', icon: 'camera' },
    { id: 'news', label: 'Le MAG &amp; Mouvements', icon: 'newspaper' },
    { id: 'validations', label: 'Validations &amp; QC', icon: 'shield-check', accent: 'amber' },
    { id: 'chat', label: 'Chat &amp; Archives', icon: 'message-square' },
    { id: 'audit', label: 'Historique', icon: 'history' },
    { id: 'users', label: 'Personnes &amp; Accès', icon: 'users' },
    { id: 'presets', label: 'Marques &amp; Presets', icon: 'tag' },
    { id: 'backup', label: 'Sauvegardes / JSON', icon: 'database' },
    { id: 'site', label: 'Site &amp; Navigation', icon: 'settings' },
    { id: 'appearance', label: 'Apparence', icon: 'palette', accent: 'violet' },
    { id: 'instagram', label: 'Studio Insta', icon: 'instagram', accent: 'pink' },
    { id: 'guide', label: 'Guide Équipe', icon: 'book-open', accent: 'sky' }
  ];

  const allowedTabs = adminTabsConfig.filter(t => hasAdminPermission(t.id));
  if (allowedTabs.length > 0 && !allowedTabs.some(t => t.id === activeAdminTab)) {
    activeAdminTab = allowedTabs[0].id;
  }

  const currentViewKey = `${activeAdminTab}|${vehicleAdminSubView}|${lineAdminSubView}|${newsAdminSubView}`;
  const isSameView = currentViewKey === _lastRenderedAdminViewKey;
  const savedContainerScrollTop = (container && isSameView) ? container.scrollTop : 0;
  _lastRenderedAdminViewKey = currentViewKey;

  // LOGGED IN DASHBOARD
  container.innerHTML = `
    <!-- Top Admin Tabs Bar -->
    <div class="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-200 dark:border-slate-800 text-xs">
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
        ${allowedTabs.map(t => {
          const isActive = activeAdminTab === t.id;
          let cls = isActive
            ? 'bg-emerald-600 text-white shadow-md'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200';
          if (t.accent === 'emerald' && !isActive) {
            cls = 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 border border-emerald-300/40';
          } else if (t.accent === 'violet') {
            cls = isActive
              ? 'bg-violet-600 text-white shadow-md'
              : 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 hover:bg-violet-100 border border-violet-300/40';
          } else if (t.accent === 'pink') {
            cls = isActive
              ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
              : 'bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 hover:bg-pink-100 border border-pink-300/40';
          } else if (t.accent === 'sky') {
            cls = isActive
              ? 'bg-sky-600 text-white shadow-md'
              : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 border border-sky-300/40';
          } else if (t.accent === 'amber') {
            cls = isActive
              ? 'bg-amber-600 text-white shadow-md'
              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 border border-amber-300/40';
          }
          const tabPendingCount = t.id === 'photo'
            ? getPendingPhotoProposalsCount()
            : (t.id === 'validations' ? getPendingValidationsCount() : 0);
          const tabBadgeHtml = tabPendingCount > 0
            ? `<span class="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black inline-flex items-center justify-center">${tabPendingCount}</span>`
            : '';
          return `
            <button type="button" onclick="switchAdminTab('${t.id}')" class="px-3 py-2 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap ${cls}">
              <i data-lucide="${t.icon}" class="w-4 h-4"></i> ${t.label}${tabBadgeHtml}
            </button>
          `;
        }).join('')}
      </div>

      <!-- Logged User, Live Sync & Logout -->
      <div class="flex items-center gap-2 flex-wrap">
        <span id="adm-realtime-status-pill" class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300" title="Synchronisation multi-utilisateurs active">
          ${typeof getCollabSyncStatus === 'function' && getCollabSyncStatus().connected
            ? '<span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span><span>Temps réel actif</span>'
            : '<span class="w-2 h-2 rounded-full bg-amber-400"></span><span>Synchro auto</span>'}
        </span>
        <button type="button" onclick="if(typeof refreshAllFromSupabase==='function') refreshAllFromSupabase();" class="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 transition flex items-center gap-1" title="Récupérer immédiatement les modifications des collègues depuis Supabase">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-emerald-600"></i> <span class="hidden sm:inline">Actualiser</span>
        </button>
        <span class="text-slate-500 font-semibold hidden md:inline text-xs">
          Connecté : <strong class="text-emerald-600 dark:text-emerald-400">${escapeMagAttr(getAdminUsername())}</strong>
          <span class="text-[10px] text-slate-400 ml-1">(${escapeMagAttr(getAdminRole())})</span>
        </span>
        <button type="button" onclick="handleAdminLogout()" class="px-2.5 py-1.5 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-600 dark:text-red-400 rounded-lg text-xs font-bold transition flex items-center gap-1" title="Se déconnecter">
          <i data-lucide="log-out" class="w-3.5 h-3.5"></i> <span class="hidden sm:inline">Déconnexion</span>
        </button>
      </div>
    </div>

    <!-- Autonomy Grade Banner -->
    ${getAutonomyBannerHtml()}

    <!-- Active Tab Content Area -->
    <div id="admin-active-tab-content">
      ${allowedTabs.length > 0
        ? getAdminTabContentHtml(presets, accounts)
        : `<div class="p-8 text-center rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm font-bold">Aucun droit d'accès n'est attribué à votre rôle (${getAdminRole()}). Contactez Nolhanbj.</div>`}
    </div>
  `;

  lucide.createIcons();
  if (activeAdminTab === 'instagram' && typeof renderInstagramStudioPreview === 'function') {
    setTimeout(() => renderInstagramStudioPreview(), 30);
  }
  // Conserver la position de scroll si on reste sur la même vue (ex : "Importer d'un bus" en modif de masse)
  if (container) container.scrollTop = isSameView ? savedContainerScrollTop : 0;
}

function getAdminTabContentHtml(presets, accounts) {
  if (activeAdminTab === 'vehicle') return getVehicleTabContentHtml(presets);
  if (activeAdminTab === 'line') return getLineTabContentHtml();
  if (activeAdminTab === 'plan_editor') return getPlanEditorTabContentHtml();
  if (activeAdminTab === 'photo') return getPhotoTabContentHtml();
  if (activeAdminTab === 'news') return getNewsTabContentHtml();
  if (activeAdminTab === 'chat') return getChatAdminTabContentHtml();
  if (activeAdminTab === 'audit') return getAuditTabContentHtml();
  if (activeAdminTab === 'users') return getUsersTabContentHtml(accounts);
  if (activeAdminTab === 'presets') return getPresetsTabContentHtml(presets);
  if (activeAdminTab === 'backup') return getBackupTabContentHtml();
  if (activeAdminTab === 'site') return getSiteTabContentHtml();
  if (activeAdminTab === 'appearance') return getAppearanceTabContentHtml();
  if (activeAdminTab === 'instagram') return getInstagramStudioTabContentHtml();
  if (activeAdminTab === 'validations') return getValidationsTabContentHtml();
  if (activeAdminTab === 'guide') return getTeamGuideTabContentHtml();
  return '';
}

/* =========================================================================
   TAB 1: VEHICLES & FLEET MANAGEMENT (LISTE & FORMULAIRE COMPLET A à Z)
   ========================================================================= */

function parseLineAssignmentToObj(entry, metaItem = null) {
  if (!entry) {
    return { lines: '', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false };
  }
  if (typeof entry === 'object') {
    return {
      lines: entry.lines || '',
      period: entry.period || '',
      status: entry.status === 'past' ? 'past' : 'current',
      network: entry.network || (metaItem && metaItem.network) || '',
      customBg: entry.customBg || (metaItem && metaItem.customBg) || '',
      customText: entry.customText || (metaItem && metaItem.customText) || '#FFFFFF',
      shape: entry.shape || (metaItem && metaItem.shape) || 'square',
      logoUrl: entry.logoUrl || (metaItem && metaItem.logoUrl) || '',
      showCustomizer: !!(entry.customBg || entry.network || entry.logoUrl || (metaItem && (metaItem.customBg || metaItem.network || metaItem.logoUrl)))
    };
  }
  const str = String(entry).trim();
  const isPast = typeof isPastLineAssignment === 'function' ? isPastLineAssignment(str) : false;
  const parenMatch = str.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const base = parenMatch
    ? { lines: parenMatch[1].trim(), period: parenMatch[2].trim(), status: isPast ? 'past' : 'current' }
    : { lines: str, period: '', status: isPast ? 'past' : 'current' };
  const m = metaItem || {};
  return {
    ...base,
    network: m.network || '',
    customBg: m.customBg || '',
    customText: m.customText || '#FFFFFF',
    shape: m.shape || 'square',
    logoUrl: m.logoUrl || '',
    showCustomizer: !!(m.customBg || m.network || m.logoUrl)
  };
}

function loadVehicleForEdit(id) {
  const target = fleetData.find(v => v.id === id || v.number === id);
  showLineAssignmentsCopyPanel = false;
  showLineAssignmentsImportPanel = false;
  lineAssignmentsImportSearch = '';
  lineAssignmentsCopySearch = '';
  selectedCopyTargetVehicleIds = new Set();
  showOperatorsCopyPanel = false;
  showOperatorsImportPanel = false;
  operatorsImportSearch = '';
  operatorsCopySearch = '';
  selectedOpCopyTargetVehicleIds = new Set();
  if (target) {
    if (typeof setCollabEditingSession === 'function') {
      setCollabEditingSession('vehicles', target.id, target.updated_at || target.updatedAt);
    }
    tempVehicleFeatures = target.features || target.equipments ? [...(target.features || target.equipments)] : [];
    const rawHistory = target.history ? JSON.parse(JSON.stringify(target.history)) : [];
    const opCurrentMeta = rawHistory.find(h => h.type === 'operator_current');
    tempVehicleCurrentOpPeriod = opCurrentMeta ? (opCurrentMeta.period || '') : '';
    tempVehiclePastOperators = rawHistory
      .filter(h => h.type === 'operator_past')
      .map(h => ({ operator: h.operator || '', depot: h.depot || '', period: h.period || '' }));
    const mainMeta = rawHistory.find(h => h.type === 'photo_main_meta');
    tempMainPhotoMeta = {
      line: mainMeta ? (mainMeta.line || '') : '',
      date: mainMeta ? (mainMeta.date || '') : '',
      network: mainMeta ? (mainMeta.network || '') : '',
      info: mainMeta ? (mainMeta.info || '') : '',
      author: mainMeta ? (mainMeta.author || '') : ''
    };
    const engineMeta = rawHistory.find(h => h.type === 'engine_spec');
    tempVehicleEngine = target.engine || target.motorType || (engineMeta ? engineMeta.engine || '' : '');
    const gearboxMeta = rawHistory.find(h => h.type === 'gearbox_spec');
    tempVehicleGearbox = target.gearbox || target.transmission || (gearboxMeta ? gearboxMeta.gearbox || '' : '');
    const batteryMeta = rawHistory.find(h => h.type === 'battery_spec');
    tempVehicleBattery = target.battery || target.batteryType || target.batteryCapacity || (batteryMeta ? batteryMeta.battery || '' : '');
    const vinMeta = rawHistory.find(h => h.type === 'vin_spec');
    tempVehicleVin = target.chassis || target.vin || (vinMeta ? vinMeta.vin || '' : '');
    const altMeta = rawHistory.find(h => h.type === 'alt_numbers');
    tempVehicleAltNumbers = Array.isArray(target.altNumbers)
      ? target.altNumbers.map(a => ({ number: a.number || '', label: a.label || '', period: a.period || '' }))
      : (altMeta && Array.isArray(altMeta.numbers) ? altMeta.numbers.map(a => ({ number: a.number || '', label: a.label || '', period: a.period || '' })) : []);
    const pInfoMeta = rawHistory.find(h => h.type === 'passenger_info');
    const rawPInfo = (target.passengerInfo && typeof target.passengerInfo === 'object') ? target.passengerInfo : (pInfoMeta || {});
    tempVehiclePassengerInfo = {
      siv: rawPInfo.siv || '',
      girouettes: Array.isArray(rawPInfo.girouettes)
        ? rawPInfo.girouettes.map(g => ({ position: g.position || 'Girouette frontale', label: g.label || '', style: g.style || '' }))
        : []
    };
    const statusChangeMeta = rawHistory.find(h => h.type === 'status_change');
    tempVehicleReformInfo = {
      date: target.reformDate || (statusChangeMeta ? statusChangeMeta.date || '' : ''),
      note: target.reformNote || (statusChangeMeta ? statusChangeMeta.note || '' : '')
    };
    tempVehicleExtraPhotos = rawHistory
      .filter(h => h.type === 'photo_gallery' && h.url)
      .map(h => ({
        url: h.url || '',
        author: h.author || '',
        line: h.line || '',
        date: h.date || '',
        network: h.network || '',
        info: h.info || ''
      }));
    const hiddenMetaTypes = new Set([
      'operator_current', 'operator_past', 'photo_gallery', 'photo_main_meta',
      'engine_spec', 'gearbox_spec', 'battery_spec', 'vin_spec', 'last_modified',
      'alt_numbers', 'passenger_info', 'line_assignments_meta', 'status_change'
    ]);
    editingVehicleHistoryIdx = null;
    tempVehicleHistory = rawHistory
      .filter(h => h && !hiddenMetaTypes.has(h.type))
      .map(h => ({ ...h }));
    const assignMetaEntry = rawHistory.find(h => h.type === 'line_assignments_meta' && Array.isArray(h.items));
    const assignMetaItems = assignMetaEntry ? assignMetaEntry.items : [];
    tempVehicleLineAssignments = (target.lines || []).map((entry, idx) => {
      const m = assignMetaItems.find(x => x && (x.raw === entry || (typeof entry === 'string' && x.lines && entry.startsWith(x.lines)))) || assignMetaItems[idx] || null;
      return parseLineAssignmentToObj(entry, m);
    });
  } else {
    if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('vehicles');
    editingVehicleHistoryIdx = null;
    tempVehicleFeatures = ['Climatisation intégrale', 'Accès PMR / Rampe UFR motorisée', 'Prises de recharge USB passagers'];
    tempVehicleHistory = [{ date: new Date().toISOString().split('T')[0], event: 'Mise en service.' }];
    tempVehicleLineAssignments = [{ lines: 'L1', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false }];
    tempVehiclePastOperators = [];
    tempVehicleCurrentOpPeriod = '';
    tempVehicleExtraPhotos = [];
    tempMainPhotoMeta = { line: '', date: '', network: '', info: '', author: '' };
    showLineAssignmentsCopyPanel = false;
    showLineAssignmentsImportPanel = false;
    lineAssignmentsImportSearch = '';
    lineAssignmentsCopySearch = '';
    selectedCopyTargetVehicleIds = new Set();
    showOperatorsCopyPanel = false;
    showOperatorsImportPanel = false;
    operatorsImportSearch = '';
    operatorsCopySearch = '';
    selectedOpCopyTargetVehicleIds = new Set();
    tempVehicleEngine = '';
    tempVehicleGearbox = '';
    tempVehicleBattery = '';
    tempVehicleVin = '';
    tempVehicleAltNumbers = [];
    tempVehiclePassengerInfo = { siv: '', girouettes: [] };
    tempVehicleReformInfo = { date: '', note: '' };
  }
}

function getVehicleTabContentHtml(presets) {
  if (vehicleAdminSubView === 'list') {
    return getVehicleListHtml();
  } else if (vehicleAdminSubView === 'bulk') {
    return getBulkEditVehiclesHtml(presets);
  } else {
    return getVehicleFormHtml(editingVehicleId, presets);
  }
}

function getVehicleListHtml() {
  const countTotal = fleetData.length;
  return `
    <div class="space-y-4">
      <!-- Toolbar -->
      <div class="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
        <div class="relative flex-1 w-full">
          <i data-lucide="search" class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
          <input type="text" id="adm-fleet-search" oninput="filterAdminFleetList(this.value)" placeholder="Rechercher par n° de parc, modèle, réseau, immat..." class="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-medium" />
        </div>
        <div class="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start flex-wrap">
          <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">${countTotal} véhicule(s)</span>
          <button type="button" onclick="openBulkEditVehicles()" class="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap cursor-pointer" title="Modifier plusieurs bus en même temps (sans toucher au VIN ni à l'immatriculation)">
            <i data-lucide="layers" class="w-4 h-4"></i> Modifier en masse
          </button>
          <button type="button" onclick="startNewVehicleForm()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap cursor-pointer">
            <i data-lucide="plus-circle" class="w-4 h-4"></i> + Nouveau Véhicule
          </button>
        </div>
      </div>

      <!-- Vehicle Table -->
      <div class="max-h-[60vh] overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-2xl bg-white dark:bg-slate-900">
        <table class="w-full text-left text-xs text-slate-600 dark:text-slate-300">
          <thead class="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th class="py-2.5 px-3">N° Parc</th>
              <th class="py-2.5 px-3">Réseau</th>
              <th class="py-2.5 px-3">Modèle / Marque</th>
              <th class="py-2.5 px-3">Immat</th>
              <th class="py-2.5 px-3">Énergie</th>
              <th class="py-2.5 px-3">Statut</th>
              <th class="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody id="adm-fleet-table-body" class="divide-y divide-slate-100 dark:divide-slate-800">
            ${fleetData.slice(0, 50).map(v => renderAdminVehicleRow(v)).join('')}
          </tbody>
        </table>
      </div>
      ${countTotal > 50 ? `<p class="text-[11px] text-slate-400 text-center">Affichage des 50 premiers véhicules. Utilisez la barre de recherche ci-dessus pour trouver un bus spécifique.</p>` : ''}
    </div>
  `;
}

function renderAdminVehicleRow(v) {
  const isActif = typeof isVehicleActiveStatus === 'function' ? isVehicleActiveStatus(v.status) : (v.status === 'Actuel');
  const statusLbl = typeof formatVehicleStatusLabel === 'function' ? formatVehicleStatusLabel(v.status) : (v.status || 'En Service');
  const altNums = typeof getVehicleAltNumbers === 'function' ? getVehicleAltNumbers(v) : [];
  return `
    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
      <td class="py-2.5 px-3 font-bold font-mono text-slate-900 dark:text-white flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full ${isActif ? 'bg-emerald-500' : 'bg-red-500'}"></span>
        <span>${v.number}</span>
        ${altNums.length > 0 ? `<span class="text-[10px] text-slate-400 font-normal">(${altNums.map(a => a.number).join(', ')})</span>` : ''}
      </td>
      <td class="py-2.5 px-3 font-semibold text-emerald-600 dark:text-emerald-400">${v.network || 'Twisto'}</td>
      <td class="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">${v.model}</td>
      <td class="py-2.5 px-3 font-mono whitespace-nowrap">${v.plate || v.registration || '-'}</td>
      <td class="py-2.5 px-3 whitespace-nowrap">
        <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${typeof getVehicleEnergyBadgeClass === 'function' ? getVehicleEnergyBadgeClass(v.energy) : ''}">
          ${v.energy || '-'}
        </span>
      </td>
      <td class="py-2.5 px-3 whitespace-nowrap">
        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${isActif ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'}">
          ${statusLbl}
        </span>
      </td>
      <td class="py-2.5 px-3 text-right">
        <div class="flex items-center justify-end gap-1.5">
          <button type="button" onclick="startEditVehicle('${v.id}')" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold transition flex items-center gap-1">
            <i data-lucide="edit-2" class="w-3 h-3"></i> Modifier
          </button>
          <button type="button" onclick="handleDeleteVehicle('${v.id}')" class="p-1 text-slate-400 hover:text-red-600 transition" title="Supprimer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </td>
    </tr>
  `;
}

function filterAdminFleetList(q) {
  const query = q.toLowerCase().trim();
  const tbody = document.getElementById('adm-fleet-table-body');
  if (!tbody) return;

  const matches = fleetData.filter(v => {
    const alts = typeof getVehicleAltNumbers === 'function' ? getVehicleAltNumbers(v) : [];
    const matchAlt = alts.some(a => a.number.toLowerCase().includes(query));
    return v.number.toLowerCase().includes(query) ||
      matchAlt ||
      v.model.toLowerCase().includes(query) ||
      (v.network && v.network.toLowerCase().includes(query)) ||
      (v.registration && v.registration.toLowerCase().includes(query)) ||
      (v.plate && v.plate.toLowerCase().includes(query));
  }).slice(0, 50);

  tbody.innerHTML = matches.map(v => renderAdminVehicleRow(v)).join('');
  lucide.createIcons();
}

/* =========================================================================
   MODIFICATION EN MASSE (ULTRA-RAPIDE — SANS VIN NI IMMATRICULATION)
   ========================================================================= */

let bulkEditState = null;

function initBulkEditState() {
  return {
    selectedIds: new Set(),
    search: '',
    networkFilter: '',
    rangeInput: '',
    sourceVehicleId: '',
    // Toggle which sections/fields to apply
    apply: {
      operator: false,
      depot: false,
      operatorPeriod: false,
      pastOperators: false,
      brand: false,
      model: false,
      type: false,
      energy: false,
      battery: false,
      engine: false,
      gearbox: false,
      length: false,
      capacity: false,
      doors: false,
      livery: false,
      deliveryDate: false,
      serviceDate: false,
      features: false,
      siv: false,
      girouettes: false,
      lines: false,
      notes: false
    },
    modes: {
      pastOperators: 'replace', // 'replace' | 'append'
      features: 'replace',
      girouettes: 'replace',
      lines: 'replace',
      notes: 'replace'
    },
    values: {
      operator: '',
      depot: '',
      operatorPeriod: '',
      pastOperators: [], // [{ operator, depot, period }]
      brand: '',
      model: '',
      type: '',
      energy: '',
      battery: '',
      engine: '',
      gearbox: '',
      length: '',
      capacity: '',
      doors: '',
      livery: '',
      deliveryDate: '',
      serviceDate: '',
      features: [],
      siv: '',
      girouettes: [], // [{ position, label, style }]
      lines: [{ lines: '', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false }],
      notes: ''
    },
    isApplying: false
  };
}

function openBulkEditVehicles() {
  if (!requireAdminPermission('vehicle')) return;
  if (!bulkEditState) bulkEditState = initBulkEditState();
  vehicleAdminSubView = 'bulk';
  renderAdminModalContent();
}

function getBulkFilteredVehicles() {
  const s = bulkEditState || initBulkEditState();
  const q = String(s.search || '').trim().toLowerCase();
  const net = String(s.networkFilter || '').trim().toLowerCase();
  return [...(Array.isArray(fleetData) ? fleetData : [])]
    .filter(v => {
      if (!v) return false;
      if (net && String(v.network || '').toLowerCase() !== net) return false;
      if (!q) return true;
      const hay = `${v.number || ''} ${v.model || ''} ${v.brand || ''} ${v.network || ''} ${v.operator || ''} ${v.depot || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => String(a.number || '').localeCompare(String(b.number || ''), 'fr', { numeric: true, sensitivity: 'base' }));
}

function refreshBulkTargetGrid() {
  const grid = document.getElementById('bulk-targets-grid');
  const countEl = document.getElementById('bulk-selected-count');
  const btnLabel = document.getElementById('bulk-apply-btn-label');
  const s = bulkEditState;
  if (!s) return;
  const filtered = getBulkFilteredVehicles();
  if (grid) {
    if (filtered.length === 0) {
      grid.innerHTML = `<p class="col-span-full text-center text-xs text-slate-400 py-4">Aucun véhicule trouvé.</p>`;
    } else {
      grid.innerHTML = filtered.map(v => {
        const checked = s.selectedIds.has(v.id);
        return `
          <label class="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer select-none transition ${checked ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-400 text-sky-900 dark:text-sky-200 font-bold' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-300'}">
            <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleBulkTargetVehicle('${escapeMagAttr(v.id)}', this.checked)" class="w-3.5 h-3.5 accent-sky-600 flex-shrink-0" />
            <span class="font-mono font-black">${escapeMagAttr(v.number)}</span>
            <span class="truncate text-[10px] opacity-75">${escapeMagAttr(v.model || '')}</span>
          </label>
        `;
      }).join('');
    }
  }
  const n = s.selectedIds.size;
  if (countEl) countEl.textContent = `${n} bus sélectionné${n > 1 ? 's' : ''}`;
  if (btnLabel) btnLabel.textContent = n > 0 ? `Appliquer à ${n} bus sélectionné${n > 1 ? 's' : ''}` : 'Sélectionnez des bus ci-dessus';
  const applyBtn = document.getElementById('bulk-apply-submit-btn');
  if (applyBtn) applyBtn.disabled = n === 0 || s.isApplying;
}

function toggleBulkTargetVehicle(id, checked) {
  if (!bulkEditState) return;
  if (checked) bulkEditState.selectedIds.add(id);
  else bulkEditState.selectedIds.delete(id);
  refreshBulkTargetGrid();
}

function setBulkSearch(val) {
  if (!bulkEditState) return;
  bulkEditState.search = val;
  refreshBulkTargetGrid();
}

function setBulkNetworkFilter(val) {
  if (!bulkEditState) return;
  bulkEditState.networkFilter = val;
  refreshBulkTargetGrid();
}

function selectAllVisibleBulkVehicles(selectAll) {
  if (!bulkEditState) return;
  const filtered = getBulkFilteredVehicles();
  if (selectAll) {
    filtered.forEach(v => bulkEditState.selectedIds.add(v.id));
  } else {
    bulkEditState.selectedIds.clear();
  }
  refreshBulkTargetGrid();
}

function selectBulkVehiclesByRange() {
  if (!bulkEditState) return;
  const input = document.getElementById('bulk-range-input');
  const raw = String(input ? input.value : bulkEditState.rangeInput || '').trim();
  bulkEditState.rangeInput = raw;
  if (!raw) return;

  const tokens = raw.split(/[,;\s]+/).filter(Boolean);
  let matchedCount = 0;
  tokens.forEach(tok => {
    const rangeMatch = tok.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      fleetData.forEach(v => {
        if (!v || !v.number) return;
        const numVal = parseInt(String(v.number).trim(), 10);
        if (!isNaN(numVal) && String(numVal) === String(v.number).trim() && numVal >= lo && numVal <= hi) {
          bulkEditState.selectedIds.add(v.id);
          matchedCount++;
        }
      });
    } else {
      const target = tok.toLowerCase();
      fleetData.forEach(v => {
        if (v && String(v.number || '').trim().toLowerCase() === target) {
          bulkEditState.selectedIds.add(v.id);
          matchedCount++;
        }
      });
    }
  });
  refreshBulkTargetGrid();
  if (typeof showToast === 'function') {
    showToast(matchedCount > 0 ? `${matchedCount} bus ajouté(s) à la sélection !` : 'Aucun bus trouvé pour cette plage.');
  }
}

function importBulkTemplateFromVehicle(vehicleId) {
  if (!bulkEditState || !vehicleId) return;
  const v = fleetData.find(x => x && x.id === vehicleId);
  if (!v) return;
  const rawHist = Array.isArray(v.history) ? v.history : [];
  const opCur = rawHist.find(h => h && h.type === 'operator_current');
  const opPast = rawHist.filter(h => h && h.type === 'operator_past').map(h => ({ operator: h.operator || '', depot: h.depot || '', period: h.period || '' }));
  const engMeta = rawHist.find(h => h && h.type === 'engine_spec');
  const gbMeta = rawHist.find(h => h && h.type === 'gearbox_spec');
  const batMeta = rawHist.find(h => h && h.type === 'battery_spec');
  const pInfoMeta = rawHist.find(h => h && h.type === 'passenger_info');
  const rawPInfo = (v.passengerInfo && typeof v.passengerInfo === 'object') ? v.passengerInfo : (pInfoMeta || {});

  bulkEditState.sourceVehicleId = vehicleId;
  bulkEditState.values = {
    operator: v.operator || '',
    depot: v.depot || '',
    operatorPeriod: opCur ? (opCur.period || '') : '',
    pastOperators: opPast,
    brand: v.brand || '',
    model: v.model || '',
    type: v.type || '',
    energy: v.energy || '',
    battery: v.battery || v.batteryType || (batMeta ? batMeta.battery || '' : ''),
    engine: v.engine || v.motorType || (engMeta ? engMeta.engine || '' : ''),
    gearbox: v.gearbox || v.transmission || (gbMeta ? gbMeta.gearbox || '' : ''),
    length: v.length || '',
    capacity: v.capacity || '',
    doors: v.doors != null ? String(v.doors) : '',
    livery: v.livery || '',
    deliveryDate: normalizeDateInputValue(v.deliveryDate || ''),
    serviceDate: normalizeDateInputValue(v.serviceDate || v.inServiceDate || ''),
    features: Array.isArray(v.features || v.equipments) ? [...(v.features || v.equipments)] : [],
    siv: rawPInfo.siv || '',
    girouettes: Array.isArray(rawPInfo.girouettes) ? rawPInfo.girouettes.map(g => ({ position: g.position || 'Girouette frontale', label: g.label || '', style: g.style || '' })) : [],
    lines: typeof getVehicleParsedAssignments === 'function' && getVehicleParsedAssignments(v).length > 0
      ? cloneLineAssignmentItems(getVehicleParsedAssignments(v))
      : [{ lines: '', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false }],
    notes: v.notes || ''
  };
  if (typeof showToast === 'function') {
    showToast(`Valeurs importées du bus N°${v.number}. Cochez les cases à appliquer !`);
  }
  renderAdminModalContent();
}

function importBulkSectionFromVehicle(section, vehicleId) {
  if (!bulkEditState || !vehicleId) return;
  const v = fleetData.find(x => x && x.id === vehicleId);
  if (!v) return;
  const rawHist = Array.isArray(v.history) ? v.history : [];

  if (section === 'operators') {
    const opCur = rawHist.find(h => h && h.type === 'operator_current');
    const opPast = rawHist.filter(h => h && h.type === 'operator_past').map(h => ({ operator: h.operator || '', depot: h.depot || '', period: h.period || '' }));
    bulkEditState.values.operator = v.operator || '';
    bulkEditState.values.depot = v.depot || '';
    bulkEditState.values.operatorPeriod = opCur ? (opCur.period || '') : '';
    bulkEditState.values.pastOperators = opPast;
    bulkEditState.apply.operator = !!v.operator;
    bulkEditState.apply.depot = !!v.depot;
    bulkEditState.apply.operatorPeriod = !!(opCur && opCur.period);
    bulkEditState.apply.pastOperators = opPast.length > 0;
  } else if (section === 'specs') {
    const engMeta = rawHist.find(h => h && h.type === 'engine_spec');
    const gbMeta = rawHist.find(h => h && h.type === 'gearbox_spec');
    const batMeta = rawHist.find(h => h && h.type === 'battery_spec');
    bulkEditState.values.brand = v.brand || '';
    bulkEditState.values.model = v.model || '';
    bulkEditState.values.type = v.type || '';
    bulkEditState.values.energy = v.energy || '';
    bulkEditState.values.battery = v.battery || v.batteryType || (batMeta ? batMeta.battery || '' : '');
    bulkEditState.values.engine = v.engine || v.motorType || (engMeta ? engMeta.engine || '' : '');
    bulkEditState.values.gearbox = v.gearbox || v.transmission || (gbMeta ? gbMeta.gearbox || '' : '');
    bulkEditState.values.length = v.length || '';
    bulkEditState.values.capacity = v.capacity || '';
    bulkEditState.values.doors = v.doors != null ? String(v.doors) : '';
    bulkEditState.values.livery = v.livery || '';
    bulkEditState.values.deliveryDate = normalizeDateInputValue(v.deliveryDate || '');
    bulkEditState.values.serviceDate = normalizeDateInputValue(v.serviceDate || v.inServiceDate || '');
    ['brand', 'model', 'type', 'energy', 'battery', 'engine', 'gearbox', 'length', 'capacity', 'doors', 'livery', 'deliveryDate', 'serviceDate'].forEach(k => {
      if (bulkEditState.values[k]) bulkEditState.apply[k] = true;
    });
  } else if (section === 'features') {
    const pInfoMeta = rawHist.find(h => h && h.type === 'passenger_info');
    const rawPInfo = (v.passengerInfo && typeof v.passengerInfo === 'object') ? v.passengerInfo : (pInfoMeta || {});
    bulkEditState.values.features = Array.isArray(v.features || v.equipments) ? [...(v.features || v.equipments)] : [];
    bulkEditState.values.siv = rawPInfo.siv || '';
    bulkEditState.values.girouettes = Array.isArray(rawPInfo.girouettes) ? rawPInfo.girouettes.map(g => ({ position: g.position || 'Girouette frontale', label: g.label || '', style: g.style || '' })) : [];
    bulkEditState.apply.features = bulkEditState.values.features.length > 0;
    bulkEditState.apply.siv = !!bulkEditState.values.siv;
    bulkEditState.apply.girouettes = bulkEditState.values.girouettes.length > 0;
  } else if (section === 'lines') {
    const parsed = typeof getVehicleParsedAssignments === 'function' ? getVehicleParsedAssignments(v) : [];
    bulkEditState.values.lines = parsed.length > 0
      ? cloneLineAssignmentItems(parsed)
      : [{ lines: '', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false }];
    bulkEditState.apply.lines = parsed.length > 0;
  }

  const labels = {
    operators: 'Exploitant / Dépôt',
    specs: 'Fiche technique',
    features: 'Équipements / SIV / Girouettes',
    lines: 'Affectations de lignes'
  };
  if (typeof showToast === 'function') {
    showToast(`${labels[section] || 'Infos'} importé(s) depuis le bus N°${v.number} !`);
  }
  renderAdminModalPreservingScroll();
}

function renderBulkSectionImportSelect(section, sortedAll) {
  return `
    <select onchange="if(this.value){importBulkSectionFromVehicle('${section}', this.value); this.value='';}" class="px-2 py-1 text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg max-w-[170px] cursor-pointer" title="Importer uniquement ce bloc depuis un autre véhicule">
      <option value="">↓ Importer d'un bus...</option>
      ${sortedAll.map(v => `<option value="${escapeMagAttr(v.id)}">N°${escapeMagAttr(v.number)} — ${escapeMagAttr(v.model || '')}</option>`).join('')}
    </select>
  `;
}

function toggleBulkFieldApply(field, checked) {
  if (!bulkEditState) return;
  bulkEditState.apply[field] = !!checked;
}

function updateBulkValue(field, val) {
  if (!bulkEditState) return;
  bulkEditState.values[field] = val;
  if (val !== '' && !bulkEditState.apply[field]) {
    bulkEditState.apply[field] = true;
    const chk = document.getElementById(`bulk-chk-${field}`);
    if (chk) chk.checked = true;
  }
}

function setBulkMode(field, mode) {
  if (!bulkEditState) return;
  bulkEditState.modes[field] = mode;
}

function addBulkPastOperatorRow() {
  if (!bulkEditState) return;
  bulkEditState.values.pastOperators.push({ operator: '', depot: '', period: '' });
  bulkEditState.apply.pastOperators = true;
  renderAdminModalContent();
}

function removeBulkPastOperatorRow(idx) {
  if (!bulkEditState) return;
  bulkEditState.values.pastOperators.splice(idx, 1);
  renderAdminModalContent();
}

function toggleBulkFeature(feat) {
  if (!bulkEditState) return;
  const list = bulkEditState.values.features;
  const i = list.indexOf(feat);
  if (i >= 0) list.splice(i, 1);
  else list.push(feat);
  bulkEditState.apply.features = true;
  renderAdminModalContent();
}

function addBulkCustomFeature() {
  const input = document.getElementById('bulk-custom-feature-input');
  const val = String(input ? input.value : '').trim();
  if (!val || !bulkEditState) return;
  if (!bulkEditState.values.features.includes(val)) {
    bulkEditState.values.features.push(val);
  }
  bulkEditState.apply.features = true;
  input.value = '';
  renderAdminModalContent();
}

function addBulkGirouetteRow() {
  if (!bulkEditState) return;
  bulkEditState.values.girouettes.push({ position: 'Girouette frontale / latérale / arrière', label: '', style: '' });
  bulkEditState.apply.girouettes = true;
  renderAdminModalContent();
}

function removeBulkGirouetteRow(idx) {
  if (!bulkEditState) return;
  bulkEditState.values.girouettes.splice(idx, 1);
  renderAdminModalContent();
}

function addBulkLineRow() {
  if (!bulkEditState) return;
  bulkEditState.values.lines.push({ lines: '', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false });
  bulkEditState.apply.lines = true;
  renderAdminModalContent();
}

function removeBulkLineRow(idx) {
  if (!bulkEditState) return;
  bulkEditState.values.lines.splice(idx, 1);
  renderAdminModalContent();
}

function getBulkEditVehiclesHtml(presets) {
  if (!bulkEditState) bulkEditState = initBulkEditState();
  const s = bulkEditState;
  const nets = Array.from(new Set(fleetData.map(v => v && v.network).filter(Boolean))).sort();
  const sortedAll = [...fleetData].filter(Boolean).sort((a, b) => String(a.number || '').localeCompare(String(b.number || ''), 'fr', { numeric: true }));
  const filtered = getBulkFilteredVehicles();
  const quickFeatures = [
    'Climatisation intégrale', 'Accès PMR / Rampe UFR motorisée', 'Prises de recharge USB passagers',
    'Vidéoprotection embarquée', 'Écrans TFT SAEIV dynamiques', 'Annonces sonores & visuelles',
    'Plancher bas intégral', 'Rétroviseurs Caméras', 'Wi-Fi 4G à bord', 'Éclairage Full LED',
    'Girouettes diode couleur'
  ];

  const fieldRow = (key, label, inputHtml, colSpan = 'sm:col-span-4') => `
    <div class="${colSpan} space-y-1">
      <label class="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
        <input type="checkbox" id="bulk-chk-${key}" ${s.apply[key] ? 'checked' : ''} onchange="toggleBulkFieldApply('${key}', this.checked)" class="w-3.5 h-3.5 accent-emerald-600" />
        <span>${label}</span>
      </label>
      ${inputHtml}
    </div>
  `;

  return `
    <div class="space-y-4">
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 class="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="layers" class="w-5 h-5 text-sky-600"></i>
            Modification en masse ultra-rapide
          </h3>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            Cochez uniquement les champs à modifier. <strong>N° de parc, Immatriculation, VIN et Photos</strong> ne sont jamais touchés.
          </p>
        </div>
        <button type="button" onclick="vehicleAdminSubView = 'list'; renderAdminModalContent();" class="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer">
          ← Retour à la liste
        </button>
      </div>

      <!-- STEP 1: Target Vehicles Selection -->
      <div class="p-3.5 rounded-2xl bg-sky-50/60 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-900/70 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-black text-sky-900 dark:text-sky-200 uppercase tracking-wide">1. Sélectionner les véhicules à modifier</span>
          <span id="bulk-selected-count" class="px-2.5 py-0.5 rounded-full bg-sky-600 text-white text-[11px] font-black">${s.selectedIds.size} bus sélectionné${s.selectedIds.size > 1 ? 's' : ''}</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input type="text" value="${escapeMagAttr(s.search)}" oninput="setBulkSearch(this.value)" placeholder="Filtrer (n°, modèle, dépôt...)" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-sky-500" />
          <select onchange="setBulkNetworkFilter(this.value)" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none">
            <option value="">Tous les réseaux</option>
            ${nets.map(n => `<option value="${escapeMagAttr(n)}" ${s.networkFilter === n ? 'selected' : ''}>${escapeMagAttr(n)}</option>`).join('')}
          </select>
          <div class="sm:col-span-5 flex gap-1.5">
            <input type="text" id="bulk-range-input" value="${escapeMagAttr(s.rangeInput)}" placeholder="Plage ex: 5210-5230, 5240" class="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-sky-500" onkeydown="if(event.key==='Enter'){event.preventDefault(); selectBulkVehiclesByRange();}" />
            <button type="button" onclick="selectBulkVehiclesByRange()" class="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer">Sélectionner</button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-[11px]">
          <button type="button" onclick="selectAllVisibleBulkVehicles(true)" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-bold cursor-pointer">Tout cocher (${filtered.length})</button>
          <button type="button" onclick="selectAllVisibleBulkVehicles(false)" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold cursor-pointer">Tout décocher</button>
          <div class="ml-auto flex items-center gap-1.5">
            <span class="text-slate-500 font-semibold">Pré-remplir depuis :</span>
            <select onchange="importBulkTemplateFromVehicle(this.value)" class="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-lg font-bold text-emerald-700 dark:text-emerald-300 max-w-[190px]">
              <option value="">— Choisir un bus modèle —</option>
              ${sortedAll.map(v => `<option value="${escapeMagAttr(v.id)}" ${s.sourceVehicleId === v.id ? 'selected' : ''}>N°${escapeMagAttr(v.number)} — ${escapeMagAttr(v.model || '')}</option>`).join('')}
            </select>
          </div>
        </div>

        <div id="bulk-targets-grid" class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-1.5 max-h-56 overflow-y-auto p-1">
          ${filtered.map(v => {
            const checked = s.selectedIds.has(v.id);
            return `
              <label class="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer select-none transition ${checked ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-400 text-sky-900 dark:text-sky-200 font-bold' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-300'}">
                <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleBulkTargetVehicle('${escapeMagAttr(v.id)}', this.checked)" class="w-3.5 h-3.5 accent-sky-600 flex-shrink-0" />
                <span class="font-mono font-black">${escapeMagAttr(v.number)}</span>
                <span class="truncate text-[10px] opacity-75">${escapeMagAttr(v.model || '')}</span>
              </label>
            `;
          }).join('')}
        </div>
      </div>

      <!-- STEP 2: Bloc 1 - Exploitant, Dépôt & Anciens exploitants -->
      <div class="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <i data-lucide="building-2" class="w-4 h-4 text-emerald-600"></i> 1. Exploitant, Dépôt &amp; Anciens exploitants
          </h4>
          ${renderBulkSectionImportSelect('operators', sortedAll)}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          ${fieldRow('operator', 'Exploitant actuel', `<input type="text" list="presets-operators-list" value="${escapeMagAttr(s.values.operator)}" oninput="updateBulkValue('operator', this.value)" placeholder="ex: RD Caen la Mer" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500" />`)}
          ${fieldRow('depot', 'Dépôt actuel', `<input type="text" list="presets-depots-list" value="${escapeMagAttr(s.values.depot)}" oninput="updateBulkValue('depot', this.value)" placeholder="ex: Hérouville Sphère" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500" />`)}
          ${fieldRow('operatorPeriod', 'Période exploitant', `<input type="text" value="${escapeMagAttr(s.values.operatorPeriod)}" oninput="updateBulkValue('operatorPeriod', this.value)" placeholder="ex: Depuis Janvier 2025" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500" />`)}
        </div>
        <div class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="flex items-center gap-1.5 text-[11px] font-bold text-red-600 dark:text-red-400 cursor-pointer">
              <input type="checkbox" id="bulk-chk-pastOperators" ${s.apply.pastOperators ? 'checked' : ''} onchange="toggleBulkFieldApply('pastOperators', this.checked)" class="w-3.5 h-3.5 accent-emerald-600" />
              <span>Anciens exploitants &amp; dépôts (en rouge)</span>
            </label>
            <div class="flex items-center gap-1.5">
              <select onchange="setBulkMode('pastOperators', this.value)" class="px-2 py-1 text-[10px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
                <option value="replace" ${s.modes.pastOperators === 'replace' ? 'selected' : ''}>Remplacer</option>
                <option value="append" ${s.modes.pastOperators === 'append' ? 'selected' : ''}>Ajouter à la suite</option>
              </select>
              <button type="button" onclick="addBulkPastOperatorRow()" class="px-2.5 py-1 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-lg text-[10px] font-bold cursor-pointer">+ Ajouter</button>
            </div>
          </div>
          ${s.values.pastOperators.map((op, idx) => `
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 p-2 rounded-xl bg-red-50/40 dark:bg-red-950/20 border border-red-200/70 dark:border-red-900/50 items-center">
              <input type="text" value="${escapeMagAttr(op.operator || '')}" oninput="bulkEditState.values.pastOperators[${idx}].operator = this.value; bulkEditState.apply.pastOperators = true;" placeholder="Ancien exploitant" class="sm:col-span-4 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <input type="text" value="${escapeMagAttr(op.depot || '')}" oninput="bulkEditState.values.pastOperators[${idx}].depot = this.value; bulkEditState.apply.pastOperators = true;" placeholder="Ancien dépôt" class="sm:col-span-4 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <input type="text" value="${escapeMagAttr(op.period || '')}" oninput="bulkEditState.values.pastOperators[${idx}].period = this.value; bulkEditState.apply.pastOperators = true;" placeholder="Période" class="sm:col-span-3 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <button type="button" onclick="removeBulkPastOperatorRow(${idx})" class="sm:col-span-1 text-red-500 hover:text-red-700 text-xs font-bold p-1 cursor-pointer">✕</button>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- STEP 2: Bloc 2 - Fiche Technique & Motorisation (sans VIN ni Immat) -->
      <div class="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <i data-lucide="wrench" class="w-4 h-4 text-emerald-600"></i> 2. Fiche Technique &amp; Motorisation
          </h4>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${renderBulkSectionImportSelect('specs', sortedAll)}
            <span class="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">Immatriculation &amp; VIN protégés</span>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          ${fieldRow('brand', 'Marque / Constructeur', `<input type="text" value="${escapeMagAttr(s.values.brand)}" oninput="updateBulkValue('brand', this.value)" placeholder="ex: Mercedes-Benz" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`, 'sm:col-span-6')}
          ${fieldRow('model', 'Modèle du Véhicule', `<input type="text" value="${escapeMagAttr(s.values.model)}" oninput="updateBulkValue('model', this.value)" placeholder="ex: Mercedes-Benz Citaro C2 NGT" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`, 'sm:col-span-6')}
          ${fieldRow('type', 'Type de matériel', `<input type="text" value="${escapeMagAttr(s.values.type)}" oninput="updateBulkValue('type', this.value)" placeholder="ex: Bus Standard (12m)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('energy', 'Énergie / Motorisation', `<input type="text" value="${escapeMagAttr(s.values.energy)}" oninput="updateBulkValue('energy', this.value)" placeholder="ex: Gaz / BioGNV" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('battery', 'Batterie (optionnel)', `<input type="text" value="${escapeMagAttr(s.values.battery)}" oninput="updateBulkValue('battery', this.value)" placeholder="ex: LFP 350 kWh" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('engine', 'Type de moteur', `<input type="text" value="${escapeMagAttr(s.values.engine)}" oninput="updateBulkValue('engine', this.value)" placeholder="ex: Mercedes-Benz M936G - 302 ch" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`, 'sm:col-span-6')}
          ${fieldRow('gearbox', 'Boîte de vitesses', `<input type="text" value="${escapeMagAttr(s.values.gearbox)}" oninput="updateBulkValue('gearbox', this.value)" placeholder="ex: Automatique Voith D854.6" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`, 'sm:col-span-6')}
          ${fieldRow('length', 'Longueur', `<input type="text" value="${escapeMagAttr(s.values.length)}" oninput="updateBulkValue('length', this.value)" placeholder="ex: 12.14 m" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('capacity', 'Capacité passagers', `<input type="text" value="${escapeMagAttr(s.values.capacity)}" oninput="updateBulkValue('capacity', this.value)" placeholder="ex: 100" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('doors', 'Portes', `<input type="text" value="${escapeMagAttr(s.values.doors)}" oninput="updateBulkValue('doors', this.value)" placeholder="ex: 3" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('livery', 'Livrée extérieure', `<input type="text" value="${escapeMagAttr(s.values.livery)}" oninput="updateBulkValue('livery', this.value)" placeholder="ex: Twisto 2019 Biogaz" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('deliveryDate', 'Date de Livraison', `<input type="date" value="${escapeMagAttr(s.values.deliveryDate)}" oninput="updateBulkValue('deliveryDate', this.value)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
          ${fieldRow('serviceDate', 'Mise en Service', `<input type="date" value="${escapeMagAttr(s.values.serviceDate)}" oninput="updateBulkValue('serviceDate', this.value)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`)}
        </div>
      </div>

      <!-- STEP 2: Bloc 3 - Équipements & SIV / Girouettes -->
      <div class="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white cursor-pointer">
            <input type="checkbox" id="bulk-chk-features" ${s.apply.features ? 'checked' : ''} onchange="toggleBulkFieldApply('features', this.checked)" class="w-3.5 h-3.5 accent-emerald-600" />
            <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600"></i>
            <span>3. Équipements &amp; Confort (${s.values.features.length})</span>
          </label>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${renderBulkSectionImportSelect('features', sortedAll)}
            <select onchange="setBulkMode('features', this.value)" class="px-2 py-1 text-[10px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
              <option value="replace" ${s.modes.features === 'replace' ? 'selected' : ''}>Remplacer</option>
              <option value="append" ${s.modes.features === 'append' ? 'selected' : ''}>Ajouter aux existants</option>
            </select>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${quickFeatures.map(f => {
            const on = s.values.features.includes(f);
            return `<button type="button" onclick="toggleBulkFeature('${escapeMagAttr(f)}')" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${on ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-emerald-400'}">${on ? '✓ ' : '+ '}${escapeMagAttr(f)}</button>`;
          }).join('')}
        </div>
        <div class="flex gap-2">
          <input type="text" id="bulk-custom-feature-input" placeholder="Ajouter un équipement personnalisé..." class="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" onkeydown="if(event.key==='Enter'){event.preventDefault(); addBulkCustomFeature();}" />
          <button type="button" onclick="addBulkCustomFeature()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer">+ Ajouter</button>
        </div>

        <div class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          ${fieldRow('siv', 'SIV / Écrans TFT (Informations voyageurs)', `<input type="text" value="${escapeMagAttr(s.values.siv)}" oninput="updateBulkValue('siv', this.value)" placeholder="ex: Écran LCD" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />`, 'w-full')}
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" id="bulk-chk-girouettes" ${s.apply.girouettes ? 'checked' : ''} onchange="toggleBulkFieldApply('girouettes', this.checked)" class="w-3.5 h-3.5 accent-emerald-600" />
              <span>Girouettes (${s.values.girouettes.length})</span>
            </label>
            <div class="flex items-center gap-1.5">
              <select onchange="setBulkMode('girouettes', this.value)" class="px-2 py-1 text-[10px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
                <option value="replace" ${s.modes.girouettes === 'replace' ? 'selected' : ''}>Remplacer</option>
                <option value="append" ${s.modes.girouettes === 'append' ? 'selected' : ''}>Ajouter</option>
              </select>
              <button type="button" onclick="addBulkGirouetteRow()" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[10px] font-bold cursor-pointer">+ Ajouter une girouette</button>
            </div>
          </div>
          ${s.values.girouettes.map((g, idx) => `
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
              <input type="text" value="${escapeMagAttr(g.position || '')}" oninput="bulkEditState.values.girouettes[${idx}].position = this.value; bulkEditState.apply.girouettes = true;" placeholder="Position" class="sm:col-span-4 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <input type="text" value="${escapeMagAttr(g.label || '')}" oninput="bulkEditState.values.girouettes[${idx}].label = this.value; bulkEditState.apply.girouettes = true;" placeholder="Modèle (ex: Hanover Displays LED Polychrome)" class="sm:col-span-5 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <input type="text" value="${escapeMagAttr(g.style || '')}" oninput="bulkEditState.values.girouettes[${idx}].style = this.value; bulkEditState.apply.girouettes = true;" placeholder="Style" class="sm:col-span-2 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <button type="button" onclick="removeBulkGirouetteRow(${idx})" class="sm:col-span-1 text-red-500 hover:text-red-700 text-xs font-bold p-1 cursor-pointer">✕</button>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- STEP 2: Bloc 4 - Affectations de Lignes & Notes -->
      <div class="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white cursor-pointer">
            <input type="checkbox" id="bulk-chk-lines" ${s.apply.lines ? 'checked' : ''} onchange="toggleBulkFieldApply('lines', this.checked)" class="w-3.5 h-3.5 accent-emerald-600" />
            <i data-lucide="git-branch" class="w-4 h-4 text-emerald-600"></i>
            <span>4. Affectations de Lignes</span>
          </label>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${renderBulkSectionImportSelect('lines', sortedAll)}
            <select onchange="setBulkMode('lines', this.value)" class="px-2 py-1 text-[10px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
              <option value="replace" ${s.modes.lines === 'replace' ? 'selected' : ''}>Remplacer</option>
              <option value="append" ${s.modes.lines === 'append' ? 'selected' : ''}>Ajouter à la suite</option>
            </select>
            <button type="button" onclick="addBulkLineRow()" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[10px] font-bold cursor-pointer">+ Ajouter une affectation</button>
          </div>
        </div>
        <div class="space-y-2">
          ${s.values.lines.map((l, idx) => `
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 p-2 rounded-xl border ${l.status === 'old' ? 'bg-red-50/40 dark:bg-red-950/20 border-red-200 dark:border-red-900/50' : 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'} items-center">
              <input type="text" value="${escapeMagAttr(l.lines || '')}" oninput="bulkEditState.values.lines[${idx}].lines = this.value; bulkEditState.apply.lines = true;" placeholder="ex: 1,2,3,4,5" class="sm:col-span-4 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-bold" />
              <input type="text" value="${escapeMagAttr(l.network || '')}" oninput="bulkEditState.values.lines[${idx}].network = this.value; bulkEditState.apply.lines = true;" placeholder="Réseau (opt.)" class="sm:col-span-2 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <input type="text" value="${escapeMagAttr(l.period || '')}" oninput="bulkEditState.values.lines[${idx}].period = this.value; bulkEditState.apply.lines = true;" placeholder="Période" class="sm:col-span-3 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
              <select onchange="bulkEditState.values.lines[${idx}].status = this.value; bulkEditState.apply.lines = true; renderAdminModalContent();" class="sm:col-span-2 px-2 py-1 text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                <option value="current" ${l.status !== 'old' ? 'selected' : ''}>Actuelle (Vert)</option>
                <option value="old" ${l.status === 'old' ? 'selected' : ''}>Ancienne (Rouge)</option>
              </select>
              <button type="button" onclick="removeBulkLineRow(${idx})" class="sm:col-span-1 text-red-500 hover:text-red-700 text-xs font-bold p-1 cursor-pointer">✕</button>
            </div>
          `).join('')}
        </div>

        <div class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <label class="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" id="bulk-chk-notes" ${s.apply.notes ? 'checked' : ''} onchange="toggleBulkFieldApply('notes', this.checked)" class="w-3.5 h-3.5 accent-emerald-600" />
              <span>Notes &amp; Observations particulières</span>
            </label>
            <select onchange="setBulkMode('notes', this.value)" class="px-2 py-1 text-[10px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg">
              <option value="replace" ${s.modes.notes === 'replace' ? 'selected' : ''}>Remplacer</option>
              <option value="append" ${s.modes.notes === 'append' ? 'selected' : ''}>Ajouter à la suite</option>
            </select>
          </div>
          <textarea rows="2" oninput="updateBulkValue('notes', this.value)" placeholder="Observations à appliquer..." class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500">${escapeMagAttr(s.values.notes)}</textarea>
        </div>
      </div>

      <!-- Sticky Footer -->
      <div class="sticky bottom-0 z-20 p-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200 dark:border-slate-700 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <span id="bulk-progress-status" class="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Seuls les champs cochés seront modifiés.
        </span>
        <div class="flex items-center gap-2">
          <button type="button" onclick="vehicleAdminSubView = 'list'; renderAdminModalContent();" class="px-3.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer">Annuler</button>
          <button type="button" id="bulk-apply-submit-btn" onclick="applyBulkEditToVehicles()" ${s.selectedIds.size === 0 ? 'disabled' : ''} class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition shadow-md shadow-emerald-600/25 cursor-pointer">
            <i data-lucide="zap" class="w-4 h-4"></i>
            <span id="bulk-apply-btn-label">${s.selectedIds.size > 0 ? `Appliquer à ${s.selectedIds.size} bus sélectionné${s.selectedIds.size > 1 ? 's' : ''}` : 'Sélectionnez des bus ci-dessus'}</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

async function applyBulkEditToVehicles() {
  if (!requireAdminPermission('vehicle')) return;
  if (!bulkEditState || bulkEditState.isApplying) return;
  const s = bulkEditState;
  const targetIds = Array.from(s.selectedIds);
  if (targetIds.length === 0) {
    showToast('Sélectionnez au moins un bus à modifier.');
    return;
  }

  const activeFields = Object.keys(s.apply).filter(k => s.apply[k]);
  if (activeFields.length === 0) {
    showToast('Cochez au moins un champ à modifier.');
    return;
  }

  s.isApplying = true;
  const btn = document.getElementById('bulk-apply-submit-btn');
  const statusEl = document.getElementById('bulk-progress-status');
  if (btn) btn.disabled = true;

  const nowIso = new Date().toISOString();
  const modifiedVehicles = [];

  try {
    targetIds.forEach(id => {
      const idx = fleetData.findIndex(v => v && v.id === id);
      if (idx === -1) return;
      const orig = fleetData[idx];
      const v = { ...orig };
      let hist = Array.isArray(orig.history) ? orig.history.map(h => ({ ...h })) : [];

      // Always remove last_modified so we can append a fresh one
      hist = hist.filter(h => h && h.type !== 'last_modified');

      // Block 1: Operator / Depot / Period / Past operators
      if (s.apply.operator) v.operator = String(s.values.operator || '').trim();
      if (s.apply.depot) v.depot = String(s.values.depot || '').trim();
      if (s.apply.operatorPeriod) {
        hist = hist.filter(h => h && h.type !== 'operator_current');
        const periodTxt = String(s.values.operatorPeriod || '').trim();
        if (periodTxt) {
          hist.push({
            type: 'operator_current',
            date: v.serviceDate || v.inServiceDate || '',
            operator: v.operator || '',
            depot: v.depot || '',
            period: periodTxt,
            event: `Exploitant actuel : ${v.operator || ''}${v.depot ? ` (${v.depot})` : ''} — ${periodTxt}`
          });
        }
      }
      if (s.apply.pastOperators) {
        const cleanPast = (s.values.pastOperators || [])
          .filter(op => op && (op.operator || op.depot || op.period))
          .map(op => ({
            type: 'operator_past',
            date: v.serviceDate || v.inServiceDate || '',
            operator: String(op.operator || '').trim(),
            depot: String(op.depot || '').trim(),
            period: String(op.period || '').trim(),
            event: `Ancien exploitant : ${String(op.operator || '').trim()}${op.depot ? ` • ${String(op.depot).trim()}` : ''}${op.period ? ` (${String(op.period).trim()})` : ''}`
          }));
        if (s.modes.pastOperators === 'replace') {
          hist = hist.filter(h => h && h.type !== 'operator_past');
        }
        hist.push(...cleanPast);
      }

      // Block 2: Technical specs (NEVER plate / registration / vin / chassis / number)
      if (s.apply.brand) v.brand = String(s.values.brand || '').trim();
      if (s.apply.model) v.model = String(s.values.model || '').trim();
      if (s.apply.type) v.type = String(s.values.type || '').trim();
      if (s.apply.energy) v.energy = String(s.values.energy || '').trim();
      if (s.apply.battery) {
        v.battery = String(s.values.battery || '').trim();
        hist = hist.filter(h => h && h.type !== 'battery_spec');
        if (v.battery) hist.push({ type: 'battery_spec', battery: v.battery });
      }
      if (s.apply.engine) {
        v.engine = String(s.values.engine || '').trim();
        hist = hist.filter(h => h && h.type !== 'engine_spec');
        if (v.engine) hist.push({ type: 'engine_spec', engine: v.engine });
      }
      if (s.apply.gearbox) {
        v.gearbox = String(s.values.gearbox || '').trim();
        hist = hist.filter(h => h && h.type !== 'gearbox_spec');
        if (v.gearbox) hist.push({ type: 'gearbox_spec', gearbox: v.gearbox });
      }
      if (s.apply.length) v.length = String(s.values.length || '').trim();
      if (s.apply.capacity) v.capacity = String(s.values.capacity || '').trim();
      if (s.apply.doors) v.doors = String(s.values.doors || '').trim();
      if (s.apply.livery) v.livery = String(s.values.livery || '').trim();
      if (s.apply.deliveryDate) v.deliveryDate = String(s.values.deliveryDate || '').trim();
      if (s.apply.serviceDate) {
        const d = String(s.values.serviceDate || '').trim();
        v.serviceDate = d;
        v.inServiceDate = d;
      }

      // Block 3: Features + SIV & Girouettes
      if (s.apply.features) {
        const incoming = (s.values.features || []).map(x => String(x || '').trim()).filter(Boolean);
        if (s.modes.features === 'append') {
          const existing = Array.isArray(orig.features || orig.equipments) ? [...(orig.features || orig.equipments)] : [];
          incoming.forEach(f => { if (!existing.includes(f)) existing.push(f); });
          v.features = existing;
          v.equipments = existing;
        } else {
          v.features = [...incoming];
          v.equipments = [...incoming];
        }
      }
      if (s.apply.siv || s.apply.girouettes) {
        const prevPInfo = orig.passengerInfo || hist.find(h => h && h.type === 'passenger_info') || {};
        const nextSiv = s.apply.siv ? String(s.values.siv || '').trim() : String(prevPInfo.siv || '').trim();
        const prevGir = Array.isArray(prevPInfo.girouettes) ? prevPInfo.girouettes.map(g => ({ ...g })) : [];
        let nextGir = prevGir;
        if (s.apply.girouettes) {
          const incomingGir = (s.values.girouettes || []).filter(g => g && (g.position || g.label || g.style)).map(g => ({
            position: String(g.position || 'Girouette frontale').trim(),
            label: String(g.label || '').trim(),
            style: String(g.style || '').trim()
          }));
          nextGir = s.modes.girouettes === 'append' ? [...prevGir, ...incomingGir] : incomingGir;
        }
        hist = hist.filter(h => h && h.type !== 'passenger_info');
        if (nextSiv || nextGir.length > 0) {
          v.passengerInfo = { siv: nextSiv, girouettes: nextGir };
          hist.push({ type: 'passenger_info', siv: nextSiv, girouettes: nextGir });
        } else {
          delete v.passengerInfo;
        }
      }

      // Block 4: Line assignments & Notes
      if (s.apply.lines && typeof buildLineAssignmentsPayload === 'function') {
        const combined = s.modes.lines === 'append' && typeof getVehicleParsedAssignments === 'function'
          ? [...cloneLineAssignmentItems(getVehicleParsedAssignments(orig)), ...cloneLineAssignmentItems(s.values.lines)]
          : cloneLineAssignmentItems(s.values.lines);
        const payload = buildLineAssignmentsPayload(combined);
        v.lines = payload.lines;
        hist = hist.filter(h => h && h.type !== 'line_assignments_meta');
        if (payload.assignmentMetaItems.length > 0) {
          hist.push({ type: 'line_assignments_meta', items: payload.assignmentMetaItems });
        }
      }
      if (s.apply.notes) {
        const incomingNote = String(s.values.notes || '').trim();
        if (s.modes.notes === 'append' && orig.notes) {
          v.notes = incomingNote ? `${String(orig.notes).trim()}\n${incomingNote}` : orig.notes;
        } else {
          v.notes = incomingNote;
        }
      }

      hist.push({ type: 'last_modified', at: nowIso });
      v.history = hist;
      v.updated_at = nowIso;

      fleetData[idx] = v;
      modifiedVehicles.push(v);
    });

    // Save to Supabase in small parallel batches of 5 for speed + reliability
    if (typeof saveVehicleToSupabase === 'function' && modifiedVehicles.length > 0) {
      const BATCH = 5;
      for (let i = 0; i < modifiedVehicles.length; i += BATCH) {
        const slice = modifiedVehicles.slice(i, i + BATCH);
        if (statusEl) {
          statusEl.textContent = `Enregistrement Supabase : ${Math.min(i + slice.length, modifiedVehicles.length)} / ${modifiedVehicles.length} bus...`;
        }
        await Promise.all(slice.map(veh => saveVehicleToSupabase(veh)));
      }
    }

    cacheAdminJsonSafe('histo14_fleet_data', fleetData);
    if (typeof renderFleet === 'function') renderFleet();
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('bulk_edit', 'vehicle', `Modification en masse (${modifiedVehicles.length} bus)`, [
        { field: 'Champs modifiés', from: '', to: activeFields.join(', ') }
      ]);
    }

    if (typeof showToast === 'function') {
      showToast(`${modifiedVehicles.length} bus modifiés avec succès !`, 'check-circle-2');
    }
    vehicleAdminSubView = 'list';
    renderAdminModalContent();
  } finally {
    s.isApplying = false;
    if (btn) btn.disabled = s.selectedIds.size === 0;
  }
}

function startNewVehicleForm() {
  editingVehicleId = null;
  editingVehicleHistoryIdx = null;
  tempVehicleFeatures = ['Climatisation intégrale', 'Accès PMR / Rampe UFR motorisée', 'Prises de recharge USB passagers'];
  tempVehicleHistory = [{ date: new Date().toISOString().split('T')[0], event: 'Mise en service.' }];
  tempVehicleLineAssignments = [{ lines: 'L1', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false }];
  tempVehiclePastOperators = [];
  tempVehicleCurrentOpPeriod = '';
  tempVehicleExtraPhotos = [];
  tempMainPhotoMeta = { line: '', date: '', network: '', info: '', author: '' };
  showLineAssignmentsCopyPanel = false;
  showLineAssignmentsImportPanel = false;
  lineAssignmentsImportSearch = '';
  lineAssignmentsCopySearch = '';
  selectedCopyTargetVehicleIds = new Set();
  showOperatorsCopyPanel = false;
  showOperatorsImportPanel = false;
  operatorsImportSearch = '';
  operatorsCopySearch = '';
  selectedOpCopyTargetVehicleIds = new Set();
  tempVehicleEngine = '';
  tempVehicleGearbox = '';
  tempVehicleBattery = '';
  tempVehicleVin = '';
  tempVehicleAltNumbers = [];
  tempVehiclePassengerInfo = { siv: '', girouettes: [] };
  tempVehicleReformInfo = { date: '', note: '' };
  vehicleAdminSubView = 'form';
  renderAdminModalContent();
}

function startEditVehicle(id) {
  editingVehicleId = id;
  loadVehicleForEdit(id);
  vehicleAdminSubView = 'form';
  renderAdminModalContent();
}

function getVehicleFormHtml(editId = null, presets = null) {
  if (!presets) presets = getPresets();
  let v = null;
  if (editId) {
    v = fleetData.find(item => item.id === editId || item.number === editId);
  }

  const isEditing = !!v;

  let currentBrand = v ? (v.brand || '') : '';
  let currentModelOnly = v ? v.model : '';

  if (v && !currentBrand) {
    for (const b of presets.brands) {
      if (v.model && v.model.startsWith(b)) {
        currentBrand = b;
        currentModelOnly = v.model.replace(b, '').trim();
        break;
      }
    }
  }

  const safeOnSubmitId = String(editId || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `
    <form id="add-vehicle-form" novalidate onsubmit="handleSaveVehicle(event, '${safeOnSubmitId}')" class="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
      
      <!-- Top Action Navigation -->
      <div class="flex items-center justify-between bg-slate-100 dark:bg-slate-800/80 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
        <button type="button" onclick="vehicleAdminSubView = 'list'; renderAdminModalContent();" class="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-600 flex items-center gap-1.5">
          <i data-lucide="arrow-left" class="w-4 h-4"></i> Retour à la liste des véhicules
        </button>
        <span class="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
          ${isEditing ? `Modification Fiche Véhicule N° ${v.number}` : '+ Création d\'un nouveau véhicule'}
        </span>
      </div>

      <!-- 1. IDENTITÉ & EXPLOITANT -->
      ${(() => {
        const isFormActif = !v || (typeof isVehicleActiveStatus === 'function' ? isVehicleActiveStatus(v.status) : v.status === 'Actuel');
        const curStatusVal = v ? (v.status || 'Actuel') : 'Actuel';
        const curNetworkVal = v ? (v.network || 'Twisto') : 'Twisto';
        return `
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="tag" class="w-4 h-4 text-emerald-600"></i> 1. Identité & Exploitation
        </h4>


        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Réseau de transport *</label>
            <input type="text" id="adm-network" list="presets-networks-list" required value="${escapeMagAttr(curNetworkVal)}" placeholder="ex: Twisto, Astuce, Fil Bleu..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-bold text-emerald-600 dark:text-emerald-400" />
            <datalist id="presets-networks-list">
              ${(presets.networks || []).map(net => `<option value="${escapeMagAttr(net)}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Numéro de Parc principal *</label>
            <input type="text" id="adm-number" required value="${v ? escapeMagAttr(v.number) : ''}" placeholder="ex: 5290 ou 206" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono font-bold" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Statut *</label>
            <select id="adm-status" onchange="handleVehicleStatusChange(this.value)" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold">
              <option value="Actuel" ${isFormActif ? 'selected' : ''}>En Service (Actif)</option>
              <option value="Réformé" ${curStatusVal === 'Réformé' ? 'selected' : ''}>Réformé (Hors service)</option>
              <option value="Cédé" ${curStatusVal === 'Cédé' ? 'selected' : ''}>Cédé / Vendu à un tiers</option>
              <option value="Préservé" ${curStatusVal === 'Préservé' ? 'selected' : ''}>Préservé (Collection)</option>
            </select>
          </div>
        </div>

        <!-- Autres numéros de parc (optionnel) -->
        <div class="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <span class="text-xs font-bold text-slate-600 dark:text-slate-300">Autres numéros de parc (si le véhicule a plusieurs numéros)</span>
            <button type="button" onclick="addAltNumberRow()" class="px-2.5 py-1 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] font-bold transition">+ Ajouter un N° de parc</button>
          </div>
          <div id="adm-alt-numbers-container" class="space-y-2">
            ${renderAltNumbersRowsHtml()}
          </div>
        </div>

        <!-- Info réforme / hors service -->
        <div id="adm-reform-box" class="${isFormActif ? 'hidden' : ''} p-3 bg-red-50/80 dark:bg-red-950/30 rounded-xl border border-red-200 dark:border-red-900/60 space-y-2.5">
          <div class="flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-300">
            <i data-lucide="archive" class="w-4 h-4"></i>
            <span>Véhicule hors service : les champs "actuels" ci-dessous deviennent facultatifs et l'événement sera affiché dans l'historique.</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label class="block text-[11px] font-bold text-red-700 dark:text-red-300 mb-1">Date de réforme / retrait</label>
              <input type="date" id="adm-reform-date" value="${escapeMagAttr(tempVehicleReformInfo.date || '')}" class="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-lg outline-none focus:ring-2 focus:ring-red-500" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[11px] font-bold text-red-700 dark:text-red-300 mb-1">Précision / Motif (optionnel)</label>
              <input type="text" id="adm-reform-note" value="${escapeMagAttr(tempVehicleReformInfo.note || '')}" placeholder="ex: Retiré suite à l'arrivée des Urbanway GNV, ferraillé..." class="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-lg outline-none focus:ring-2 focus:ring-red-500" />
            </div>
          </div>
        </div>


        <div class="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2.5">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <span class="text-xs font-bold text-slate-700 dark:text-slate-300">Exploitant, Dépôt &amp; Anciens exploitants</span>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button type="button" onclick="toggleOperatorsImportPanel()" class="px-2.5 py-1 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg text-[11px] font-bold transition flex items-center gap-1" title="Récupérer l'exploitant, le dépôt et les anciens exploitants depuis un autre véhicule">
                <i data-lucide="download" class="w-3 h-3"></i> Importer d'un bus
              </button>
              <button type="button" onclick="toggleOperatorsCopyPanel()" class="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-[11px] font-bold transition flex items-center gap-1" title="Copier l'exploitant, le dépôt et les anciens exploitants vers d'autres véhicules">
                <i data-lucide="copy" class="w-3 h-3"></i> Copier vers d'autres bus
              </button>
            </div>
          </div>
          <div id="adm-operators-import-panel">
            ${renderOperatorsImportPanelHtml()}
          </div>
          <div id="adm-operators-copy-panel">
            ${renderOperatorsCopyPanelHtml(editId)}
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label id="adm-operator-label" class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">${isFormActif ? 'Exploitant actuel *' : 'Dernier exploitant (optionnel)'}</label>
            <input type="text" id="adm-operator" list="presets-operators-list" ${isFormActif ? 'required' : ''} value="${v ? escapeMagAttr(v.operator || '') : 'Keolis Caen la mer'}" placeholder="Sélectionnez ou tapez l'exploitant" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-operators-list">
              ${presets.operators.map(o => `<option value="${escapeMagAttr(o)}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <label id="adm-depot-label" class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">${isFormActif ? 'Dépôt actuel' : 'Dernier dépôt (optionnel)'}</label>
            <input type="text" id="adm-depot" value="${v ? escapeMagAttr(v.depot || '') : 'Dépôt d\'Hérouville Sphère'}" placeholder="${isFormActif ? 'ex: Dépôt d\'Hérouville Sphère' : 'Facultatif si réformé'}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>

          <div>
            <label id="adm-operator-period-label" class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">${isFormActif ? 'Période (exploitant actuel)' : 'Période (dernier exploitant)'}</label>
            <input type="text" id="adm-operator-period" value="${escapeMagAttr(tempVehicleCurrentOpPeriod || '')}" placeholder="ex: Depuis Avril 2026" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
        </div>

        <!-- Anciens exploitants & dépôts -->
        <div class="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-red-600 dark:text-red-400">Anciens exploitants & dépôts (affichés en rouge)</span>
            <button type="button" onclick="addPastOperatorRow()" class="px-2.5 py-1 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg text-[11px] font-bold transition">+ Ajouter un ancien exploitant</button>
          </div>
          <div id="adm-past-operators-container" class="space-y-2">
            ${renderPastOperatorsRowsHtml()}
          </div>
        </div>
      </div>
        `;
      })()}

      <!-- 2. FICHE TECHNIQUE & MOTORISATION -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="wrench" class="w-4 h-4 text-emerald-600"></i> 2. Fiche Technique & Motorisation
        </h4>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Marque / Constructeur *</label>
            <input type="text" id="adm-brand" list="presets-brands-list" required value="${currentBrand || (v ? v.brand || '' : '')}" placeholder="ex: Iveco Bus, Heuliez, Mercedes-Benz, Alstom" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-brands-list">
              ${presets.brands.map(b => `<option value="${b}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Modèle du Véhicule *</label>
            <input type="text" id="adm-model" list="presets-models-list" required value="${currentModelOnly || (v ? v.model : '')}" placeholder="ex: Urbanway 12 GNV, Citadis 302" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-models-list">
              ${presets.models.map(m => `<option value="${m}"></option>`).join('')}
            </datalist>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Type de matériel (choix ou saisie libre)</label>
            <input type="text" id="adm-type" list="presets-types-list" value="${escapeMagAttr(v ? (v.type || 'Bus Standard (12m)') : 'Bus Standard (12m)')}" placeholder="ex: Bus Standard (12m), Bus Articulé (18m), Minibus..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-types-list">
              ${(presets.vehicleTypes || []).map(vt => `<option value="${escapeMagAttr(vt)}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Énergie / Motorisation (choix ou saisie libre)</label>
            <input type="text" id="adm-energy" list="presets-energies-list" value="${v ? escapeMagAttr(v.energy || 'Gaz Naturel (BioGNV)') : 'Gaz Naturel (BioGNV)'}" placeholder="ex: Diesel Euro V, Électrique batterie, Caténaire..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-energies-list">
              ${(presets.energies || []).map(en => `<option value="${escapeMagAttr(en)}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Batterie (optionnel)</label>
            <input type="text" id="adm-battery" list="presets-batteries-list" value="${(tempVehicleBattery || '').replace(/"/g, '&quot;')}" placeholder="ex: LFP 350 kWh, Forsee Power..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-batteries-list">
              ${(presets.batteries || []).map(bat => `<option value="${bat}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Type de moteur</label>
            <input type="text" id="adm-engine" list="presets-engines-list" value="${(tempVehicleEngine || '').replace(/"/g, '&quot;')}" placeholder="ex: Cursor 8, 1.5 dCi, OM 936..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-engines-list">
              ${(presets.engines || []).map(eng => `<option value="${eng}"></option>`).join('')}
            </datalist>
          </div>

          <div class="lg:col-span-2">
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Boîte de vitesses</label>
            <input type="text" id="adm-gearbox" list="presets-gearboxes-list" value="${(tempVehicleGearbox || '').replace(/"/g, '&quot;')}" placeholder="ex: ZF EcoLife, Voith DIWA.6..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
            <datalist id="presets-gearboxes-list">
              ${(presets.gearboxes || []).map(gbx => `<option value="${gbx}"></option>`).join('')}
            </datalist>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Immatriculation</label>
            <input type="text" id="adm-registration" value="${v ? v.plate || v.registration || '' : ''}" placeholder="ex: GL-920-TR (14)" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Longueur</label>
            <input type="text" id="adm-length" value="${v ? v.length || '' : '12 mètres'}" placeholder="ex: 12 mètres ou 18 mètres" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Capacité passagers</label>
            <input type="text" id="adm-capacity" value="${v ? v.capacity || '' : '102 places'}" placeholder="ex: 102 places (dont 28 assises)" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Portes</label>
            <input type="text" id="adm-doors" value="${v ? v.doors || '' : '3 portes'}" placeholder="ex: 3 portes ou 4 portes" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Numéro Châssis (VIN)</label>
            <input type="text" id="adm-vin" value="${(tempVehicleVin || '').replace(/"/g, '&quot;')}" placeholder="ex: VNE-TWISTO-5200" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-mono" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Livrée extérieure</label>
            <input type="text" id="adm-livery" value="${v ? v.livery || '' : 'Twisto 2026'}" placeholder="ex: Twisto 2026, Twisto Tram 2019" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date de Livraison</label>
            <input type="date" id="adm-delivery-date" value="${normalizeDateInputValue(v ? v.deliveryDate : '')}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Mise en Service *</label>
            <input type="date" id="adm-service-date" required value="${v ? (normalizeDateInputValue(v.inServiceDate || v.serviceDate) || new Date().toISOString().split('T')[0]) : new Date().toISOString().split('T')[0]}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
          </div>
        </div>
      </div>

      <!-- 3. ÉQUIPEMENTS & CONFORT -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex items-center justify-between">
          <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="check-circle" class="w-4 h-4 text-emerald-600"></i> 3. Équipements & Confort
          </h4>
          <span class="text-xs text-emerald-600 font-bold" id="features-count-badge">${tempVehicleFeatures.length} équipement(s)</span>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Équipements standards rapides :</label>
          <div class="flex flex-wrap gap-1.5">
            ${presets.standardFeatures.map(feat => {
              const isChecked = tempVehicleFeatures.includes(feat);
              return `
                <button type="button" onclick="toggleVehicleFeature('${feat}')" class="px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 border ${isChecked ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100'}">
                  <i data-lucide="${isChecked ? 'check' : 'plus'}" class="w-3.5 h-3.5"></i> ${feat}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
          <input type="text" id="new-custom-feature-input" placeholder="Ajouter un équipement personnalisé..." class="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
          <button type="button" onclick="handleAddCustomFeature()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition shadow-sm">
            <i data-lucide="plus" class="w-4 h-4"></i> Ajouter
          </button>
        </div>

        <div id="active-features-container" class="flex flex-wrap gap-1.5 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 min-h-[45px]">
          ${tempVehicleFeatures.map(f => `
            <span class="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-semibold">
              <i data-lucide="check" class="w-3 h-3 text-emerald-600"></i> ${f}
              <button type="button" onclick="removeVehicleFeature('${f}')" class="text-slate-400 hover:text-red-500 ml-1">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </span>
          `).join('')}
        </div>

        <!-- Informations Voyageurs : SIV & Girouettes -->
        <div class="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h5 class="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <i data-lucide="monitor" class="w-4 h-4 text-emerald-600"></i> Informations voyageurs (SIV &amp; Girouettes)
              </h5>
              <p class="text-[11px] text-slate-400">Configurez le SIV et plusieurs types de girouettes (LED orange, blanche, polychrome, à pastilles...).</p>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button type="button" onclick="applyDefaultGirouetteSet('orange')" class="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-[11px] font-bold transition">+ Pack LED Orange</button>
              <button type="button" onclick="applyDefaultGirouetteSet('white')" class="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] font-bold transition">+ Pack LED Blanche</button>
              <button type="button" onclick="applyDefaultGirouetteSet('unified')" class="px-2.5 py-1 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg text-[11px] font-bold transition">+ Tout-en-1 (F/L/A)</button>
              <button type="button" onclick="addGirouetteRow()" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition">+ Ajouter une girouette</button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <label class="sm:col-span-3 text-xs font-bold text-slate-600 dark:text-slate-300">SIV / Écrans TFT (Informations voyageurs)</label>
            <input type="text" id="adm-siv" list="presets-sivs-list" value="${escapeMagAttr(tempVehiclePassengerInfo.siv || '')}" oninput="tempVehiclePassengerInfo.siv = this.value" placeholder="ex: Écran LCD, Écran TFT, Bandeau LED..." class="sm:col-span-9 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
            <datalist id="presets-sivs-list">
              ${(presets.sivs || []).map(s => `<option value="${escapeMagAttr(s)}"></option>`).join('')}
            </datalist>
          </div>

          <datalist id="presets-girouette-positions-list">
            ${(presets.girouettePositions || getDefaultPresets().girouettePositions || []).map(pos => `<option value="${escapeMagAttr(pos)}"></option>`).join('')}
          </datalist>

          <datalist id="presets-girouettes-list">
            ${(presets.girouettes || []).map(g => `<option value="${escapeMagAttr(g)}"></option>`).join('')}
          </datalist>

          <div id="adm-girouettes-container" class="space-y-2">
            ${renderGirouettesRowsHtml()}
          </div>
        </div>
      </div>

      <!-- 4. HISTORIQUE CHRONOLOGIQUE -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex items-center justify-between">
          <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="history" class="w-4 h-4 text-emerald-600"></i> 4. Historique Chronologique
          </h4>
          <span class="text-xs text-emerald-600 font-bold" id="history-count-badge">${tempVehicleHistory.length} événement(s)</span>
        </div>

        <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Ajouter un événement :</label>
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input type="date" id="new-history-date" value="${new Date().toISOString().split('T')[0]}" class="sm:col-span-3 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            <input type="text" id="new-history-period" placeholder="Période / vacation (opt. : Sept. 2022 - Mai 2024)" class="sm:col-span-4 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            <input type="text" id="new-history-event" placeholder="ex: Rénovation intérieure, changement de livrée..." class="sm:col-span-5 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div class="flex justify-end pt-1">
            <button type="button" onclick="handleAddHistoryEvent()" class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition shadow-sm">
              <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i> Insérer cet événement
            </button>
          </div>
        </div>

        <!-- Ajout rapide Transfert de réseau avec période de vacation -->
        <div class="p-3 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-900/60 space-y-2">
          <label class="block text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <i data-lucide="arrow-left-right" class="w-3.5 h-3.5"></i> Ajouter un transfert de réseau (avec période de vacation) :
          </label>
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input type="text" id="new-transfer-from" list="presets-networks-list" value="${escapeMagAttr((tempVehicleAltNumbers[0] && tempVehicleAltNumbers[0].label) || '')}" placeholder="Réseau d'origine (ex: Twisto)" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none focus:ring-2 focus:ring-amber-500 font-semibold" />
            <input type="text" id="new-transfer-to" list="presets-networks-list" value="${escapeMagAttr(v ? (v.network || '') : '')}" placeholder="Vers réseau (ex: Fil Bleu (Tours))" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none focus:ring-2 focus:ring-amber-500 font-semibold" />
            <input type="text" id="new-transfer-period" value="${escapeMagAttr((tempVehicleAltNumbers[0] && tempVehicleAltNumbers[0].period) || '')}" placeholder="Période vacation (ex: Depuis Nov. 2024)" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none focus:ring-2 focus:ring-amber-500" />
            <input type="date" id="new-transfer-date" value="" class="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none focus:ring-2 focus:ring-amber-500" title="Date précise (optionnel)" />
          </div>
          <div class="flex justify-end">
            <button type="button" onclick="handleAddTransferHistoryEvent()" class="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition shadow-sm">
              <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i> Ajouter le transfert à l'historique
            </button>
          </div>
        </div>

        <div id="active-history-container" class="space-y-2 max-h-60 overflow-y-auto">
          ${renderVehicleHistoryItemsHtml()}
        </div>
      </div>

      <!-- 5. AFFECTATIONS ET NOTES -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="route" class="w-4 h-4 text-emerald-600"></i> 5. Affectations de Lignes & Notes
        </h4>

        <!-- Affectations de lignes (Actuelles en vert / Anciennes en rouge) -->
        <div class="space-y-2">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Affectations de lignes (Actuelles en vert, Anciennes en rouge)</label>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button type="button" onclick="toggleLineAssignmentsImportPanel()" class="px-2.5 py-1 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg text-[11px] font-bold transition flex items-center gap-1" title="Récupérer les affectations d'un autre véhicule (ex: bus 171)">
                <i data-lucide="download" class="w-3 h-3"></i> Importer d'un bus
              </button>
              <button type="button" onclick="toggleLineAssignmentsCopyPanel()" class="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-[11px] font-bold transition flex items-center gap-1" title="Copier ces affectations vers d'autres véhicules qui font la même chose">
                <i data-lucide="copy" class="w-3 h-3"></i> Copier vers d'autres bus
              </button>
              <button type="button" onclick="addLineAssignmentRow()" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[11px] font-bold transition">+ Ajouter une affectation</button>
            </div>
          </div>
          <div id="adm-line-assign-import-panel">
            ${renderLineAssignmentsImportPanelHtml()}
          </div>
          <div id="adm-line-assign-copy-panel">
            ${renderLineAssignmentsCopyPanelHtml(editId)}
          </div>
          <div id="adm-line-assignments-container" class="space-y-2">
            ${renderLineAssignmentsRowsHtml()}
          </div>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Notes & Observations particulières</label>
          <textarea id="adm-notes" rows="2" placeholder="Observations particulières sur le véhicule..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none">${v ? v.notes || '' : ''}</textarea>
        </div>
      </div>

      <!-- 6. GALERIE PHOTOS DU VÉHICULE (Copyright & Ligne) -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="camera" class="w-4 h-4 text-emerald-600"></i> 6. Photos du Véhicule (&copy; Photographe &amp; Ligne)
          </h4>
          <div class="flex items-center gap-2 flex-wrap">
            <button type="button" onclick="clearVehicleMainPhoto()" class="px-3 py-1.5 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-xl text-xs font-bold transition flex items-center gap-1" title="Retirer la photo principale pour laisser le véhicule sans photo">
              <i data-lucide="image-off" class="w-3.5 h-3.5"></i> Aucune photo
            </button>
            <button type="button" onclick="addExtraPhotoRow()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-sm">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> + Ajouter une photo
            </button>
          </div>
        </div>

        ${(() => {
          const rawMainUrl = v ? (v.photo || (v.photos && v.photos[0] ? v.photos[0].url : '') || '') : '';
          const cleanMainUrl = rawMainUrl && !rawMainUrl.includes('no-photo-bus-tram.jpg') ? rawMainUrl : '';
          const galleryMatch = (cleanMainUrl && typeof galleryData !== 'undefined' && Array.isArray(galleryData))
            ? galleryData.find(g => g && g.url === cleanMainUrl)
            : null;
          const resolvedAuthor = v
            ? (cleanMainUrl
                ? (v.photoAuthor || tempMainPhotoMeta.author || (v.photos && v.photos[0] ? v.photos[0].author : '') || (galleryMatch && galleryMatch.author) || '')
                : (v.photoAuthor || tempMainPhotoMeta.author || ''))
            : '';
          return `
            <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border-2 border-emerald-500/60 dark:border-emerald-500/50 space-y-2.5 shadow-sm">
              <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
                  <i data-lucide="star" class="w-3 h-3 fill-emerald-500 text-emerald-500"></i> Photo principale actuelle
                </span>
                <span class="text-[10px] text-slate-400">Cliquez sur l'étoile d'une photo ci-dessous pour la mettre en principale</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div class="sm:col-span-5">
                  <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Photo principale (optionnelle — URL, PC ou vide)</label>
                  <div class="flex gap-1.5 items-center">
                    <input type="text" id="adm-photo" value="${cleanMainUrl.replace(/"/g, '&quot;')}" oninput="previewPhoto('adm-photo-preview', this.value)" placeholder="Laisser vide = aucune photo" class="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none" />
                    <label class="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap" title="Importer une image depuis votre PC">
                      <i data-lucide="upload" class="w-3.5 h-3.5 text-emerald-600"></i> PC
                      <input type="file" accept="image/*" class="hidden" onchange="handleLocalPhotoUpload(this, 'main')" />
                    </label>
                    <div id="adm-photo-preview" class="w-10 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden flex-shrink-0 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                      ${cleanMainUrl ? `<img src="${cleanMainUrl}" class="w-full h-full object-cover" />` : '<i data-lucide="image-off" class="w-4 h-4"></i>'}
                    </div>
                  </div>
                </div>
                <div class="sm:col-span-3">
                  <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">&copy; Photographe</label>
                  <input type="text" id="adm-author" value="${escapeMagAttr(resolvedAuthor)}" placeholder="Nom du photographe (optionnel)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Ligne (logo auto)</label>
                  <input type="text" id="adm-photo-line" value="${escapeMagAttr(tempMainPhotoMeta.line || '')}" placeholder="ex: 1, T1, 12" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Date</label>
                  <input type="date" id="adm-photo-date" value="${normalizeDateInputValue(tempMainPhotoMeta.date || '')}" class="w-full px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                ${buildPhotoLinePickerHtml({ inputId: 'adm-photo-line', networkInputId: 'adm-photo-network', lineValue: tempMainPhotoMeta.line || '', networkValue: tempMainPhotoMeta.network || (v && v.network) || '', pickerKey: 'veh-main' })}
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div class="sm:col-span-4">
                  <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Réseau sur la photo (optionnel)</label>
                  <input type="text" id="adm-photo-network" list="presets-networks-list" value="${escapeMagAttr(tempMainPhotoMeta.network || '')}" placeholder="Par défaut : réseau du véhicule" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
                <div class="sm:col-span-8">
                  <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Infos complémentaires sur la photo (lieu, girouette, contexte...)</label>
                  <input type="text" id="adm-photo-info" value="${escapeMagAttr(tempMainPhotoMeta.info || '')}" placeholder="ex: Vu à Caen Théâtre sur la Liane 1, girouette spéciale..." class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
              </div>
            </div>
          `;
        })()}

        <div id="adm-extra-photos-container" class="space-y-2">
          ${renderExtraPhotosRowsHtml()}
        </div>

        <label class="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 cursor-pointer select-none">
          <input type="checkbox" id="adm-photo-sync-gallery" checked class="w-4 h-4 rounded accent-emerald-600" />
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Connecter et publier automatiquement les photos ajoutées dans la <strong>Galerie</strong> du site
          </span>
        </label>
      </div>

      <!-- FOOTER ACTIONS -->
      <div class="pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 sticky bottom-0 z-20 bg-white dark:bg-slate-900 py-2">
        <div>
          ${isEditing ? `
            <button type="button" onclick="handleDeleteVehicle('${v.id}')" class="px-3 py-2 bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 hover:bg-red-200 rounded-xl text-xs font-bold flex items-center gap-1 transition">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Supprimer ce véhicule
            </button>
          ` : ''}
        </div>

        <div class="flex items-center gap-2">
          <button type="button" onclick="vehicleAdminSubView = 'list'; renderAdminModalContent();" class="px-4 py-2 text-slate-500 hover:text-slate-700 text-xs font-semibold">
            Annuler
          </button>
          <button type="submit" id="adm-vehicle-save-btn" class="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-wait text-white rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-lg shadow-emerald-600/25 cursor-pointer">
            <i data-lucide="${isEditing ? 'save' : 'plus-circle'}" class="w-4 h-4"></i>
            <span>${isEditing ? 'Enregistrer les modifications' : 'Ajouter au parc'}</span>
          </button>
        </div>
      </div>
    </form>
  `;
}

function toggleVehicleFeature(feature) {
  if (tempVehicleFeatures.includes(feature)) {
    tempVehicleFeatures = tempVehicleFeatures.filter(f => f !== feature);
  } else {
    tempVehicleFeatures.push(feature);
  }
  refreshVehicleFormFeatures();
}

function handleAddCustomFeature() {
  const input = document.getElementById('new-custom-feature-input');
  if (!input) return;
  const val = input.value.trim();
  if (val && !tempVehicleFeatures.includes(val)) {
    tempVehicleFeatures.push(val);
    input.value = '';
    refreshVehicleFormFeatures();
  }
}

function removeVehicleFeature(feature) {
  tempVehicleFeatures = tempVehicleFeatures.filter(f => f !== feature);
  refreshVehicleFormFeatures();
}

function refreshVehicleFormFeatures() {
  const container = document.getElementById('active-features-container');
  const countBadge = document.getElementById('features-count-badge');
  if (countBadge) countBadge.textContent = `${tempVehicleFeatures.length} équipement(s)`;

  if (container) {
    container.innerHTML = tempVehicleFeatures.map(f => `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-semibold">
        <i data-lucide="check" class="w-3 h-3 text-emerald-600"></i>
        ${f}
        <button type="button" onclick="removeVehicleFeature('${f}')" class="text-slate-400 hover:text-red-500 ml-1">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      </span>
    `).join('');
    lucide.createIcons();
  }
}

let editingVehicleHistoryIdx = null;

function renderVehicleHistoryItemsHtml() {
  if (!tempVehicleHistory || tempVehicleHistory.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic px-1">Aucun événement saisi.</p>`;
  }
  return tempVehicleHistory.map((h, idx) => {
    const isEditing = editingVehicleHistoryIdx === idx;
    if (isEditing) {
      return `
        <div class="p-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl border border-emerald-300 dark:border-emerald-700 space-y-2 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input type="date" id="edit-hist-date-${idx}" value="${escapeMagAttr(h.date || '')}" class="sm:col-span-3 px-2 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg outline-none text-xs" />
            <input type="text" id="edit-hist-period-${idx}" value="${escapeMagAttr(h.period || '')}" placeholder="Période / vacation (opt.)" class="sm:col-span-4 px-2 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg outline-none text-xs" />
            <input type="text" id="edit-hist-event-${idx}" value="${escapeMagAttr(h.event || '')}" placeholder="Description de l'événement..." class="sm:col-span-5 px-2 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg outline-none text-xs font-semibold" />
          </div>
          <div class="flex justify-end gap-1.5">
            <button type="button" onclick="cancelEditVehicleHistory()" class="px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] font-bold">Annuler</button>
            <button type="button" onclick="saveEditVehicleHistory(${idx})" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold">Enregistrer</button>
          </div>
        </div>
      `;
    }
    const isTransfer = h.type === 'transfer' || /transf[ée]r[ée]/i.test(String(h.event || ''));
    const labelStr = [h.period ? escapeMagAttr(h.period) : '', h.date ? formatDate(h.date) : ''].filter(Boolean).join(' • ');
    return `
      <div class="p-2.5 bg-white dark:bg-slate-900 rounded-xl border ${isTransfer ? 'border-amber-200 dark:border-amber-800/70' : 'border-slate-200 dark:border-slate-700'} flex items-start justify-between gap-3 text-xs">
        <div class="min-w-0 flex-1">
          <span class="font-bold ${isTransfer ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'} block font-mono">${labelStr || 'Sans date'}</span>
          <span class="text-slate-700 dark:text-slate-300 break-words">${escapeMagAttr(h.event || '')}</span>
        </div>
        <div class="flex items-center gap-1 flex-shrink-0">
          <button type="button" onclick="startEditVehicleHistory(${idx})" class="p-1 text-slate-400 hover:text-emerald-600 transition" title="Modifier">
            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" onclick="removeVehicleHistory(${idx})" class="p-1 text-slate-400 hover:text-red-500 transition" title="Supprimer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function handleAddHistoryEvent() {
  const dateInput = document.getElementById('new-history-date');
  const periodInput = document.getElementById('new-history-period');
  const eventInput = document.getElementById('new-history-event');
  if (!dateInput || !eventInput) return;

  const date = dateInput.value || '';
  const period = periodInput ? periodInput.value.trim() : '';
  const event = eventInput.value.trim();

  if (event) {
    const item = { date: date || new Date().toISOString().split('T')[0], event };
    if (period) item.period = period;
    if (/transf[ée]r[ée]/i.test(event)) item.type = 'transfer';
    tempVehicleHistory.push(item);
    tempVehicleHistory.sort((a, b) => new Date(a.date || '1900-01-01') - new Date(b.date || '1900-01-01'));
    eventInput.value = '';
    if (periodInput) periodInput.value = '';
    refreshVehicleFormHistory();
  }
}

function handleAddTransferHistoryEvent() {
  const fromEl = document.getElementById('new-transfer-from');
  const toEl = document.getElementById('new-transfer-to');
  const periodEl = document.getElementById('new-transfer-period');
  const dateEl = document.getElementById('new-transfer-date');
  const numEl = document.getElementById('adm-number');
  const netEl = document.getElementById('adm-network');

  const fromNet = (fromEl ? fromEl.value.trim() : '') || (tempVehicleAltNumbers[0] && tempVehicleAltNumbers[0].label) || '';
  const toNet = (toEl ? toEl.value.trim() : '') || (netEl ? netEl.value.trim() : '');
  const period = periodEl ? periodEl.value.trim() : '';
  const date = dateEl ? dateEl.value : '';
  const curNum = numEl ? numEl.value.trim() : '';
  const altEntry = tempVehicleAltNumbers.find(a => a.label && fromNet && a.label.toLowerCase().includes(fromNet.toLowerCase())) || tempVehicleAltNumbers[0];

  if (!toNet && !fromNet) {
    showToast('Renseignez au moins le réseau d\'origine ou de destination.');
    return;
  }

  let ev = 'Transféré';
  if (fromNet) ev += ` de ${fromNet}${altEntry && altEntry.number ? ` (N° ${altEntry.number})` : ''}`;
  if (toNet) ev += ` vers ${toNet}${curNum ? ` (N° ${curNum})` : ''}`;
  if (period) ev += ` — ${period}`;

  tempVehicleHistory.push({
    type: 'transfer',
    date: date || '',
    period: period || '',
    event: ev
  });
  if (periodEl) periodEl.value = '';
  refreshVehicleFormHistory();
  showToast('Transfert ajouté à l\'historique !');
}

function startEditVehicleHistory(index) {
  editingVehicleHistoryIdx = index;
  refreshVehicleFormHistory();
}

function cancelEditVehicleHistory() {
  editingVehicleHistoryIdx = null;
  refreshVehicleFormHistory();
}

function saveEditVehicleHistory(index) {
  const item = tempVehicleHistory[index];
  if (!item) return;
  const dEl = document.getElementById(`edit-hist-date-${index}`);
  const pEl = document.getElementById(`edit-hist-period-${index}`);
  const eEl = document.getElementById(`edit-hist-event-${index}`);
  const newEv = eEl ? eEl.value.trim() : '';
  if (!newEv) {
    showToast('Le texte de l\'événement ne peut pas être vide.');
    return;
  }
  item.date = dEl ? dEl.value : item.date;
  const newPeriod = pEl ? pEl.value.trim() : '';
  if (newPeriod) item.period = newPeriod;
  else delete item.period;
  item.event = newEv;
  if (/transf[ée]r[ée]/i.test(newEv) && !item.type) item.type = 'transfer';
  editingVehicleHistoryIdx = null;
  refreshVehicleFormHistory();
}

function removeVehicleHistory(index) {
  if (editingVehicleHistoryIdx === index) editingVehicleHistoryIdx = null;
  tempVehicleHistory.splice(index, 1);
  refreshVehicleFormHistory();
}

function refreshVehicleFormHistory() {
  const container = document.getElementById('active-history-container');
  const countBadge = document.getElementById('history-count-badge');
  if (countBadge) countBadge.textContent = `${tempVehicleHistory.length} événement(s)`;

  if (container) {
    container.innerHTML = renderVehicleHistoryItemsHtml();
    lucide.createIcons();
  }
}

function handleVehicleStatusChange(newStatus) {
  const isActif = typeof isVehicleActiveStatus === 'function' ? isVehicleActiveStatus(newStatus) : (newStatus === 'Actuel');
  const reformBox = document.getElementById('adm-reform-box');
  const opInput = document.getElementById('adm-operator');
  const opLabel = document.getElementById('adm-operator-label');
  const depotInput = document.getElementById('adm-depot');
  const depotLabel = document.getElementById('adm-depot-label');
  const opPerLabel = document.getElementById('adm-operator-period-label');
  if (reformBox) reformBox.classList.toggle('hidden', isActif);
  if (opInput) opInput.required = isActif;
  if (opLabel) opLabel.textContent = isActif ? 'Exploitant actuel *' : 'Dernier exploitant (optionnel)';
  if (depotLabel) depotLabel.textContent = isActif ? 'Dépôt actuel' : 'Dernier dépôt (optionnel)';
  if (depotInput && !isActif && depotInput.value === "Dépôt d'Hérouville Sphère") {
    depotInput.placeholder = 'Facultatif si réformé';
  }
  if (opPerLabel) opPerLabel.textContent = isActif ? 'Période (exploitant actuel)' : 'Période (dernier exploitant)';
}

function renderAltNumbersRowsHtml() {
  if (!tempVehicleAltNumbers || tempVehicleAltNumbers.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucun numéro secondaire. Utile si le véhicule possède plusieurs numéros de parc (ex: 71, ex-1042...).</p>`;
  }
  return tempVehicleAltNumbers.map((item, idx) => `
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
      <input type="text" value="${escapeMagAttr(item.number || '')}" oninput="updateAltNumberField(${idx}, 'number', this.value)" placeholder="Autre N° (ex: 71)" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-mono font-bold" />
      <input type="text" list="presets-networks-list" value="${escapeMagAttr(item.label || '')}" oninput="updateAltNumberField(${idx}, 'label', this.value)" placeholder="Réseau / Précision (ex: Twisto)" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
      <input type="text" value="${escapeMagAttr(item.period || '')}" oninput="updateAltNumberField(${idx}, 'period', this.value)" placeholder="Période vacation (ex: Sept. 2022 - Mai 2024)" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
      <button type="button" onclick="removeAltNumberRow(${idx})" class="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 transition flex items-center justify-center" title="Supprimer">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');
}

function refreshAltNumbersRows() {
  const c = document.getElementById('adm-alt-numbers-container');
  if (c) {
    c.innerHTML = renderAltNumbersRowsHtml();
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [c] });
  }
}

function addAltNumberRow() {
  tempVehicleAltNumbers.push({ number: '', label: '', period: '' });
  refreshAltNumbersRows();
}

function removeAltNumberRow(idx) {
  tempVehicleAltNumbers.splice(idx, 1);
  refreshAltNumbersRows();
}

function updateAltNumberField(idx, field, value) {
  if (tempVehicleAltNumbers[idx]) tempVehicleAltNumbers[idx][field] = value;
}

function renderGirouettesRowsHtml() {
  const list = (tempVehiclePassengerInfo && Array.isArray(tempVehiclePassengerInfo.girouettes))
    ? tempVehiclePassengerInfo.girouettes
    : [];
  if (list.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucune girouette configurée. Cliquez sur "+ Ajouter une girouette" ou choisissez un pack rapide.</p>`;
  }
  const presets = getPresets();
  const posPresets = (presets && Array.isArray(presets.girouettePositions) && presets.girouettePositions.length > 0)
    ? presets.girouettePositions
    : getDefaultPresets().girouettePositions;
  const labelPresets = (presets && Array.isArray(presets.girouettes) && presets.girouettes.length > 0)
    ? presets.girouettes
    : getDefaultPresets().girouettes;
  const styles = [
    { val: '', label: 'Auto (selon texte)' },
    { val: 'orange', label: 'LED Orange' },
    { val: 'white', label: 'LED Blanche' },
    { val: 'polychrome-orange', label: 'LED Polychrome + Orange' },
    { val: 'polychrome-white', label: 'LED Polychrome + Blanc' },
    { val: 'pastille', label: 'Pastilles (Flip-Dot)' },
    { val: 'film', label: 'Film / Bandeau' },
    { val: 'lcd', label: 'Écran LCD / TFT' }
  ];
  return list.map((g, idx) => `
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
      <div class="sm:col-span-4 flex items-center gap-1 min-w-0">
        <input type="text" list="presets-girouette-positions-list" value="${escapeMagAttr(g.position || '')}" oninput="updateGirouetteField(${idx}, 'position', this.value)" placeholder="Position (ex: Girouette frontale)" class="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold" />
        <select title="Pré-sélections de position" onchange="if(this.value){ updateGirouetteField(${idx}, 'position', this.value); refreshGirouettesRows(); }" class="w-20 flex-shrink-0 px-1.5 py-1.5 text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg outline-none cursor-pointer">
          <option value="">Pré-sél.</option>
          ${posPresets.map(p => `<option value="${escapeMagAttr(p)}" ${(g.position || '') === p ? 'selected' : ''}>${escapeMagAttr(p)}</option>`).join('')}
        </select>
      </div>
      <div class="sm:col-span-4 flex items-center gap-1 min-w-0">
        <input type="text" list="presets-girouettes-list" value="${escapeMagAttr(g.label || '')}" oninput="updateGirouetteField(${idx}, 'label', this.value)" placeholder="Type (ex: Hanover LED Oranges...)" class="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <select title="Pré-sélections de modèle" onchange="if(this.value){ updateGirouetteField(${idx}, 'label', this.value); refreshGirouettesRows(); }" class="w-20 flex-shrink-0 px-1.5 py-1.5 text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg outline-none cursor-pointer">
          <option value="">Pré-sél.</option>
          ${labelPresets.map(l => `<option value="${escapeMagAttr(l)}" ${(g.label || '') === l ? 'selected' : ''}>${escapeMagAttr(l)}</option>`).join('')}
        </select>
      </div>
      <select onchange="updateGirouetteField(${idx}, 'style', this.value); refreshGirouettesRows();" class="sm:col-span-3 px-2 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none">
        ${styles.map(s => `<option value="${s.val}" ${(g.style || '') === s.val ? 'selected' : ''}>${s.label}</option>`).join('')}
      </select>
      <button type="button" onclick="removeGirouetteRow(${idx})" class="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 transition flex items-center justify-center" title="Supprimer">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');
}

function refreshGirouettesRows() {
  const c = document.getElementById('adm-girouettes-container');
  if (c) {
    c.innerHTML = renderGirouettesRowsHtml();
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [c] });
  }
}

function addGirouetteRow(position = 'Girouette frontale', label = '', style = '') {
  if (!tempVehiclePassengerInfo) tempVehiclePassengerInfo = { siv: '', girouettes: [] };
  if (!Array.isArray(tempVehiclePassengerInfo.girouettes)) tempVehiclePassengerInfo.girouettes = [];
  const defaults = ['Girouette frontale', 'Girouette latérale', 'Girouette arrière', 'Girouette intérieure'];
  const nextPos = position || defaults[tempVehiclePassengerInfo.girouettes.length % defaults.length];
  tempVehiclePassengerInfo.girouettes.push({ position: nextPos, label, style });
  refreshGirouettesRows();
}

function removeGirouetteRow(idx) {
  if (tempVehiclePassengerInfo && Array.isArray(tempVehiclePassengerInfo.girouettes)) {
    tempVehiclePassengerInfo.girouettes.splice(idx, 1);
    refreshGirouettesRows();
  }
}

function updateGirouetteField(idx, field, value) {
  if (tempVehiclePassengerInfo && tempVehiclePassengerInfo.girouettes && tempVehiclePassengerInfo.girouettes[idx]) {
    tempVehiclePassengerInfo.girouettes[idx][field] = value;
  }
}

function applyDefaultGirouetteSet(kind) {
  if (!tempVehiclePassengerInfo) tempVehiclePassengerInfo = { siv: '', girouettes: [] };
  if (kind === 'orange') {
    if (!tempVehiclePassengerInfo.siv) tempVehiclePassengerInfo.siv = 'Écran LCD';
    tempVehiclePassengerInfo.girouettes = [
      { position: 'Girouette frontale', label: 'Hanover LED Polychromes Oranges', style: 'polychrome-orange' },
      { position: 'Girouette latérale', label: 'Hanover LED Oranges', style: 'orange' },
      { position: 'Girouette arrière', label: 'Hanover LED Oranges', style: 'orange' }
    ];
  } else if (kind === 'unified') {
    if (!tempVehiclePassengerInfo.siv) tempVehiclePassengerInfo.siv = 'Écran TFT';
    tempVehiclePassengerInfo.girouettes = [
      { position: 'Girouette frontale / latérale / arrière', label: 'Hanover Displays LED Polychromes Oranges', style: 'polychrome-orange' }
    ];
  } else {
    if (!tempVehiclePassengerInfo.siv) tempVehiclePassengerInfo.siv = 'Écran TFT';
    tempVehiclePassengerInfo.girouettes = [
      { position: 'Girouette frontale', label: 'Hanover LED Blanches', style: 'white' },
      { position: 'Girouette latérale', label: 'Hanover LED Blanches', style: 'white' },
      { position: 'Girouette arrière', label: 'Hanover LED Blanches', style: 'white' }
    ];
  }
  const sivEl = document.getElementById('adm-siv');
  if (sivEl) sivEl.value = tempVehiclePassengerInfo.siv;
  refreshGirouettesRows();
}

function renderLineAssignmentsRowsHtml() {
  if (!tempVehicleLineAssignments || tempVehicleLineAssignments.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucune affectation renseignée. Cliquez sur "+ Ajouter une affectation".</p>`;
  }
  return tempVehicleLineAssignments.map((item, idx) => {
    const bgVal = item.customBg || '#00875A';
    const txtVal = item.customText || '#FFFFFF';
    const shape = item.shape || 'square';
    const previewLabel = (item.lines || 'L1').split(/[,/]+/)[0].trim().replace(/^(Liane|Ligne)\s+/i, '') || '1';
    const shapeCls = shape === 'pill' ? 'rounded-full px-3' : (shape === 'circle' ? 'rounded-full w-7 h-7 p-0' : 'rounded-lg px-2.5');
    return `
    <div class="p-2.5 bg-white dark:bg-slate-900 rounded-xl border ${item.status === 'past' ? 'border-red-200 dark:border-red-900/60' : 'border-emerald-200 dark:border-emerald-900/60'} space-y-2">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <input type="text" value="${escapeMagAttr(item.lines || '')}" oninput="updateLineAssignmentField(${idx}, 'lines', this.value)" placeholder="Lignes (ex: C1, F1, 21)" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-bold" />
        <input type="text" list="presets-networks-list" value="${escapeMagAttr(item.network || '')}" oninput="updateLineAssignmentField(${idx}, 'network', this.value)" placeholder="Réseau (optionnel: Astuce...)" class="sm:col-span-2 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <input type="text" value="${escapeMagAttr(item.period || '')}" oninput="updateLineAssignmentField(${idx}, 'period', this.value)" placeholder="Période (ex: Depuis Avril 2026)" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <select onchange="updateLineAssignmentField(${idx}, 'status', this.value); refreshLineAssignmentsRows();" class="sm:col-span-2 px-2 py-1.5 text-xs font-bold rounded-lg border outline-none ${item.status === 'past' ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800' : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'}">
          <option value="current" ${item.status !== 'past' ? 'selected' : ''}>Actuelle (Vert)</option>
          <option value="past" ${item.status === 'past' ? 'selected' : ''}>Ancienne (Rouge)</option>
        </select>
        <div class="sm:col-span-2 flex items-center justify-end gap-1">
          <button type="button" onclick="toggleLineAssignmentCustomizer(${idx})" class="px-2 py-1.5 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 ${item.showCustomizer ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-emerald-50'}" title="Personnaliser le logo de la ligne">
            <i data-lucide="palette" class="w-3.5 h-3.5"></i> Logo
          </button>
          <button type="button" onclick="removeLineAssignmentRow(${idx})" class="p-1.5 text-slate-400 hover:text-red-600 transition flex items-center justify-center" title="Supprimer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
      ${item.showCustomizer ? `
        <div class="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-[11px]">
          <div class="sm:col-span-3 flex items-center gap-2">
            <span class="font-bold text-slate-500">Fond :</span>
            <input type="color" value="${escapeMagAttr(bgVal)}" oninput="updateLineAssignmentField(${idx}, 'customBg', this.value); refreshLineAssignmentsRows();" class="w-7 h-7 rounded border border-slate-300 cursor-pointer p-0 bg-transparent" />
            <span class="font-bold text-slate-500">Texte :</span>
            <select onchange="updateLineAssignmentField(${idx}, 'customText', this.value); refreshLineAssignmentsRows();" class="px-1.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded outline-none">
              <option value="#FFFFFF" ${txtVal.toUpperCase() === '#FFFFFF' ? 'selected' : ''}>Blanc</option>
              <option value="#0F172A" ${txtVal.toUpperCase() !== '#FFFFFF' ? 'selected' : ''}>Noir</option>
            </select>
          </div>
          <div class="sm:col-span-3 flex items-center gap-1.5">
            <span class="font-bold text-slate-500">Forme :</span>
            <select onchange="updateLineAssignmentField(${idx}, 'shape', this.value); refreshLineAssignmentsRows();" class="flex-1 px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded outline-none">
              <option value="square" ${shape === 'square' ? 'selected' : ''}>Carré arrondi</option>
              <option value="pill" ${shape === 'pill' ? 'selected' : ''}>Pilule</option>
              <option value="circle" ${shape === 'circle' ? 'selected' : ''}>Rond</option>
            </select>
          </div>
          <div class="sm:col-span-4 flex items-center gap-1">
            <input type="text" value="${escapeMagAttr(item.logoUrl || '')}" oninput="updateLineAssignmentField(${idx}, 'logoUrl', this.value)" placeholder="Logo image (URL ou PC, opt.)" class="flex-1 min-w-0 px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded outline-none" />
            <label class="px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 border border-slate-200 dark:border-slate-700 rounded font-bold cursor-pointer whitespace-nowrap" title="Importer un logo depuis le PC">
              PC
              <input type="file" accept="image/*" class="hidden" onchange="handleLocalPhotoUpload(this, 'line-logo', ${idx})" />
            </label>
          </div>
          <div class="sm:col-span-2 flex items-center justify-end gap-1.5">
            <span class="py-1 ${shapeCls} text-xs font-black inline-flex items-center justify-center min-w-[28px] shadow-sm" style="background:${bgVal};color:${txtVal};">${item.logoUrl ? `<img src="${escapeMagAttr(item.logoUrl)}" class="h-4 w-auto object-contain mr-1" />` : ''}${escapeMagAttr(previewLabel)}</span>
            <button type="button" onclick="resetLineAssignmentLogo(${idx})" class="text-[10px] text-slate-400 hover:text-red-500 underline" title="Réinitialiser le logo">Reset</button>
          </div>
        </div>
      ` : ''}
    </div>
  `;
  }).join('');
}

function buildLineAssignmentsPayload(assignmentsList) {
  const validAssignments = (assignmentsList || [])
    .filter(item => item && item.lines && item.lines.trim().length > 0);
  const lines = validAssignments.map(item => {
    const l = item.lines.trim();
    const p = (item.period || '').trim();
    if (item.status === 'past') {
      if (p) {
        const hasEndMarker = /[-–→]|\bau\b|ancien/i.test(p);
        return hasEndMarker ? `${l} (${p})` : `${l} (${p} - Ancien)`;
      }
      return `${l} (Ancien)`;
    }
    return p ? `${l} (${p})` : l;
  });
  const assignmentMetaItems = validAssignments
    .map((item, i) => ({
      raw: lines[i],
      lines: item.lines.trim(),
      network: (item.network || '').trim(),
      customBg: item.customBg || '',
      customText: item.customText || '#FFFFFF',
      shape: item.shape || 'square',
      logoUrl: (item.logoUrl || '').trim()
    }))
    .filter(m => m.network || m.customBg || m.logoUrl || (m.shape && m.shape !== 'square'));
  return { validAssignments, lines, assignmentMetaItems };
}

function cloneLineAssignmentItems(list) {
  return (list || []).map(item => ({
    lines: String((item && item.lines) || ''),
    period: String((item && item.period) || ''),
    status: (item && item.status === 'past') ? 'past' : 'current',
    network: String((item && item.network) || ''),
    customBg: String((item && item.customBg) || ''),
    customText: String((item && item.customText) || '#FFFFFF'),
    shape: String((item && item.shape) || 'square'),
    logoUrl: String((item && item.logoUrl) || ''),
    showCustomizer: false
  }));
}

function getVehicleParsedAssignments(vehicle) {
  if (!vehicle || !Array.isArray(vehicle.lines)) return [];
  const rawHistory = Array.isArray(vehicle.history) ? vehicle.history : [];
  const assignMetaEntry = rawHistory.find(h => h && h.type === 'line_assignments_meta' && Array.isArray(h.items));
  const assignMetaItems = assignMetaEntry ? assignMetaEntry.items : [];
  return vehicle.lines.map((entry, idx) => {
    const m = assignMetaItems.find(x => x && (x.raw === entry || (typeof entry === 'string' && x.lines && entry.startsWith(x.lines)))) || assignMetaItems[idx] || null;
    return parseLineAssignmentToObj(entry, m);
  });
}

function compareVehiclesByNumberAsc(a, b) {
  const numA = String((a && a.number) || '').trim();
  const numB = String((b && b.number) || '').trim();
  const parsedA = parseInt(numA.replace(/[^\d]/g, ''), 10);
  const parsedB = parseInt(numB.replace(/[^\d]/g, ''), 10);
  const hasA = Number.isFinite(parsedA);
  const hasB = Number.isFinite(parsedB);
  if (hasA && hasB && parsedA !== parsedB) return parsedA - parsedB;
  return numA.localeCompare(numB, 'fr', { numeric: true, sensitivity: 'base' });
}

function getLineAssignmentImportCandidates() {
  const q = String(lineAssignmentsImportSearch || '').trim().toLowerCase();
  const base = (typeof fleetData !== 'undefined' && Array.isArray(fleetData))
    ? fleetData.filter(v => v && Array.isArray(v.lines) && v.lines.length > 0 && v.id !== editingVehicleId)
    : [];
  const filtered = !q ? base : base.filter(v => {
    const numStr = String(v.number || '').trim().toLowerCase();
    const numNoZero = numStr.replace(/^0+/, '');
    const qNoZero = q.replace(/^0+/, '');
    return numStr.includes(q) ||
      (qNoZero && numNoZero.includes(qNoZero)) ||
      String(v.model || '').toLowerCase().includes(q) ||
      String(v.network || '').toLowerCase().includes(q);
  });
  return filtered.sort(compareVehiclesByNumberAsc);
}

function renderLineAssignmentImportOptionsHtml(candidates) {
  if (!candidates || candidates.length === 0) {
    return `<option value="">Aucun véhicule trouvé</option>`;
  }
  const q = String(lineAssignmentsImportSearch || '').trim().toLowerCase();
  const qNoZero = q.replace(/^0+/, '');
  return candidates.map(v => {
    const numStr = String(v.number || '').trim().toLowerCase();
    const numNoZero = numStr.replace(/^0+/, '');
    const isExact = q && (numStr === q || (qNoZero && numNoZero === qNoZero));
    return `<option value="${escapeMagAttr(v.id)}" ${isExact ? 'selected' : ''}>N° ${escapeMagAttr(v.number)} — ${escapeMagAttr(v.model || '')} (${escapeMagAttr(v.network || '')}) [${v.lines.slice(0, 3).join(', ')}${v.lines.length > 3 ? '...' : ''}]</option>`;
  }).join('');
}

function refreshLineAssignmentImportSelect() {
  const sel = document.getElementById('adm-import-assign-source');
  if (!sel) return;
  const candidates = getLineAssignmentImportCandidates();
  sel.innerHTML = renderLineAssignmentImportOptionsHtml(candidates);
}

function toggleLineAssignmentsImportPanel() {
  showLineAssignmentsImportPanel = !showLineAssignmentsImportPanel;
  if (showLineAssignmentsImportPanel) {
    showLineAssignmentsCopyPanel = false;
    lineAssignmentsImportSearch = '';
  }
  refreshLineAssignmentsPanels();
}

function toggleLineAssignmentsCopyPanel() {
  showLineAssignmentsCopyPanel = !showLineAssignmentsCopyPanel;
  if (showLineAssignmentsCopyPanel) showLineAssignmentsImportPanel = false;
  refreshLineAssignmentsPanels();
}

function refreshLineAssignmentsPanels() {
  const imp = document.getElementById('adm-line-assign-import-panel');
  if (imp) imp.innerHTML = renderLineAssignmentsImportPanelHtml();
  const cpy = document.getElementById('adm-line-assign-copy-panel');
  if (cpy) cpy.innerHTML = renderLineAssignmentsCopyPanelHtml(editingVehicleId);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderLineAssignmentsImportPanelHtml() {
  if (!showLineAssignmentsImportPanel) return '';
  const allCandidates = (typeof fleetData !== 'undefined' && Array.isArray(fleetData))
    ? fleetData.filter(v => v && Array.isArray(v.lines) && v.lines.length > 0 && v.id !== editingVehicleId)
    : [];
  const candidates = getLineAssignmentImportCandidates();
  return `
    <div class="p-3 bg-sky-50/80 dark:bg-sky-950/30 rounded-xl border border-sky-200 dark:border-sky-800 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-extrabold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
          <i data-lucide="download" class="w-3.5 h-3.5"></i> Importer les affectations depuis un autre véhicule
        </span>
        <button type="button" onclick="toggleLineAssignmentsImportPanel()" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">Fermer</button>
      </div>
      ${allCandidates.length === 0 ? `
        <p class="text-[11px] text-slate-500 italic">Aucun autre véhicule avec des affectations renseignées.</p>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <input type="text" id="adm-import-assign-search" value="${escapeMagAttr(lineAssignmentsImportSearch)}" oninput="lineAssignmentsImportSearch = this.value; refreshLineAssignmentImportSelect();" placeholder="Taper le N° (ex: 171)" class="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-lg outline-none focus:ring-2 focus:ring-sky-500" />
          <select id="adm-import-assign-source" class="sm:col-span-5 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-lg outline-none">
            ${renderLineAssignmentImportOptionsHtml(candidates)}
          </select>
          <button type="button" onclick="importLineAssignmentsFromVehicle('replace')" class="sm:col-span-2 px-2.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-[11px] font-bold transition">Remplacer</button>
          <button type="button" onclick="importLineAssignmentsFromVehicle('append')" class="sm:col-span-2 px-2.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-700 rounded-lg text-[11px] font-bold transition">+ Ajouter</button>
        </div>
      `}
    </div>
  `;
}

function importLineAssignmentsFromVehicle(mode = 'replace') {
  const sel = document.getElementById('adm-import-assign-source');
  if (!sel || !sel.value) return;
  const source = (fleetData || []).find(v => v && v.id === sel.value);
  if (!source) return;
  const parsed = cloneLineAssignmentItems(getVehicleParsedAssignments(source));
  if (parsed.length === 0) {
    showToast(`Le véhicule N°${source.number} n'a aucune affectation.`);
    return;
  }
  if (mode === 'append') {
    tempVehicleLineAssignments = [...(tempVehicleLineAssignments || []), ...parsed];
  } else {
    tempVehicleLineAssignments = parsed;
  }
  showLineAssignmentsImportPanel = false;
  refreshLineAssignmentsPanels();
  refreshLineAssignmentsRows();
  showToast(`${parsed.length} affectation(s) importée(s) depuis le N°${source.number} !`);
}

function getFilteredCopyTargetVehicles(currentEditId) {
  const q = String(lineAssignmentsCopySearch || '').trim().toLowerCase();
  return (typeof fleetData !== 'undefined' && Array.isArray(fleetData) ? fleetData : []).filter(v => {
    if (!v || (currentEditId && (v.id === currentEditId || v.number === currentEditId))) return false;
    if (!q) return true;
    return String(v.number || '').toLowerCase().includes(q) ||
      String(v.model || '').toLowerCase().includes(q) ||
      String(v.network || '').toLowerCase().includes(q) ||
      String(v.type || '').toLowerCase().includes(q);
  }).sort(compareVehiclesByNumberAsc);
}

function renderLineAssignmentsCopyPanelHtml(currentEditId) {
  if (!showLineAssignmentsCopyPanel) return '';
  const { validAssignments, lines } = buildLineAssignmentsPayload(tempVehicleLineAssignments);
  const filtered = getFilteredCopyTargetVehicles(currentEditId);
  const selectedCount = selectedCopyTargetVehicleIds.size;
  return `
    <div class="p-3.5 bg-amber-50/80 dark:bg-amber-950/30 rounded-xl border border-amber-300 dark:border-amber-800 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <span class="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i> Copier ces affectations vers d'autres véhicules
          </span>
          <p class="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5">
            ${validAssignments.length > 0 ? `À copier : <strong>${escapeMagAttr(lines.join(' • '))}</strong>` : '<span class="text-red-600 font-semibold">Ajoutez au moins une affectation ci-dessous avant de copier.</span>'}
          </p>
        </div>
        <button type="button" onclick="toggleLineAssignmentsCopyPanel()" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">Fermer</button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <input type="text" id="adm-copy-quick-nums" placeholder="Sélection rapide par N° (ex: 172, 173, 174 ou 172-180)" class="sm:col-span-6 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none font-mono" />
        <button type="button" onclick="selectQuickCopyTargetVehicles()" class="sm:col-span-2 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold transition">Cocher N°</button>
        <select onchange="lineAssignmentsCopyMode = this.value;" class="sm:col-span-4 px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none">
          <option value="replace" ${lineAssignmentsCopyMode === 'replace' ? 'selected' : ''}>Remplacer leurs affectations</option>
          <option value="append" ${lineAssignmentsCopyMode === 'append' ? 'selected' : ''}>Ajouter à leurs affectations</option>
        </select>
      </div>

      <div class="flex items-center justify-between gap-2 flex-wrap">
        <input type="text" value="${escapeMagAttr(lineAssignmentsCopySearch)}" oninput="lineAssignmentsCopySearch = this.value; refreshLineAssignmentsCopyVehicleList();" placeholder="Filtrer la liste (n°, modèle, réseau...)" class="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none" />
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="toggleAllFilteredCopyVehicles(true)" class="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100">Tout cocher</button>
          <button type="button" onclick="toggleAllFilteredCopyVehicles(false)" class="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100">Tout décocher</button>
        </div>
      </div>

      <div id="adm-copy-target-list" class="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1.5 bg-white dark:bg-slate-900 rounded-xl border border-amber-200/80 dark:border-amber-900/50">
        ${renderCopyTargetVehiclesItemsHtml(filtered)}
      </div>

      <div class="flex items-center justify-between gap-2 pt-1">
        <span id="adm-copy-selected-count" class="text-[11px] font-bold text-amber-800 dark:text-amber-300">${selectedCount} véhicule(s) sélectionné(s)</span>
        <button type="button" onclick="applyLineAssignmentsToSelectedVehicles()" ${validAssignments.length === 0 ? 'disabled' : ''} class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Appliquer aux véhicules cochés
        </button>
      </div>
    </div>
  `;
}

function renderCopyTargetVehiclesItemsHtml(filteredList) {
  if (!filteredList || filteredList.length === 0) {
    return `<p class="col-span-full text-[11px] text-slate-400 italic p-2 text-center">Aucun véhicule correspondant.</p>`;
  }
  return filteredList.slice(0, 120).map(v => {
    const checked = selectedCopyTargetVehicleIds.has(v.id);
    const curLines = Array.isArray(v.lines) && v.lines.length > 0 ? v.lines.slice(0, 2).join(', ') : 'Aucune';
    return `
      <label class="flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition text-xs ${checked ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-amber-300'}">
        <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleCopyTargetVehicle('${escapeMagAttr(v.id)}', this.checked)" class="w-3.5 h-3.5 accent-emerald-600 flex-shrink-0" />
        <div class="min-w-0 flex-1">
          <div class="font-bold text-slate-900 dark:text-white truncate">N° ${escapeMagAttr(v.number)} <span class="font-normal text-slate-500">• ${escapeMagAttr(v.model || '')}</span></div>
          <div class="text-[10px] text-slate-400 truncate">${escapeMagAttr(v.network || '')} • Actuel : ${escapeMagAttr(curLines)}</div>
        </div>
      </label>
    `;
  }).join('');
}

function refreshLineAssignmentsCopyVehicleList() {
  const listEl = document.getElementById('adm-copy-target-list');
  const countEl = document.getElementById('adm-copy-selected-count');
  if (listEl) {
    listEl.innerHTML = renderCopyTargetVehiclesItemsHtml(getFilteredCopyTargetVehicles(editingVehicleId));
  }
  if (countEl) {
    countEl.textContent = `${selectedCopyTargetVehicleIds.size} véhicule(s) sélectionné(s)`;
  }
}

function toggleCopyTargetVehicle(id, checked) {
  if (!id) return;
  if (checked) selectedCopyTargetVehicleIds.add(id);
  else selectedCopyTargetVehicleIds.delete(id);
  refreshLineAssignmentsCopyVehicleList();
}

function toggleAllFilteredCopyVehicles(selectAll) {
  const filtered = getFilteredCopyTargetVehicles(editingVehicleId);
  filtered.forEach(v => {
    if (selectAll) selectedCopyTargetVehicleIds.add(v.id);
    else selectedCopyTargetVehicleIds.delete(v.id);
  });
  refreshLineAssignmentsCopyVehicleList();
}

function selectQuickCopyTargetVehicles() {
  const raw = document.getElementById('adm-copy-quick-nums')?.value || '';
  const tokens = raw.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean);
  if (tokens.length === 0) return;
  const wantedNumbers = new Set();
  tokens.forEach(tok => {
    const rangeMatch = tok.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (Number.isFinite(start) && Number.isFinite(end) && Math.abs(end - start) <= 200) {
        const lo = Math.min(start, end);
        const hi = Math.max(start, end);
        for (let n = lo; n <= hi; n++) wantedNumbers.add(String(n));
      }
    } else {
      wantedNumbers.add(tok.toLowerCase());
    }
  });
  let matched = 0;
  (fleetData || []).forEach(v => {
    if (!v || (editingVehicleId && (v.id === editingVehicleId || v.number === editingVehicleId))) return;
    const numLow = String(v.number || '').trim().toLowerCase();
    const numNoZero = numLow.replace(/^0+/, '');
    if (wantedNumbers.has(numLow) || (numNoZero && wantedNumbers.has(numNoZero))) {
      selectedCopyTargetVehicleIds.add(v.id);
      matched++;
    }
  });
  refreshLineAssignmentsCopyVehicleList();
  showToast(matched > 0 ? `${matched} véhicule(s) coché(s) !` : 'Aucun numéro correspondant trouvé dans le parc.');
}

function applyLineAssignmentsToSelectedVehicles() {
  if (!requireAdminPermission('vehicle')) return;
  const sourcePayload = buildLineAssignmentsPayload(tempVehicleLineAssignments);
  if (sourcePayload.validAssignments.length === 0) {
    showToast('Renseignez au moins une affectation avant de copier.');
    return;
  }
  if (selectedCopyTargetVehicleIds.size === 0) {
    showToast('Sélectionnez au moins un véhicule cible.');
    return;
  }
  const nowIso = new Date().toISOString();
  let updatedCount = 0;
  selectedCopyTargetVehicleIds.forEach(targetId => {
    const idx = fleetData.findIndex(v => v && v.id === targetId);
    if (idx === -1) return;
    const v = fleetData[idx];
    const combinedAssignments = lineAssignmentsCopyMode === 'append'
      ? [...cloneLineAssignmentItems(getVehicleParsedAssignments(v)), ...cloneLineAssignmentItems(sourcePayload.validAssignments)]
      : cloneLineAssignmentItems(sourcePayload.validAssignments);
    const payload = buildLineAssignmentsPayload(combinedAssignments);
    const cleanedHistory = (Array.isArray(v.history) ? v.history : [])
      .filter(h => h && h.type !== 'line_assignments_meta' && h.type !== 'last_modified');
    cleanedHistory.push({ type: 'last_modified', at: nowIso });
    if (payload.assignmentMetaItems.length > 0) {
      cleanedHistory.push({ type: 'line_assignments_meta', items: payload.assignmentMetaItems });
    }
    fleetData[idx] = {
      ...v,
      lines: payload.lines,
      history: cleanedHistory,
      updated_at: nowIso
    };
    if (typeof saveVehicleToSupabase === 'function') {
      saveVehicleToSupabase(fleetData[idx]);
    }
    updatedCount++;
  });
  if (updatedCount > 0) {
    cacheAdminJsonSafe('histo14_fleet_data', fleetData);
    if (typeof renderFleet === 'function') renderFleet();
    showLineAssignmentsCopyPanel = false;
    selectedCopyTargetVehicleIds = new Set();
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('copy', 'vehicle', `Affectations copiées (${updatedCount} bus)`, [
        { field: 'Mode', from: '', to: lineAssignmentsCopyMode === 'append' ? 'Ajout' : 'Remplacement' }
      ]);
    }
    refreshLineAssignmentsPanels();
    showToast(`Affectations copiées vers ${updatedCount} véhicule(s) !`);
  }
}

function toggleLineAssignmentCustomizer(idx) {
  if (!tempVehicleLineAssignments[idx]) return;
  tempVehicleLineAssignments[idx].showCustomizer = !tempVehicleLineAssignments[idx].showCustomizer;
  refreshLineAssignmentsRows();
}

function resetLineAssignmentLogo(idx) {
  if (!tempVehicleLineAssignments[idx]) return;
  tempVehicleLineAssignments[idx].customBg = '';
  tempVehicleLineAssignments[idx].customText = '#FFFFFF';
  tempVehicleLineAssignments[idx].shape = 'square';
  tempVehicleLineAssignments[idx].logoUrl = '';
  refreshLineAssignmentsRows();
}

function refreshLineAssignmentsRows() {
  const container = document.getElementById('adm-line-assignments-container');
  if (container) {
    container.innerHTML = renderLineAssignmentsRowsHtml();
    lucide.createIcons();
  }
}

function addLineAssignmentRow() {
  tempVehicleLineAssignments.push({ lines: '', period: '', status: 'current', network: '', customBg: '', customText: '#FFFFFF', shape: 'square', logoUrl: '', showCustomizer: false });
  refreshLineAssignmentsRows();
}

function removeLineAssignmentRow(idx) {
  tempVehicleLineAssignments.splice(idx, 1);
  refreshLineAssignmentsRows();
}

function updateLineAssignmentField(idx, field, value) {
  if (tempVehicleLineAssignments[idx]) {
    tempVehicleLineAssignments[idx][field] = value;
  }
}

function renderPastOperatorsRowsHtml() {
  if (!tempVehiclePastOperators || tempVehiclePastOperators.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucun ancien exploitant enregistré.</p>`;
  }
  return tempVehiclePastOperators.map((op, idx) => `
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-red-900/60">
      <input type="text" list="presets-operators-list" value="${(op.operator || '').replace(/"/g, '&quot;')}" oninput="updatePastOperatorField(${idx}, 'operator', this.value)" placeholder="Ancien exploitant" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold" />
      <input type="text" value="${(op.depot || '').replace(/"/g, '&quot;')}" oninput="updatePastOperatorField(${idx}, 'depot', this.value)" placeholder="Dépôt (ex: Hérouville Sphère)" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
      <input type="text" value="${(op.period || '').replace(/"/g, '&quot;')}" oninput="updatePastOperatorField(${idx}, 'period', this.value)" placeholder="Période (ex: 2019 - 2025)" class="sm:col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
      <button type="button" onclick="removePastOperatorRow(${idx})" class="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 transition flex items-center justify-center" title="Supprimer">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');
}

function refreshPastOperatorsRows() {
  const container = document.getElementById('adm-past-operators-container');
  if (container) {
    container.innerHTML = renderPastOperatorsRowsHtml();
    lucide.createIcons();
  }
}

function addPastOperatorRow() {
  tempVehiclePastOperators.push({ operator: '', depot: '', period: '' });
  refreshPastOperatorsRows();
}

function removePastOperatorRow(idx) {
  tempVehiclePastOperators.splice(idx, 1);
  refreshPastOperatorsRows();
}

function updatePastOperatorField(idx, field, value) {
  if (tempVehiclePastOperators[idx]) {
    tempVehiclePastOperators[idx][field] = value;
  }
}

function getVehicleOperatorData(vehicle) {
  if (!vehicle) return { operator: '', depot: '', period: '', pastOperators: [] };
  const rawHistory = Array.isArray(vehicle.history) ? vehicle.history : [];
  const opCur = rawHistory.find(h => h && h.type === 'operator_current');
  const pastOps = rawHistory
    .filter(h => h && h.type === 'operator_past')
    .map(h => ({
      operator: String(h.operator || '').trim(),
      depot: String(h.depot || '').trim(),
      period: String(h.period || '').trim()
    }))
    .filter(o => o.operator || o.depot || o.period);
  return {
    operator: String(vehicle.operator || '').trim(),
    depot: String(vehicle.depot || '').trim(),
    period: opCur ? String(opCur.period || '').trim() : '',
    pastOperators: pastOps
  };
}

function getOperatorsImportCandidates() {
  const q = String(operatorsImportSearch || '').trim().toLowerCase();
  const base = (typeof fleetData !== 'undefined' && Array.isArray(fleetData))
    ? fleetData.filter(v => v && v.id !== editingVehicleId && (v.operator || v.depot || (Array.isArray(v.history) && v.history.some(h => h && (h.type === 'operator_current' || h.type === 'operator_past')))))
    : [];
  const filtered = !q ? base : base.filter(v => {
    const numStr = String(v.number || '').trim().toLowerCase();
    const numNoZero = numStr.replace(/^0+/, '');
    const qNoZero = q.replace(/^0+/, '');
    return numStr.includes(q) ||
      (qNoZero && numNoZero.includes(qNoZero)) ||
      String(v.model || '').toLowerCase().includes(q) ||
      String(v.operator || '').toLowerCase().includes(q) ||
      String(v.depot || '').toLowerCase().includes(q);
  });
  return filtered.sort(compareVehiclesByNumberAsc);
}

function renderOperatorsImportOptionsHtml(candidates) {
  if (!candidates || candidates.length === 0) {
    return `<option value="">Aucun véhicule trouvé</option>`;
  }
  const q = String(operatorsImportSearch || '').trim().toLowerCase();
  const qNoZero = q.replace(/^0+/, '');
  return candidates.map(v => {
    const numStr = String(v.number || '').trim().toLowerCase();
    const numNoZero = numStr.replace(/^0+/, '');
    const isExact = q && (numStr === q || (qNoZero && numNoZero === qNoZero));
    const opLabel = [v.operator || '', v.depot || ''].filter(Boolean).join(' • ') || 'Sans exploitant';
    return `<option value="${escapeMagAttr(v.id)}" ${isExact ? 'selected' : ''}>N° ${escapeMagAttr(v.number)} — ${escapeMagAttr(v.model || '')} [${escapeMagAttr(opLabel)}]</option>`;
  }).join('');
}

function refreshOperatorsImportSelect() {
  const sel = document.getElementById('adm-import-op-source');
  if (!sel) return;
  sel.innerHTML = renderOperatorsImportOptionsHtml(getOperatorsImportCandidates());
}

function toggleOperatorsImportPanel() {
  showOperatorsImportPanel = !showOperatorsImportPanel;
  if (showOperatorsImportPanel) {
    showOperatorsCopyPanel = false;
    operatorsImportSearch = '';
  }
  refreshOperatorsPanels();
}

function toggleOperatorsCopyPanel() {
  showOperatorsCopyPanel = !showOperatorsCopyPanel;
  if (showOperatorsCopyPanel) showOperatorsImportPanel = false;
  refreshOperatorsPanels();
}

function refreshOperatorsPanels() {
  const imp = document.getElementById('adm-operators-import-panel');
  if (imp) imp.innerHTML = renderOperatorsImportPanelHtml();
  const cpy = document.getElementById('adm-operators-copy-panel');
  if (cpy) cpy.innerHTML = renderOperatorsCopyPanelHtml(editingVehicleId);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderOperatorsImportPanelHtml() {
  if (!showOperatorsImportPanel) return '';
  const candidates = getOperatorsImportCandidates();
  return `
    <div class="p-3 bg-sky-50/80 dark:bg-sky-950/30 rounded-xl border border-sky-200 dark:border-sky-800 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-extrabold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
          <i data-lucide="download" class="w-3.5 h-3.5"></i> Importer exploitant, dépôt &amp; anciens depuis un autre véhicule
        </span>
        <button type="button" onclick="toggleOperatorsImportPanel()" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">Fermer</button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <input type="text" id="adm-import-op-search" value="${escapeMagAttr(operatorsImportSearch)}" oninput="operatorsImportSearch = this.value; refreshOperatorsImportSelect();" placeholder="Taper le N° (ex: 171)" class="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-lg outline-none focus:ring-2 focus:ring-sky-500" />
        <select id="adm-import-op-source" class="sm:col-span-5 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-lg outline-none">
          ${renderOperatorsImportOptionsHtml(candidates)}
        </select>
        <button type="button" onclick="importOperatorsFromVehicle('replace')" class="sm:col-span-2 px-2.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-[11px] font-bold transition">Tout importer</button>
        <button type="button" onclick="importOperatorsFromVehicle('append_past')" class="sm:col-span-2 px-2.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-700 rounded-lg text-[11px] font-bold transition">+ Anciens</button>
      </div>
    </div>
  `;
}

function importOperatorsFromVehicle(mode = 'replace') {
  const sel = document.getElementById('adm-import-op-source');
  if (!sel || !sel.value) return;
  const source = (fleetData || []).find(v => v && v.id === sel.value);
  if (!source) return;
  const data = getVehicleOperatorData(source);
  if (mode === 'replace') {
    const opEl = document.getElementById('adm-operator');
    const depotEl = document.getElementById('adm-depot');
    const periodEl = document.getElementById('adm-operator-period');
    if (opEl) opEl.value = data.operator;
    if (depotEl) depotEl.value = data.depot;
    if (periodEl) periodEl.value = data.period;
    tempVehicleCurrentOpPeriod = data.period;
    tempVehiclePastOperators = data.pastOperators.map(o => ({ ...o }));
    showToast(`Exploitant, dépôt${data.pastOperators.length ? ` et ${data.pastOperators.length} ancien(s)` : ''} importés depuis le N°${source.number} !`);
  } else {
    tempVehiclePastOperators = [...(tempVehiclePastOperators || []), ...data.pastOperators.map(o => ({ ...o }))];
    showToast(`${data.pastOperators.length} ancien(s) exploitant(s) ajouté(s) depuis le N°${source.number} !`);
  }
  showOperatorsImportPanel = false;
  refreshOperatorsPanels();
  refreshPastOperatorsRows();
}

function getFilteredOpCopyTargetVehicles(currentEditId) {
  const q = String(operatorsCopySearch || '').trim().toLowerCase();
  return (typeof fleetData !== 'undefined' && Array.isArray(fleetData) ? fleetData : []).filter(v => {
    if (!v || (currentEditId && (v.id === currentEditId || v.number === currentEditId))) return false;
    if (!q) return true;
    return String(v.number || '').toLowerCase().includes(q) ||
      String(v.model || '').toLowerCase().includes(q) ||
      String(v.network || '').toLowerCase().includes(q) ||
      String(v.operator || '').toLowerCase().includes(q) ||
      String(v.depot || '').toLowerCase().includes(q);
  }).sort(compareVehiclesByNumberAsc);
}

function renderOperatorsCopyPanelHtml(currentEditId) {
  if (!showOperatorsCopyPanel) return '';
  const filtered = getFilteredOpCopyTargetVehicles(currentEditId);
  const selectedCount = selectedOpCopyTargetVehicleIds.size;
  const curOp = (document.getElementById('adm-operator')?.value || '').trim();
  const curDepot = (document.getElementById('adm-depot')?.value || '').trim();
  return `
    <div class="p-3.5 bg-amber-50/80 dark:bg-amber-950/30 rounded-xl border border-amber-300 dark:border-amber-800 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <span class="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i> Copier exploitant, dépôt &amp; anciens exploitants vers d'autres véhicules
          </span>
          <p class="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5">
            À copier : <strong>${escapeMagAttr(curOp || '—')}${curDepot ? ` • ${escapeMagAttr(curDepot)}` : ''}</strong>${tempVehiclePastOperators.length > 0 ? ` + ${tempVehiclePastOperators.length} ancien(s)` : ''}
          </p>
        </div>
        <button type="button" onclick="toggleOperatorsCopyPanel()" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">Fermer</button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <input type="text" id="adm-op-copy-quick-nums" placeholder="Sélection rapide par N° (ex: 172, 173, 174 ou 172-180)" class="sm:col-span-6 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none font-mono" />
        <button type="button" onclick="selectQuickOpCopyTargetVehicles()" class="sm:col-span-2 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold transition">Cocher N°</button>
        <select onchange="operatorsCopyMode = this.value;" class="sm:col-span-4 px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none">
          <option value="replace" ${operatorsCopyMode === 'replace' ? 'selected' : ''}>Remplacer exploitant / dépôt / anciens</option>
          <option value="append_past" ${operatorsCopyMode === 'append_past' ? 'selected' : ''}>Ajouter seulement les anciens</option>
        </select>
      </div>

      <div class="flex items-center justify-between gap-2 flex-wrap">
        <input type="text" value="${escapeMagAttr(operatorsCopySearch)}" oninput="operatorsCopySearch = this.value; refreshOperatorsCopyVehicleList();" placeholder="Filtrer la liste (n°, modèle, réseau, exploitant...)" class="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg outline-none" />
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="toggleAllFilteredOpCopyVehicles(true)" class="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100">Tout cocher</button>
          <button type="button" onclick="toggleAllFilteredOpCopyVehicles(false)" class="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100">Tout décocher</button>
        </div>
      </div>

      <div id="adm-op-copy-target-list" class="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1.5 bg-white dark:bg-slate-900 rounded-xl border border-amber-200/80 dark:border-amber-900/50">
        ${renderOpCopyTargetVehiclesItemsHtml(filtered)}
      </div>

      <div class="flex items-center justify-between gap-2 pt-1">
        <span id="adm-op-copy-selected-count" class="text-[11px] font-bold text-amber-800 dark:text-amber-300">${selectedCount} véhicule(s) sélectionné(s)</span>
        <button type="button" onclick="applyOperatorsToSelectedVehicles()" class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Appliquer aux véhicules cochés
        </button>
      </div>
    </div>
  `;
}

function renderOpCopyTargetVehiclesItemsHtml(filteredList) {
  if (!filteredList || filteredList.length === 0) {
    return `<p class="col-span-full text-[11px] text-slate-400 italic p-2 text-center">Aucun véhicule correspondant.</p>`;
  }
  return filteredList.slice(0, 150).map(v => {
    const checked = selectedOpCopyTargetVehicleIds.has(v.id);
    const curOpLabel = [v.operator || '', v.depot || ''].filter(Boolean).join(' • ') || 'Non renseigné';
    return `
      <label class="flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition text-xs ${checked ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-amber-300'}">
        <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleOpCopyTargetVehicle('${escapeMagAttr(v.id)}', this.checked)" class="w-3.5 h-3.5 accent-emerald-600 flex-shrink-0" />
        <div class="min-w-0 flex-1">
          <div class="font-bold text-slate-900 dark:text-white truncate">N° ${escapeMagAttr(v.number)} <span class="font-normal text-slate-500">• ${escapeMagAttr(v.model || '')}</span></div>
          <div class="text-[10px] text-slate-400 truncate">${escapeMagAttr(v.network || '')} • ${escapeMagAttr(curOpLabel)}</div>
        </div>
      </label>
    `;
  }).join('');
}

function refreshOperatorsCopyVehicleList() {
  const listEl = document.getElementById('adm-op-copy-target-list');
  const countEl = document.getElementById('adm-op-copy-selected-count');
  if (listEl) listEl.innerHTML = renderOpCopyTargetVehiclesItemsHtml(getFilteredOpCopyTargetVehicles(editingVehicleId));
  if (countEl) countEl.textContent = `${selectedOpCopyTargetVehicleIds.size} véhicule(s) sélectionné(s)`;
}

function toggleOpCopyTargetVehicle(id, checked) {
  if (!id) return;
  if (checked) selectedOpCopyTargetVehicleIds.add(id);
  else selectedOpCopyTargetVehicleIds.delete(id);
  refreshOperatorsCopyVehicleList();
}

function toggleAllFilteredOpCopyVehicles(selectAll) {
  getFilteredOpCopyTargetVehicles(editingVehicleId).forEach(v => {
    if (selectAll) selectedOpCopyTargetVehicleIds.add(v.id);
    else selectedOpCopyTargetVehicleIds.delete(v.id);
  });
  refreshOperatorsCopyVehicleList();
}

function selectQuickOpCopyTargetVehicles() {
  const raw = document.getElementById('adm-op-copy-quick-nums')?.value || '';
  const tokens = raw.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean);
  if (tokens.length === 0) return;
  const wantedNumbers = new Set();
  tokens.forEach(tok => {
    const rangeMatch = tok.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (Number.isFinite(start) && Number.isFinite(end) && Math.abs(end - start) <= 200) {
        const lo = Math.min(start, end);
        const hi = Math.max(start, end);
        for (let n = lo; n <= hi; n++) wantedNumbers.add(String(n));
      }
    } else {
      wantedNumbers.add(tok.toLowerCase());
    }
  });
  let matched = 0;
  (fleetData || []).forEach(v => {
    if (!v || (editingVehicleId && (v.id === editingVehicleId || v.number === editingVehicleId))) return;
    const numLow = String(v.number || '').trim().toLowerCase();
    const numNoZero = numLow.replace(/^0+/, '');
    if (wantedNumbers.has(numLow) || (numNoZero && wantedNumbers.has(numNoZero))) {
      selectedOpCopyTargetVehicleIds.add(v.id);
      matched++;
    }
  });
  refreshOperatorsCopyVehicleList();
  showToast(matched > 0 ? `${matched} véhicule(s) coché(s) !` : 'Aucun numéro correspondant trouvé dans le parc.');
}

function applyOperatorsToSelectedVehicles() {
  if (!requireAdminPermission('vehicle')) return;
  if (selectedOpCopyTargetVehicleIds.size === 0) {
    showToast('Sélectionnez au moins un véhicule cible.');
    return;
  }
  const curOp = (document.getElementById('adm-operator')?.value || '').trim();
  const curDepot = (document.getElementById('adm-depot')?.value || '').trim();
  const curPeriod = (document.getElementById('adm-operator-period')?.value || '').trim();
  const cleanPastOps = (tempVehiclePastOperators || [])
    .map(o => ({
      operator: String((o && o.operator) || '').trim(),
      depot: String((o && o.depot) || '').trim(),
      period: String((o && o.period) || '').trim()
    }))
    .filter(o => o.operator || o.depot || o.period);

  const nowIso = new Date().toISOString();
  let updatedCount = 0;
  selectedOpCopyTargetVehicleIds.forEach(targetId => {
    const idx = fleetData.findIndex(v => v && v.id === targetId);
    if (idx === -1) return;
    const v = fleetData[idx];
    const svcDate = v.inServiceDate || v.serviceDate || nowIso.split('T')[0];
    const isActif = typeof isVehicleActiveStatus === 'function' ? isVehicleActiveStatus(v.status) : (v.status === 'Actuel');
    const rawHist = Array.isArray(v.history) ? v.history : [];
    const nextHist = operatorsCopyMode === 'append_past'
      ? rawHist.filter(h => h && h.type !== 'last_modified')
      : rawHist.filter(h => h && h.type !== 'operator_current' && h.type !== 'operator_past' && h.type !== 'last_modified');

    nextHist.push({ type: 'last_modified', at: nowIso });
    const nextOp = operatorsCopyMode === 'append_past' ? (v.operator || '') : curOp;
    const nextDepot = operatorsCopyMode === 'append_past' ? (v.depot || '') : curDepot;
    if (operatorsCopyMode !== 'append_past' && curPeriod && (curOp || curDepot)) {
      nextHist.push({
        type: 'operator_current',
        date: svcDate,
        operator: curOp,
        depot: curDepot,
        period: curPeriod,
        event: `${isActif ? 'Exploitant actuel' : 'Dernier exploitant'} : ${curOp}${curDepot ? ` (${curDepot})` : ''} — ${curPeriod}`
      });
    }
    cleanPastOps.forEach(op => {
      nextHist.push({
        type: 'operator_past',
        date: svcDate,
        operator: op.operator,
        depot: op.depot,
        period: op.period,
        event: `Ancien exploitant : ${op.operator}${op.depot ? ` • ${op.depot}` : ''}${op.period ? ` (${op.period})` : ''}`
      });
    });

    fleetData[idx] = {
      ...v,
      operator: nextOp,
      depot: nextDepot,
      history: nextHist,
      updated_at: nowIso
    };
    if (typeof saveVehicleToSupabase === 'function') {
      saveVehicleToSupabase(fleetData[idx]);
    }
    updatedCount++;
  });
  if (updatedCount > 0) {
    cacheAdminJsonSafe('histo14_fleet_data', fleetData);
    if (typeof renderFleet === 'function') renderFleet();
    showOperatorsCopyPanel = false;
    selectedOpCopyTargetVehicleIds = new Set();
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('copy', 'vehicle', `Exploitant / dépôt copiés (${updatedCount} bus)`, [
        { field: 'Exploitant / Dépôt', from: '', to: `${curOp || '—'}${curDepot ? ` • ${curDepot}` : ''}` }
      ]);
    }
    refreshOperatorsPanels();
    showToast(`Exploitant / dépôt copiés vers ${updatedCount} véhicule(s) !`);
  }
}

function compressImageFileToDataUrl(file, maxWidth = 1000, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  if (parts.length < 2) return null;
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1]);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

let _supabaseStorageBucketAvailable = null;

async function uploadImageDataUrlToStorageOrKeep(dataUrl, folder = 'uploads') {
  if (!dataUrl || typeof getSupabase !== 'function') return dataUrl;
  if (_supabaseStorageBucketAvailable === false) return dataUrl;
  const sb = getSupabase();
  if (!sb || !sb.storage) return dataUrl;
  try {
    const blob = dataUrlToBlob(dataUrl);
    if (!blob) return dataUrl;
    const safeFolder = String(folder || 'uploads').replace(/[^a-z0-9/_-]/gi, '');
    const filePath = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from('tc-media').upload(filePath, blob, {
      contentType: 'image/jpeg',
      upsert: false
    });
    if (error) {
      if (/bucket not found|not found|row-level security|unauthorized|permission/i.test(String(error.message || ''))) {
        _supabaseStorageBucketAvailable = false;
      }
      return dataUrl;
    }
    const { data: pub } = sb.storage.from('tc-media').getPublicUrl(filePath);
    if (pub && pub.publicUrl) {
      _supabaseStorageBucketAvailable = true;
      return pub.publicUrl;
    }
  } catch (e) {
    _supabaseStorageBucketAvailable = false;
  }
  return dataUrl;
}

async function handleLocalPhotoUpload(inputEl, target, index = 0) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  try {
    const isLogo = target === 'line-logo';
    const rawDataUrl = await compressImageFileToDataUrl(file, isLogo ? 256 : 1000, isLogo ? 0.8 : 0.72);
    const finalUrl = isLogo ? rawDataUrl : await uploadImageDataUrlToStorageOrKeep(rawDataUrl, target === 'gallery' ? 'gallery' : (target === 'news' || target === 'news-extra' ? 'news' : 'vehicles'));
    if (target === 'main') {
      const urlInput = document.getElementById('adm-photo');
      if (urlInput) urlInput.value = finalUrl;
      previewPhoto('adm-photo-preview', finalUrl);
    } else if (target === 'extra' && tempVehicleExtraPhotos[index]) {
      tempVehicleExtraPhotos[index].url = finalUrl;
      refreshExtraPhotosRows();
    } else if (target === 'gallery') {
      const galInput = document.getElementById('adm-photo-url');
      if (galInput) galInput.value = finalUrl;
      previewPhoto('adm-photo-live-preview', finalUrl);
    } else if (target === 'news') {
      const newsInput = document.getElementById('adm-art-img');
      if (newsInput) newsInput.value = finalUrl;
      previewPhoto('adm-art-img-preview', finalUrl);
    } else if (target === 'news-extra' && Array.isArray(tempNewsMeta.extraImages) && tempNewsMeta.extraImages[index] !== undefined) {
      tempNewsMeta.extraImages[index] = finalUrl;
      refreshMagExtraImagesList();
    } else if (target === 'line-logo' && tempVehicleLineAssignments[index]) {
      tempVehicleLineAssignments[index].logoUrl = finalUrl;
      refreshLineAssignmentsRows();
    }
  } catch (err) {
    console.error('Erreur import image:', err);
    alert("Impossible de lire cette image.");
  }
}

function clearVehicleMainPhoto() {
  const urlInput = document.getElementById('adm-photo');
  if (urlInput) urlInput.value = '';
  const authorInput = document.getElementById('adm-author');
  if (authorInput) authorInput.value = '';
  const lineInput = document.getElementById('adm-photo-line');
  if (lineInput) lineInput.value = '';
  const dateInput = document.getElementById('adm-photo-date');
  if (dateInput) dateInput.value = '';
  const netInput = document.getElementById('adm-photo-network');
  if (netInput) netInput.value = '';
  const infoInput = document.getElementById('adm-photo-info');
  if (infoInput) infoInput.value = '';
  const preview = document.getElementById('adm-photo-preview');
  if (preview) {
    preview.innerHTML = `<i data-lucide="image-off" class="w-4 h-4 text-slate-400"></i>`;
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [preview] });
  }
  if (typeof showToast === 'function') showToast('Photo principale retirée (aucune photo).');
}

function syncVehiclePhotosToGallery(vehicle, mainMeta, extraPhotos) {
  if (typeof galleryData === 'undefined' || !Array.isArray(galleryData)) return 0;
  const photosToSync = [];
  if (vehicle.photo && !vehicle.photo.includes('no-photo-bus-tram.jpg')) {
    photosToSync.push({
      url: vehicle.photo,
      author: vehicle.photoAuthor || '',
      line: (mainMeta && mainMeta.line) || '',
      network: (mainMeta && mainMeta.network) || vehicle.network || 'Twisto',
      info: (mainMeta && mainMeta.info) || '',
      date: (mainMeta && mainMeta.date) || vehicle.serviceDate || new Date().toISOString().split('T')[0]
    });
  }
  (extraPhotos || []).forEach(p => {
    if (p && p.url && p.url.trim() && !p.url.includes('no-photo-bus-tram.jpg')) {
      photosToSync.push({
        url: p.url.trim(),
        author: (p.author || vehicle.photoAuthor || '').trim(),
        line: (p.line || '').trim(),
        network: (p.network || vehicle.network || 'Twisto').trim(),
        info: (p.info || '').trim(),
        date: (p.date || vehicle.serviceDate || new Date().toISOString().split('T')[0]).trim()
      });
    }
  });

  if (photosToSync.length === 0) return 0;

  let addedCount = 0;
  photosToSync.forEach((item, idx) => {
    const title = `${vehicle.model} • N°${vehicle.number}`;
    const baseLocation = `${item.line ? item.line + ' • ' : ''}${item.network || vehicle.network || 'Twisto'}`;
    const packedLocation = typeof serializeGalleryLocationMeta === 'function'
      ? serializeGalleryLocationMeta({
          location: baseLocation,
          network: item.network || vehicle.network || '',
          line: item.line || '',
          info: item.info || ''
        })
      : baseLocation;
    const existing = galleryData.find(g => g.url === item.url);
    if (existing) {
      let changed = false;
      if (title && existing.title !== title) { existing.title = title; changed = true; }
      if (item.author && existing.author !== item.author) { existing.author = item.author; changed = true; }
      if (packedLocation && existing.location !== packedLocation) { existing.location = packedLocation; changed = true; }
      if (item.network) existing.network = item.network;
      if (item.line) existing.line = item.line;
      if (item.info) existing.info = item.info;
      if (item.date && existing.date !== item.date) { existing.date = item.date; changed = true; }
      if (changed && typeof saveGalleryToSupabase === 'function') {
        saveGalleryToSupabase(existing);
      }
    } else {
      const photoObj = {
        id: `photo-veh-${String(vehicle.id || vehicle.number).replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}-${idx}`,
        title,
        author: item.author || '',
        location: packedLocation,
        network: item.network || vehicle.network || '',
        line: item.line || '',
        info: item.info || '',
        date: item.date || new Date().toISOString().split('T')[0],
        url: item.url
      };
      galleryData.unshift(photoObj);
      if (typeof saveGalleryToSupabase === 'function') {
        saveGalleryToSupabase(photoObj);
      }
      addedCount++;
    }
  });

  cacheAdminJsonSafe('histo14_gallery_data', galleryData);
  if (typeof renderGallery === 'function') renderGallery();
  return addedCount;
}

function getPhotoLineOptions(networkHint) {
  const list = (typeof linesData !== 'undefined' && Array.isArray(linesData)) ? linesData : [];
  const active = list.filter(l => l && l.number && !l.isArchived && l.status !== 'archived' && l.status !== 'old');
  const normNet = String(networkHint || '').trim().toLowerCase();

  const sorted = [...active].sort((a, b) => {
    const aNet = String(a.network || '').toLowerCase();
    const bNet = String(b.network || '').toLowerCase();
    const aMatch = normNet && (aNet.includes(normNet) || normNet.includes(aNet)) ? 0 : 1;
    const bMatch = normNet && (bNet.includes(normNet) || normNet.includes(bNet)) ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    return String(a.number).localeCompare(String(b.number), 'fr', { numeric: true, sensitivity: 'base' });
  });

  return sorted.map(l => {
    const dirs = [];
    const addDir = (val) => {
      const clean = String(val || '').trim();
      if (clean && !dirs.some(d => d.toLowerCase() === clean.toLowerCase())) {
        dirs.push(clean);
      }
    };
    addDir(l.terminusA);
    addDir(l.terminusB);
    if (typeof getLineTerminusC === 'function') addDir(getLineTerminusC(l));
    else addDir(l.terminusC);
    return {
      number: String(l.number).trim(),
      network: String(l.network || '').trim(),
      type: String(l.type || '').trim(),
      directions: dirs
    };
  });
}

function parsePhotoLineAndDirection(rawVal) {
  const raw = String(rawVal || '').trim();
  if (!raw) return { lineNum: '', direction: '' };
  const m = raw.match(/^([^\s]+)\s+vers\s+(.+)$/i);
  if (m) {
    return { lineNum: m[1].trim(), direction: m[2].trim() };
  }
  return { lineNum: raw, direction: '' };
}

function buildPhotoLinePickerHtml({ inputId = '', networkInputId = '', lineValue = '', networkValue = '', pickerKey = 'gal', extraIdx = null }) {
  const opts = getPhotoLineOptions(networkValue);
  const parsed = parsePhotoLineAndDirection(lineValue);
  const matchedLine = opts.find(o => o.number.toLowerCase() === parsed.lineNum.toLowerCase());
  const dirs = matchedLine ? matchedLine.directions : [];
  const lineSelId = `adm-line-sel-${pickerKey}`;
  const dirSelId = `adm-dir-sel-${pickerKey}`;
  const safeInputId = escapeMagAttr(inputId);
  const safeNetInputId = escapeMagAttr(networkInputId);
  const extraArg = extraIdx !== null && extraIdx !== undefined ? extraIdx : 'null';

  return `
    <div class="sm:col-span-6">
      <label class="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">Sélection rapide — Ligne (bus / tram)</label>
      <select id="${lineSelId}" onchange="handlePhotoLineSelectChange('${pickerKey}', '${safeInputId}', '${safeNetInputId}', ${extraArg})" class="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-semibold">
        <option value="">— Choisir une ligne —</option>
        ${opts.map(o => {
          const isSel = matchedLine && o.number.toLowerCase() === matchedLine.number.toLowerCase();
          const netTag = o.network ? ` (${o.network})` : '';
          const typeTag = o.type ? ` • ${o.type}` : '';
          return `<option value="${escapeMagAttr(o.number)}" data-network="${escapeMagAttr(o.network)}" ${isSel ? 'selected' : ''}>Ligne ${escapeMagAttr(o.number)}${escapeMagAttr(typeTag)}${escapeMagAttr(netTag)}</option>`;
        }).join('')}
      </select>
    </div>
    <div class="sm:col-span-6">
      <label class="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">Direction (terminus auto)</label>
      <select id="${dirSelId}" onchange="handlePhotoDirectionSelectChange('${pickerKey}', '${safeInputId}', ${extraArg})" ${dirs.length === 0 ? 'disabled' : ''} class="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50">
        <option value="">${dirs.length > 0 ? '— Sans direction précise —' : '— Choisir d\'abord une ligne —'}</option>
        ${dirs.map(d => {
          const isSel = parsed.direction && d.toLowerCase() === parsed.direction.toLowerCase();
          return `<option value="${escapeMagAttr(d)}" ${isSel ? 'selected' : ''}>Vers ${escapeMagAttr(d)}</option>`;
        }).join('')}
      </select>
    </div>
  `;
}

function handlePhotoLineSelectChange(pickerKey, inputId, networkInputId, extraIdx) {
  const lineSel = document.getElementById(`adm-line-sel-${pickerKey}`);
  const dirSel = document.getElementById(`adm-dir-sel-${pickerKey}`);
  if (!lineSel) return;

  const selectedNum = String(lineSel.value || '').trim();
  const selectedOpt = lineSel.options[lineSel.selectedIndex];
  const lineNet = selectedOpt ? String(selectedOpt.getAttribute('data-network') || '').trim() : '';

  if (dirSel) {
    const opts = getPhotoLineOptions(lineNet);
    const matched = opts.find(o => o.number.toLowerCase() === selectedNum.toLowerCase());
    const dirs = matched ? matched.directions : [];
    if (dirs.length > 0) {
      dirSel.disabled = false;
      dirSel.innerHTML = `<option value="">— Sans direction précise —</option>` +
        dirs.map(d => `<option value="${escapeMagAttr(d)}">Vers ${escapeMagAttr(d)}</option>`).join('');
    } else {
      dirSel.disabled = true;
      dirSel.innerHTML = `<option value="">— Choisir d'abord une ligne —</option>`;
    }
  }

  const targetInput = inputId ? document.getElementById(inputId) : null;
  if (targetInput) targetInput.value = selectedNum;

  if (networkInputId && lineNet) {
    const netInput = document.getElementById(networkInputId);
    if (netInput && !String(netInput.value || '').trim()) {
      netInput.value = lineNet;
    }
  }

  if (extraIdx !== null && extraIdx !== undefined && typeof updateExtraPhotoField === 'function') {
    updateExtraPhotoField(extraIdx, 'line', selectedNum);
    if (lineNet && tempVehicleExtraPhotos && tempVehicleExtraPhotos[extraIdx] && !tempVehicleExtraPhotos[extraIdx].network) {
      updateExtraPhotoField(extraIdx, 'network', lineNet);
    }
  }
}

function handlePhotoDirectionSelectChange(pickerKey, inputId, extraIdx) {
  const lineSel = document.getElementById(`adm-line-sel-${pickerKey}`);
  const dirSel = document.getElementById(`adm-dir-sel-${pickerKey}`);
  if (!lineSel || !dirSel) return;

  const selectedNum = String(lineSel.value || '').trim();
  const selectedDir = String(dirSel.value || '').trim();
  const combined = selectedNum
    ? (selectedDir ? `${selectedNum} Vers ${selectedDir}` : selectedNum)
    : '';

  const targetInput = inputId ? document.getElementById(inputId) : null;
  if (targetInput) targetInput.value = combined;

  if (extraIdx !== null && extraIdx !== undefined && typeof updateExtraPhotoField === 'function') {
    updateExtraPhotoField(extraIdx, 'line', combined);
  }
}

function renderExtraPhotosRowsHtml() {
  if (!tempVehicleExtraPhotos || tempVehicleExtraPhotos.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucune photo supplémentaire. Cliquez sur "+ Ajouter une photo".</p>`;
  }
  return tempVehicleExtraPhotos.map((p, idx) => `
    <div class="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
        <div class="sm:col-span-5 flex items-center gap-1.5">
          <input type="text" value="${escapeMagAttr(p.url || '')}" oninput="updateExtraPhotoField(${idx}, 'url', this.value)" placeholder="URL ou importer PC" class="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
          <label class="px-2 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap" title="Importer depuis votre PC">
            <i data-lucide="upload" class="w-3 h-3 text-emerald-600"></i> PC
            <input type="file" accept="image/*" class="hidden" onchange="handleLocalPhotoUpload(this, 'extra', ${idx})" />
          </label>
          ${p.url ? `<img src="${p.url}" class="w-9 h-7 rounded object-cover border border-slate-200 dark:border-slate-700 flex-shrink-0" />` : ''}
        </div>
        <input type="text" value="${escapeMagAttr(p.author || '')}" oninput="updateExtraPhotoField(${idx}, 'author', this.value)" placeholder="© Photographe" class="sm:col-span-2 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <input type="text" id="adm-extra-photo-line-${idx}" value="${escapeMagAttr(p.line || '')}" oninput="updateExtraPhotoField(${idx}, 'line', this.value)" placeholder="Ligne (ex: 1)" class="sm:col-span-2 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <input type="date" value="${escapeMagAttr(p.date || '')}" oninput="updateExtraPhotoField(${idx}, 'date', this.value)" class="sm:col-span-2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <div class="sm:col-span-1 flex items-center justify-center gap-0.5">
          <button type="button" onclick="setExtraPhotoAsMain(${idx})" class="p-1.5 text-slate-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg transition flex items-center justify-center" title="Définir comme photo principale">
            <i data-lucide="star" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" onclick="removeExtraPhotoRow(${idx})" class="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition flex items-center justify-center" title="Supprimer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
        ${buildPhotoLinePickerHtml({ inputId: `adm-extra-photo-line-${idx}`, lineValue: p.line || '', networkValue: p.network || '', pickerKey: `extra-${idx}`, extraIdx: idx })}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <input type="text" list="presets-networks-list" value="${escapeMagAttr(p.network || '')}" oninput="updateExtraPhotoField(${idx}, 'network', this.value)" placeholder="Réseau (optionnel)" class="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <input type="text" value="${escapeMagAttr(p.info || '')}" oninput="updateExtraPhotoField(${idx}, 'info', this.value)" placeholder="Infos complémentaires sur la photo (lieu, girouette...)" class="sm:col-span-8 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
      </div>
    </div>
  `).join('');
}

function refreshExtraPhotosRows() {
  const container = document.getElementById('adm-extra-photos-container');
  if (container) {
    container.innerHTML = renderExtraPhotosRowsHtml();
    lucide.createIcons();
  }
}

function addExtraPhotoRow() {
  tempVehicleExtraPhotos.push({ url: '', author: '', line: '', date: '', network: '', info: '' });
  refreshExtraPhotosRows();
}

function removeExtraPhotoRow(idx) {
  tempVehicleExtraPhotos.splice(idx, 1);
  refreshExtraPhotosRows();
}

function setExtraPhotoAsMain(idx) {
  const extra = tempVehicleExtraPhotos && tempVehicleExtraPhotos[idx];
  if (!extra) return;
  if (!extra.url || !String(extra.url).trim()) {
    if (typeof showToast === 'function') showToast('Ajoutez d\'abord une image ou URL avant de la définir comme principale.');
    return;
  }

  const photoInput = document.getElementById('adm-photo');
  const authorInput = document.getElementById('adm-author');
  const lineInput = document.getElementById('adm-photo-line');
  const dateInput = document.getElementById('adm-photo-date');
  const netInput = document.getElementById('adm-photo-network');
  const infoInput = document.getElementById('adm-photo-info');
  const preview = document.getElementById('adm-photo-preview');

  const prevMain = {
    url: (photoInput?.value || '').trim(),
    author: (authorInput?.value || '').trim(),
    line: (lineInput?.value || '').trim(),
    date: (dateInput?.value || '').trim(),
    network: (netInput?.value || '').trim(),
    info: (infoInput?.value || '').trim()
  };

  const nextMain = {
    url: (extra.url || '').trim(),
    author: (extra.author || '').trim(),
    line: (extra.line || '').trim(),
    date: normalizeDateInputValue(extra.date || ''),
    network: (extra.network || '').trim(),
    info: (extra.info || '').trim()
  };

  // Remplacer la photo supplémentaire par l'ancienne photo principale (ou la retirer si l'ancienne était vide)
  if (prevMain.url && !prevMain.url.includes('no-photo-bus-tram.jpg')) {
    tempVehicleExtraPhotos[idx] = prevMain;
  } else {
    tempVehicleExtraPhotos.splice(idx, 1);
  }

  if (photoInput) photoInput.value = nextMain.url;
  if (authorInput) authorInput.value = nextMain.author;
  if (lineInput) lineInput.value = nextMain.line;
  if (dateInput) dateInput.value = nextMain.date;
  if (netInput) netInput.value = nextMain.network;
  if (infoInput) infoInput.value = nextMain.info;

  if (preview) {
    preview.innerHTML = `<img src="${nextMain.url}" class="w-full h-full object-cover" />`;
  }

  refreshExtraPhotosRows();
  if (typeof showToast === 'function') showToast('★ Photo définie comme photo principale ! Pensez à enregistrer.');
}

function updateExtraPhotoField(idx, field, value) {
  if (tempVehicleExtraPhotos[idx]) {
    tempVehicleExtraPhotos[idx][field] = value;
  }
}

async function handleSaveVehicle(e, editId) {
  e.preventDefault();
  if (!requireAdminPermission('vehicle')) return;

  const statusVal = document.getElementById('adm-status')?.value || 'Actuel';
  const isActifCheck = typeof isVehicleActiveStatus === 'function' ? isVehicleActiveStatus(statusVal) : (statusVal === 'Actuel');
  const requiredChecks = [
    { id: 'adm-network', label: 'Réseau de transport' },
    { id: 'adm-number', label: 'Numéro de Parc principal' },
    ...(isActifCheck ? [{ id: 'adm-operator', label: 'Exploitant actuel' }] : []),
    { id: 'adm-brand', label: 'Marque / Constructeur' },
    { id: 'adm-model', label: 'Modèle du Véhicule' },
    { id: 'adm-service-date', label: 'Mise en Service' }
  ];
  for (const field of requiredChecks) {
    const el = document.getElementById(field.id);
    if (el && !String(el.value || '').trim()) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
      showToast(`⚠️ Champ obligatoire manquant : ${field.label}`);
      return;
    }
  }

  const saveBtn = document.getElementById('adm-vehicle-save-btn');
  const originalSaveBtnHtml = saveBtn ? saveBtn.innerHTML : '';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Enregistrement...</span>`;
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [saveBtn] });
  }

  try {
    if (editId && typeof checkSupabaseEditConflict === 'function') {
      const conflict = await checkSupabaseEditConflict('vehicles', editId);
      if (!conflict.ok) {
        loadVehicleForEdit(editId);
        renderAdminModalContent();
        return;
      }
    }

    const network = document.getElementById('adm-network').value.trim() || 'Twisto';
    const num = document.getElementById('adm-number').value.trim();
    const brand = document.getElementById('adm-brand').value.trim();
    const modelOnly = document.getElementById('adm-model').value.trim();
    const status = document.getElementById('adm-status').value;
    const isActif = typeof isVehicleActiveStatus === 'function' ? isVehicleActiveStatus(status) : (status === 'Actuel');
    const operator = document.getElementById('adm-operator').value.trim();
    const depotRaw = document.getElementById('adm-depot').value.trim();
    const depot = depotRaw || '';
    const operatorPeriodEl = document.getElementById('adm-operator-period');
    const operatorPeriod = operatorPeriodEl ? operatorPeriodEl.value.trim() : '';
    const reformDate = (document.getElementById('adm-reform-date')?.value || '').trim();
    const reformNote = (document.getElementById('adm-reform-note')?.value || '').trim();
    const type = (document.getElementById('adm-type')?.value || '').trim() || 'Bus Standard (12m)';
    const energy = (document.getElementById('adm-energy')?.value || '').trim() || 'Diesel';
    const engine = (document.getElementById('adm-engine')?.value || '').trim();
    const gearbox = (document.getElementById('adm-gearbox')?.value || '').trim();
    const battery = (document.getElementById('adm-battery')?.value || '').trim();
    const siv = (document.getElementById('adm-siv')?.value || '').trim();
    const livery = document.getElementById('adm-livery').value.trim() || `${network} 2026`;
    const reg = document.getElementById('adm-registration').value.trim();
    const length = document.getElementById('adm-length').value.trim() || '12 mètres';
    const capacity = document.getElementById('adm-capacity').value.trim() || '102 places';
    const doors = document.getElementById('adm-doors').value.trim() || '3 portes';
    const vin = document.getElementById('adm-vin').value.trim();
    const deliveryDate = document.getElementById('adm-delivery-date').value || document.getElementById('adm-service-date').value;
    const serviceDate = document.getElementById('adm-service-date').value || new Date().toISOString().split('T')[0];
    const author = document.getElementById('adm-author').value.trim();
    const rawPhotoVal = document.getElementById('adm-photo').value.trim();
    const photo = rawPhotoVal && !rawPhotoVal.includes('no-photo-bus-tram.jpg') ? rawPhotoVal : '';
    const notes = document.getElementById('adm-notes').value.trim();
    const shouldSyncGallery = document.getElementById('adm-photo-sync-gallery')?.checked !== false;

    if (network) addPresetItem('networks', network);
    if (type) addPresetItem('vehicleTypes', type);
    if (energy) addPresetItem('energies', energy);
    if (brand) addPresetItem('brands', brand);
    if (modelOnly) addPresetItem('models', modelOnly);
    if (operator) addPresetItem('operators', operator);
    if (engine) addPresetItem('engines', engine);
    if (gearbox) addPresetItem('gearboxes', gearbox);
    if (battery) addPresetItem('batteries', battery);
    if (siv) addPresetItem('sivs', siv);

    const cleanAltNumbers = (tempVehicleAltNumbers || [])
      .map(a => ({
        number: String((a && a.number) || '').trim(),
        label: String((a && a.label) || '').trim(),
        period: String((a && a.period) || '').trim()
      }))
      .filter(a => a.number.length > 0);

    const cleanGirouettes = ((tempVehiclePassengerInfo && tempVehiclePassengerInfo.girouettes) || [])
      .map(g => ({
        position: String((g && g.position) || 'Girouette').trim(),
        label: String((g && g.label) || '').trim(),
        style: String((g && g.style) || '').trim()
      }))
      .filter(g => g.label.length > 0);
    cleanGirouettes.forEach(g => addPresetItem('girouettes', g.label));

    const fullModelName = brand && !modelOnly.startsWith(brand) ? `${brand} ${modelOnly}` : modelOnly;
    const { lines, assignmentMetaItems } = buildLineAssignmentsPayload(tempVehicleLineAssignments);

    const hiddenMetaTypes = new Set([
      'operator_current', 'operator_past', 'photo_gallery', 'photo_main_meta',
      'engine_spec', 'gearbox_spec', 'battery_spec', 'vin_spec', 'last_modified',
      'alt_numbers', 'passenger_info', 'line_assignments_meta', 'status_change'
    ]);
    const editIso = new Date().toISOString();
    const baseHistory = tempVehicleHistory.length > 0
      ? tempVehicleHistory.filter(h => h && !hiddenMetaTypes.has(h.type))
      : [{ date: serviceDate, event: `Mise en service sur le réseau ${network}.` }];

    baseHistory.push({
      type: 'last_modified',
      at: editIso
    });

    if (cleanAltNumbers.length > 0) {
      baseHistory.push({
        type: 'alt_numbers',
        numbers: cleanAltNumbers
      });
    }

    if (siv || cleanGirouettes.length > 0) {
      baseHistory.push({
        type: 'passenger_info',
        siv: siv,
        girouettes: cleanGirouettes
      });
    }

    if (assignmentMetaItems.length > 0) {
      baseHistory.push({
        type: 'line_assignments_meta',
        items: assignmentMetaItems
      });
    }

    if (!isActif) {
      let statusEv = `Véhicule ${status.toLowerCase()} (retiré du service actif).`;
      if (status === 'Cédé') statusEv = `Véhicule cédé / vendu à un tiers.`;
      else if (status === 'Préservé') statusEv = `Véhicule préservé (collection).`;
      if (reformNote) statusEv += ` ${reformNote}`;
      baseHistory.push({
        type: 'status_change',
        status: status,
        date: reformDate || '',
        note: reformNote,
        event: statusEv
      });
    }

    if (engine) {
      baseHistory.push({
        type: 'engine_spec',
        engine: engine
      });
    }

    if (gearbox) {
      baseHistory.push({
        type: 'gearbox_spec',
        gearbox: gearbox
      });
    }

    if (battery) {
      baseHistory.push({
        type: 'battery_spec',
        battery: battery
      });
    }

    if (vin) {
      baseHistory.push({
        type: 'vin_spec',
        vin: vin
      });
    }

    const mainPhotoLine = (document.getElementById('adm-photo-line')?.value || '').trim();
    const mainPhotoDate = (document.getElementById('adm-photo-date')?.value || '').trim();
    const mainPhotoNetwork = (document.getElementById('adm-photo-network')?.value || '').trim();
    const mainPhotoInfo = (document.getElementById('adm-photo-info')?.value || '').trim();
    if (photo && (author || mainPhotoLine || mainPhotoDate || mainPhotoNetwork || mainPhotoInfo)) {
      baseHistory.push({
        type: 'photo_main_meta',
        date: mainPhotoDate || serviceDate,
        line: mainPhotoLine,
        network: mainPhotoNetwork,
        info: mainPhotoInfo,
        author: author,
        event: `Photo principale${mainPhotoLine ? ` (${mainPhotoLine})` : ''}`
      });
    }

    if (operatorPeriod && (operator || depot)) {
      baseHistory.push({
        type: 'operator_current',
        date: serviceDate,
        operator,
        depot,
        period: operatorPeriod,
        event: `${isActif ? 'Exploitant actuel' : 'Dernier exploitant'} : ${operator}${depot ? ` (${depot})` : ''} — ${operatorPeriod}`
      });
    }

    (tempVehiclePastOperators || [])
      .filter(op => op && (op.operator || op.depot || op.period))
      .forEach(op => {
        baseHistory.push({
          type: 'operator_past',
          date: serviceDate,
          operator: (op.operator || '').trim(),
          depot: (op.depot || '').trim(),
          period: (op.period || '').trim(),
          event: `Ancien exploitant : ${(op.operator || '').trim()}${op.depot ? ` • ${op.depot.trim()}` : ''}${op.period ? ` (${op.period.trim()})` : ''}`
        });
      });

    (tempVehicleExtraPhotos || [])
      .filter(p => p && p.url && p.url.trim().length > 0)
      .forEach(p => {
        baseHistory.push({
          type: 'photo_gallery',
          date: (p.date || serviceDate).trim(),
          url: p.url.trim(),
          author: (p.author || author || 'Spotteur').trim(),
          line: (p.line || '').trim(),
          network: (p.network || '').trim(),
          info: (p.info || '').trim(),
          event: `Photo ajoutée (${(p.author || author || 'Spotteur').trim()})`
        });
      });

    const updatedVehicleData = {
      number: num,
      altNumbers: cleanAltNumbers,
      brand: brand,
      model: fullModelName,
      type: type,
      network: network,
      energy: energy,
      engine: engine,
      gearbox: gearbox,
      battery: battery,
      passengerInfo: (siv || cleanGirouettes.length > 0) ? { siv, girouettes: cleanGirouettes } : undefined,
      reformDate: !isActif ? reformDate : '',
      reformNote: !isActif ? reformNote : '',
      status: status,
      livery: livery,
      registration: reg,
      plate: reg,
      vin: vin,
      chassis: vin,
      deliveryDate: deliveryDate,
      serviceDate: serviceDate,
      inServiceDate: serviceDate,
      depot: depot,
      operator: operator,
      lines: lines,
      capacity: capacity,
      length: length,
      doors: doors,
      features: [...tempVehicleFeatures],
      equipments: [...tempVehicleFeatures],
      history: baseHistory,
      photo: photo,
      photoAuthor: photo ? author : '',
      notes: notes,
      updated_at: editIso
    };

    let savedVehicleObj = null;
    let supabaseSaved = true;
    const vehicleDiffFields = [
      { key: 'network', label: 'Réseau' },
      { key: 'number', label: 'N° de parc' },
      { key: 'status', label: 'Statut' },
      { key: 'operator', label: 'Exploitant' },
      { key: 'depot', label: 'Dépôt' },
      { key: 'brand', label: 'Marque' },
      { key: 'model', label: 'Modèle' },
      { key: 'type', label: 'Type' },
      { key: 'energy', label: 'Énergie' },
      { key: 'engine', label: 'Moteur' },
      { key: 'gearbox', label: 'Boîte' },
      { key: 'battery', label: 'Batterie' },
      { key: 'plate', label: 'Immatriculation' },
      { key: 'vin', label: 'VIN / Châssis' },
      { key: 'livery', label: 'Livrée' },
      { key: 'length', label: 'Longueur' },
      { key: 'capacity', label: 'Capacité' },
      { key: 'doors', label: 'Portes' },
      { key: 'serviceDate', label: 'Mise en service' },
      { key: 'deliveryDate', label: 'Livraison' },
      { key: 'lines', label: 'Affectations' },
      { key: 'features', label: 'Équipements' },
      { key: 'notes', label: 'Notes' },
      { key: 'photoAuthor', label: 'Photographe' }
    ];
    if (editId) {
      const index = fleetData.findIndex(v => v.id === editId || v.number === editId);
      if (index === -1) {
        showToast(`❌ Véhicule "${editId}" introuvable dans le parc (peut-être supprimé par un collègue).`);
        return;
      }
      const prevVehicle = fleetData[index];
      const vChanges = computeAuditFieldDiff(prevVehicle, updatedVehicleData, vehicleDiffFields);
      const prevPhoto = String(prevVehicle.photo || '').trim();
      const nextPhoto = String(updatedVehicleData.photo || '').trim();
      if (prevPhoto !== nextPhoto) {
        vChanges.push({ field: 'Photo principale', from: prevPhoto ? '(photo)' : '(aucune)', to: nextPhoto ? '(nouvelle photo)' : '(supprimée)' });
      }
      fleetData[index] = {
        ...prevVehicle,
        ...updatedVehicleData,
        id: prevVehicle.id || editId
      };
      savedVehicleObj = fleetData[index];
      cacheAdminJsonSafe('histo14_fleet_data', fleetData);
      if (typeof saveVehicleToSupabase === 'function') {
        supabaseSaved = await saveVehicleToSupabase(fleetData[index]);
      }
      if (typeof logAdminAuditEvent === 'function') {
        logAdminAuditEvent('update', 'vehicle', `N° ${num} — ${fullModelName} (${network})`, vChanges.length > 0 ? vChanges : [{ field: 'Fiche', from: '', to: 'Enregistrée' }]);
      }
      showToast(supabaseSaved
        ? `Le véhicule n°${num} a été mis à jour avec succès !`
        : `⚠️ Véhicule n°${num} modifié localement, mais erreur d'envoi Supabase !`);
    } else {
      const newId = `${num}-${network.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const newVehicle = {
        id: newId,
        ...updatedVehicleData
      };
      savedVehicleObj = newVehicle;
      fleetData.unshift(newVehicle);
      cacheAdminJsonSafe('histo14_fleet_data', fleetData);
      if (typeof saveVehicleToSupabase === 'function') {
        supabaseSaved = await saveVehicleToSupabase(newVehicle);
      }
      if (typeof logAdminAuditEvent === 'function') {
        logAdminAuditEvent('create', 'vehicle', `N° ${num} — ${fullModelName} (${network})`, [{ field: 'Nouveau véhicule', from: '', to: `${operator || '—'} • ${energy || ''}` }]);
      }
      showToast(supabaseSaved
        ? `Le véhicule n°${num} (${network}) a été ajouté au parc !`
        : `⚠️ Véhicule n°${num} ajouté localement, mais erreur d'envoi Supabase !`);
    }

    if (shouldSyncGallery && savedVehicleObj) {
      const addedPhotos = syncVehiclePhotosToGallery(
        savedVehicleObj,
        { line: mainPhotoLine, date: mainPhotoDate, network: mainPhotoNetwork, info: mainPhotoInfo },
        tempVehicleExtraPhotos
      );
      if (addedPhotos > 0) {
        showToast(`${addedPhotos} photo(s) ajoutée(s) à la Galerie !`);
      }
    }

    updateFleetStats();
    updateNetworkCardCounts();
    if (typeof populateDynamicNetworkFilters === 'function') populateDynamicNetworkFilters();
    renderFleet();
    vehicleAdminSubView = 'list';
    if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('vehicles');
    renderAdminModalContent();

    if (editId && savedVehicleObj) {
      openVehicleModal(savedVehicleObj.id);
    }
  } catch (err) {
    console.error('[Admin] Erreur lors de la sauvegarde véhicule:', err);
    showToast('❌ Erreur lors de l\'enregistrement : ' + (err && err.message ? err.message : 'erreur inattendue'));
  } finally {
    const btnStillThere = document.getElementById('adm-vehicle-save-btn');
    if (btnStillThere) {
      btnStillThere.disabled = false;
      btnStillThere.innerHTML = originalSaveBtnHtml;
      if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [btnStillThere] });
    }
  }
}

function handleDeleteVehicle(vehicleId) {
  if (!requireAdminPermission('vehicle')) return;
  if (confirm("Êtes-vous sûr de vouloir supprimer définitivement ce véhicule du parc ?")) {
    const target = fleetData.find(v => v.id === vehicleId || v.number === vehicleId);
    fleetData = fleetData.filter(v => v.id !== vehicleId && v.number !== vehicleId);
    cacheAdminJsonSafe('histo14_fleet_data', fleetData);
    if (typeof deleteVehicleFromSupabase === 'function') {
      deleteVehicleFromSupabase(vehicleId);
    }
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('delete', 'vehicle', target ? `N° ${target.number} — ${target.model || ''}` : String(vehicleId), [{ field: 'Suppression', from: 'Dans le parc', to: 'Supprimé' }]);
    }
    updateFleetStats();
    updateNetworkCardCounts();
    renderFleet();
    renderAdminModalContent();
    showToast("Véhicule supprimé du parc.");
  }
}

/* =========================================================================
   TAB 2: LINES & ROUTE PLANS MANAGEMENT (LISTE & FORMULAIRE COMPLET A à Z)
   ========================================================================= */

function loadLineForEdit(id) {
  const line = linesData.find(l => l.id === id || l.number === id);
  if (line && typeof setCollabEditingSession === 'function') {
    setCollabEditingSession('lines', line.id, line.updated_at || line.updatedAt);
  } else if (typeof clearCollabEditingSession === 'function') {
    clearCollabEditingSession('lines');
  }
  if (line && line.stops) {
    tempLineStops = [...line.stops];
  } else {
    tempLineStops = ["Terminus A", "Arrêt 1", "Arrêt 2", "Terminus B"];
  }
  const opMeta = (line && line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === 'object')
    ? line.keyConnections
    : {};
  tempLinePastOperators = Array.isArray(opMeta.pastOperators)
    ? JSON.parse(JSON.stringify(opMeta.pastOperators))
    : [];
  tempLineOldPlans = Array.isArray(opMeta.oldPlans)
    ? JSON.parse(JSON.stringify(opMeta.oldPlans))
    : [];
  if (line && line.rollingStock) {
    tempLineRollingStock = typeof parseLineRollingStock === 'function'
      ? parseLineRollingStock(line.rollingStock)
      : (Array.isArray(line.rollingStock)
        ? [...line.rollingStock]
        : String(line.rollingStock).split(',').map(s => s.trim()).filter(Boolean));
  } else {
    tempLineRollingStock = [];
  }
}

function getLineTabContentHtml() {
  if (lineAdminSubView === 'display') {
    return `
      <div class="space-y-4">
        <button type="button" onclick="lineAdminSubView='list'; renderAdminModalContent();" class="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition">
          <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i> Retour à la liste des lignes
        </button>
        ${getLinesDisplayEditorHtml()}
      </div>
    `;
  }
  if (lineAdminSubView === 'list') {
    return getLineListHtml();
  } else {
    return getLineFormHtml(editingLineId);
  }
}

function getLineListHtml() {
  if (typeof sortLinesByOrder === 'function') {
    linesData = sortLinesByOrder(linesData);
  }
  return `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
        <div class="relative flex-1 w-full">
          <i data-lucide="search" class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
          <input type="text" id="adm-line-search" oninput="filterAdminLineList(this.value)" placeholder="Rechercher une ligne (ex: T1, 1, 12, Express)..." class="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-medium" />
        </div>
        <div class="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start flex-wrap">
          <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">${linesData.length} ligne(s)</span>
          <button type="button" onclick="openLinesDisplayEditor()" class="px-3 py-2 bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-100 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 rounded-xl text-xs font-bold flex items-center gap-1 transition whitespace-nowrap" title="Modifier l'affichage et les filtres des lignes">
            <i data-lucide="sliders" class="w-3.5 h-3.5"></i> Affichage &amp; Filtres
          </button>
          <button type="button" onclick="resetAdminLinesOrder()" class="px-3 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1 transition whitespace-nowrap" title="Trier automatiquement T1-T3 puis 1, 2, 3...">
            <i data-lucide="arrow-up-down" class="w-3.5 h-3.5"></i> Ordre auto
          </button>
          <button type="button" onclick="startNewLineForm()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap">
            <i data-lucide="plus-circle" class="w-4 h-4"></i> + Nouvelle Ligne
          </button>
        </div>
      </div>

      <div class="max-h-[60vh] overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-2xl bg-white dark:bg-slate-900">
        <table class="w-full text-left text-xs text-slate-600 dark:text-slate-300">
          <thead class="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th class="py-2.5 px-3">Ordre</th>
              <th class="py-2.5 px-3">Indice</th>
              <th class="py-2.5 px-3">Nom de la Ligne</th>
              <th class="py-2.5 px-3">Catégorie</th>
              <th class="py-2.5 px-3">Terminus</th>
              <th class="py-2.5 px-3">Arrêts</th>
              <th class="py-2.5 px-3">Date Plan</th>
              <th class="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody id="adm-line-table-body" class="divide-y divide-slate-100 dark:divide-slate-800">
            ${linesData.map((l, idx) => renderAdminLineRow(l, idx, linesData.length)).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAdminLineRow(l, idx = 0, total = linesData.length) {
  const archived = typeof isLineArchived === 'function' ? isLineArchived(l) : false;
  return `
    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${archived ? 'bg-amber-50/40 dark:bg-amber-950/10' : ''}">
      <td class="py-2.5 px-3">
        <div class="flex items-center gap-1">
          <button type="button" onclick="moveAdminLineOrder('${l.id}', -1)" ${idx === 0 ? 'disabled' : ''} class="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-30 transition" title="Monter">
            <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" onclick="moveAdminLineOrder('${l.id}', 1)" ${idx >= total - 1 ? 'disabled' : ''} class="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-30 transition" title="Descendre">
            <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </td>
      <td class="py-2.5 px-3 font-bold">
        <span class="px-2.5 py-1 rounded-lg text-xs font-extrabold shadow-sm" style="background-color: ${l.color}; color: ${l.textColor || '#FFF'};">
          ${l.number}
        </span>
      </td>
      <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span>${l.name}</span>
          ${archived ? `<span class="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 text-[10px] font-extrabold">Ancienne</span>` : ''}
        </div>
      </td>
      <td class="py-2.5 px-3 font-semibold text-slate-500">${l.category}</td>
      <td class="py-2.5 px-3 truncate max-w-xs">${l.terminusA} ↔ ${l.terminusB}</td>
      <td class="py-2.5 px-3 font-semibold">${l.stops ? l.stops.length : l.stopsCount || 0} arrêts</td>
      <td class="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-semibold">${l.planDate || '-'}</td>
      <td class="py-2.5 px-3 text-right">
        <div class="flex items-center justify-end gap-1.5">
          <button type="button" onclick="startEditLine('${l.id}')" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold transition flex items-center gap-1">
            <i data-lucide="edit-2" class="w-3 h-3"></i> Modifier
          </button>
          <button type="button" onclick="handleDeleteLine('${l.id}')" class="p-1 text-slate-400 hover:text-red-600 transition" title="Supprimer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </td>
    </tr>
  `;
}

function moveAdminLineOrder(lineId, delta) {
  const idx = linesData.findIndex(l => String(l.id) === String(lineId) || String(l.number) === String(lineId));
  if (idx === -1) return;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= linesData.length) return;
  const temp = linesData[idx];
  linesData[idx] = linesData[targetIdx];
  linesData[targetIdx] = temp;
  if (typeof saveCustomLinesOrder === 'function') {
    saveCustomLinesOrder(linesData.map(l => l.id || l.number));
  }
  if (typeof renderLines === 'function') renderLines();
  renderAdminModalContent();
}

function resetAdminLinesOrder() {
  localStorage.removeItem('histo14_lines_order_v1');
  if (typeof sortLinesByOrder === 'function') {
    linesData = sortLinesByOrder(linesData);
  }
  if (typeof renderLines === 'function') renderLines();
  renderAdminModalContent();
  showToast("Ordre automatique des lignes rétabli.");
}

function filterAdminLineList(q) {
  const query = q.toLowerCase().trim();
  const tbody = document.getElementById('adm-line-table-body');
  if (!tbody) return;

  const matches = linesData.filter(l => 
    l.number.toLowerCase().includes(query) ||
    l.name.toLowerCase().includes(query) ||
    (l.category && l.category.toLowerCase().includes(query)) ||
    (l.terminusA && l.terminusA.toLowerCase().includes(query)) ||
    (l.terminusB && l.terminusB.toLowerCase().includes(query))
  );

  tbody.innerHTML = matches.map(l => renderAdminLineRow(l)).join('');
  lucide.createIcons();
}

function startNewLineForm() {
  editingLineId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('lines');
  tempLineStops = ["Terminus A", "Arrêt intermédiaire 1", "Arrêt intermédiaire 2", "Terminus B"];
  tempLinePastOperators = [];
  tempLineOldPlans = [];
  tempLineRollingStock = ['Iveco Urbanway 12 GNV'];
  lineAdminSubView = 'form';
  renderAdminModalContent();
}

function startEditLine(id) {
  editingLineId = id;
  loadLineForEdit(id);
  lineAdminSubView = 'form';
  renderAdminModalContent();
}

function getLineFormHtml(editId = null) {
  let l = null;
  if (editId) {
    l = linesData.find(item => item.id === editId || item.number === editId);
  }
  const isEditing = !!l;

  return `
    <form id="add-line-form" onsubmit="handleSaveLine(event, '${editId || ''}')" class="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
      
      <div class="flex items-center justify-between bg-slate-100 dark:bg-slate-800/80 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
        <button type="button" onclick="lineAdminSubView = 'list'; renderAdminModalContent();" class="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-600 flex items-center gap-1.5">
          <i data-lucide="arrow-left" class="w-4 h-4"></i> Retour à la liste des lignes
        </button>
        <span class="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
          ${isEditing ? `Modification Ligne ${l.number} (${l.name})` : '+ Création d\'une nouvelle ligne'}
        </span>
      </div>

      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="tag" class="w-4 h-4 text-emerald-600"></i> 1. Informations Générales & Indice
        </h4>


        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Indice de Ligne *</label>
            <input type="text" id="adm-line-num" required value="${l ? l.number : ''}" oninput="updateAdminLineBadgePreview()" placeholder="ex: T1, 12, N1" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-bold" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Nom complet de la Ligne *</label>
            <input type="text" id="adm-line-name" required value="${l ? l.name : ''}" placeholder="ex: Tramway T1, Liane 1, Ligne 12" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Catégorie *</label>
            <select id="adm-line-category" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold">
              <option value="Tramway" ${l && l.category === 'Tramway' ? 'selected' : ''}>Tramway</option>
              <option value="Liane" ${l && l.category === 'Liane' ? 'selected' : ''}>Liane (Ligne structurante)</option>
              <option value="Urbaine" ${l && l.category === 'Urbaine' ? 'selected' : ''}>Urbaine</option>
              <option value="Express" ${l && l.category === 'Express' ? 'selected' : ''}>Express</option>
              <option value="Périurbaine" ${l && l.category === 'Périurbaine' ? 'selected' : ''}>Périurbaine (Lignes 30-37)</option>
              <option value="Scolaire" ${l && l.category === 'Scolaire' ? 'selected' : ''}>Scolaire (Lignes 100-138)</option>
              <option value="Complémentaire" ${l && l.category === 'Complémentaire' ? 'selected' : ''}>Complémentaire</option>
              <option value="Flex" ${l && (l.category === 'Flex' || l.category === 'Transport à la demande') ? 'selected' : ''}>Twistoflex / À la demande</option>
              <option value="Navette" ${l && l.category === 'Navette' ? 'selected' : ''}>Navette Centre-Ville</option>
              <option value="Nocturne" ${l && l.category === 'Nocturne' ? 'selected' : ''}>Nocturne (Noctibus)</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Terminus A *</label>
            <input type="text" id="adm-line-termA" required value="${l ? escapeMagAttr(l.terminusA || '') : ''}" placeholder="ex: Caen - Théâtre" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Terminus B *</label>
            <input type="text" id="adm-line-termB" required value="${l ? escapeMagAttr(l.terminusB || '') : ''}" placeholder="ex: Mondeville 2" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Terminus C <span class="text-[10px] font-normal text-slate-400">(1/2, optionnel)</span></label>
            <input type="text" id="adm-line-termC" value="${l ? escapeMagAttr(l.terminusC || (l.keyConnections && !Array.isArray(l.keyConnections) ? l.keyConnections.terminusC : '') || '') : ''}" placeholder="ex: HÉROUVILLE - Sphère" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
            <select id="adm-line-term-order" class="mt-1.5 w-full px-2.5 py-1.5 text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 outline-none" title="Ordre d'affichage des terminus sur la carte">
              <option value="A-B-C" ${(!l || !((l.terminusOrder || (l.keyConnections && !Array.isArray(l.keyConnections) ? l.keyConnections.terminusOrder : ''))) || ((l.terminusOrder || (l.keyConnections && !Array.isArray(l.keyConnections) ? l.keyConnections.terminusOrder : '')) === 'A-B-C')) ? 'selected' : ''}>Ordre : A - B / C</option>
              <option value="A-C-B" ${(l && ((l.terminusOrder || (l.keyConnections && !Array.isArray(l.keyConnections) ? l.keyConnections.terminusOrder : '')) === 'A-C-B')) ? 'selected' : ''}>Ordre : A / C - B</option>
              <option value="C-A-B" ${(l && ((l.terminusOrder || (l.keyConnections && !Array.isArray(l.keyConnections) ? l.keyConnections.terminusOrder : '')) === 'C-A-B')) ? 'selected' : ''}>Ordre : C / A - B</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Couleur Badge (Fond)</label>
            <div class="flex items-center gap-2">
              <input type="color" id="adm-line-color" value="${l && l.color ? l.color : '#00875A'}" oninput="document.getElementById('adm-line-color-hex').value = this.value; updateAdminLineBadgePreview();" class="w-10 h-9 p-0 border border-slate-300 rounded-lg cursor-pointer bg-transparent flex-shrink-0" />
              <input type="text" id="adm-line-color-hex" value="${l && l.color ? l.color : '#00875A'}" oninput="if(/^#[0-9A-Fa-f]{6}$/.test(this.value)){ document.getElementById('adm-line-color').value = this.value; } updateAdminLineBadgePreview();" class="w-full px-2 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none" />
            </div>
          </div>
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Couleur du chiffre / texte</label>
              <div class="flex items-center gap-1.5">
                <span class="text-[10px] text-slate-400">Aperçu :</span>
                <span id="adm-line-badge-preview" class="px-2.5 py-0.5 rounded-lg text-xs font-extrabold shadow-sm" style="background-color: ${l && l.color ? l.color : '#00875A'}; color: ${l && l.textColor ? l.textColor : '#FFFFFF'};">${l ? l.number : '1'}</span>
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <input type="color" id="adm-line-text-color" value="${l && l.textColor ? l.textColor : '#FFFFFF'}" oninput="document.getElementById('adm-line-text-color-hex').value = this.value; updateAdminLineBadgePreview();" class="w-10 h-9 p-0 border border-slate-300 rounded-lg cursor-pointer bg-transparent flex-shrink-0" />
              <input type="text" id="adm-line-text-color-hex" value="${l && l.textColor ? l.textColor : '#FFFFFF'}" oninput="if(/^#[0-9A-Fa-f]{6}$/.test(this.value)){ document.getElementById('adm-line-text-color').value = this.value; } updateAdminLineBadgePreview();" class="flex-1 min-w-0 px-2 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none" />
              <button type="button" onclick="setAdminLineTextColorPreset('#FFFFFF')" class="px-2 py-2 text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-slate-100" title="Texte Blanc">Blanc</button>
              <button type="button" onclick="setAdminLineTextColorPreset('#0F172A')" class="px-2 py-2 text-[11px] font-bold bg-slate-900 text-white border border-slate-700 rounded-xl hover:bg-slate-800" title="Texte Noir">Noir</button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Fréquence horaire (Semaine)</label>
            <input type="text" id="adm-line-freq" value="${l ? escapeMagAttr(l.frequency || '') : '10 min'}" placeholder="ex: 4 à 6 min, 10 min" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Fréquence week-end (Sam. / Dim.)</label>
            ${(() => {
              const wkFreq = l
                ? (l.weekendFrequency || l.frequencyWeekend || (l.keyConnections && !Array.isArray(l.keyConnections) ? l.keyConnections.weekendFrequency : '') || '')
                : '';
              return `<input type="text" id="adm-line-freq-weekend" value="${escapeMagAttr(wkFreq)}" placeholder="ex: Sam. 15 min • Dim. 30 min" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />`;
            })()}
          </div>
        </div>

        <!-- Statut d'exploitation (Actuelle vs Ancienne ligne archivée) -->
        ${(() => {
          const arch = (l && typeof getLineArchiveMeta === 'function')
            ? getLineArchiveMeta(l)
            : { archived: false, retiredPeriod: '', retiredNote: '', replacedByLineId: '', notReplaced: false };
          const allOtherLines = (typeof linesData !== 'undefined' && Array.isArray(linesData) ? linesData : [])
            .filter(ol => ol && (!l || String(ol.id) !== String(l.id)))
            .sort((a, b) => String(a.number || '').localeCompare(String(b.number || ''), 'fr', { numeric: true }));
          const currentReplacedVal = arch.notReplaced ? '__none__' : (arch.replacedByLineId || '');
          return `
            <div class="p-3 rounded-xl border ${arch.archived ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'} space-y-2.5">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Statut de la ligne</label>
                  <select id="adm-line-archived" onchange="document.getElementById('adm-line-archive-fields').classList.toggle('hidden', this.value !== 'archived')" class="w-full px-2.5 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none">
                    <option value="active" ${!arch.archived ? 'selected' : ''}>🟢 Actuelle (En service)</option>
                    <option value="archived" ${arch.archived ? 'selected' : ''}>📜 Ancienne ligne (Plus exploitée)</option>
                  </select>
                </div>
                <div id="adm-line-archive-fields" class="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${arch.archived ? '' : 'hidden'}">
                  <div>
                    <label class="block text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-1">Période d'exploitation / fin</label>
                    <input type="text" id="adm-line-retired-period" value="${escapeMagAttr(arch.retiredPeriod)}" placeholder="ex: 2014 - Août 2023" class="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl outline-none" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-1">Ligne qui la remplace</label>
                    <select id="adm-line-replaced-by" class="w-full px-2.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl outline-none">
                      <option value="" ${currentReplacedVal === '' ? 'selected' : ''}>— Non précisé —</option>
                      <option value="__none__" ${currentReplacedVal === '__none__' ? 'selected' : ''}>🚫 Non remplacée</option>
                      ${allOtherLines.map(ol => {
                        const isArchOther = typeof isLineArchived === 'function' ? isLineArchived(ol) : false;
                        return `<option value="${escapeMagAttr(ol.id)}" ${currentReplacedVal === String(ol.id) ? 'selected' : ''}>Ligne ${escapeMagAttr(ol.number)}${ol.name ? ' — ' + escapeMagAttr(ol.name) : ''}${isArchOther ? ' (ancienne)' : ''}</option>`;
                      }).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-1">Note complémentaire</label>
                    <input type="text" id="adm-line-retired-note" value="${escapeMagAttr(arch.retiredNote)}" placeholder="ex: Fusionnée avec la 12" class="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl outline-none" />
                  </div>
                </div>
              </div>
            </div>
          `;
        })()}

        <!-- Matériel engagé (Sélectionnable par type/modèle) -->
        <div class="pt-2 space-y-2">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Matériel engagé (cliquez pour sélectionner/désélectionner)</label>
          <div id="adm-line-stock-chips" class="flex flex-wrap gap-1.5">
            ${renderLineRollingStockChipsHtml()}
          </div>
          <div class="flex gap-2">
            <input type="text" id="adm-line-stock-custom" placeholder="Ajouter un autre modèle / type de matériel..." class="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none" />
            <button type="button" onclick="addCustomLineRollingStock()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition">+ Ajouter</button>
          </div>
        </div>

        <!-- Exploitant actuel & Anciens exploitants de la ligne -->
        ${(() => {
          const opMeta = (l && l.keyConnections && !Array.isArray(l.keyConnections) && typeof l.keyConnections === 'object') ? l.keyConnections : {};
          const curOp = (l && l.operator) || opMeta.currentOperator || 'RD Caen la Mer';
          const curSince = (l && l.operatorSince) || opMeta.currentSince || '';
          return `
            <div class="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Exploitant actuel de la ligne</label>
                  <input type="text" id="adm-line-operator" value="${curOp.replace(/"/g, '&quot;')}" placeholder="ex: RD Caen la Mer" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Exploite depuis</label>
                  <input type="text" id="adm-line-since" value="${curSince.replace(/"/g, '&quot;')}" placeholder="ex: 1er Janvier 2025" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
              </div>
              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-bold text-red-600 dark:text-red-400">Anciens exploitants de la ligne</span>
                  <button type="button" onclick="addLinePastOperatorRow()" class="px-2.5 py-1 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg text-[11px] font-bold transition">+ Ajouter un ancien exploitant</button>
                </div>
                <div id="adm-line-past-ops-container" class="space-y-2">
                  ${renderLinePastOperatorsRowsHtml()}
                </div>
              </div>
            </div>
          `;
        })()}
      </div>

      <!-- 2. DATE DE VALIDITÉ DU PLAN -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="calendar" class="w-4 h-4 text-emerald-600"></i> 2. Date de Validité du Plan
        </h4>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date officielle du Plan de Ligne *</label>
          <input type="text" id="adm-line-plandate" required value="${l ? l.planDate || '1er Septembre 2025 (Édition 2025/2026)' : '1er Septembre 2025 (Édition 2025/2026)'}" placeholder="ex: 1er Septembre 2025 (Édition 2025/2026)" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold text-emerald-600" />
        </div>
      </div>

      <!-- 3. ARRÊTS DU TRACÉ (THERMOMÈTRE) -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex items-center justify-between">
          <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="git-commit" class="w-4 h-4 text-emerald-600"></i> 3. Arrêts du Tracé (Plan Thermomètre)
          </h4>
          <span class="text-xs text-emerald-600 font-bold" id="adm-line-stops-count">${tempLineStops.length} arrêt(s)</span>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Liste des arrêts (séparés par des virgules ou sauts de ligne) :</label>
          <textarea id="adm-line-stops" rows="4" placeholder="Terminus A, Station 2, Station 3, ..., Terminus B" class="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none leading-relaxed">${tempLineStops.join(', ')}</textarea>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Description du Tracé & Quartiers Traversés :</label>
          <textarea id="adm-line-desc" rows="2" placeholder="Détail du parcours..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none">${l ? l.description || '' : ''}</textarea>
        </div>
      </div>

      <!-- 4. ANCIENS PLANS DE LA LIGNE -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="archive" class="w-4 h-4 text-amber-600"></i> 4. Anciens Plans de la Ligne
          </h4>
          <button type="button" onclick="addLineOldPlanRow()" class="px-3 py-1 bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-xl text-xs font-bold transition">+ Ajouter un ancien plan</button>
        </div>
        <div id="adm-line-old-plans-container" class="space-y-3">
          ${renderLineOldPlansRowsHtml()}
        </div>
      </div>

      <!-- FOOTER ACTIONS -->
      <div class="pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 sticky bottom-0 bg-white dark:bg-slate-900 py-2">
        <div>
          ${isEditing ? `
            <button type="button" onclick="handleDeleteLine('${l.id}')" class="px-3 py-2 bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 hover:bg-red-200 rounded-xl text-xs font-bold flex items-center gap-1 transition">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Supprimer cette ligne
            </button>
          ` : ''}
        </div>

        <div class="flex items-center gap-2">
          <button type="button" onclick="lineAdminSubView = 'list'; renderAdminModalContent();" class="px-4 py-2 text-slate-500 hover:text-slate-700 text-xs font-semibold">
            Annuler
          </button>
          <button type="submit" class="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-lg shadow-emerald-600/25">
            <i data-lucide="${isEditing ? 'save' : 'plus-circle'}" class="w-4 h-4"></i>
            ${isEditing ? 'Enregistrer la ligne' : 'Créer la ligne'}
          </button>
        </div>
      </div>
    </form>
  `;
}

function getAvailableRollingStockOptions() {
  const defaults = [
    'Alstom Citadis 305 (Série 1000)',
    'Iveco Urbanway 12 GNV',
    'Iveco Urbanway 18 GNV',
    'Iveco Crealis 18 GNV',
    'Mercedes Citaro C2',
    'Mercedes Citaro G C2',
    'Heuliez GX 137',
    'Heuliez GX 337',
    'Bolloré Bluebus 6',
    'Dietrich City 23',
    'Iveco Crossway LE',
    'Bus Standard (12m)',
    'Bus Articulé (18m)',
    'Midibus / Minibus'
  ];
  const merged = [...defaults];
  // Ajouter aussi les types de véhicules des presets admin et les modèles présents dans le parc
  try {
    const presets = typeof getAdminPresets === 'function' ? getAdminPresets() : null;
    if (presets && Array.isArray(presets.vehicleTypes)) {
      presets.vehicleTypes.forEach(t => {
        const clean = String(t || '').trim();
        if (clean && !merged.includes(clean)) merged.push(clean);
      });
    }
    if (typeof fleetData !== 'undefined' && Array.isArray(fleetData)) {
      fleetData.forEach(v => {
        const m = v && v.model ? String(v.model).trim() : '';
        if (m && !merged.includes(m)) merged.push(m);
      });
    }
  } catch (e) {}
  (tempLineRollingStock || []).forEach(item => {
    if (item && !merged.includes(item)) merged.push(item);
  });
  return merged;
}

function renderLineRollingStockChipsHtml() {
  const options = getAvailableRollingStockOptions();
  return options.map((opt, idx) => {
    const active = (tempLineRollingStock || []).includes(opt);
    const safeText = String(opt)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `
      <button type="button" onclick="toggleLineRollingStockByIdx(${idx})" class="px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${active ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'}">
        ${active ? '✓ ' : '+ '}${safeText}
      </button>
    `;
  }).join('');
}

function toggleLineRollingStockByIdx(optionIdx) {
  const options = getAvailableRollingStockOptions();
  const item = options[optionIdx];
  if (item === undefined) return;
  toggleLineRollingStock(item);
}

function toggleLineRollingStock(item) {
  const idx = tempLineRollingStock.indexOf(item);
  if (idx >= 0) {
    tempLineRollingStock.splice(idx, 1);
  } else {
    tempLineRollingStock.push(item);
  }
  const el = document.getElementById('adm-line-stock-chips');
  if (el) el.innerHTML = renderLineRollingStockChipsHtml();
}

function addCustomLineRollingStock() {
  const input = document.getElementById('adm-line-stock-custom');
  if (!input) return;
  const val = input.value.trim();
  if (!val) return;
  if (!tempLineRollingStock.includes(val)) tempLineRollingStock.push(val);
  input.value = '';
  const el = document.getElementById('adm-line-stock-chips');
  if (el) el.innerHTML = renderLineRollingStockChipsHtml();
}

function renderLineOldPlansRowsHtml() {
  if (!tempLineOldPlans || tempLineOldPlans.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucun ancien plan archivé. Cliquez sur "+ Ajouter un ancien plan".</p>`;
  }
  return tempLineOldPlans.map((op, idx) => {
    const stopsText = Array.isArray(op.stops) ? op.stops.join(', ') : (op.stops || '');
    return `
      <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900/60 space-y-2">
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <input type="text" value="${(op.date || '').replace(/"/g, '&quot;')}" oninput="updateLineOldPlanField(${idx}, 'date', this.value)" placeholder="Date / Période (ex: Sept. 2022 - Août 2024)" class="sm:col-span-5 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
          <input type="text" value="${(op.operator || '').replace(/"/g, '&quot;')}" oninput="updateLineOldPlanField(${idx}, 'operator', this.value)" placeholder="Exploitant (ex: Keolis Caen)" class="sm:col-span-6 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold" />
          <button type="button" onclick="removeLineOldPlanRow(${idx})" class="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 transition flex items-center justify-center" title="Supprimer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
        <input type="text" value="${(op.info || '').replace(/"/g, '&quot;')}" oninput="updateLineOldPlanField(${idx}, 'info', this.value)" placeholder="Petites infos (ex: Ancien terminus à Place de la Mare...)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        <textarea rows="2" oninput="updateLineOldPlanField(${idx}, 'stops', this.value)" placeholder="Arrêts de l'ancien plan séparés par des virgules..." class="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none">${stopsText}</textarea>
      </div>
    `;
  }).join('');
}

function refreshLineOldPlansRows() {
  const container = document.getElementById('adm-line-old-plans-container');
  if (container) {
    container.innerHTML = renderLineOldPlansRowsHtml();
    lucide.createIcons();
  }
}

function addLineOldPlanRow() {
  tempLineOldPlans.push({ date: '', operator: '', info: '', stops: '' });
  refreshLineOldPlansRows();
}

function removeLineOldPlanRow(idx) {
  tempLineOldPlans.splice(idx, 1);
  refreshLineOldPlansRows();
}

function updateLineOldPlanField(idx, field, value) {
  if (tempLineOldPlans[idx]) {
    tempLineOldPlans[idx][field] = value;
  }
}

function renderLinePastOperatorsRowsHtml() {
  if (!tempLinePastOperators || tempLinePastOperators.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucun ancien exploitant enregistré pour cette ligne.</p>`;
  }
  return tempLinePastOperators.map((op, idx) => `
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-red-900/60">
      <input type="text" value="${(op.operator || '').replace(/"/g, '&quot;')}" oninput="updateLinePastOperatorField(${idx}, 'operator', this.value)" placeholder="Ancien exploitant (ex: Keolis Caen)" class="sm:col-span-6 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold" />
      <input type="text" value="${(op.period || '').replace(/"/g, '&quot;')}" oninput="updateLinePastOperatorField(${idx}, 'period', this.value)" placeholder="Période (ex: 2019 - 2024)" class="sm:col-span-5 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
      <button type="button" onclick="removeLinePastOperatorRow(${idx})" class="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 transition flex items-center justify-center" title="Supprimer">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');
}

function refreshLinePastOperatorsRows() {
  const container = document.getElementById('adm-line-past-ops-container');
  if (container) {
    container.innerHTML = renderLinePastOperatorsRowsHtml();
    lucide.createIcons();
  }
}

function addLinePastOperatorRow() {
  tempLinePastOperators.push({ operator: '', period: '' });
  refreshLinePastOperatorsRows();
}

function removeLinePastOperatorRow(idx) {
  tempLinePastOperators.splice(idx, 1);
  refreshLinePastOperatorsRows();
}

function updateLinePastOperatorField(idx, field, value) {
  if (tempLinePastOperators[idx]) {
    tempLinePastOperators[idx][field] = value;
  }
}

function updateAdminLineBadgePreview() {
  const prev = document.getElementById('adm-line-badge-preview');
  if (!prev) return;
  const num = (document.getElementById('adm-line-num')?.value || '').trim() || '1';
  const bg = (document.getElementById('adm-line-color-hex')?.value || document.getElementById('adm-line-color')?.value || '#00875A').trim();
  const fg = (document.getElementById('adm-line-text-color-hex')?.value || document.getElementById('adm-line-text-color')?.value || '#FFFFFF').trim();
  prev.textContent = num;
  prev.style.backgroundColor = bg;
  prev.style.color = fg;
}

function setAdminLineTextColorPreset(hex) {
  const picker = document.getElementById('adm-line-text-color');
  const hexEl = document.getElementById('adm-line-text-color-hex');
  if (picker) picker.value = hex;
  if (hexEl) hexEl.value = hex;
  updateAdminLineBadgePreview();
}

async function handleSaveLine(e, editId) {
  e.preventDefault();
  if (!requireAdminPermission('line')) return;

  if (editId && typeof checkSupabaseEditConflict === 'function') {
    const conflict = await checkSupabaseEditConflict('lines', editId);
    if (!conflict.ok) {
      loadLineForEdit(editId);
      renderAdminModalContent();
      return;
    }
  }

  const num = document.getElementById('adm-line-num').value.trim();
  const name = document.getElementById('adm-line-name').value.trim();
  const category = document.getElementById('adm-line-category').value;
  const planDate = document.getElementById('adm-line-plandate').value.trim() || '1er Septembre 2025 (Édition 2025/2026)';
  const termA = document.getElementById('adm-line-termA').value.trim();
  const termB = document.getElementById('adm-line-termB').value.trim();
  const termC = (document.getElementById('adm-line-termC')?.value || '').trim();
  const color = (document.getElementById('adm-line-color-hex')?.value || document.getElementById('adm-line-color')?.value || '#00875A').trim();
  const textColor = (document.getElementById('adm-line-text-color-hex')?.value || document.getElementById('adm-line-text-color')?.value || '#FFFFFF').trim();
  const freq = document.getElementById('adm-line-freq').value.trim() || '10 min';
  const weekendFreq = (document.getElementById('adm-line-freq-weekend')?.value || '').trim();
  const isArchived = document.getElementById('adm-line-archived')?.value === 'archived';
  const retiredPeriod = isArchived ? (document.getElementById('adm-line-retired-period')?.value || '').trim() : '';
  const retiredNote = isArchived ? (document.getElementById('adm-line-retired-note')?.value || '').trim() : '';
  const replacedByRaw = isArchived ? (document.getElementById('adm-line-replaced-by')?.value || '').trim() : '';
  const notReplaced = isArchived && replacedByRaw === '__none__';
  const replacedByLineId = (isArchived && replacedByRaw && replacedByRaw !== '__none__') ? replacedByRaw : '';
  const stopsRaw = document.getElementById('adm-line-stops').value.trim();
  const desc = document.getElementById('adm-line-desc').value.trim() || `Liaison régulière reliant ${termA} à ${termB}.`;
  const lineOpEl = document.getElementById('adm-line-operator');
  const lineSinceEl = document.getElementById('adm-line-since');
  const lineOp = lineOpEl ? lineOpEl.value.trim() : 'RD Caen la Mer';
  const lineSince = lineSinceEl ? lineSinceEl.value.trim() : '';
  const pastOpsClean = (tempLinePastOperators || [])
    .filter(op => op && (op.operator || op.period))
    .map(op => ({ operator: (op.operator || '').trim(), period: (op.period || '').trim() }));

  const stock = (tempLineRollingStock && tempLineRollingStock.length > 0) ? [...tempLineRollingStock] : [];
  const stops = stopsRaw ? stopsRaw.split(/,|\n/).map(s => s.trim()).filter(s => s.length > 0) : [termA, "Arrêt intermédiaire", termB];

  const oldPlansClean = (tempLineOldPlans || [])
    .filter(op => op && (op.date || op.operator || op.info || (op.stops && String(op.stops).trim())))
    .map(op => ({
      date: (op.date || '').trim(),
      operator: (op.operator || '').trim(),
      info: (op.info || '').trim(),
      stops: Array.isArray(op.stops)
        ? op.stops
        : String(op.stops || '').split(/,|\n/).map(s => s.trim()).filter(Boolean)
    }));

  const existingLine = linesData.find(l => l.id === (editId || `L${num.replace(/\s+/g, '')}`) || l.number === num);
  const existingRouteConfig = existingLine
    ? (existingLine.routeConfig || (existingLine.keyConnections && !Array.isArray(existingLine.keyConnections) ? existingLine.keyConnections.routeConfig : null))
    : null;
  const termOrderRaw = (document.getElementById('adm-line-term-order')?.value || 'A-B-C').trim();
  const termOrder = ['A-B-C', 'A-C-B', 'C-A-B'].includes(termOrderRaw) ? termOrderRaw : 'A-B-C';
  const mergedRouteConfig = (existingRouteConfig || termC)
    ? {
        ...(existingRouteConfig || {}),
        ...(termC ? {
          partialStop: termC,
          partialLabel: (existingRouteConfig && existingRouteConfig.partialLabel) || '1/2 • Terminus partiel',
          mode: (existingRouteConfig && existingRouteConfig.mode && existingRouteConfig.mode !== 'linear') ? existingRouteConfig.mode : 'partial'
        } : {
          partialStop: (existingRouteConfig && existingRouteConfig.partialStop && existingLine && existingRouteConfig.partialStop !== existingLine.terminusC) ? existingRouteConfig.partialStop : ''
        })
      }
    : null;
  const lineObj = {
    ...(existingLine || {}),
    id: editId || `L${num.replace(/\s+/g, '')}`,
    number: num,
    name: name,
    type: category === 'Tramway' ? 'Tramway' : (category.includes('Flex') || category.includes('Navette') ? 'Minibus' : 'Bus'),
    category: category,
    color: color,
    textColor: textColor,
    terminusA: termA,
    terminusB: termB,
    terminusC: termC,
    terminusOrder: termOrder,
    stationsCount: stops.length,
    stopsCount: stops.length,
    frequency: freq,
    weekendFrequency: weekendFreq,
    archived: isArchived,
    retiredPeriod: retiredPeriod,
    retiredNote: retiredNote,
    replacedByLineId: replacedByLineId,
    notReplaced: notReplaced,
    planDate: planDate,
    planUrl: '',
    schedulePdfUrl: '',
    stops: stops,
    rollingStock: stock,
    ...(mergedRouteConfig ? { routeConfig: mergedRouteConfig } : {}),
    keyConnections: {
      currentOperator: lineOp,
      currentSince: lineSince,
      pastOperators: pastOpsClean,
      oldPlans: oldPlansClean,
      weekendFrequency: weekendFreq,
      terminusC: termC,
      terminusOrder: termOrder,
      archived: isArchived,
      retiredPeriod: retiredPeriod,
      retiredNote: retiredNote,
      replacedByLineId: replacedByLineId,
      notReplaced: notReplaced,
      ...(mergedRouteConfig ? { routeConfig: mergedRouteConfig } : {})
    },
    description: desc,
    history: (existingLine && existingLine.history) || `Ligne du réseau Twisto.`,
    updated_at: new Date().toISOString()
  };

  const existingIdx = linesData.findIndex(l => l.id === lineObj.id || l.number === num);
  if (existingIdx !== -1) {
    const prevLine = linesData[existingIdx];
    const lineDiff = computeAuditFieldDiff(prevLine, lineObj, [
      { key: 'number', label: 'N°' },
      { key: 'name', label: 'Nom' },
      { key: 'category', label: 'Catégorie' },
      { key: 'frequency', label: 'Fréquence' },
      { key: 'terminusA', label: 'Terminus A' },
      { key: 'terminusB', label: 'Terminus B' },
      { key: 'rollingStock', label: 'Matériel' },
      { key: 'description', label: 'Description' }
    ]);
    linesData[existingIdx] = lineObj;
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('update', 'line', `Ligne ${num}${lineObj.name ? ' — ' + lineObj.name : ''}`, lineDiff.length > 0 ? lineDiff : [{ field: 'Fiche ligne', from: '', to: 'Enregistrée' }]);
    }
    showToast(`La ligne ${num} a été mise à jour !`);
  } else {
    linesData.push(lineObj);
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('create', 'line', `Ligne ${num}${lineObj.name ? ' — ' + lineObj.name : ''}`, [{ field: 'Nouvelle ligne', from: '', to: lineObj.category || '' }]);
    }
    showToast(`La ligne ${num} a été créée avec succès !`);
  }

  cacheAdminJsonSafe('histo14_lines_data_v3', linesData);
  if (typeof saveLineToSupabase === 'function') {
    saveLineToSupabase(lineObj);
  }
  renderLines();
  lineAdminSubView = 'list';
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('lines');
  renderAdminModalContent();
}

function handleDeleteLine(lineId) {
  if (!requireAdminPermission('line')) return;
  if (confirm("Êtes-vous sûr de vouloir supprimer cette ligne et son plan ?")) {
    const target = linesData.find(l => l.id === lineId || l.number === lineId);
    linesData = linesData.filter(l => l.id !== lineId && l.number !== lineId);
    cacheAdminJsonSafe('histo14_lines_data_v3', linesData);
    if (typeof deleteLineFromSupabase === 'function') {
      deleteLineFromSupabase(lineId);
    }
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('delete', 'line', target ? `Ligne ${target.number}` : String(lineId), [{ field: 'Suppression', from: 'Active', to: 'Supprimée' }]);
    }
    renderLines();
    renderAdminModalContent();
    showToast("Ligne supprimée.");
  }
}

/* =========================================================================
   TAB 3: PHOTO GALLERY MANAGEMENT
   ========================================================================= */

function startEditGalleryPhoto(id) {
  if (!requireAdminPermission('photo')) return;
  const rawPhoto = (galleryData || []).find(p => p && p.id === id);
  if (!rawPhoto) return;
  const photo = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(rawPhoto) : rawPhoto;
  editingPhotoId = id;
  if (typeof setCollabEditingSession === 'function') {
    setCollabEditingSession('gallery', photo.id, photo.updated_at || photo.updatedAt);
  }
  tempPhotoEditMeta = {
    network: photo.network || '',
    line: photo.line || '',
    lineBg: photo.lineBg || '',
    lineText: photo.lineText || '#FFFFFF',
    info: photo.info || ''
  };
  renderAdminModalContent();
  const body = document.getElementById('admin-form-container');
  if (body) body.scrollTop = 0;
}

function cancelEditGalleryPhoto() {
  editingPhotoId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('gallery');
  tempPhotoEditMeta = { network: '', line: '', lineBg: '', lineText: '#FFFFFF', info: '' };
  renderAdminModalContent();
}

function getPhotoTabContentHtml() {
  const allPhotos = (galleryData || []).map(rawP => typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(rawP) : rawP);
  const pendingPhotos = allPhotos.filter(p => p && p.status === 'pending');
  const rejectedPhotos = allPhotos.filter(p => p && p.status === 'rejected');
  const photos = allPhotos.filter(p => !p || (p.status !== 'pending' && p.status !== 'rejected'));
  const presets = getPresets();
  const rawEdit = editingPhotoId ? allPhotos.find(p => p && p.id === editingPhotoId) : null;
  const editPhoto = rawEdit || null;
  const curTitle = editPhoto ? (editPhoto.title || '') : '';
  const curAuthor = editPhoto ? (editPhoto.author !== undefined && editPhoto.author !== null ? editPhoto.author : '') : (getAdminUsername() || 'Alexs_14');
  const curLoc = editPhoto ? (editPhoto.displayLocation || editPhoto.location || '') : '';
  const curDate = editPhoto ? (editPhoto.date || new Date().toISOString().split('T')[0]) : new Date().toISOString().split('T')[0];
  const curUrl = editPhoto ? (editPhoto.url || '') : '';
  const curNet = editPhoto ? (editPhoto.network || '') : (tempPhotoEditMeta.network || '');
  const curLine = editPhoto ? (editPhoto.line || '') : (tempPhotoEditMeta.line || '');
  const curLineBg = editPhoto ? (editPhoto.lineBg || '') : (tempPhotoEditMeta.lineBg || '');
  const curLineText = editPhoto ? (editPhoto.lineText || '#FFFFFF') : (tempPhotoEditMeta.lineText || '#FFFFFF');
  const curInfo = editPhoto ? (editPhoto.info || '') : (tempPhotoEditMeta.info || '');
  const curShowLine = editPhoto ? !!editPhoto.showLineInGallery : false;

  const pendingSectionHtml = pendingPhotos.length > 0 ? `
    <div class="p-4 bg-amber-50/80 dark:bg-amber-950/25 rounded-2xl border border-amber-300 dark:border-amber-800 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h4 class="font-black text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <i data-lucide="inbox" class="w-4 h-4 text-amber-600"></i>
          Propositions en attente de validation (${pendingPhotos.length})
        </h4>
        <span class="text-[11px] font-semibold text-amber-700 dark:text-amber-300">Cochez/modifiez les infos à garder avant de valider</span>
      </div>
      <div class="space-y-3">
        ${pendingPhotos.map(p => {
          const sid = escapeMagAttr(p.id);
          const safeIdJs = String(p.id || '').replace(/'/g, "\\'");
          const locVal = p.displayLocation || p.location || '';
          return `
            <div class="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-amber-200 dark:border-amber-800/80 shadow-sm space-y-3">
              <div class="flex flex-col sm:flex-row gap-3">
                <div class="w-full sm:w-52 aspect-video rounded-xl overflow-hidden bg-slate-900 flex-shrink-0 border border-slate-200 dark:border-slate-700 cursor-pointer" onclick="if(typeof openLightbox==='function') openLightbox('${String(p.url || '').replace(/'/g, "\\'")}', '${String(p.title || '').replace(/'/g, "\\'")}')">
                  <img src="${escapeMagAttr(p.url)}" alt="${escapeMagAttr(p.title)}" class="w-full h-full object-cover" />
                </div>
                <div class="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div class="sm:col-span-2">
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5">
                      <span>Titre publié</span>
                    </label>
                    <input type="text" id="prop-mod-title-${sid}" value="${escapeMagAttr(p.title || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div>
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-veh-${sid}" checked class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>N° véhicule</span>
                    </label>
                    <input type="text" id="prop-mod-veh-${sid}" value="${escapeMagAttr(p.vehicleNumber || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div>
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-date-${sid}" ${p.date ? 'checked' : ''} class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>Date</span>
                    </label>
                    <input type="date" id="prop-mod-date-${sid}" value="${escapeMagAttr(p.date || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div>
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-author-${sid}" ${p.author ? 'checked' : ''} class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>Auteur (&copy;)</span>
                    </label>
                    <input type="text" id="prop-mod-author-${sid}" value="${escapeMagAttr(p.author || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div>
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-line-${sid}" ${p.line ? 'checked' : ''} class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>Ligne</span>
                    </label>
                    <input type="text" id="prop-mod-line-${sid}" value="${escapeMagAttr(p.line || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div>
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-loc-${sid}" ${locVal ? 'checked' : ''} class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>Lieu</span>
                    </label>
                    <input type="text" id="prop-mod-loc-${sid}" value="${escapeMagAttr(locVal)}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div>
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-net-${sid}" ${p.network ? 'checked' : ''} class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>Réseau</span>
                    </label>
                    <input type="text" id="prop-mod-net-${sid}" value="${escapeMagAttr(p.network || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                  <div class="sm:col-span-2">
                    <label class="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300 mb-0.5 cursor-pointer">
                      <input type="checkbox" id="prop-mod-keep-info-${sid}" ${p.info ? 'checked' : ''} class="w-3.5 h-3.5 accent-emerald-600" />
                      <span>Infos complémentaires</span>
                    </label>
                    <input type="text" id="prop-mod-info-${sid}" value="${escapeMagAttr(p.info || '')}" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" id="prop-mod-show-line-${sid}" class="w-3.5 h-3.5 accent-emerald-600" />
                  <span>Afficher le badge ligne sur la vignette</span>
                </label>
                <div class="flex items-center gap-2">
                  <button type="button" onclick="rejectPhotoProposal('${safeIdJs}')" class="px-3 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-xl text-xs font-bold flex items-center gap-1 transition">
                    <i data-lucide="x" class="w-3.5 h-3.5"></i> Refuser
                  </button>
                  <button type="button" onclick="approvePhotoProposal('${safeIdJs}')" class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1 transition shadow-sm">
                    <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Valider &amp; Publier
                  </button>
                </div>
              </div>
              <div id="prop-reject-box-${sid}" class="hidden p-3 rounded-xl bg-red-50/80 dark:bg-red-950/30 border border-red-200 dark:border-red-900/70 space-y-2">
                <p class="text-[11px] font-bold text-red-800 dark:text-red-200">Justifier le refus de cette photo :</p>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onclick="setRejectProposalReason('${safeIdJs}', 'Photo floue ou qualité insuffisante')" class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition">Floue / qualité</button>
                  <button type="button" onclick="setRejectProposalReason('${safeIdJs}', 'Photo déjà présente (doublon)')" class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition">Doublon</button>
                  <button type="button" onclick="setRejectProposalReason('${safeIdJs}', 'Mauvais cadrage (format 16:9 recommandé)')" class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition">Cadrage / 16:9</button>
                  <button type="button" onclick="setRejectProposalReason('${safeIdJs}', 'Numéro de véhicule incorrect')" class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition">Mauvais numéro</button>
                  <button type="button" onclick="setRejectProposalReason('${safeIdJs}', 'Photo non conforme aux règles du site')" class="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-[10px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition">Non conforme</button>
                </div>
                <textarea id="prop-reject-reason-${sid}" rows="2" placeholder="Expliquez la raison du refus..." class="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-red-300 dark:border-red-800 rounded-lg outline-none focus:ring-2 focus:ring-red-500"></textarea>
                <div class="flex items-center justify-end gap-2">
                  <button type="button" onclick="rejectPhotoProposal('${safeIdJs}')" class="px-3 py-1 text-[11px] font-bold text-slate-500 hover:text-slate-700">Annuler</button>
                  <button type="button" onclick="confirmRejectPhotoProposal('${safeIdJs}')" class="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition">
                    <i data-lucide="x-circle" class="w-3.5 h-3.5"></i> Confirmer le refus
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  return `
    <div class="space-y-6 max-h-[68vh] overflow-y-auto pr-1">
      <datalist id="presets-networks-list">
        ${(presets.networks || []).map(net => `<option value="${escapeMagAttr(net)}"></option>`).join('')}
      </datalist>

      ${pendingSectionHtml}

      <!-- Add / Edit Photo Form Box -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border ${editPhoto ? 'border-amber-400 dark:border-amber-600' : 'border-slate-200 dark:border-slate-700'} space-y-3">
        <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="camera" class="w-4 h-4 text-emerald-600"></i> ${editPhoto ? `Modifier la Photo : "${escapeMagAttr(editPhoto.title)}"` : 'Ajouter une Nouvelle Photo à la Galerie'}
        </h4>

        <form id="adm-photo-form" onsubmit="handleSaveGalleryPhoto(event, '${editPhoto ? escapeMagAttr(editPhoto.id) : ''}')" class="space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Titre de la photo *</label>
              <input type="text" id="adm-photo-title" required value="${escapeMagAttr(curTitle)}" placeholder="ex: Citadis 302 n°1001 à Hérouville" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Auteur / Spotteur (&copy; affiché sur la photo) *</label>
              <input type="text" id="adm-photo-author" required value="${escapeMagAttr(curAuthor)}" placeholder="ex: Alexs_14, Alexis, Nolhanbj" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Lieu de prise de vue</label>
              <input type="text" id="adm-photo-loc" value="${escapeMagAttr(curLoc)}" placeholder="ex: Gare de Caen, Hôtel de Ville..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date du cliché</label>
              <input type="date" id="adm-photo-date" value="${escapeMagAttr(curDate)}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div class="sm:col-span-4">
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Réseau (optionnel)</label>
              <input type="text" id="adm-photo-network" list="presets-networks-list" value="${escapeMagAttr(curNet)}" placeholder="ex: Twisto, Astuce, LiA..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div class="sm:col-span-4">
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Ligne associée (logo auto ex: 1, T1)</label>
              <input type="text" id="adm-photo-line-gal" value="${escapeMagAttr(curLine)}" placeholder="ex: 1, T1, C1..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-bold" />
            </div>
            <div class="sm:col-span-4">
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Couleur logo ligne (optionnel)</label>
              <div class="flex items-center gap-2">
                <label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" id="adm-photo-line-custom" ${curLineBg ? 'checked' : ''} onchange="document.getElementById('adm-photo-line-bg').disabled = !this.checked; document.getElementById('adm-photo-line-text').disabled = !this.checked;" class="w-3.5 h-3.5 accent-emerald-600" />
                  Perso
                </label>
                <input type="color" id="adm-photo-line-bg" value="${escapeMagAttr(curLineBg || '#00875A')}" ${curLineBg ? '' : 'disabled'} class="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0 bg-transparent disabled:opacity-40" />
                <select id="adm-photo-line-text" ${curLineBg ? '' : 'disabled'} class="flex-1 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none disabled:opacity-40">
                  <option value="#FFFFFF" ${curLineText.toUpperCase() === '#FFFFFF' ? 'selected' : ''}>Blanc</option>
                  <option value="#0F172A" ${curLineText.toUpperCase() !== '#FFFFFF' ? 'selected' : ''}>Noir</option>
                </select>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80">
            ${buildPhotoLinePickerHtml({ inputId: 'adm-photo-line-gal', networkInputId: 'adm-photo-network', lineValue: curLine, networkValue: curNet, pickerKey: 'gal' })}
          </div>

          <div>
            <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none mb-2">
              <input type="checkbox" id="adm-photo-show-line" ${curShowLine ? 'checked' : ''} class="w-4 h-4 rounded accent-emerald-600" />
              <span>Afficher le logo de la ligne sur la vignette dans la Galerie (toujours visible au clic sur la photo)</span>
            </label>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Infos complémentaires sur la photo (optionnel)</label>
            <textarea id="adm-photo-info" rows="2" placeholder="Détails sur le véhicule, la livrée, la girouette, le service ou les conditions de prise de vue..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500">${escapeMagAttr(curInfo)}</textarea>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">URL de l'image ou importer PC *</label>
            <div class="flex gap-2 items-center">
              <input type="text" id="adm-photo-url" required value="${escapeMagAttr(curUrl)}" oninput="previewPhoto('adm-photo-live-preview', this.value)" placeholder="https://... ou assets/img/photo.jpg" class="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
              <label class="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap" title="Importer depuis votre PC">
                <i data-lucide="upload" class="w-4 h-4 text-emerald-600"></i> PC
                <input type="file" accept="image/*" class="hidden" onchange="handleLocalPhotoUpload(this, 'gallery')" />
              </label>
              <div id="adm-photo-live-preview" class="w-14 h-10 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden flex-shrink-0 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                ${curUrl ? `<img src="${escapeMagAttr(curUrl)}" class="w-full h-full object-cover" />` : '<i data-lucide="image" class="w-5 h-5"></i>'}
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            ${editPhoto ? `
              <button type="button" onclick="cancelEditGalleryPhoto()" class="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 font-semibold">Annuler</button>
            ` : ''}
            <button type="submit" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm">
              <i data-lucide="${editPhoto ? 'save' : 'image-plus'}" class="w-4 h-4"></i> ${editPhoto ? 'Enregistrer les modifications' : 'Publier dans la Galerie'}
            </button>
          </div>
        </form>
      </div>

      <!-- Photos List Grid -->
      <div class="space-y-3">
        <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">Photos publiées dans la Galerie (${photos.length})</h5>
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          ${photos.map(rawP => {
            const p = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(rawP) : rawP;
            const locText = p.displayLocation || p.location || 'Normandie';
            const lineBadge = (p.line && typeof resolvePhotoLineBadgeHtml === 'function')
              ? resolvePhotoLineBadgeHtml(p.line, p.network || '', p.lineBg || '', p.lineText || '#FFFFFF')
              : (p.line ? `<span class="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">${escapeMagAttr(p.line)}</span>` : '');
            return `
            <div class="p-3 bg-white dark:bg-slate-800 rounded-xl border ${editingPhotoId === p.id ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-slate-200 dark:border-slate-700'} flex flex-col justify-between space-y-2 group">
              <div class="relative aspect-video rounded-lg overflow-hidden bg-slate-900">
                <img src="${escapeMagAttr(p.url)}" alt="${escapeMagAttr(p.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" onerror="this.src='https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=400&q=80'" />
                ${lineBadge ? `<div class="absolute top-1.5 left-1.5 flex items-center gap-1">${lineBadge}</div>` : ''}
                ${p.author ? `<span class="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/65 text-[10px] text-white rounded font-semibold">&copy; ${escapeMagAttr(p.author)}</span>` : ''}
              </div>
              <div>
                <h6 class="font-bold text-xs text-slate-900 dark:text-white leading-tight truncate">${escapeMagAttr(p.title)}</h6>
                <p class="text-[10px] text-slate-400 truncate">${p.network ? escapeMagAttr(p.network) + ' • ' : ''}${escapeMagAttr(locText)}</p>
                ${p.info ? `<p class="text-[10px] text-slate-500 dark:text-slate-300 truncate mt-0.5">${escapeMagAttr(p.info)}</p>` : ''}
              </div>
              <div class="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-700 text-xs">
                <span class="text-[10px] text-slate-400 font-mono">${p.date || ''}</span>
                <div class="flex items-center gap-1">
                  <button type="button" onclick="startEditGalleryPhoto('${escapeMagAttr(p.id)}')" class="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded text-[11px] font-bold transition" title="Modifier">
                    Modifier
                  </button>
                  <button type="button" onclick="handleDeleteGalleryPhoto('${escapeMagAttr(p.id)}')" class="text-red-500 hover:text-red-700 p-1 transition" title="Supprimer">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            </div>
          `;
          }).join('')}
        </div>
      </div>

      ${rejectedPhotos.length > 0 ? `
        <details class="p-4 bg-red-50/50 dark:bg-red-950/20 rounded-2xl border border-red-200 dark:border-red-900/60 space-y-3">
          <summary class="cursor-pointer font-bold text-xs uppercase tracking-wider text-red-700 dark:text-red-300 flex items-center gap-2 select-none">
            <i data-lucide="ban" class="w-4 h-4"></i> Propositions refusées (${rejectedPhotos.length})
          </summary>
          <div class="space-y-2 pt-2">
            ${rejectedPhotos.map(p => {
              const safeIdJs = String(p.id || '').replace(/'/g, "\\'");
              return `
                <div class="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-red-200/80 dark:border-red-900/60 flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                  <div class="w-full sm:w-28 aspect-video rounded-lg overflow-hidden bg-slate-900 flex-shrink-0">
                    <img src="${escapeMagAttr(p.url)}" alt="${escapeMagAttr(p.title)}" class="w-full h-full object-cover opacity-80" />
                  </div>
                  <div class="flex-1 min-w-0 text-xs space-y-0.5">
                    <div class="font-bold text-slate-900 dark:text-white truncate">${escapeMagAttr(p.title || ('Véhicule N°' + (p.vehicleNumber || '?')))}</div>
                    <div class="text-[11px] text-slate-500">Par ${escapeMagAttr(p.author || 'Inconnu')}${p.date ? ' • ' + p.date : ''}${p.rejectedBy ? ' • Refusée par ' + escapeMagAttr(p.rejectedBy) : ''}</div>
                    <div class="text-[11px] font-semibold text-red-600 dark:text-red-300">Motif : ${escapeMagAttr(p.rejectReason || 'Non précisé')}</div>
                  </div>
                  <div class="flex items-center gap-1.5 flex-shrink-0">
                    <button type="button" onclick="restoreRejectedPhotoProposal('${safeIdJs}')" class="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-[11px] font-bold transition">Remettre</button>
                    <button type="button" onclick="deleteRejectedPhotoProposal('${safeIdJs}')" class="p-1.5 text-red-500 hover:text-red-700 transition" title="Supprimer définitivement">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </details>
      ` : ''}

    </div>
  `;
}

async function approvePhotoProposal(photoId) {
  if (!requireAdminPermission('photo')) return;
  const idx = (galleryData || []).findIndex(p => p && p.id === photoId);
  if (idx === -1) return;
  const raw = galleryData[idx];
  const cur = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;

  const getVal = (id) => (document.getElementById(id)?.value || '').trim();
  const isChecked = (id) => !!document.getElementById(id)?.checked;

  const keepVeh = isChecked(`prop-mod-keep-veh-${photoId}`);
  const keepDate = isChecked(`prop-mod-keep-date-${photoId}`);
  const keepAuthor = isChecked(`prop-mod-keep-author-${photoId}`);
  const keepLine = isChecked(`prop-mod-keep-line-${photoId}`);
  const keepLoc = isChecked(`prop-mod-keep-loc-${photoId}`);
  const keepNet = isChecked(`prop-mod-keep-net-${photoId}`);
  const keepInfo = isChecked(`prop-mod-keep-info-${photoId}`);
  const showLineInGallery = isChecked(`prop-mod-show-line-${photoId}`);

  const vehicleNumber = keepVeh ? getVal(`prop-mod-veh-${photoId}`) : '';
  const date = keepDate ? getVal(`prop-mod-date-${photoId}`) : '';
  const author = keepAuthor ? getVal(`prop-mod-author-${photoId}`) : '';
  const line = keepLine ? getVal(`prop-mod-line-${photoId}`) : '';
  const loc = keepLoc ? getVal(`prop-mod-loc-${photoId}`) : '';
  const network = keepNet ? getVal(`prop-mod-net-${photoId}`) : '';
  const info = keepInfo ? getVal(`prop-mod-info-${photoId}`) : '';
  const title = getVal(`prop-mod-title-${photoId}`) || (vehicleNumber ? `Véhicule N°${vehicleNumber}` : cur.title || 'Photo TC Normandie');

  const packedLocation = typeof serializeGalleryLocationMeta === 'function'
    ? serializeGalleryLocationMeta({
        location: loc,
        network,
        line,
        lineBg: cur.lineBg || '',
        lineText: cur.lineText || '#FFFFFF',
        info,
        showLineInGallery,
        status: 'approved',
        vehicleNumber
      })
    : loc;

  const approvedObj = {
    ...cur,
    title,
    author,
    location: packedLocation,
    displayLocation: loc,
    network,
    line,
    info,
    showLineInGallery,
    status: 'approved',
    vehicleNumber,
    date: date || '',
    updated_at: new Date().toISOString()
  };

  galleryData[idx] = approvedObj;
  cacheAdminJsonSafe('histo14_gallery_data', galleryData);
  if (typeof saveGalleryToSupabase === 'function') {
    await saveGalleryToSupabase(approvedObj);
  }

  let linkedVehicleLabel = '';
  if (vehicleNumber && typeof fleetData !== 'undefined' && Array.isArray(fleetData)) {
    const targetNum = vehicleNumber.trim().toLowerCase();
    const targetNet = String(network || '').trim().toLowerCase();
    const candidates = fleetData.filter(v => v && String(v.number || '').trim().toLowerCase() === targetNum);
    const matchedVeh = candidates.length === 1
      ? candidates[0]
      : (targetNet ? candidates.find(v => String(v.network || '').toLowerCase().includes(targetNet) || targetNet.includes(String(v.network || '').toLowerCase())) : null) || candidates[0];

    if (matchedVeh) {
      if (!Array.isArray(matchedVeh.history)) matchedVeh.history = [];
      const alreadyInHist = matchedVeh.history.some(h => h && h.type === 'photo_gallery' && String(h.url || '').trim() === String(approvedObj.url || '').trim());
      if (!alreadyInHist && approvedObj.url) {
        matchedVeh.history.push({
          type: 'photo_gallery',
          url: approvedObj.url,
          author: author || 'Spotteur',
          date: date || '',
          line: line || '',
          network: network || matchedVeh.network || '',
          lineBg: cur.lineBg || '',
          lineText: cur.lineText || '#FFFFFF',
          info: info || '',
          location: loc || '',
          sourceProposalId: photoId
        });
      }
      if (typeof hasVehiclePhoto === 'function' ? !hasVehiclePhoto(matchedVeh) : !matchedVeh.photo) {
        matchedVeh.photo = approvedObj.url;
        if (author) matchedVeh.photoAuthor = author;
      }
      matchedVeh.updated_at = new Date().toISOString();
      cacheAdminJsonSafe('histo14_fleet_data', fleetData);
      if (typeof saveVehicleToSupabase === 'function') {
        await saveVehicleToSupabase(matchedVeh);
      }
      if (typeof renderFleet === 'function') renderFleet();
      linkedVehicleLabel = ` et ajoutée à la fiche du véhicule N°${matchedVeh.number}`;
    }
  }

  if (typeof renderGallery === 'function') renderGallery();
  if (typeof updateAdminUI === 'function') updateAdminUI();
  if (typeof showToast === 'function') showToast(`Proposition validée, publiée dans la galerie${linkedVehicleLabel} !`, 'check-circle-2');
  renderAdminModalContent();
}

function rejectPhotoProposal(photoId) {
  if (!requireAdminPermission('photo')) return;
  const box = document.getElementById(`prop-reject-box-${photoId}`);
  if (!box) return;
  const isHidden = box.classList.contains('hidden');
  box.classList.toggle('hidden', !isHidden);
  if (isHidden) {
    const input = document.getElementById(`prop-reject-reason-${photoId}`);
    if (input) input.focus();
  }
}

function setRejectProposalReason(photoId, reason) {
  const input = document.getElementById(`prop-reject-reason-${photoId}`);
  if (input) {
    input.value = reason;
    input.focus();
  }
}

async function confirmRejectPhotoProposal(photoId) {
  if (!requireAdminPermission('photo')) return;
  const idx = (galleryData || []).findIndex(p => p && p.id === photoId);
  if (idx === -1) return;
  const reason = (document.getElementById(`prop-reject-reason-${photoId}`)?.value || '').trim();
  if (!reason) {
    if (typeof showToast === 'function') showToast('Merci d\'indiquer un motif de refus.', 'alert-triangle');
    document.getElementById(`prop-reject-reason-${photoId}`)?.focus();
    return;
  }
  const raw = galleryData[idx];
  const cur = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;
  const rejectedAt = new Date().toISOString();
  const rejectedBy = getAdminUsername() || 'Équipe';
  const loc = cur.displayLocation || cur.location || '';

  const packedLocation = typeof serializeGalleryLocationMeta === 'function'
    ? serializeGalleryLocationMeta({
        location: loc,
        network: cur.network || '',
        line: cur.line || '',
        lineBg: cur.lineBg || '',
        lineText: cur.lineText || '#FFFFFF',
        info: cur.info || '',
        showLineInGallery: false,
        status: 'rejected',
        vehicleNumber: cur.vehicleNumber || '',
        submittedAt: cur.submittedAt || '',
        rejectReason: reason,
        rejectedAt,
        rejectedBy
      })
    : loc;

  const rejectedObj = {
    ...cur,
    location: packedLocation,
    displayLocation: loc,
    status: 'rejected',
    rejectReason: reason,
    rejectedAt,
    rejectedBy,
    updated_at: rejectedAt
  };

  galleryData[idx] = rejectedObj;
  cacheAdminJsonSafe('histo14_gallery_data', galleryData);
  if (typeof saveGalleryToSupabase === 'function') {
    await saveGalleryToSupabase(rejectedObj);
  }
  if (typeof renderGallery === 'function') renderGallery();
  if (typeof updateAdminUI === 'function') updateAdminUI();
  if (typeof showToast === 'function') showToast('Proposition refusée avec justification.');
  renderAdminModalContent();
}

async function restoreRejectedPhotoProposal(photoId) {
  if (!requireAdminPermission('photo')) return;
  const idx = (galleryData || []).findIndex(p => p && p.id === photoId);
  if (idx === -1) return;
  const raw = galleryData[idx];
  const cur = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;
  const loc = cur.displayLocation || cur.location || '';
  const packedLocation = typeof serializeGalleryLocationMeta === 'function'
    ? serializeGalleryLocationMeta({
        location: loc,
        network: cur.network || '',
        line: cur.line || '',
        lineBg: cur.lineBg || '',
        lineText: cur.lineText || '#FFFFFF',
        info: cur.info || '',
        showLineInGallery: false,
        status: 'pending',
        vehicleNumber: cur.vehicleNumber || '',
        submittedAt: cur.submittedAt || ''
      })
    : loc;

  const pendingObj = {
    ...cur,
    location: packedLocation,
    displayLocation: loc,
    status: 'pending',
    rejectReason: '',
    rejectedAt: '',
    rejectedBy: '',
    updated_at: new Date().toISOString()
  };

  galleryData[idx] = pendingObj;
  cacheAdminJsonSafe('histo14_gallery_data', galleryData);
  if (typeof saveGalleryToSupabase === 'function') {
    await saveGalleryToSupabase(pendingObj);
  }
  if (typeof showToast === 'function') showToast('Proposition remise en attente de validation.');
  renderAdminModalContent();
}

async function deleteRejectedPhotoProposal(photoId) {
  if (!requireAdminPermission('photo')) return;
  if (!confirm('Supprimer définitivement cette proposition refusée ?')) return;
  galleryData = (galleryData || []).filter(p => p && p.id !== photoId);
  cacheAdminJsonSafe('histo14_gallery_data', galleryData);
  if (typeof deleteGalleryFromSupabase === 'function') {
    await deleteGalleryFromSupabase(photoId);
  }
  if (typeof showToast === 'function') showToast('Proposition supprimée définitivement.');
  renderAdminModalContent();
}

async function handleSaveGalleryPhoto(e, editId) {
  e.preventDefault();
  if (!requireAdminPermission('photo')) return;
  if (editId && typeof checkSupabaseEditConflict === 'function') {
    const conflict = await checkSupabaseEditConflict('gallery', editId);
    if (!conflict.ok) {
      startEditGalleryPhoto(editId);
      return;
    }
  }
  const title = document.getElementById('adm-photo-title').value.trim();
  const author = document.getElementById('adm-photo-author').value.trim();
  const loc = document.getElementById('adm-photo-loc').value.trim();
  const date = document.getElementById('adm-photo-date').value;
  const url = document.getElementById('adm-photo-url').value.trim();
  const network = (document.getElementById('adm-photo-network')?.value || '').trim();
  const line = (document.getElementById('adm-photo-line-gal')?.value || '').trim();
  const useCustomColor = !!document.getElementById('adm-photo-line-custom')?.checked;
  const lineBg = useCustomColor ? (document.getElementById('adm-photo-line-bg')?.value || '') : '';
  const lineText = useCustomColor ? (document.getElementById('adm-photo-line-text')?.value || '#FFFFFF') : '#FFFFFF';
  const info = (document.getElementById('adm-photo-info')?.value || '').trim();
  const showLineInGallery = !!document.getElementById('adm-photo-show-line')?.checked;

  if (network) addPresetItem('networks', network);

  const packedLocation = typeof serializeGalleryLocationMeta === 'function'
    ? serializeGalleryLocationMeta({ location: loc, network, line, lineBg, lineText, info, showLineInGallery })
    : loc;

  const photoObj = {
    id: editId || `photo-${Date.now()}`,
    title: title,
    author: author,
    location: packedLocation,
    displayLocation: loc,
    network: network,
    line: line,
    lineBg: lineBg,
    lineText: lineText,
    info: info,
    showLineInGallery: showLineInGallery,
    date: date,
    url: url,
    updated_at: new Date().toISOString()
  };

  if (editId) {
    const idx = galleryData.findIndex(p => p.id === editId);
    if (idx !== -1) galleryData[idx] = photoObj;
    else galleryData.unshift(photoObj);
  } else {
    galleryData.unshift(photoObj);
  }

  cacheAdminJsonSafe('histo14_gallery_data', galleryData);
  if (typeof saveGalleryToSupabase === 'function') {
    saveGalleryToSupabase(photoObj);
  }
  if (typeof fleetData !== 'undefined' && Array.isArray(fleetData) && url) {
    let fleetSynced = false;
    fleetData.forEach(v => {
      if (!v) return;
      let vChanged = false;
      if (v.photo && String(v.photo).trim() === url) {
        v.photoAuthor = author;
        if (!Array.isArray(v.history)) v.history = [];
        const mainMeta = v.history.find(h => h && h.type === 'photo_main_meta');
        if (mainMeta) {
          mainMeta.author = author;
          if (info) mainMeta.info = info;
          if (line) mainMeta.line = line;
          if (network) mainMeta.network = network;
          if (date) mainMeta.date = date;
        } else {
          v.history.push({
            type: 'photo_main_meta',
            date: date || v.serviceDate || '',
            line,
            network,
            info,
            author,
            event: `Photo principale${line ? ` (${line})` : ''}`
          });
        }
        vChanged = true;
      }
      if (Array.isArray(v.history)) {
        v.history.forEach(h => {
          if (h && h.type === 'photo_gallery' && String(h.url || '').trim() === url) {
            h.author = author;
            if (info) h.info = info;
            if (line) h.line = line;
            if (network) h.network = network;
            if (date) h.date = date;
            h.event = `Photo ajoutée (${author || 'Spotteur'})`;
            vChanged = true;
          }
        });
      }
      if (vChanged) {
        fleetSynced = true;
        if (typeof saveVehicleToSupabase === 'function') saveVehicleToSupabase(v);
      }
    });
    if (fleetSynced) {
      cacheAdminJsonSafe('histo14_fleet_data', fleetData);
      if (typeof renderFleet === 'function') renderFleet();
    }
  }
  if (typeof renderGallery === 'function') renderGallery();
  if (typeof logAdminAuditEvent === 'function') {
    logAdminAuditEvent(editId ? 'update' : 'create', 'photo', photoObj.title || 'Photo galerie', [
      { field: 'Photographe', from: '', to: photoObj.author || '—' },
      { field: 'Ligne / Réseau', from: '', to: [photoObj.line, photoObj.network].filter(Boolean).join(' • ') || '—' }
    ]);
  }
  editingPhotoId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('gallery');
  tempPhotoEditMeta = { network: '', line: '', lineBg: '', lineText: '#FFFFFF', info: '' };
  renderAdminModalContent();
  showToast(editId ? "Photo modifiée avec succès !" : "Photo enregistrée dans la galerie !");
}

function handleDeleteGalleryPhoto(id) {
  if (!requireAdminPermission('photo')) return;
  if (confirm("Supprimer cette photo de la galerie ?")) {
    const target = galleryData.find(p => p.id === id);
    galleryData = galleryData.filter(p => p.id !== id);
    cacheAdminJsonSafe('histo14_gallery_data', galleryData);
    if (typeof deleteGalleryFromSupabase === 'function') {
      deleteGalleryFromSupabase(id);
    }
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('delete', 'photo', target ? (target.title || 'Photo') : String(id), [{ field: 'Suppression', from: 'En galerie', to: 'Supprimée' }]);
    }
    if (typeof renderGallery === 'function') renderGallery();
    renderAdminModalContent();
    showToast("Photo supprimée.");
  }
}

/* =========================================================================
   TAB 4: NEWS & MOVEMENTS MANAGEMENT
   ========================================================================= */

function getFilteredRealNews() {
  return (newsData || []).filter(n => {
    if (typeof isChatInternalNewsRow === 'function') return !isChatInternalNewsRow(n);
    return n && n.category !== '__team_chat__' && n.category !== '__admin_config__' && !String(n.id || '').startsWith('chatmsg-') && !String(n.id || '').startsWith('__admin_');
  });
}

function escapeMagAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resetTempNewsMeta() {
  tempNewsMeta = {
    color: '#059669',
    subtitle: '',
    tags: '',
    externalUrl: '',
    featured: false,
    extraImages: [],
    editedAt: null,
    editedBy: ''
  };
}

function startEditNewsArticle(id) {
  if (!requireAdminPermission('news')) return;
  const article = (newsData || []).find(n => n && n.id === id);
  if (!article) return;
  editingNewsId = id;
  if (typeof setCollabEditingSession === 'function') {
    setCollabEditingSession('news', article.id, article.updated_at || article.updatedAt);
  }
  const meta = typeof getNewsArticleMeta === 'function'
    ? getNewsArticleMeta(article)
    : (typeof parseNewsMetaFromBadgeColor === 'function' ? parseNewsMetaFromBadgeColor(article.badgeColor) : {});
  tempNewsMeta = {
    color: meta.color || '#059669',
    subtitle: meta.subtitle || '',
    tags: Array.isArray(meta.tags) ? meta.tags.join(', ') : '',
    externalUrl: meta.externalUrl || '',
    featured: !!meta.featured,
    extraImages: Array.isArray(meta.extraImages) ? [...meta.extraImages] : [],
    editedAt: meta.editedAt || null,
    editedBy: meta.editedBy || ''
  };
  renderAdminModalContent();
  const scrollWrap = document.querySelector('#admin-form-container > div');
  if (scrollWrap) scrollWrap.scrollTop = 0;
}

function cancelEditNewsArticle() {
  editingNewsId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('news');
  resetTempNewsMeta();
  renderAdminModalContent();
}

function addMagExtraImageRow() {
  if (!Array.isArray(tempNewsMeta.extraImages)) tempNewsMeta.extraImages = [];
  tempNewsMeta.extraImages.push('');
  refreshMagExtraImagesList();
}

function updateMagExtraImageUrl(idx, val) {
  if (!Array.isArray(tempNewsMeta.extraImages)) tempNewsMeta.extraImages = [];
  tempNewsMeta.extraImages[idx] = val.trim();
  const prev = document.getElementById(`adm-art-extra-prev-${idx}`);
  if (prev) {
    prev.innerHTML = val.trim()
      ? `<img src="${escapeMagAttr(val.trim())}" class="w-full h-full object-cover" onerror="this.style.display='none'" />`
      : '<i data-lucide="image" class="w-3.5 h-3.5 text-slate-400"></i>';
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [prev] });
  }
}

function removeMagExtraImageRow(idx) {
  if (!Array.isArray(tempNewsMeta.extraImages)) return;
  tempNewsMeta.extraImages.splice(idx, 1);
  refreshMagExtraImagesList();
}

function renderMagExtraImagesHtml() {
  const imgs = Array.isArray(tempNewsMeta.extraImages) ? tempNewsMeta.extraImages : [];
  if (imgs.length === 0) {
    return `<p class="text-[11px] text-slate-400 italic">Aucune image complémentaire ajoutée (optionnel).</p>`;
  }
  return imgs.map((url, idx) => `
    <div class="flex items-center gap-2">
      <div id="adm-art-extra-prev-${idx}" class="w-10 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden flex-shrink-0 border border-slate-300 dark:border-slate-700 flex items-center justify-center">
        ${url ? `<img src="${escapeMagAttr(url)}" class="w-full h-full object-cover" onerror="this.style.display='none'" />` : '<i data-lucide="image" class="w-3.5 h-3.5 text-slate-400"></i>'}
      </div>
      <input type="text" value="${escapeMagAttr(url)}" oninput="updateMagExtraImageUrl(${idx}, this.value)" placeholder="URL photo complémentaire..." class="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500" />
      <label class="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 whitespace-nowrap" title="Importer depuis le PC">
        <i data-lucide="upload" class="w-3.5 h-3.5 text-emerald-600"></i> PC
        <input type="file" accept="image/*" class="hidden" onchange="handleLocalPhotoUpload(this, 'news-extra', ${idx})" />
      </label>
      <button type="button" onclick="removeMagExtraImageRow(${idx})" class="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition" title="Retirer">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join('');
}

function refreshMagExtraImagesList() {
  const box = document.getElementById('adm-art-extra-imgs-container');
  if (!box) return;
  box.innerHTML = renderMagExtraImagesHtml();
  if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [box] });
}

function getNewsTabContentHtml() {
  const realNews = getFilteredRealNews();
  return `
    <div class="space-y-6 max-h-[68vh] overflow-y-auto pr-1">
      
      <!-- Subtabs switcher -->
      <div class="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit text-xs font-bold">
        <button type="button" onclick="newsAdminSubView = 'articles'; renderAdminModalContent();" class="px-3 py-1.5 rounded-lg transition ${newsAdminSubView === 'articles' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
          Articles Le MAG (${realNews.length})
        </button>
        <button type="button" onclick="newsAdminSubView = 'movements'; renderAdminModalContent();" class="px-3 py-1.5 rounded-lg transition ${newsAdminSubView === 'movements' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
          Mouvements de Parc (${movementsData.length})
        </button>
      </div>

      ${newsAdminSubView === 'articles' ? getMagArticlesAdminHtml() : getMovementsAdminHtml()}

    </div>
  `;
}

function getMagArticlesAdminHtml() {
  const realNews = getFilteredRealNews();
  const editArt = editingNewsId ? realNews.find(a => a.id === editingNewsId) : null;
  const defaultImg = 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1000&q=80';
  const curImg = editArt ? (editArt.image || defaultImg) : defaultImg;
  const curAuthor = editArt ? (editArt.author || getAdminUsername()) : (getAdminUsername() || 'Nolhanbj');
  const curDate = editArt ? (editArt.date || new Date().toISOString().split('T')[0]) : new Date().toISOString().split('T')[0];
  const curMeta = editArt
    ? (typeof getNewsArticleMeta === 'function' ? getNewsArticleMeta(editArt) : tempNewsMeta)
    : tempNewsMeta;
  const curColor = curMeta.color || tempNewsMeta.color || '#059669';
  const curSub = editArt ? (curMeta.subtitle || '') : (tempNewsMeta.subtitle || '');
  const curTags = editArt ? (Array.isArray(curMeta.tags) ? curMeta.tags.join(', ') : '') : (tempNewsMeta.tags || '');
  const curLink = editArt ? (curMeta.externalUrl || '') : (tempNewsMeta.externalUrl || '');
  const curFeatured = editArt ? !!curMeta.featured : !!tempNewsMeta.featured;

  const badgeColors = [
    { hex: '#059669', label: 'Vert Émeraude' },
    { hex: '#2563eb', label: 'Bleu Info' },
    { hex: '#d97706', label: 'Ambre Alerte' },
    { hex: '#7c3aed', label: 'Violet Projet' },
    { hex: '#dc2626', label: 'Rouge Urgent' },
    { hex: '#475569', label: 'Ardoise' }
  ];

  return `
    <div class="space-y-4">
      <!-- Article Form -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border ${editArt ? 'border-amber-400 dark:border-amber-600' : 'border-slate-200 dark:border-slate-700'} space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="newspaper" class="w-4 h-4 text-emerald-600"></i> ${editArt ? `Modifier l'Article / Vlog : "${escapeMagAttr(editArt.title)}"` : 'Publier un Nouvel Article / Vlog'}
          </h4>
          ${editArt ? `
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300/60">
              Mode édition — sera mentionné comme modifié
            </span>
          ` : ''}
        </div>

        <form id="adm-news-form" onsubmit="handleSaveNewsArticle(event, '${editArt ? escapeMagAttr(editArt.id) : ''}')" class="space-y-3">
  
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="sm:col-span-2">
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Titre de l'article *</label>
              <input type="text" id="adm-art-title" required value="${editArt ? escapeMagAttr(editArt.title) : ''}" placeholder="ex: Transition BioGNV sur le réseau Twisto" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Catégorie *</label>
              <input type="text" id="adm-art-cat" required value="${editArt ? escapeMagAttr(editArt.category || 'Flotte & Écologie') : 'Flotte & Écologie'}" placeholder="ex: Infrastructures, Vlog, Écologie..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Badge d'en-tête</label>
              <input type="text" id="adm-art-badge" value="${editArt ? escapeMagAttr(editArt.badge || 'Actualité') : 'Actualité'}" placeholder="ex: Projet Phare, Vlog..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Couleur du badge</label>
              <select id="adm-art-badge-color" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold">
                ${badgeColors.map(c => `<option value="${c.hex}" ${curColor.toLowerCase() === c.hex ? 'selected' : ''}>${c.label}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Auteur de l'article *</label>
              <input type="text" id="adm-art-author" required value="${escapeMagAttr(curAuthor)}" placeholder="ex: Nolhanbj, Alexs_14..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date de publication</label>
              <input type="date" id="adm-art-date" value="${escapeMagAttr(curDate)}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Sous-titre / Accroche (optionnel)</label>
              <input type="text" id="adm-art-subtitle" value="${escapeMagAttr(curSub)}" placeholder="ex: Reportage terrain & retour en images" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Mots-clés / Tags (séparés par virgules)</label>
              <input type="text" id="adm-art-tags" value="${escapeMagAttr(curTags)}" placeholder="ex: Twisto, Tramway, Vlog, BioGNV" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Image d'illustration * (URL ou import depuis le PC)</label>
            <div class="flex items-center gap-2">
              <input type="text" id="adm-art-img" required value="${escapeMagAttr(curImg)}" oninput="previewPhoto('adm-art-img-preview', this.value)" placeholder="https://... ou importer depuis le PC" class="flex-1 min-w-0 px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
              <label class="px-3 py-2 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap shadow-sm" title="Ajouter une image depuis votre PC">
                <i data-lucide="upload" class="w-4 h-4 text-emerald-600"></i> Depuis PC
                <input type="file" accept="image/*" class="hidden" onchange="handleLocalPhotoUpload(this, 'news')" />
              </label>
              <div id="adm-art-img-preview" class="w-14 h-10 rounded-lg bg-slate-200 dark:bg-slate-800 overflow-hidden flex-shrink-0 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                ${curImg ? `<img src="${escapeMagAttr(curImg)}" class="w-full h-full object-cover" onerror="this.style.display='none'" />` : '<i data-lucide="image" class="w-4 h-4"></i>'}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Lien externe / Vidéo associée (optionnel)</label>
              <input type="url" id="adm-art-link" value="${escapeMagAttr(curLink)}" placeholder="https://youtube.com/... ou article source" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <label class="flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-300 dark:border-slate-700 cursor-pointer select-none">
              <input type="checkbox" id="adm-art-featured" ${curFeatured ? 'checked' : ''} class="w-4 h-4 rounded accent-amber-500" />
              <span class="text-xs font-bold text-slate-700 dark:text-slate-200">★ Mettre à la une (épingler en haut du MAG)</span>
            </label>
          </div>

          <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-700 dark:text-slate-300">Photos complémentaires de l'article / vlog</span>
              <button type="button" onclick="addMagExtraImageRow()" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-lg text-[11px] font-bold flex items-center gap-1 transition">
                <i data-lucide="image-plus" class="w-3.5 h-3.5"></i> + Ajouter une photo
              </button>
            </div>
            <div id="adm-art-extra-imgs-container" class="space-y-2">
              ${renderMagExtraImagesHtml()}
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Résumé / Chapeau *</label>
            <textarea id="adm-art-summary" rows="2" required placeholder="Court résumé visible sur la carte..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500">${editArt ? escapeMagAttr(editArt.summary || '') : ''}</textarea>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Contenu complet de l'article / vlog *</label>
            <textarea id="adm-art-content" rows="4" required placeholder="Texte complet de l'article..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500">${editArt ? escapeMagAttr(editArt.content || '') : ''}</textarea>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            ${editArt ? `
              <button type="button" onclick="cancelEditNewsArticle()" class="px-4 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition">
                Annuler
              </button>
            ` : ''}
            <button type="submit" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm">
              <i data-lucide="${editArt ? 'save' : 'plus-circle'}" class="w-4 h-4"></i> ${editArt ? 'Enregistrer les modifications' : 'Publier l\'article'}
            </button>
          </div>
        </form>
      </div>

      <!-- Articles list -->
      <div class="space-y-3">
        <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">Articles existants (${realNews.length})</h5>
        <div class="space-y-2">
          ${realNews.map(a => {
            const m = typeof getNewsArticleMeta === 'function' ? getNewsArticleMeta(a) : {};
            const editedStamp = m.editedAt && typeof formatEditedStamp === 'function' ? formatEditedStamp(m.editedAt) : '';
            return `
              <div class="p-3 bg-white dark:bg-slate-800 rounded-xl border ${editingNewsId === a.id ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-slate-200 dark:border-slate-700'} flex items-center justify-between gap-3 text-xs">
                <div class="flex items-center gap-3 min-w-0">
                  <img src="${escapeMagAttr(a.image || defaultImg)}" class="w-12 h-10 rounded-lg object-cover flex-shrink-0 bg-slate-900" onerror="this.style.opacity='0.3'" />
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <h6 class="font-bold text-slate-900 dark:text-white truncate">${escapeMagAttr(a.title)}</h6>
                      ${m.featured ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[9px] font-extrabold">★ À la une</span>` : ''}
                      ${editedStamp ? `<span class="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[9px] font-bold">Modifié le ${editedStamp}</span>` : ''}
                    </div>
                    <p class="text-[10px] text-slate-400 truncate">${formatDate(a.date)} • Par ${escapeMagAttr(a.author)}${m.subtitle ? ' • ' + escapeMagAttr(m.subtitle) : ''}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 flex-shrink-0">
                  <button type="button" onclick="startEditNewsArticle('${a.id}')" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold flex items-center gap-1 transition" title="Modifier cet article / vlog">
                    <i data-lucide="edit-2" class="w-3 h-3"></i> Modifier
                  </button>
                  <button type="button" onclick="handleDeleteNewsArticle('${a.id}')" class="text-red-500 hover:text-red-700 p-1.5" title="Supprimer">
                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

async function handleSaveNewsArticle(e, editId) {
  e.preventDefault();
  if (!requireAdminPermission('news')) return;
  if (editId && typeof checkSupabaseEditConflict === 'function') {
    const conflict = await checkSupabaseEditConflict('news', editId);
    if (!conflict.ok) {
      startEditNewsArticle(editId);
      return;
    }
  }
  const title = document.getElementById('adm-art-title').value.trim();
  const cat = document.getElementById('adm-art-cat').value.trim();
  const badge = document.getElementById('adm-art-badge').value.trim();
  const badgeColorVal = document.getElementById('adm-art-badge-color')?.value || '#059669';
  const subtitle = (document.getElementById('adm-art-subtitle')?.value || '').trim();
  const tagsRaw = (document.getElementById('adm-art-tags')?.value || '').trim();
  const externalUrl = (document.getElementById('adm-art-link')?.value || '').trim();
  const featured = !!document.getElementById('adm-art-featured')?.checked;
  const author = document.getElementById('adm-art-author').value.trim();
  const date = document.getElementById('adm-art-date').value;
  const img = document.getElementById('adm-art-img').value.trim();
  const summary = document.getElementById('adm-art-summary').value.trim();
  const content = document.getElementById('adm-art-content').value.trim();

  const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];
  const extraImages = (Array.isArray(tempNewsMeta.extraImages) ? tempNewsMeta.extraImages : [])
    .map(u => String(u || '').trim())
    .filter(Boolean);

  const isEditing = !!editId;
  const nowIso = new Date().toISOString();
  const existing = isEditing ? newsData.find(n => n.id === editId) : null;
  const prevMeta = existing && typeof getNewsArticleMeta === 'function' ? getNewsArticleMeta(existing) : {};

  const editedAt = isEditing ? nowIso : (prevMeta.editedAt || null);
  const editedBy = isEditing ? (getAdminUsername() || author || 'Admin') : (prevMeta.editedBy || '');

  const metaObj = {
    color: badgeColorVal,
    subtitle,
    tags,
    externalUrl,
    featured,
    extraImages,
    editedAt,
    editedBy
  };

  const serializedBadgeColor = typeof serializeNewsMetaForBadgeColor === 'function'
    ? serializeNewsMetaForBadgeColor(metaObj)
    : badgeColorVal;

  const article = {
    id: editId || `news-${Date.now()}`,
    title: title,
    category: cat,
    badge: badge,
    badgeColor: serializedBadgeColor,
    author: author,
    date: date,
    image: img,
    summary: summary,
    content: content,
    updated_at: nowIso
  };

  if (isEditing) {
    const idx = newsData.findIndex(n => n.id === editId);
    if (idx !== -1) newsData[idx] = article;
    else newsData.unshift(article);
  } else {
    newsData.unshift(article);
  }

  cacheAdminJsonSafe('histo14_news_data', newsData);
  if (typeof saveNewsToSupabase === 'function') {
    saveNewsToSupabase(article);
  }
  if (typeof renderNews === 'function') renderNews();
  if (typeof logAdminAuditEvent === 'function') {
    logAdminAuditEvent(isEditing ? 'update' : 'create', 'news', article.title || 'Article MAG', [{ field: 'Catégorie', from: '', to: article.category || '—' }]);
  }
  editingNewsId = null;
  if (typeof clearCollabEditingSession === 'function') clearCollabEditingSession('news');
  resetTempNewsMeta();
  renderAdminModalContent();
  showToast(isEditing ? "Article modifié avec succès (mention ajoutée) !" : "Article publié avec succès !");
}

function handleDeleteNewsArticle(id) {
  if (!requireAdminPermission('news')) return;
  if (confirm("Supprimer cet article ?")) {
    const target = newsData.find(a => a.id === id);
    newsData = newsData.filter(a => a.id !== id);
    cacheAdminJsonSafe('histo14_news_data', newsData);
    if (typeof deleteNewsFromSupabase === 'function') {
      deleteNewsFromSupabase(id);
    }
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('delete', 'news', target ? (target.title || 'Article') : String(id), [{ field: 'Suppression', from: 'Publié', to: 'Supprimé' }]);
    }
    if (typeof renderNews === 'function') renderNews();
    renderAdminModalContent();
    showToast("Article supprimé.");
  }
}

function getMovementsAdminHtml() {
  return `
    <div class="space-y-4">
      <!-- Movement Form -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="repeat" class="w-4 h-4 text-emerald-600"></i> Enregistrer un Mouvement de Parc
        </h4>

        <form id="adm-mov-form" onsubmit="handleSaveMovement(event)" class="space-y-3">
  
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">N° de Parc *</label>
              <input type="text" id="adm-mov-num" required placeholder="ex: 5290" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Modèle du Véhicule *</label>
              <input type="text" id="adm-mov-model" required placeholder="ex: Iveco Urbanway 12 GNV" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Type de Mouvement *</label>
              <select id="adm-mov-type" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold">
                <option value="Arrivée / Livraison">Arrivée / Livraison Neuve</option>
                <option value="Réforme">Réforme / Retrait du service</option>
                <option value="Mutation / Transfert">Mutation / Transfert Réseau</option>
                <option value="Rénovation">Rénovation / Mi-Vie</option>
              </select>
            </div>
          </div>

  
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Origine *</label>
              <input type="text" id="adm-mov-orig" required placeholder="ex: Usine Iveco, Réseau Astuce..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Destination *</label>
              <input type="text" id="adm-mov-dest" required placeholder="ex: Dépôt Hérouville Sphère..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date</label>
              <input type="date" id="adm-mov-date" value="${new Date().toISOString().split('T')[0]}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Détails & Commentaires *</label>
            <textarea id="adm-mov-details" rows="2" required placeholder="Précisions sur l'affectation ou la raison du mouvement..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
          </div>

          <div class="flex justify-end pt-1">
            <button type="submit" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm">
              <i data-lucide="plus-circle" class="w-4 h-4"></i> Ajouter le mouvement
            </button>
          </div>
        </form>
      </div>

      <!-- Movements list -->
      <div class="space-y-3">
        <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">Historique des mouvements (${movementsData.length})</h5>
        <div class="space-y-2">
          ${movementsData.map(m => `
            <div class="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs">
              <div>
                <span class="font-bold text-slate-900 dark:text-white">N°${m.vehicleNumber} (${m.model}) • <span class="text-emerald-600">${m.type}</span></span>
                <p class="text-[10px] text-slate-400">${formatDate(m.date)} : ${m.origin} ➔ ${m.destination}</p>
              </div>
              <button type="button" onclick="handleDeleteMovement('${m.id}')" class="text-red-500 hover:text-red-700 p-1" title="Supprimer">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function handleSaveMovement(e) {
  e.preventDefault();
  if (!requireAdminPermission('news')) return;
  const num = document.getElementById('adm-mov-num').value.trim();
  const model = document.getElementById('adm-mov-model').value.trim();
  const type = document.getElementById('adm-mov-type').value;
  const orig = document.getElementById('adm-mov-orig').value.trim();
  const dest = document.getElementById('adm-mov-dest').value.trim();
  const date = document.getElementById('adm-mov-date').value;
  const details = document.getElementById('adm-mov-details').value.trim();

  const movObj = {
    id: `mov-${Date.now()}`,
    vehicleNumber: num,
    model: model,
    type: type,
    origin: orig,
    destination: dest,
    date: date,
    details: details
  };

  movementsData.unshift(movObj);
  cacheAdminJsonSafe('histo14_movements_data', movementsData);
  if (typeof saveMovementToSupabase === 'function') {
    saveMovementToSupabase(movObj);
  }
  if (typeof renderMovements === 'function') renderMovements();
  if (typeof logAdminAuditEvent === 'function') {
    logAdminAuditEvent('create', 'movement', `N° ${num} — ${type}`, [{ field: 'Trajet', from: orig || '—', to: dest || '—' }]);
  }
  renderAdminModalContent();
  showToast("Mouvement enregistré !");
}

function handleDeleteMovement(id) {
  if (!requireAdminPermission('news')) return;
  if (confirm("Supprimer ce mouvement de parc ?")) {
    const target = movementsData.find(m => m.id === id);
    movementsData = movementsData.filter(m => m.id !== id);
    cacheAdminJsonSafe('histo14_movements_data', movementsData);
    if (typeof deleteMovementFromSupabase === 'function') {
      deleteMovementFromSupabase(id);
    }
    if (typeof logAdminAuditEvent === 'function') {
      logAdminAuditEvent('delete', 'movement', target ? `N° ${target.vehicleNumber} — ${target.type || ''}` : String(id), [{ field: 'Suppression', from: 'Actif', to: 'Supprimé' }]);
    }
    if (typeof renderMovements === 'function') renderMovements();
    renderAdminModalContent();
    showToast("Mouvement supprimé.");
  }
}

/* =========================================================================
   TAB 4b: CHAT & ARCHIVES PERSONNEL (TOUS LES MESSAGES ACTIFS, TRAITÉS, EFFACÉS)
   ========================================================================= */

let adminChatStatusFilter = 'all';
let adminChatCategoryFilter = 'all';

function setAdminChatStatusFilter(filter) {
  adminChatStatusFilter = filter || 'all';
  renderAdminModalContent();
}

function setAdminChatCategoryFilter(cat) {
  adminChatCategoryFilter = cat || 'all';
  renderAdminModalContent();
}

function getChatAdminTabContentHtml() {
  const allMsgs = typeof teamChatData !== 'undefined' && Array.isArray(teamChatData) ? teamChatData : [];
  const isExpiredFn = typeof isChatMsgExpired3Days === 'function' ? isChatMsgExpired3Days : (() => false);
  const isPublicFn = typeof isChatMsgVisibleInPublicChat === 'function' ? isChatMsgVisibleInPublicChat : (m => !m.archived);
  const formatDtFn = typeof formatChatDateTime === 'function' ? formatChatDateTime : (s => s || '');
  const formatRemFn = typeof formatChatRemainingBeforeHide === 'function' ? formatChatRemainingBeforeHide : (() => '');
  const escFn = typeof escapeChatHtml === 'function' ? escapeChatHtml : (s => String(s || ''));

  const totalCount = allMsgs.length;
  const activeNewCount = allMsgs.filter(m => !m.archived && m.status !== 'Traité').length;
  const treatedVisibleCount = allMsgs.filter(m => !m.archived && m.status === 'Traité' && !isExpiredFn(m)).length;
  const archivedOrExpiredCount = allMsgs.filter(m => m.archived || isExpiredFn(m)).length;

  const filteredMsgs = allMsgs.filter(m => {
    const expired = isExpiredFn(m);
    const hidden = !!m.archived || expired;
    if (adminChatStatusFilter === 'active' && (m.status === 'Traité' || m.archived)) return false;
    if (adminChatStatusFilter === 'treated' && (m.status !== 'Traité' || m.archived)) return false;
    if (adminChatStatusFilter === 'public' && !isPublicFn(m)) return false;
    if (adminChatStatusFilter === 'archived' && !hidden) return false;
    if (adminChatCategoryFilter !== 'all' && m.category !== adminChatCategoryFilter) return false;
    return true;
  });

  const canPublishPhotos = typeof hasAdminPermission === 'function' && (hasAdminPermission('photo') || hasAdminPermission('vehicle'));
  const isMainNolhanbj = typeof isMainAdminNolhanbj === 'function' && isMainAdminNolhanbj();

  const catStyle = {
    'Problème site': 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800',
    'Suggestion': 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    'Info véhicule': 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    'Demande photo': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
  };

  return `
    <div class="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
      <!-- Intro Banner -->
      <div class="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h4 class="font-black text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <i data-lucide="message-square" class="w-4 h-4"></i> Historique Complet du Chat &amp; Signalements (Espace Personnel)
          </h4>
          <p class="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
            Consultez <strong>tous</strong> les messages : en cours, traités (masqués du chat public automatiquement après 3 jours), expirés et même ceux effacés du public.
          </p>
        </div>
        <button type="button" onclick="if(typeof loadTeamChat==='function') loadTeamChat(true);" class="px-3 py-1.5 bg-white dark:bg-slate-900 hover:bg-emerald-100 border border-emerald-300/60 dark:border-emerald-700 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 transition">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Actualiser
        </button>
      </div>

      <!-- Summary Counters / Status Filter Tabs -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <button type="button" onclick="setAdminChatStatusFilter('all')" class="p-3 rounded-2xl border text-left transition ${adminChatStatusFilter === 'all' ? 'bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-500 shadow-md' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'}">
          <div class="text-[10px] font-bold uppercase opacity-75">Tous les messages</div>
          <div class="text-xl font-black mt-0.5">${totalCount}</div>
        </button>
        <button type="button" onclick="setAdminChatStatusFilter('active')" class="p-3 rounded-2xl border text-left transition ${adminChatStatusFilter === 'active' ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'}">
          <div class="text-[10px] font-bold uppercase opacity-75">Nouveaux / À traiter</div>
          <div class="text-xl font-black mt-0.5">${activeNewCount}</div>
        </button>
        <button type="button" onclick="setAdminChatStatusFilter('treated')" class="p-3 rounded-2xl border text-left transition ${adminChatStatusFilter === 'treated' ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'}">
          <div class="text-[10px] font-bold uppercase opacity-75">Traités (en ligne &lt;3j)</div>
          <div class="text-xl font-black mt-0.5">${treatedVisibleCount}</div>
        </button>
        <button type="button" onclick="setAdminChatStatusFilter('archived')" class="p-3 rounded-2xl border text-left transition ${adminChatStatusFilter === 'archived' ? 'bg-amber-600 text-white border-amber-600 shadow-md' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-400'}">
          <div class="text-[10px] font-bold uppercase opacity-75">Effacés &amp; Expirés (&gt;3j)</div>
          <div class="text-xl font-black mt-0.5">${archivedOrExpiredCount}</div>
        </button>
      </div>

      <!-- Category Filter Pills -->
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <span class="text-[11px] font-bold text-slate-400 mr-1">Catégorie :</span>
        ${['all', 'Problème site', 'Suggestion', 'Info véhicule', 'Demande photo'].map(cat => {
          const active = adminChatCategoryFilter === cat;
          const label = cat === 'all' ? 'Toutes' : cat;
          return `
            <button type="button" onclick="setAdminChatCategoryFilter('${cat.replace(/'/g, "\\'")}')" class="px-2.5 py-1 rounded-xl font-bold border transition ${active ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'}">
              ${label}
            </button>
          `;
        }).join('')}
      </div>

      <!-- Messages Archive List -->
      <div class="space-y-3">
        ${filteredMsgs.length === 0 ? `
          <div class="p-8 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700">
            Aucun message correspondant à ce filtre.
          </div>
        ` : filteredMsgs.map(m => {
          const isDone = m.status === 'Traité';
          const isExpired = isExpiredFn(m);
          const isArchived = !!m.archived;
          const isHiddenPublic = isArchived || isExpired;
          const remTxt = isDone && !isExpired ? formatRemFn(m) : '';
          const badgeCls = catStyle[m.category] || catStyle['Suggestion'];
          const safeId = escFn(m.id);
          const safeRef = escFn(m.vehicleRef || '');
          return `
            <div class="p-4 rounded-2xl border space-y-2.5 transition ${isHiddenPublic ? 'bg-slate-50/90 dark:bg-slate-800/50 border-slate-300/80 dark:border-slate-700' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 shadow-sm'}">
              <div class="flex items-start justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="w-7 h-7 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center">
                    ${escFn((m.author || 'V').charAt(0).toUpperCase())}
                  </span>
                  <span class="font-bold text-xs text-slate-900 dark:text-white">${escFn(m.author)}</span>
                  <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeCls}">${escFn(m.category)}</span>
                  ${safeRef ? `
                    <button type="button" onclick="closeAdminModal(); openVehicleFromChat('${safeRef.replace(/'/g, "\\'")}');" class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition">
                      🚌 ${safeRef}
                    </button>
                  ` : ''}
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  ${isArchived ? `
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300 border border-red-200 dark:border-red-800">
                      Effacé du public${m.archivedAt ? ' (' + formatDtFn(m.archivedAt) + ')' : ''}
                    </span>
                  ` : ''}
                  ${isExpired ? `
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      Expiré &gt; 3 jours (masqué du public)
                    </span>
                  ` : ''}
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isDone ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'}">
                    ${isDone ? `✓ Traité${remTxt ? ' · ' + remTxt : ''}` : 'Nouveau'}
                  </span>
                  <span class="text-[10px] text-slate-400 font-mono">Envoyé : ${formatDtFn(m.createdAt)}</span>
                </div>
              </div>

              <p class="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">${escFn(m.message)}</p>

              ${m.photoUrl ? `
                <div class="flex items-center gap-3 pt-1">
                  <img src="${escFn(m.photoUrl)}" alt="Photo partagée" onclick="openLightbox('${escFn(m.photoUrl).replace(/'/g, "\\'")}', '${escFn((m.author || '') + ' — ' + (m.vehicleRef || m.category || '')).replace(/'/g, "\\'")}')" class="w-28 h-20 object-cover rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-90 transition" onerror="this.style.display='none'" />
                </div>
              ` : ''}

              <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] flex-wrap">
                ${canPublishPhotos && m.photoUrl && m.vehicleRef ? `
                  <button type="button" onclick="publishChatPhotoToVehicle('${safeId}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition">
                    Publier sur véhicule / galerie
                  </button>
                ` : ''}
                <button type="button" onclick="toggleTeamChatStatus('${safeId}')" class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 text-slate-700 dark:text-slate-200 font-bold transition">
                  ${isDone ? 'Rouvrir (Nouveau)' : 'Marquer traité ✓'}
                </button>
                ${isHiddenPublic ? `
                  <button type="button" onclick="restoreTeamChatMsg('${safeId}')" class="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-700 dark:text-blue-300 font-bold transition">
                    Restaurer dans le chat public
                  </button>
                ` : `
                  <button type="button" onclick="deleteTeamChatMsg('${safeId}')" class="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 font-bold transition">
                    Effacer du public
                  </button>
                `}
                ${isMainNolhanbj ? `
                  <button type="button" onclick="purgeTeamChatMsg('${safeId}')" class="px-2.5 py-1 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 font-bold transition" title="Suppression définitive des archives">
                    Purger définitivement
                  </button>
                ` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

/* =========================================================================
   TAB 5: USERS, ACCESS ROLES & TEAM MANAGEMENT
   ========================================================================= */

function getUsersTabContentHtml(accounts) {
  if (!isMainAdminNolhanbj()) {
    return `
      <div class="p-8 text-center rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-300 flex items-center justify-center mx-auto">
          <i data-lucide="lock" class="w-6 h-6"></i>
        </div>
        <h4 class="font-black text-base text-red-800 dark:text-red-200">Accès réservé à Nolhanbj</h4>
        <p class="text-xs text-red-600 dark:text-red-300 max-w-md mx-auto">
          Seul l'administrateur principal <strong>Nolhanbj</strong> est autorisé à modifier les rôles, attribuer les droits d'accès et gérer les comptes de l'équipe.
        </p>
      </div>
    `;
  }

  const rolesMap = getRolesPermissionsMap();
  const roleNames = Object.keys(rolesMap);

  return `
    <div class="space-y-6 max-h-[68vh] overflow-y-auto pr-1">
      
      <!-- Intro & Info -->
      <div class="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 space-y-2">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h4 class="font-black text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <i data-lucide="shield-check" class="w-4 h-4"></i> Gestion des Comptes, Rôles, Grades &amp; Sécurité (Réservé à Nolhanbj)
            </h4>
            <p class="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
              Tout nouveau compte démarre en <strong>Bronze</strong> (validation requise par un grade Gold ou Nolhanbj avant publication).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span class="px-2 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/60">🥉 Bronze : Validation Gold/Nolhanbj</span>
            <span class="px-2 py-1 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100">🥈 Argent : Contrôle aléatoire 20 %</span>
            <span class="px-2 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300/60">🥇 Gold : Autonome + Valide</span>
          </div>
        </div>
        <p class="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 flex items-center gap-1.5 pt-1 border-t border-emerald-200/60 dark:border-emerald-800/50">
          <i data-lucide="lock" class="w-3.5 h-3.5"></i>
          <span>Sécurité couche serveur prête : le script <code>supabase_security_rls_v2_grades.sql</code> bloque techniquement toute écriture directe d'un compte Bronze ou non formé dès l'activation de Supabase Auth.</span>
        </p>
      </div>

      <!-- Attribution des droits par rôle -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <i data-lucide="key-round" class="w-4 h-4 text-emerald-600"></i> Droits d'Accès par Rôle
            </h4>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">Cochez les modules accessibles pour chaque rôle (ex: Plans de ligne, Info Bus, Galerie...).</p>
          </div>
          <div class="flex items-center gap-1.5">
            <input type="text" id="adm-new-role-name" placeholder="Nouveau rôle personnalisé..." class="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            <button type="button" onclick="handleCreateCustomRole()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold whitespace-nowrap transition">+ Créer un rôle</button>
          </div>
        </div>

        <div class="space-y-2.5">
          ${roleNames.map(roleName => {
            const isSuperRole = roleName === 'Super Administrateur (Développeur Web)';
            const perms = rolesMap[roleName] || [];
            const safeRole = roleName.replace(/'/g, "\\'").replace(/"/g, '&quot;');
            return `
              <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <span class="font-extrabold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-full ${isSuperRole ? 'bg-emerald-500' : 'bg-blue-500'}"></span>
                    ${roleName}
                    ${isSuperRole ? '<span class="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">(Accès Total Nolhanbj)</span>' : ''}
                  </span>
                  ${!DEFAULT_ROLES_PERMISSIONS[roleName] ? `
                    <button type="button" onclick="handleDeleteCustomRole('${safeRole}')" class="text-[11px] text-red-500 hover:text-red-700 font-bold">Supprimer ce rôle</button>
                  ` : ''}
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${ADMIN_PERMISSIONS_CATALOG.map(p => {
                    const checked = isSuperRole || perms.includes(p.key);
                    return `
                      <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${checked ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'} ${isSuperRole ? 'opacity-80 cursor-not-allowed' : ''}">
                        <input type="checkbox" ${checked ? 'checked' : ''} ${isSuperRole ? 'disabled' : ''} onchange="toggleRolePermission('${safeRole}', '${p.key}')" class="accent-emerald-600 rounded" />
                        <span>${p.label}</span>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Add / Edit User Form -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="user-plus" class="w-4 h-4 text-emerald-600"></i> ${editingUserId ? 'Modifier l\'Utilisateur' : 'Créer un Nouveau Compte Administrateur'}
        </h4>

        <form id="adm-user-form" onsubmit="handleSaveAdminUser(event, '${editingUserId || ''}')" class="space-y-3">
  
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Identifiant de connexion ${editingUserId ? '(laisser vide pour conserver)' : '*'}</label>
              <input type="text" id="adm-usr-username" ${editingUserId ? '' : 'required'} autocomplete="off" placeholder="${editingUserId ? 'Laisser vide = inchangé' : 'Identifiant privé'}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Nom affiché sur le site</label>
              <input type="text" id="adm-usr-display" placeholder="Nom public sur l'Équipe" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Rôle attribué *</label>
              <select id="adm-usr-role" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold text-emerald-600">
                ${roleNames.map(r => `<option value="${r.replace(/"/g, '&quot;')}">${r}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Grade d'autonomie *</label>
              <select id="adm-usr-grade" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none font-semibold">
                <option value="bronze">🥉 Bronze (Validation requise)</option>
                <option value="silver">🥈 Argent (Contrôle aléatoire 20 %)</option>
                <option value="gold">🥇 Gold (Autonome + Validateur)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Mot de passe ${editingUserId ? '(laisser vide pour ne pas changer)' : '*'}</label>
              <input type="password" id="adm-usr-pass" ${editingUserId ? '' : 'required'} autocomplete="new-password" placeholder="••••••••" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-mono" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Biographie / Rôle public sur la page Équipe</label>
              <input type="text" id="adm-usr-bio" placeholder="ex: Relevés de parc et prises de vue terrain..." class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            ${editingUserId ? `
              <button type="button" onclick="editingUserId = null; renderAdminModalContent();" class="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700">Annuler</button>
            ` : ''}
            <button type="submit" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm">
              <i data-lucide="check" class="w-4 h-4"></i> ${editingUserId ? 'Enregistrer les modifications' : 'Créer l\'utilisateur'}
            </button>
          </div>
        </form>
      </div>

      <!-- Users Accounts Table -->
      <div class="space-y-3">
        <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">Comptes et Membres Actifs (${accounts.length})</h5>
        <div class="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl bg-white dark:bg-slate-900">
          <table class="w-full text-left text-xs text-slate-600 dark:text-slate-300">
            <thead class="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th class="py-2.5 px-3">Membre (Identifiant masqué)</th>
                <th class="py-2.5 px-3">Rôle / Droits d'accès</th>
                <th class="py-2.5 px-3">Grade d'autonomie</th>
                <th class="py-2.5 px-3">Bio Équipe</th>
                <th class="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${accounts.map(u => {
                const isPrincipal = !!(u.isMain || u.loginHash === MAIN_ADMIN_LOGIN_HASH);
                const label = u.displayName || 'Membre';
                const maskedId = u.maskedLogin || '••••';
                const uPerms = getPermissionsForRole(u.role);
                const uGrade = normalizeAutonomyLevel(u.autonomyLevel, isPrincipal);
                const uOnboarded = isPrincipal || u.onboardingCompleted === true;
                const uScore = typeof u.onboardingScore === 'number' ? `${u.onboardingScore}/${u.onboardingTotal || 10}` : '';
                return `
                  <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                    <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span class="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center text-xs">
                        ${label.charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <div>${escapeMagAttr(label)} ${isPrincipal ? '<span class="text-[10px] text-emerald-600 font-normal">(Principal)</span>' : ''}</div>
                        <div class="text-[10px] font-mono text-slate-400 font-normal">ID: ${escapeMagAttr(maskedId)}</div>
                      </div>
                    </td>
                    <td class="py-2.5 px-3">
                      ${isPrincipal ? `
                        <span class="font-bold text-emerald-600 dark:text-emerald-400">${escapeMagAttr(u.role)}</span>
                      ` : `
                        <select onchange="quickUpdateUserRole('${u.id}', this.value)" class="px-2 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-emerald-700 dark:text-emerald-300 outline-none">
                          ${roleNames.map(r => `<option value="${escapeMagAttr(r)}" ${u.role === r ? 'selected' : ''}>${escapeMagAttr(r)}</option>`).join('')}
                        </select>
                      `}
                      <div class="flex flex-wrap gap-1 mt-1">
                        ${ADMIN_PERMISSIONS_CATALOG.filter(p => isPrincipal || uPerms.includes(p.key)).slice(0, 5).map(p => `
                          <span class="px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60">${p.label}</span>
                        `).join('')}
                      </div>
                    </td>
                    <td class="py-2.5 px-3 space-y-1">
                      ${isPrincipal ? `
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">🥇 Gold (Admin Principal)</span>
                      ` : `
                        <select onchange="quickUpdateUserGrade('${u.id}', this.value)" class="px-2 py-1 text-[11px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none">
                          <option value="bronze" ${uGrade === 'bronze' ? 'selected' : ''}>🥉 Bronze (Validation)</option>
                          <option value="silver" ${uGrade === 'silver' ? 'selected' : ''}>🥈 Argent (20 % QC)</option>
                          <option value="gold" ${uGrade === 'gold' ? 'selected' : ''}>🥇 Gold (Validateur)</option>
                        </select>
                      `}
                    </td>
                    <td class="py-2.5 px-3 text-slate-500 truncate max-w-xs">${escapeMagAttr(u.bio || '-')}</td>
                    <td class="py-2.5 px-3 text-right">
                      <div class="flex items-center justify-end gap-1.5">
                        <button type="button" onclick="startEditUser('${u.id}')" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold transition flex items-center gap-1">
                          <i data-lucide="edit-2" class="w-3 h-3"></i> Modifier
                        </button>
                        ${!isPrincipal ? `
                          <button type="button" onclick="handleDeleteAdminUser('${u.id}')" class="p-1 text-slate-400 hover:text-red-600 transition" title="Supprimer">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                          </button>
                        ` : ''}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `;
}

function toggleRolePermission(roleName, permKey) {
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut modifier les droits d'accès.");
    return;
  }
  const map = getRolesPermissionsMap();
  if (!Array.isArray(map[roleName])) map[roleName] = [];
  const idx = map[roleName].indexOf(permKey);
  if (idx !== -1) {
    map[roleName].splice(idx, 1);
  } else {
    map[roleName].push(permKey);
  }
  saveRolesPermissionsMap(map);
  renderAdminModalContent();
  if (typeof showToast === 'function') showToast(`Droits mis à jour pour "${roleName}".`);
}

function handleCreateCustomRole() {
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut créer des rôles.");
    return;
  }
  const input = document.getElementById('adm-new-role-name');
  if (!input || !input.value.trim()) return;
  const roleName = input.value.trim();
  const map = getRolesPermissionsMap();
  if (!map[roleName]) {
    map[roleName] = ['vehicle'];
    saveRolesPermissionsMap(map);
    if (typeof showToast === 'function') showToast(`Rôle "${roleName}" créé ! Cochez ses droits ci-dessous.`);
  }
  input.value = '';
  renderAdminModalContent();
}

function handleDeleteCustomRole(roleName) {
  if (!isMainAdminNolhanbj()) return;
  if (DEFAULT_ROLES_PERMISSIONS[roleName]) return;
  const map = getRolesPermissionsMap();
  delete map[roleName];
  saveRolesPermissionsMap(map);
  renderAdminModalContent();
  if (typeof showToast === 'function') showToast(`Rôle "${roleName}" supprimé.`);
}

function quickUpdateUserRole(userId, newRole) {
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut modifier le rôle d'un membre.");
    renderAdminModalContent();
    return;
  }
  const accounts = getAdminAccountsSync();
  const target = accounts.find(a => a.id === userId);
  if (!target || target.isMain || target.loginHash === MAIN_ADMIN_LOGIN_HASH) return;
  target.role = newRole;
  saveAdminAccounts(accounts);
  renderAdminModalContent();
  if (typeof showToast === 'function') showToast(`Rôle de ${target.displayName || 'ce membre'} changé en "${newRole}".`);
}

function quickUpdateUserGrade(userId, newGrade) {
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut modifier le grade d'autonomie d'un membre.");
    renderAdminModalContent();
    return;
  }
  const accounts = getAdminAccountsSync();
  const target = accounts.find(a => a.id === userId);
  if (!target || target.isMain || target.loginHash === MAIN_ADMIN_LOGIN_HASH) return;
  target.autonomyLevel = normalizeAutonomyLevel(newGrade, false);
  saveAdminAccounts(accounts);
  renderAdminModalContent();
  const labels = { bronze: 'Bronze (Validation requise)', silver: 'Argent (Contrôle 20 %)', gold: 'Gold (Autonome + Validateur)' };
  if (typeof showToast === 'function') showToast(`Grade de ${target.displayName || 'ce membre'} changé en ${labels[target.autonomyLevel]}.`);
}

function resetUserOnboarding(userId) {
  if (!isMainAdminNolhanbj()) return;
  const accounts = getAdminAccountsSync();
  const target = accounts.find(a => a.id === userId);
  if (!target || target.isMain || target.loginHash === MAIN_ADMIN_LOGIN_HASH) return;
  target.onboardingCompleted = false;
  target.onboardingScore = null;
  target.onboardingCompletedAt = null;
  saveAdminAccounts(accounts);
  renderAdminModalContent();
  if (typeof showToast === 'function') showToast(`Formation obligatoire réinitialisée pour ${target.displayName || 'ce membre'}.`);
}

function startEditUser(id) {
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut modifier les comptes et rôles.");
    return;
  }
  const accounts = getAdminAccountsSync();
  const user = accounts.find(a => a.id === id);
  if (!user) return;
  editingUserId = id;
  renderAdminModalContent();
  setTimeout(() => {
    const uField = document.getElementById('adm-usr-username');
    const dField = document.getElementById('adm-usr-display');
    const rField = document.getElementById('adm-usr-role');
    const gField = document.getElementById('adm-usr-grade');
    const bField = document.getElementById('adm-usr-bio');
    if (uField) uField.value = '';
    if (dField) dField.value = user.displayName || '';
    if (rField) {
      rField.value = user.role;
      if (user.isMain || user.loginHash === MAIN_ADMIN_LOGIN_HASH) {
        rField.disabled = true;
      }
    }
    if (gField) {
      gField.value = normalizeAutonomyLevel(user.autonomyLevel, !!(user.isMain || user.loginHash === MAIN_ADMIN_LOGIN_HASH));
      if (user.isMain || user.loginHash === MAIN_ADMIN_LOGIN_HASH) {
        gField.disabled = true;
      }
    }
    if (bField) bField.value = user.bio || '';
  }, 50);
}

async function handleSaveAdminUser(e, editId) {
  e.preventDefault();
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut modifier les rôles et comptes administrateurs.");
    return;
  }
  const rawLogin = document.getElementById('adm-usr-username')?.value.trim();
  const displayName = document.getElementById('adm-usr-display')?.value.trim();
  const role = document.getElementById('adm-usr-role')?.value;
  const grade = normalizeAutonomyLevel(document.getElementById('adm-usr-grade')?.value || 'bronze', false);
  const password = document.getElementById('adm-usr-pass')?.value;
  const bio = document.getElementById('adm-usr-bio')?.value.trim();

  const accounts = getAdminAccountsSync();

  if (editId) {
    const idx = accounts.findIndex(a => a.id === editId);
    if (idx !== -1) {
      const isPrincipal = !!(accounts[idx].isMain || accounts[idx].loginHash === MAIN_ADMIN_LOGIN_HASH);
      if (rawLogin && !isPrincipal) {
        accounts[idx].loginHash = sha256Hex(rawLogin.toLowerCase());
        accounts[idx].maskedLogin = '••••';
      }
      if (displayName) accounts[idx].displayName = displayName;
      accounts[idx].role = isPrincipal ? accounts[idx].role : role;
      accounts[idx].autonomyLevel = isPrincipal ? 'gold' : grade;
      accounts[idx].bio = bio;
      if (password) {
        accounts[idx].passHashes = [await hashPasswordSecure(password)];
      }
      if (typeof showToast === 'function') showToast(`Compte ${accounts[idx].displayName || 'membre'} mis à jour !`);
    }
  } else {
    if (!rawLogin || !password) {
      if (typeof showToast === 'function') showToast('Veuillez renseigner un identifiant et un mot de passe.');
      return;
    }
    const newHash = sha256Hex(rawLogin.toLowerCase());
    if (accounts.some(a => a.loginHash === newHash)) {
      if (typeof showToast === 'function') showToast('Un compte avec cet identifiant existe déjà.');
      return;
    }
    accounts.push({
      id: `usr-${Date.now()}`,
      loginHash: newHash,
      maskedLogin: '••••',
      displayName: displayName || rawLogin,
      role,
      passHashes: [await hashPasswordSecure(password)],
      bio: bio || `Membre de l'équipe TC Normandie.`,
      createdAt: new Date().toISOString().split('T')[0],
      isMain: false,
      autonomyLevel: grade,
      onboardingCompleted: false,
      onboardingScore: null,
      onboardingTotal: 10,
      onboardingCompletedAt: null
    });
    if (typeof showToast === 'function') showToast(`Utilisateur ${displayName || 'membre'} créé (${grade.toUpperCase()}) — formation 10 questions requise à la 1ʳᵉ connexion !`);
  }

  saveAdminAccounts(accounts);
  editingUserId = null;
  renderAdminModalContent();
}

function handleDeleteAdminUser(id) {
  if (!isMainAdminNolhanbj()) {
    alert("Seul Nolhanbj peut supprimer un utilisateur.");
    return;
  }
  const accounts = getAdminAccountsSync();
  const target = accounts.find(a => a.id === id);
  if (target && (target.isMain || target.loginHash === MAIN_ADMIN_LOGIN_HASH)) {
    alert("Le compte administrateur principal Nolhanbj ne peut pas être supprimé.");
    return;
  }

  if (confirm(`Supprimer définitivement l'utilisateur "${target ? (target.displayName || target.maskedLogin) : id}" ?`)) {
    const updated = accounts.filter(a => a.id !== id);
    saveAdminAccounts(updated);
    renderAdminModalContent();
    showToast("Utilisateur supprimé.");
  }
}

/* =========================================================================
   TAB 6: PRESETS (MARQUES, MODÈLES, EXPLOITANTS)
   ========================================================================= */

function renderPresetCategorySection(cfg, presets, isFirst = false) {
  const items = Array.isArray(presets[cfg.category]) ? presets[cfg.category] : [];
  return `
    <div class="space-y-3 ${isFirst ? '' : 'pt-4 border-t border-slate-200 dark:border-slate-700'}">
      <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">${cfg.title} (${items.length})</h5>
      <div class="flex gap-2">
        <input type="text" id="${cfg.inputId}" placeholder="${escapeMagAttr(cfg.placeholder)}" onkeydown="if(event.key==='Enter'){event.preventDefault();handleAddPreset('${cfg.category}','${cfg.inputId}');}" class="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        <button type="button" onclick="handleAddPreset('${cfg.category}', '${cfg.inputId}')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition shadow-sm">
          <i data-lucide="plus" class="w-4 h-4"></i> Ajouter
        </button>
      </div>
      <div class="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
        ${items.map((item, idx) => {
          const isEditing = editingPresetTarget && editingPresetTarget.category === cfg.category && editingPresetTarget.index === idx;
          if (isEditing) {
            return `
              <span class="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg border border-emerald-400 dark:border-emerald-700">
                <input type="text" id="edit-preset-input" value="${escapeMagAttr(item)}" onkeydown="handleEditPresetKeydown(event, '${cfg.category}', ${idx})" class="w-44 px-2 py-0.5 text-xs font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-emerald-300 dark:border-emerald-700 rounded outline-none focus:ring-2 focus:ring-emerald-500" />
                <button type="button" onclick="saveEditPreset('${cfg.category}', ${idx})" title="Enregistrer" class="text-emerald-600 hover:text-emerald-700 p-0.5 transition"><i data-lucide="check" class="w-3.5 h-3.5"></i></button>
                <button type="button" onclick="cancelEditPreset()" title="Annuler" class="text-slate-400 hover:text-red-500 p-0.5 transition"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
              </span>
            `;
          }
          return `
            <span class="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700">
              <span>${escapeMagAttr(item)}</span>
              <button type="button" onclick="startEditPreset('${cfg.category}', ${idx})" title="Modifier" class="text-slate-400 hover:text-emerald-600 transition"><i data-lucide="pencil" class="w-3 h-3"></i></button>
              <button type="button" onclick="deletePresetByIndex('${cfg.category}', ${idx})" title="Supprimer" class="text-slate-400 hover:text-red-500 transition"><i data-lucide="x" class="w-3 h-3"></i></button>
            </span>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function getPresetsTabContentHtml(presets) {
  const sections = [
    { category: 'brands', inputId: 'new-brand-input', title: '1. Marques / Constructeurs', placeholder: 'Ajouter une marque (ex: Solaris, Scania...)' },
    { category: 'models', inputId: 'new-model-input', title: '2. Modèles de Véhicules', placeholder: 'Ajouter un modèle (ex: GX 137, Citaro C2...)' },
    { category: 'operators', inputId: 'new-operator-input', title: '3. Exploitants / Transporteurs', placeholder: 'Ajouter un transporteur...' },
    { category: 'vehicleTypes', inputId: 'new-vehicle-type-input', title: '4. Types de matériel', placeholder: 'Ajouter un type (ex: Midibus, Navette électrique...)' },
    { category: 'engines', inputId: 'new-engine-input', title: '5. Types de moteurs', placeholder: 'Ajouter un moteur (ex: Cursor 8, 1.5 dCi...)' },
    { category: 'gearboxes', inputId: 'new-gearbox-input', title: '6. Boîtes de vitesses', placeholder: 'Ajouter une boîte (ex: ZF EcoLife, Voith DIWA.6...)' },
    { category: 'batteries', inputId: 'new-battery-input', title: '7. Batteries', placeholder: 'Ajouter une batterie (ex: LFP 350 kWh, Forsee Power...)' },
    { category: 'networks', inputId: 'new-network-input', title: '8. Réseaux de transport', placeholder: 'Ajouter un réseau (ex: Fil Bleu, Cap Cotentin...)' },
    { category: 'energies', inputId: 'new-energy-input', title: '9. Énergies & Normes Euro', placeholder: 'Ajouter une énergie (ex: Diesel Euro V, Électrique batterie...)' },
    { category: 'girouettes', inputId: 'new-girouette-input', title: '10. Types de girouettes', placeholder: 'Ajouter un type (ex: Hanover LED Blanches, À pastilles...)' },
    { category: 'sivs', inputId: 'new-siv-input', title: '11. SIV (Affichage intérieur)', placeholder: 'Ajouter un SIV (ex: Écran TFT double, Bandeau LED...)' }
  ];

  return `
    <div id="presets-scroll-container" class="space-y-6 max-h-[68vh] overflow-y-auto pr-1">
      <div class="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
        <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2 mb-1">
          <i data-lucide="tag" class="w-4 h-4 text-emerald-600"></i> Gestion des Pré-enregistrés (Marques, Modèles, Types &amp; Exploitants)
        </h4>
        <p class="text-xs text-slate-500">
          Ajoutez, modifiez (icône crayon) ou supprimez les suggestions pré-enregistrées des formulaires de véhicules.
        </p>
      </div>

      ${sections.map((cfg, idx) => renderPresetCategorySection(cfg, presets, idx === 0)).join('')}
    </div>
  `;
}

function handleAddPreset(category, inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const val = input.value.trim();
  if (val) {
    addPresetItem(category, val);
    renderAdminModalPreservingPresetsScroll();
  }
}

/* =========================================================================
   TAB 7: BACKUP, EXPORT & RESTORE CENTER (DATA CENTER)
   ========================================================================= */

function getBackupTabContentHtml() {
  return `
    <div class="space-y-6 max-h-[68vh] overflow-y-auto pr-1">
      
      <div class="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
        <h4 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2 mb-1">
          <i data-lucide="database" class="w-4 h-4 text-emerald-600"></i> Centre de Sauvegardes & Restauration Universel
        </h4>
        <p class="text-xs text-slate-500">
          Exportez vos données en 1 clic pour les sauvegarder sur votre ordinateur ou importez un fichier JSON pour restaurer instantanément votre site.
        </p>
      </div>

      <!-- Individual Exports Grid -->
      <div class="space-y-3">
        <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">1. Téléchargement des Tables JSON Individuelles</h5>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button type="button" onclick="downloadCurrentFleetJson()" class="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between transition group text-left">
            <div>
              <div class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-emerald-600">fleet.json</div>
              <div class="text-[10px] text-slate-400">${fleetData.length} véhicules</div>
            </div>
            <i data-lucide="download" class="w-4 h-4 text-emerald-600"></i>
          </button>

          <button type="button" onclick="downloadCurrentLinesJson()" class="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between transition group text-left">
            <div>
              <div class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-emerald-600">lines.json</div>
              <div class="text-[10px] text-slate-400">${linesData.length} lignes & plans</div>
            </div>
            <i data-lucide="download" class="w-4 h-4 text-emerald-600"></i>
          </button>

          <button type="button" onclick="downloadCurrentNewsJson()" class="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between transition group text-left">
            <div>
              <div class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-emerald-600">news.json</div>
              <div class="text-[10px] text-slate-400">${newsData.length} articles MAG</div>
            </div>
            <i data-lucide="download" class="w-4 h-4 text-emerald-600"></i>
          </button>

          <button type="button" onclick="downloadCurrentMovementsJson()" class="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between transition group text-left">
            <div>
              <div class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-emerald-600">movements.json</div>
              <div class="text-[10px] text-slate-400">${movementsData.length} mouvements</div>
            </div>
            <i data-lucide="download" class="w-4 h-4 text-emerald-600"></i>
          </button>

          <button type="button" onclick="downloadCurrentGalleryJson()" class="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between transition group text-left">
            <div>
              <div class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-emerald-600">gallery.json</div>
              <div class="text-[10px] text-slate-400">${galleryData.length} photos</div>
            </div>
            <i data-lucide="download" class="w-4 h-4 text-emerald-600"></i>
          </button>

          <button type="button" onclick="downloadFullBackupJson()" class="p-3.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-xl border border-emerald-300 dark:border-emerald-800 flex items-center justify-between transition group text-left">
            <div>
              <div class="font-bold text-xs text-emerald-800 dark:text-emerald-200">Sauvegarde Totale</div>
              <div class="text-[10px] text-emerald-600">Toutes les tables (1 fichier)</div>
            </div>
            <i data-lucide="archive" class="w-4 h-4 text-emerald-600"></i>
          </button>
        </div>
      </div>

      <!-- Import / Restore Box -->
      <div class="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3 pt-4 border-t">
        <h5 class="text-xs font-bold uppercase tracking-wider text-slate-400">2. Importer & Restaurer une Sauvegarde</h5>
        <p class="text-xs text-slate-500">
          Sélectionnez un fichier JSON de sauvegarde (ex: <code>fleet.json</code>, <code>lines.json</code> ou <code>histo14bus_backup_complete.json</code>) pour charger son contenu dans la base :
        </p>

        <div class="flex items-center gap-3">
          <input type="file" id="adm-import-file" accept=".json" class="text-xs file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700 cursor-pointer" />
          <button type="button" onclick="handleImportJsonFile()" class="px-5 py-2 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5">
            <i data-lucide="upload" class="w-4 h-4"></i> Restaurer ces données
          </button>
        </div>
      </div>

      <!-- Supabase Cloud Sync Box -->
      <div class="p-5 bg-gradient-to-r from-emerald-950/20 to-slate-900 rounded-2xl border border-emerald-500/30 space-y-3 pt-4 border-t">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span class="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
            <h5 class="text-sm font-bold text-white">3. Base de données Supabase Cloud (PostgreSQL)</h5>
          </div>
          <span class="text-[11px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono">ovtldavqzacgjtjcjarv</span>
        </div>
        <p class="text-xs text-slate-300">
          Votre site est relié à Supabase (<code>https://ovtldavqzacgjtjcjarv.supabase.co</code>). Toutes les modifications effectuées dans l'espace Admin sont directement synchronisées dans votre base PostgreSQL en temps réel.
        </p>

        <div class="flex flex-wrap items-center gap-3 pt-2">
          <button type="button" id="btn-sync-all-supabase" onclick="handleTransferAllToSupabase()" class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-emerald-700/20">
            <i data-lucide="cloud-upload" class="w-4 h-4"></i> Fusionner &amp; Envoyer vers Supabase
          </button>
          <button type="button" onclick="if(typeof refreshAllFromSupabase==='function') refreshAllFromSupabase();" class="px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-sky-900/20">
            <i data-lucide="refresh-cw" class="w-4 h-4"></i> Actualiser depuis Supabase
          </button>
          <a href="supabase_setup_and_data.sql" download class="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition flex items-center gap-2 border border-slate-700">
            <i data-lucide="file-code" class="w-4 h-4 text-emerald-400"></i> Télécharger le script SQL (Création tables & données)
          </a>
        </div>
        <div id="supabase-sync-status" class="hidden text-xs text-emerald-400 font-medium"></div>
      </div>

      <!-- Factory Reset -->
      <div class="p-4 bg-red-50 dark:bg-red-950/40 rounded-2xl border border-red-200 dark:border-red-800/60 flex items-center justify-between gap-4">
        <div>
          <h5 class="text-xs font-bold text-red-800 dark:text-red-300">Réinitialisation d'Usine</h5>
          <p class="text-[11px] text-red-600 dark:text-red-400 mt-0.5">Efface les modifications locales et recharge les fichiers officiels d'origine.</p>
        </div>
        <button type="button" onclick="handleFactoryReset()" class="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 flex-shrink-0">
          <i data-lucide="rotate-ccw" class="w-4 h-4"></i> Réinitialiser
        </button>
      </div>

    </div>
  `;
}

function previewPhoto(elementId, url) {
  const preview = document.getElementById(elementId);
  if (!preview) return;
  if (url && url.trim().length > 4) {
    preview.innerHTML = `<img src="${url.trim()}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<span class=text-[10px]>Erreur</span>'" />`;
  } else {
    preview.innerHTML = `<i data-lucide="image" class="w-5 h-5 text-slate-400"></i>`;
    lucide.createIcons();
  }
}

/* =========================================================================
   DOWNLOAD & BACKUP HANDLERS
   ========================================================================= */

function triggerJsonDownload(data, filename) {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", filename);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  showToast(`Fichier ${filename} téléchargé !`);
}

function downloadCurrentFleetJson() {
  triggerJsonDownload(fleetData, "fleet.json");
}

function downloadCurrentLinesJson() {
  triggerJsonDownload(linesData, "lines.json");
}

function downloadCurrentNewsJson() {
  triggerJsonDownload(newsData, "news.json");
}

function downloadCurrentMovementsJson() {
  triggerJsonDownload(movementsData, "movements.json");
}

function downloadCurrentGalleryJson() {
  triggerJsonDownload(galleryData, "gallery.json");
}

async function downloadFullBackupJson() {
  const fullBackup = {
    exportedAt: new Date().toISOString(),
    version: "2.0",
    fleet: fleetData,
    lines: linesData,
    news: newsData,
    movements: movementsData,
    gallery: galleryData,
    presets: getPresets(),
    accounts: getAdminAccountsSync().map(a => ({
      id: a.id,
      displayName: a.displayName,
      role: a.role,
      bio: a.bio,
      createdAt: a.createdAt,
      isMain: !!a.isMain
    }))
  };
  triggerJsonDownload(fullBackup, `tc_normandie_backup_complete_${new Date().toISOString().split('T')[0]}.json`);
}

function handleImportJsonFile() {
  const fileInput = document.getElementById('adm-import-file');
  if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
    alert("Veuillez sélectionner un fichier JSON à importer.");
    return;
  }

  const file = fileInput.files[0];
  const reader = new FileReader();

  reader.onload = async (e) => {
    try {
      const data = JSON.parse(e.target.result);

      if (data.fleet && Array.isArray(data.fleet)) {
        // Full complete backup detected
        fleetData = data.fleet;
        linesData = data.lines || linesData;
        newsData = data.news || newsData;
        movementsData = data.movements || movementsData;
        galleryData = data.gallery || galleryData;

        cacheAdminJsonSafe('histo14_fleet_data', fleetData);
        cacheAdminJsonSafe('histo14_lines_data_v3', linesData);
        cacheAdminJsonSafe('histo14_news_data', newsData);
        cacheAdminJsonSafe('histo14_movements_data', movementsData);
        cacheAdminJsonSafe('histo14_gallery_data', galleryData);

        if (data.presets) savePresets(data.presets);
        if (data.accounts && isMainAdminNolhanbj() && Array.isArray(data.accounts) && data.accounts.every(a => a && a.loginHash && Array.isArray(a.passHashes) && a.passHashes.length > 0)) {
          saveAdminAccounts(data.accounts);
        }

        showToast("Sauvegarde globale restaurée avec succès !");
      } else if (Array.isArray(data)) {
        // Single table detected
        if (data.length > 0 && data[0].model && (data[0].number || data[0].plate)) {
          fleetData = data;
          cacheAdminJsonSafe('histo14_fleet_data', fleetData);
          showToast(`Parc de véhicules importé (${fleetData.length} véhicules) !`);
        } else if (data.length > 0 && data[0].terminusA) {
          linesData = data;
          cacheAdminJsonSafe('histo14_lines_data_v3', linesData);
          showToast(`Lignes importées (${linesData.length} lignes) !`);
        } else if (data.length > 0 && data[0].summary) {
          newsData = data;
          cacheAdminJsonSafe('histo14_news_data', newsData);
          showToast(`Actualités importées (${newsData.length} articles) !`);
        } else if (data.length > 0 && data[0].vehicleNumber) {
          movementsData = data;
          cacheAdminJsonSafe('histo14_movements_data', movementsData);
          showToast(`Mouvements importés (${movementsData.length} mouvements) !`);
        } else if (data.length > 0 && data[0].url) {
          galleryData = data;
          cacheAdminJsonSafe('histo14_gallery_data', galleryData);
          showToast(`Galerie importée (${galleryData.length} photos) !`);
        }
      }

      // Re-render site components
      if (typeof updateFleetStats === 'function') updateFleetStats();
      if (typeof updateNetworkCardCounts === 'function') updateNetworkCardCounts();
      if (typeof renderFleet === 'function') renderFleet();
      if (typeof renderLines === 'function') renderLines();
      if (typeof renderNews === 'function') renderNews();
      if (typeof renderMovements === 'function') renderMovements();
      if (typeof renderGallery === 'function') renderGallery();
      if (typeof renderTeam === 'function') renderTeam();

      renderAdminModalContent();
    } catch (err) {
      alert("Erreur lors de la lecture du fichier JSON : " + err.message);
    }
  };

  reader.readAsText(file);
}

async function handleTransferAllToSupabase() {
  const btn = document.getElementById('btn-sync-all-supabase');
  const statusEl = document.getElementById('supabase-sync-status');
  if (btn) btn.disabled = true;
  if (statusEl) {
    statusEl.classList.remove('hidden');
    statusEl.innerText = "Démarrage du transfert vers Supabase...";
  }

  try {
    if (typeof transferAllDataToSupabase !== 'function') {
      throw new Error("Module Supabase non chargé. Vérifiez votre connexion Internet.");
    }

    const report = await transferAllDataToSupabase((msg, pct) => {
      if (statusEl) statusEl.innerText = `[${pct}%] ${msg}`;
    }, { safeMerge: true });

    const protectedMsg = report.skippedNewer > 0
      ? `\n- Protégées (plus récentes chez un collègue) : ${report.skippedNewer} fiche(s) conservée(s)`
      : '';

    alert(`Synchronisation sécurisée réussie sur Supabase !\n\n` +
      `- Flotte : ${report.vehicles} véhicule(s) envoyé(s)\n` +
      `- Lignes : ${report.lines} ligne(s) envoyée(s)\n` +
      `- Actualités : ${report.news} article(s) envoyé(s)\n` +
      `- Mouvements : ${report.movements} mouvement(s) envoyé(s)\n` +
      `- Galerie : ${report.gallery} photo(s) envoyée(s)` +
      protectedMsg +
      `\n\nLes modifications récentes de vos collègues ont été préservées et récupérées.`);

    if (statusEl) statusEl.innerText = "✅ Synchronisation réussie ! Données en ligne sur Supabase.";
  } catch (err) {
    console.error("Erreur transfert Supabase:", err);
    alert("Échec du transfert vers Supabase :\n" + err.message + "\n\nAstuce : Si les tables ne sont pas encore créées, rendez-vous dans le tableau de bord Supabase -> SQL Editor, et exécutez le script 'supabase_setup_and_data.sql' généré à la racine de votre site.");
    if (statusEl) statusEl.innerText = "❌ Échec : " + err.message;
  } finally {
    if (btn) btn.disabled = false;
  }
}

function handleFactoryReset() {
  if (confirm("Êtes-vous sûr de vouloir effacer toutes les modifications locales et réinitialiser le site aux données d'origine ?")) {
    localStorage.removeItem('histo14_fleet_data');
    localStorage.removeItem('histo14_lines_data');
    localStorage.removeItem('histo14_news_data');
    localStorage.removeItem('histo14_movements_data');
    localStorage.removeItem('histo14_gallery_data');
    localStorage.removeItem(PRESETS_STORAGE_KEY);
    localStorage.removeItem(ACCOUNTS_STORAGE_KEY);

    window.location.reload();
  }
}

/* =========================================================================
   TAB 8: SITE & NAVIGATION SETTINGS
   ========================================================================= */

const SITE_SETTINGS_KEY = 'histo14_site_settings_v1';

function getSiteSettings() {
  try {
    const raw = localStorage.getItem(SITE_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      let migrated = false;
      if (parsed && parsed.siteName === 'Histo14Bus') {
        parsed.siteName = 'TC Normandie';
        migrated = true;
      }
      if (parsed && parsed.footerCopyright && parsed.footerCopyright.includes('Histo14Bus')) {
        parsed.footerCopyright = parsed.footerCopyright.replace(/Histo14Bus/g, 'TC Normandie');
        migrated = true;
      }
      if (parsed && parsed.navLabels && parsed.navLabels.lines === 'Lignes & Tram') {
        parsed.navLabels.lines = 'Lignes/affectations';
        migrated = true;
      }
      if (parsed && parsed.navLabels && parsed.navLabels.about === "L'Équipe") {
        parsed.navLabels.about = "L'Équipe & Contact";
        migrated = true;
      }
      if (parsed && parsed.mobileNavLabels && parsed.mobileNavLabels.about === 'Équipe') {
        parsed.mobileNavLabels.about = 'Équipe & Contact';
        migrated = true;
      }
      if (parsed && parsed.siteSubtitle === 'Parc & Réseau Twisto • Caen la mer') {
        parsed.siteSubtitle = '';
        migrated = true;
      }
      if (migrated) {
        cacheAdminJsonSafe(SITE_SETTINGS_KEY, parsed);
      }
      return parsed;
    }
  } catch(e) {}
  return {
    siteName: 'TC Normandie',
    siteVersion: 'v2.0',
    siteSubtitle: '',
    footerCopyright: '© 2024–2026 TC Normandie. Site non officiel.',
    footerCredit: 'Développé par Nolhanbj • Données informatives.',
    navLabels: {
      fleet: 'Parc Véhicules',
      lines: 'Lignes/affectations',
      movements: 'Mouvements',
      news: 'Le MAG',
      gallery: 'Galerie',
      about: "L'Équipe & Contact"
    },
    mobileNavLabels: {
      fleet: 'Parc',
      lines: 'Lignes',
      movements: 'Mouvements',
      news: 'Le MAG',
      gallery: 'Galerie',
      about: 'Équipe & Contact'
    },
    hiddenTabs: []
  };
}

function saveSiteSettings(settings) {
  cacheAdminJsonSafe(SITE_SETTINGS_KEY, settings);
  applySiteSettings(settings);
}

function applySiteSettings(settings) {
  if (!settings) settings = getSiteSettings();

  // Site name & subtitle in header
  const siteTitleText = settings.siteName || 'TC Normandie';
  const brandTopEl = document.getElementById('header-brand-top');
  const brandBottomEl = document.getElementById('header-brand-bottom');
  if (brandTopEl && brandBottomEl) {
    const parts = siteTitleText.trim().split(/\s+/);
    if (parts.length >= 2) {
      brandTopEl.textContent = parts[0];
      brandBottomEl.textContent = parts.slice(1).join(' ');
      brandBottomEl.classList.remove('hidden');
    } else {
      brandTopEl.textContent = siteTitleText;
      brandBottomEl.textContent = '';
      brandBottomEl.classList.add('hidden');
    }
  } else {
    const nameEl = document.querySelector('header .font-black.text-lg');
    if (nameEl) nameEl.textContent = siteTitleText;
  }

  const versionEl = document.querySelector('header .rounded-full.bg-emerald-100');
  if (versionEl) versionEl.textContent = settings.siteVersion || 'v2.0';

  const subtitleEl = document.getElementById('header-brand-subtitle') || document.querySelector('header p.text-slate-500');
  if (subtitleEl) {
    const subVal = (settings.siteSubtitle || '').trim();
    subtitleEl.textContent = subVal;
    if (subVal) {
      subtitleEl.classList.remove('hidden');
      subtitleEl.classList.add('hidden', 'sm:block');
    } else {
      subtitleEl.classList.add('hidden');
      subtitleEl.classList.remove('sm:block');
    }
  }

  // Footer
  const footerEls = document.querySelectorAll('footer p');
  footerEls.forEach(p => {
    if (p.textContent.includes('non officiel') || p.textContent.includes('©')) {
      p.textContent = settings.footerCopyright || p.textContent;
    }
    if (p.textContent.includes('Développé') || p.textContent.includes('Données')) {
      p.textContent = settings.footerCredit || p.textContent;
    }
  });

  // Nav labels (desktop)
  const navBtns = document.querySelectorAll('nav.hidden button[data-tab]');
  navBtns.forEach(btn => {
    const tab = btn.dataset.tab;
    if (tab && settings.navLabels && settings.navLabels[tab]) {
      // Update text, preserving the icon
      const icon = btn.querySelector('i');
      btn.innerHTML = '';
      if (icon) btn.appendChild(icon);
      btn.appendChild(document.createTextNode(' ' + settings.navLabels[tab]));
    }
    // Hidden tabs
    if (settings.hiddenTabs && settings.hiddenTabs.includes(tab)) {
      btn.style.display = 'none';
    } else {
      btn.style.display = '';
    }
  });

  // Mobile nav labels
  const mobileBtns = document.querySelectorAll('#mobile-nav-bar button[data-tab], .md\\:hidden button[data-tab]');
  mobileBtns.forEach(btn => {
    const tab = btn.dataset.tab;
    if (tab && settings.mobileNavLabels && settings.mobileNavLabels[tab]) {
      const icon = btn.querySelector('i');
      btn.innerHTML = '';
      if (icon) btn.appendChild(icon);
      btn.appendChild(document.createTextNode(' ' + settings.mobileNavLabels[tab]));
    }
    if (settings.hiddenTabs && settings.hiddenTabs.includes(tab)) {
      btn.style.display = 'none';
    } else {
      btn.style.display = '';
    }
  });

  // Document title
  document.title = `${settings.siteName || 'TC Normandie'} — Parc & Réseau Normandie`;
}

function getSiteTabContentHtml() {
  const s = getSiteSettings();
  const tabs = [
    { key: 'fleet', label: 'Parc Véhicules', icon: 'layout-grid' },
    { key: 'lines', label: 'Lignes/affectations', icon: 'git-branch' },
    { key: 'movements', label: 'Mouvements', icon: 'repeat' },
    { key: 'news', label: 'Le MAG', icon: 'newspaper' },
    { key: 'gallery', label: 'Galerie', icon: 'camera' },
    { key: 'about', label: "L'Équipe & Contact", icon: 'info' }
  ];

  return `
    <form id="site-settings-form" onsubmit="handleSaveSiteSettings(event)" class="space-y-6">
      
      <!-- Section: Identité du site -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="globe" class="w-4 h-4 text-emerald-600"></i> Identité du Site
        </h4>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Nom du site</label>
            <input type="text" name="siteName" value="${s.siteName || 'TC Normandie'}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Version (badge)</label>
            <input type="text" name="siteVersion" value="${s.siteVersion || 'v2.0'}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Sous-titre du logo (optionnel)</label>
            <input type="text" name="siteSubtitle" value="${s.siteSubtitle || ''}" placeholder="Laisser vide pour masquer" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>
        </div>
      </div>

      <!-- Section: Menu de navigation Desktop -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="menu" class="w-4 h-4 text-emerald-600"></i> Labels de Navigation (Menu Desktop & Mobile)
        </h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          ${tabs.map(tab => `
            <div class="flex items-center gap-3 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
              <div class="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center flex-shrink-0">
                <i data-lucide="${tab.icon}" class="w-4 h-4"></i>
              </div>
              <div class="flex-1 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-bold text-slate-400 uppercase">Onglet ${tab.key}</span>
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" name="hidden_${tab.key}" ${s.hiddenTabs && s.hiddenTabs.includes(tab.key) ? 'checked' : ''} class="w-3.5 h-3.5 accent-red-500" />
                    <span class="text-[10px] text-red-500 font-bold">Masquer</span>
                  </label>
                </div>
                <input type="text" name="nav_${tab.key}" value="${s.navLabels && s.navLabels[tab.key] ? s.navLabels[tab.key] : tab.label}" placeholder="Label desktop" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
                <input type="text" name="mobnav_${tab.key}" value="${s.mobileNavLabels && s.mobileNavLabels[tab.key] ? s.mobileNavLabels[tab.key] : tab.label}" placeholder="Label mobile (court)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Section: Footer -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-3">
        <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="layout-panel-bottom" class="w-4 h-4 text-emerald-600"></i> Pied de Page (Footer)
        </h4>
        <div>
          <label class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Ligne 1 — Copyright</label>
          <input type="text" name="footerCopyright" value="${s.footerCopyright || '© 2024–2026 TC Normandie. Site non officiel.'}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Ligne 2 — Crédits développement</label>
          <input type="text" name="footerCredit" value="${s.footerCredit || 'Développé par Nolhanbj • Données informatives.'}" class="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
      </div>

      <!-- Save Button -->
      <div class="flex items-center justify-between pt-2">
        <button type="button" onclick="resetSiteSettings()" class="px-4 py-2 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold transition flex items-center gap-2 border border-red-200 dark:border-red-800">
          <i data-lucide="rotate-ccw" class="w-4 h-4"></i> Remettre les valeurs par défaut
        </button>
        <button type="submit" class="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition shadow-md shadow-emerald-600/25">
          <i data-lucide="save" class="w-4 h-4"></i> Enregistrer les modifications du site
        </button>
      </div>
    </form>
  `;
}

function handleSaveSiteSettings(event) {
  event.preventDefault();
  const form = document.getElementById('site-settings-form');
  if (!form) return;

  const tabs = ['fleet', 'lines', 'movements', 'news', 'gallery', 'about'];
  const navLabels = {};
  const mobileNavLabels = {};
  const hiddenTabs = [];

  tabs.forEach(tab => {
    const navInput = form.querySelector(`[name="nav_${tab}"]`);
    const mobInput = form.querySelector(`[name="mobnav_${tab}"]`);
    const hiddenCb = form.querySelector(`[name="hidden_${tab}"]`);
    if (navInput) navLabels[tab] = navInput.value.trim();
    if (mobInput) mobileNavLabels[tab] = mobInput.value.trim();
    if (hiddenCb && hiddenCb.checked) hiddenTabs.push(tab);
  });

  const settings = {
    siteName: form.querySelector('[name="siteName"]')?.value.trim() || 'TC Normandie',
    siteVersion: form.querySelector('[name="siteVersion"]')?.value.trim() || 'v2.0',
    siteSubtitle: form.querySelector('[name="siteSubtitle"]')?.value.trim() || '',
    footerCopyright: form.querySelector('[name="footerCopyright"]')?.value.trim() || '© 2024–2026 TC Normandie. Site non officiel.',
    footerCredit: form.querySelector('[name="footerCredit"]')?.value.trim() || 'Développé par Nolhanbj • Données informatives.',
    navLabels,
    mobileNavLabels,
    hiddenTabs
  };

  saveSiteSettings(settings);
  showToast('✅ Paramètres du site enregistrés et appliqués !');
}

function resetSiteSettings() {
  if (confirm('Remettre tous les textes du site aux valeurs d\'origine ?')) {
    localStorage.removeItem(SITE_SETTINGS_KEY);
    applySiteSettings(getSiteSettings());
    renderAdminModalContent();
    showToast('Paramètres du site réinitialisés aux valeurs par défaut.');
  }
}

/* =========================================================================
   TAB 10: APPARENCE & MODE FULL OPTION (PERSONNALISATION TOTALE)
   ========================================================================= */

const APPEARANCE_SETTINGS_KEY = 'histo14_appearance_settings_v1';

function getDefaultAppearanceSettings() {
  return {
    primaryColor: '#00875A',
    secondaryColor: '#0D9488',
    defaultFleetView: 'table',
    heroStatsVisible: true,
    networkCardsVisible: true,
    hiddenFilterNetworks: [],
    fullOptionMode: true,
    compactHeader: false,
    enableAnimations: true,
    fontFamily: 'Plus Jakarta Sans',
    siteThemeMode: 'auto'
  };
}

function getAppearanceSettings() {
  try {
    const raw = localStorage.getItem(APPEARANCE_SETTINGS_KEY);
    if (raw) return { ...getDefaultAppearanceSettings(), ...JSON.parse(raw) };
  } catch(e) {}
  return getDefaultAppearanceSettings();
}

function saveAppearanceSettings(settings) {
  cacheAdminJsonSafe(APPEARANCE_SETTINGS_KEY, settings);
  applyAppearanceSettings(settings);
}

function applyAppearanceSettings(settings) {
  if (!settings) settings = getAppearanceSettings();

  // 1. Couleurs personnalisées via CSS variables
  if (settings.primaryColor) {
    document.documentElement.style.setProperty('--twisto-green', settings.primaryColor);
    document.documentElement.style.setProperty('--twisto-accent', settings.primaryColor);
  }
  if (settings.secondaryColor) {
    document.documentElement.style.setProperty('--twisto-teal', settings.secondaryColor);
  }

  // 2. Vue par défaut du parc
  if (settings.defaultFleetView && typeof setFleetViewMode === 'function') {
    if (typeof viewMode !== 'undefined' && viewMode !== settings.defaultFleetView) {
      setFleetViewMode(settings.defaultFleetView);
    }
  }

  // 3. Affichage / Masquage du bandeau Hero metrics
  const heroMetrics = document.querySelector('section.relative.overflow-hidden .grid');
  if (heroMetrics) {
    heroMetrics.style.display = settings.heroStatsVisible === false ? 'none' : '';
  }

  // 4. Affichage / Masquage du sélecteur de réseau (grandes cartes)
  const networkCards = document.getElementById('network-cards-container');
  if (networkCards) {
    const parentContainer = networkCards.parentElement;
    if (parentContainer) {
      parentContainer.style.display = settings.networkCardsVisible === false ? 'none' : '';
    }
  }

  // 5. Mode Full Option (affiche options avancées comme le tri poussé, filtres énergie, boutons rapides)
  const fullOptElements = document.querySelectorAll('.full-option-only');
  fullOptElements.forEach(el => {
    el.style.display = settings.fullOptionMode ? '' : 'none';
  });

  // 6. Police d'écriture
  if (settings.fontFamily) {
    document.documentElement.style.setProperty('--twisto-font', `'${settings.fontFamily}', system-ui, sans-serif`);
  }

  // 7. Visibilité des réseaux dans la barre de filtres visiteurs
  if (typeof populateDynamicNetworkFilters === 'function') {
    populateDynamicNetworkFilters();
  }
  if (Array.isArray(settings.hiddenFilterNetworks) && typeof activeFilters !== 'undefined' && activeFilters.network && activeFilters.network !== 'all') {
    if (settings.hiddenFilterNetworks.includes(activeFilters.network) && typeof selectNetworkFilter === 'function') {
      selectNetworkFilter('all');
    }
  }
}

function getAppearanceTabContentHtml() {
  const app = getAppearanceSettings();

  return `
    <form id="appearance-settings-form" onsubmit="handleSaveAppearanceSettings(event)" class="space-y-6">
      <!-- Section En-tête -->
      <div class="bg-gradient-to-r from-violet-600/10 to-indigo-600/10 dark:from-violet-950/40 dark:to-indigo-950/40 p-5 rounded-2xl border border-violet-300/40 dark:border-violet-700/40 flex items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-0.5 text-xs font-black rounded-lg bg-violet-600 text-white uppercase tracking-wider">Mode Full Option</span>
            <h3 class="text-base font-black text-slate-900 dark:text-white">Personnalisation Visuelle &amp; Affichage</h3>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Modifiez en direct les couleurs dominantes, la disposition du parc, le style des plans et activez/désactivez les modules du site.
          </p>
        </div>
        <div class="w-12 h-12 rounded-2xl bg-violet-100 dark:bg-violet-900/50 text-violet-600 dark:text-violet-300 flex items-center justify-center flex-shrink-0">
          <i data-lucide="palette" class="w-6 h-6"></i>
        </div>
      </div>

      <!-- Section: Palette de Couleurs & Thème -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="paint-brush" class="w-4 h-4 text-violet-600"></i> Couleurs &amp; Ambiance Graphique
        </h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Couleur Principale (Primaire)</label>
              <span class="text-[11px] text-slate-400">Boutons, badges et accents (défaut Twisto : #00875A)</span>
            </div>
            <div class="flex items-center gap-2">
              <input type="color" name="primaryColor" value="${app.primaryColor}" class="w-10 h-10 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-600 bg-transparent" />
              <button type="button" onclick="document.querySelector('[name=primaryColor]').value = '#00875A'" class="text-[10px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-white">Reset</button>
            </div>
          </div>

          <div class="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <label class="block text-xs font-bold text-slate-700 dark:text-slate-300">Couleur Secondaire (Accent)</label>
              <span class="text-[11px] text-slate-400">Glows, surlignages et métriques (défaut : #0D9488)</span>
            </div>
            <div class="flex items-center gap-2">
              <input type="color" name="secondaryColor" value="${app.secondaryColor}" class="w-10 h-10 rounded-xl cursor-pointer border border-slate-300 dark:border-slate-600 bg-transparent" />
              <button type="button" onclick="document.querySelector('[name=secondaryColor]').value = '#0D9488'" class="text-[10px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-white">Reset</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Section: Mode d'affichage et Disposition -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="layout" class="w-4 h-4 text-violet-600"></i> Affichage par Défaut du Parc
        </h4>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label class="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start gap-3 cursor-pointer hover:border-violet-400 transition">
            <input type="radio" name="defaultFleetView" value="table" ${app.defaultFleetView === 'table' ? 'checked' : ''} class="mt-1 accent-violet-600" />
            <div>
              <div class="font-bold text-xs text-slate-800 dark:text-white">Vue N° de Parc</div>
              <div class="text-[11px] text-slate-400">Tableau compact par numéro de parc</div>
            </div>
          </label>

          <label class="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start gap-3 cursor-pointer hover:border-violet-400 transition">
            <input type="radio" name="defaultFleetView" value="naotc" ${app.defaultFleetView === 'naotc' ? 'checked' : ''} class="mt-1 accent-violet-600" />
            <div>
              <div class="font-bold text-xs text-slate-800 dark:text-white">Vue Par Modèle</div>
              <div class="text-[11px] text-slate-400">Groupé par gabarit (Standard, Articulé, Tram) et modèle</div>
            </div>
          </label>

          <label class="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start gap-3 cursor-pointer hover:border-violet-400 transition">
            <input type="radio" name="defaultFleetView" value="grid" ${app.defaultFleetView === 'grid' ? 'checked' : ''} class="mt-1 accent-violet-600" />
            <div>
              <div class="font-bold text-xs text-slate-800 dark:text-white">Vue Cartes</div>
              <div class="text-[11px] text-slate-400">Fiches individuelles avec photos et spécifications</div>
            </div>
          </label>
        </div>
      </div>

      <!-- Section: Options d'Affichage Avancées (Mode Full Option) -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4">
        <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <i data-lucide="sliders" class="w-4 h-4 text-violet-600"></i> Modules &amp; Mode Full Option
        </h4>
        <div class="space-y-3">
          <div class="flex items-center justify-between p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <div class="text-xs font-bold text-slate-800 dark:text-white">Mode Full Option activé</div>
              <div class="text-[11px] text-slate-400">Active toutes les métriques détaillées, les raccourcis spotteurs et les options poussées</div>
            </div>
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" name="fullOptionMode" ${app.fullOptionMode ? 'checked' : ''} class="w-5 h-5 accent-violet-600 rounded" />
            </label>
          </div>

          <div class="flex items-center justify-between p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <div class="text-xs font-bold text-slate-800 dark:text-white">Bannière de Statistiques en direct (Hero)</div>
              <div class="text-[11px] text-slate-400">Compteurs de flotte en haut de page (Total, Actif, Tramway, BioGNV)</div>
            </div>
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" name="heroStatsVisible" ${app.heroStatsVisible !== false ? 'checked' : ''} class="w-5 h-5 accent-violet-600 rounded" />
            </label>
          </div>

          <div class="flex items-center justify-between p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <div class="text-xs font-bold text-slate-800 dark:text-white">Sélecteur de Réseau (Grandes cartes Twisto, Astuce, LiA, Nomad)</div>
              <div class="text-[11px] text-slate-400">Bloc de sélection visuelle situé au-dessus de la barre de recherche</div>
            </div>
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" name="networkCardsVisible" ${app.networkCardsVisible !== false ? 'checked' : ''} class="w-5 h-5 accent-violet-600 rounded" />
            </label>
          </div>

          <div class="flex items-center justify-between p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <div class="text-xs font-bold text-slate-800 dark:text-white">Police de caractères principale</div>
              <div class="text-[11px] text-slate-400">Typographie utilisée sur tout le portail</div>
            </div>
            <select name="fontFamily" class="px-3 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl outline-none">
              <option value="Plus Jakarta Sans" ${app.fontFamily === 'Plus Jakarta Sans' ? 'selected' : ''}>Plus Jakarta Sans (Moderne)</option>
              <option value="Inter" ${app.fontFamily === 'Inter' ? 'selected' : ''}>Inter (Épuré)</option>
              <option value="system-ui" ${app.fontFamily === 'system-ui' ? 'selected' : ''}>Système par défaut</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Section: Réseaux affichés dans la barre de filtres visiteurs -->
      <div class="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <i data-lucide="eye" class="w-4 h-4 text-violet-600"></i> Réseaux affichés dans la barre de filtres (visiteurs)
            </h4>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Cochez les réseaux à proposer visuellement dans la ligne <strong>« Réseau : »</strong>. Les réseaux décochés restent accessibles dans <strong>Tous Réseaux</strong>. Le réseau inconnu (<code>?</code>) est toujours masqué automatiquement.
            </p>
          </div>
          <button type="button" onclick="document.querySelectorAll('.appearance-net-visibility-cb').forEach(cb => cb.checked = true);" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition cursor-pointer">
            Tout afficher
          </button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${(() => {
            const hiddenSet = new Set(Array.isArray(app.hiddenFilterNetworks) ? app.hiddenFilterNetworks : []);
            const builtins = [
              { value: 'Twisto', label: 'Twisto (Caen)', dot: 'bg-[#00547f]' },
              { value: 'Astuce (Rouen)', label: 'Astuce (Rouen)', dot: 'bg-[#dd0071]' },
              { value: 'LiA (Le Havre)', label: 'LiA (Le Havre)', dot: 'bg-[#a99887]' },
              { value: 'Nomad Car (Normandie)', label: 'Nomad Car', dot: 'bg-[#ef434d]' }
            ];
            const customs = (typeof getAllFilterableNetworks === 'function' ? getAllFilterableNetworks() : []).map(net => ({
              value: net,
              label: net,
              dot: net.toLowerCase().includes('fil bleu') ? 'bg-[#31357D]' : 'bg-indigo-500'
            }));
            return builtins.concat(customs).map(item => `
              <label class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2.5 cursor-pointer hover:border-violet-400 transition">
                <span class="flex items-center gap-2 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full flex-shrink-0 ${item.dot}"></span>
                  <span class="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">${typeof escapeHtmlSafe === 'function' ? escapeHtmlSafe(item.label) : item.label}</span>
                </span>
                <input type="checkbox" class="appearance-net-visibility-cb w-4 h-4 accent-violet-600 rounded flex-shrink-0 cursor-pointer" data-network="${String(item.value).replace(/"/g, '&quot;')}" ${!hiddenSet.has(item.value) ? 'checked' : ''} />
              </label>
            `).join('');
          })()}
        </div>
      </div>

      <!-- Boutons de soumission -->
      <div class="flex items-center justify-between pt-2">
        <button type="button" onclick="resetAppearanceSettings()" class="px-4 py-2 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold transition flex items-center gap-2 border border-red-200 dark:border-red-800">
          <i data-lucide="rotate-ccw" class="w-4 h-4"></i> Rétablir les couleurs d'origine
        </button>
        <button type="submit" class="px-6 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition shadow-md shadow-violet-600/25">
          <i data-lucide="save" class="w-4 h-4"></i> Appliquer les changements d'apparence
        </button>
      </div>
    </form>

    <!-- Section: Affichage & Filtres de l'onglet Lignes -->
    ${getLinesDisplayEditorHtml()}
  `;
}

let _tempLinesDisplayDraft = null;

function getEditableLinesDisplayDraft() {
  if (!_tempLinesDisplayDraft) {
    _tempLinesDisplayDraft = typeof getLinesDisplayConfig === 'function'
      ? JSON.parse(JSON.stringify(getLinesDisplayConfig()))
      : { sectionTitle: 'Lignes du Réseau Twisto', editionBadge: 'Édition 2025/2026', sectionSubtitle: '', viewLayout: 'grid', groupByMode: true, showCounts: false, filters: [] };
  }
  return _tempLinesDisplayDraft;
}

function getLinesDisplayEditorHtml() {
  const cfg = getEditableLinesDisplayDraft();
  const filters = Array.isArray(cfg.filters) ? cfg.filters : [];

  return `
    <div id="adm-lines-display-section" class="mt-6 bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-emerald-200/70 dark:border-emerald-800/60 space-y-4">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h4 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="sliders" class="w-4 h-4 text-emerald-600"></i> Affichage &amp; Barre de Filtres des Lignes (Onglet Lignes)
          </h4>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Modifiez les boutons de catégories (Tram, Lianes, Urbaines...), la disposition des cartes et les titres affichés sur la page Lignes.
          </p>
        </div>
        <button type="button" onclick="addLinesDisplayFilterRow()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 transition shadow-sm">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i> Ajouter un filtre
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Titre de la section Lignes</label>
          <input type="text" id="ld-section-title" value="${escapeMagAttr(cfg.sectionTitle || '')}" oninput="_tempLinesDisplayDraft && (_tempLinesDisplayDraft.sectionTitle = this.value)" class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Badge édition (laisser vide pour masquer)</label>
          <input type="text" id="ld-edition-badge" value="${escapeMagAttr(cfg.editionBadge || '')}" oninput="_tempLinesDisplayDraft && (_tempLinesDisplayDraft.editionBadge = this.value)" class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold" />
        </div>
      </div>

      <div>
        <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Sous-titre descriptif</label>
        <input type="text" id="ld-section-subtitle" value="${escapeMagAttr(cfg.sectionSubtitle || '')}" oninput="_tempLinesDisplayDraft && (_tempLinesDisplayDraft.sectionSubtitle = this.value)" class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Disposition des lignes</label>
          <select id="ld-view-layout" onchange="_tempLinesDisplayDraft && (_tempLinesDisplayDraft.viewLayout = this.value)" class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold">
            <option value="grid" ${cfg.viewLayout === 'grid' || !cfg.viewLayout ? 'selected' : ''}>Grille (3 colonnes)</option>
            <option value="grid2" ${cfg.viewLayout === 'grid2' ? 'selected' : ''}>Grille large (2 colonnes)</option>
            <option value="compact" ${cfg.viewLayout === 'compact' ? 'selected' : ''}>Liste compacte (1 par ligne)</option>
          </select>
        </div>
        <label class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
          <input type="checkbox" id="ld-group-mode" ${cfg.groupByMode !== false ? 'checked' : ''} onchange="_tempLinesDisplayDraft && (_tempLinesDisplayDraft.groupByMode = this.checked)" class="w-4 h-4 accent-emerald-600 rounded" />
          <span>Séparer Tramway &amp; Bus</span>
        </label>
        <label class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
          <input type="checkbox" id="ld-show-counts" ${cfg.showCounts ? 'checked' : ''} onchange="_tempLinesDisplayDraft && (_tempLinesDisplayDraft.showCounts = this.checked)" class="w-4 h-4 accent-emerald-600 rounded" />
          <span>Afficher le nombre par filtre</span>
        </label>
      </div>

      <div class="space-y-2">
        <label class="block text-xs font-bold uppercase tracking-wider text-slate-400">Boutons de filtres affichés (${filters.length})</label>
        <div class="space-y-2">
          ${filters.map((f, idx) => `
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
              <div class="sm:col-span-5">
                <input type="text" value="${escapeMagAttr(f.label || '')}" oninput="updateLinesDisplayFilterField(${idx}, 'label', this.value)" placeholder="Libellé affiché (ex: 🚍 Lianes 1-4)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-bold" />
              </div>
              <div class="sm:col-span-4">
                <input type="text" value="${escapeMagAttr(f.category || '')}" oninput="updateLinesDisplayFilterField(${idx}, 'category', this.value)" placeholder="Catégorie cible (all, Tramway, Liane...)" class="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-mono" />
              </div>
              <div class="sm:col-span-3 flex items-center justify-end gap-1.5">
                <label class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer mr-1">
                  <input type="checkbox" ${f.visible !== false ? 'checked' : ''} onchange="updateLinesDisplayFilterField(${idx}, 'visible', this.checked)" class="w-3.5 h-3.5 accent-emerald-600 rounded" />
                  <span>Visible</span>
                </label>
                <button type="button" onclick="moveLinesDisplayFilterRow(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 disabled:opacity-30" title="Monter">↑</button>
                <button type="button" onclick="moveLinesDisplayFilterRow(${idx}, 1)" ${idx === filters.length - 1 ? 'disabled' : ''} class="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 disabled:opacity-30" title="Descendre">↓</button>
                <button type="button" onclick="removeLinesDisplayFilterRow(${idx})" class="p-1 text-slate-400 hover:text-red-500 transition" title="Supprimer">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="flex items-center justify-between pt-2 flex-wrap gap-2">
        <button type="button" onclick="resetLinesDisplayConfig()" class="px-3.5 py-2 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-red-200 dark:border-red-800">
          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Filtres par défaut
        </button>
        <button type="button" onclick="handleSaveLinesDisplaySettings()" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-md shadow-emerald-600/25">
          <i data-lucide="save" class="w-4 h-4"></i> Enregistrer l'affichage des lignes
        </button>
      </div>
    </div>
  `;
}

function updateLinesDisplayFilterField(idx, field, val) {
  const cfg = getEditableLinesDisplayDraft();
  if (cfg.filters && cfg.filters[idx]) {
    cfg.filters[idx][field] = val;
  }
}

function addLinesDisplayFilterRow() {
  const cfg = getEditableLinesDisplayDraft();
  cfg.filters = Array.isArray(cfg.filters) ? cfg.filters : [];
  cfg.filters.push({ id: `custom-${Date.now()}`, category: 'Urbaine', label: 'Nouveau filtre', visible: true });
  renderAdminModalContent();
}

function moveLinesDisplayFilterRow(idx, dir) {
  const cfg = getEditableLinesDisplayDraft();
  const next = idx + dir;
  if (!cfg.filters || next < 0 || next >= cfg.filters.length) return;
  const tmp = cfg.filters[idx];
  cfg.filters[idx] = cfg.filters[next];
  cfg.filters[next] = tmp;
  renderAdminModalContent();
}

function removeLinesDisplayFilterRow(idx) {
  const cfg = getEditableLinesDisplayDraft();
  if (!cfg.filters || cfg.filters.length <= 1) {
    if (typeof showToast === 'function') showToast('Conservez au moins un filtre.');
    return;
  }
  cfg.filters.splice(idx, 1);
  renderAdminModalContent();
}

function handleSaveLinesDisplaySettings() {
  if (!hasAdminPermission('appearance') && !hasAdminPermission('site') && !hasAdminPermission('line')) {
    requireAdminPermission('appearance');
    return;
  }
  const cfg = getEditableLinesDisplayDraft();
  cfg.sectionTitle = document.getElementById('ld-section-title')?.value.trim() || 'Lignes du Réseau Twisto';
  cfg.editionBadge = document.getElementById('ld-edition-badge')?.value.trim() || '';
  cfg.sectionSubtitle = document.getElementById('ld-section-subtitle')?.value.trim() || '';
  cfg.viewLayout = document.getElementById('ld-view-layout')?.value || 'grid';
  cfg.groupByMode = document.getElementById('ld-group-mode')?.checked ?? true;
  cfg.showCounts = document.getElementById('ld-show-counts')?.checked ?? false;
  cfg.filters = (cfg.filters || []).filter(f => f && String(f.label || '').trim());
  if (typeof saveLinesDisplayConfig === 'function') {
    saveLinesDisplayConfig(cfg, true);
  }
  _tempLinesDisplayDraft = JSON.parse(JSON.stringify(cfg));
  showToast('✅ Affichage et filtres des lignes enregistrés !');
}

function resetLinesDisplayConfig() {
  if (!confirm('Rétablir les filtres et l\'affichage des lignes par défaut ?')) return;
  if (typeof getDefaultLinesDisplayConfig === 'function' && typeof saveLinesDisplayConfig === 'function') {
    const def = getDefaultLinesDisplayConfig();
    saveLinesDisplayConfig(def, true);
    _tempLinesDisplayDraft = JSON.parse(JSON.stringify(def));
    renderAdminModalContent();
    showToast('Affichage des lignes réinitialisé.');
  }
}

function openLinesDisplayEditor() {
  if (!isAdminAuthenticated()) {
    _pendingAdminContext = { tab: 'appearance' };
    openAdminModal();
    return;
  }
  _tempLinesDisplayDraft = null;
  if (hasAdminPermission('appearance')) {
    activeAdminTab = 'appearance';
  } else if (hasAdminPermission('line')) {
    activeAdminTab = 'line';
    lineAdminSubView = 'display';
  } else if (hasAdminPermission('site')) {
    activeAdminTab = 'site';
  }
  openAdminModal();
  setTimeout(() => {
    const sec = document.getElementById('adm-lines-display-section');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 80);
}

function handleSaveAppearanceSettings(event) {
  event.preventDefault();
  const form = document.getElementById('appearance-settings-form');
  if (!form) return;

  const primaryColor = form.querySelector('[name="primaryColor"]')?.value || '#00875A';
  const secondaryColor = form.querySelector('[name="secondaryColor"]')?.value || '#0D9488';
  const defaultFleetView = form.querySelector('[name="defaultFleetView"]:checked')?.value || 'naotc';
  const fullOptionMode = form.querySelector('[name="fullOptionMode"]')?.checked ?? true;
  const heroStatsVisible = form.querySelector('[name="heroStatsVisible"]')?.checked ?? true;
  const networkCardsVisible = form.querySelector('[name="networkCardsVisible"]')?.checked ?? true;
  const fontFamily = form.querySelector('[name="fontFamily"]')?.value || 'Plus Jakarta Sans';
  const hiddenFilterNetworks = Array.from(form.querySelectorAll('.appearance-net-visibility-cb'))
    .filter(cb => !cb.checked)
    .map(cb => cb.getAttribute('data-network'))
    .filter(Boolean);

  const settings = {
    primaryColor,
    secondaryColor,
    defaultFleetView,
    fullOptionMode,
    heroStatsVisible,
    networkCardsVisible,
    hiddenFilterNetworks,
    fontFamily
  };

  saveAppearanceSettings(settings);
  showToast('✅ Apparence mise à jour et appliquée en direct !');
}

function resetAppearanceSettings() {
  if (confirm('Rétablir toutes les options graphiques et couleurs par défaut ?')) {
    localStorage.removeItem(APPEARANCE_SETTINGS_KEY);
    applyAppearanceSettings(getDefaultAppearanceSettings());
    renderAdminModalContent();
    showToast('Apparence rétablie par défaut.');
  }
}

/* =========================================================================
   INTERACTIVE LINE PLAN EDITOR MODULE
   ========================================================================= */

let selectedPlanLineId = null;
let _planEditorLoadedLineId = null;
let planEditorPreviewDir = 'forward';
let currentEditingStops = [];
let currentEditingConnections = {};
let currentEditingAccessibility = [];
let currentEditingRouteConfig = {
  mode: 'linear',
  circularLabel: 'Parcours circulaire — Retour au point de départ',
  circularLoopStart: '',
  circularReverse: false,
  yBranchLabel1: '1 course sur 2',
  yBranchLabel2: '1 course sur 2',
  yBranchStops1: [],
  yBranchStops2: [],
  yForkSide: 'right',
  partialStop: '',
  partialLabel: 'Terminus partiel (certaines courses)',
  importantStops: [],
  stopNotes: {},
  stopDotStyles: {},
  stopDirections: {}
};
let currentDragStopIdx = null;

function loadPlanEditorStateFromLine(line) {
  if (!line) return;
  _planEditorLoadedLineId = line.id;
  if (typeof setCollabEditingSession === 'function') {
    setCollabEditingSession('lines', line.id, line.updated_at || line.updatedAt);
  }
  planEditorPreviewDir = 'forward';
  currentEditingStops = line.stops ? [...line.stops] : [line.terminusA, line.terminusB];
  currentEditingConnections = line.connections ? JSON.parse(JSON.stringify(line.connections)) : {};
  currentEditingAccessibility = line.accessibility ? [...line.accessibility] : [];
  const rc = typeof getLineRouteConfig === 'function' ? getLineRouteConfig(line) : {};
  currentEditingRouteConfig = {
    mode: rc.mode || 'linear',
    circularLabel: rc.circularLabel || 'Parcours circulaire — Retour au point de départ',
    circularLoopStart: rc.circularLoopStart || '',
    circularReverse: !!rc.circularReverse,
    yBranchLabel1: rc.yBranchLabel1 || '1 course sur 2',
    yBranchLabel2: rc.yBranchLabel2 || '1 course sur 2',
    yBranchStops1: Array.isArray(rc.yBranchStops1) ? [...rc.yBranchStops1] : [],
    yBranchStops2: Array.isArray(rc.yBranchStops2) ? [...rc.yBranchStops2] : [],
    yForkSide: rc.yForkSide === 'left' ? 'left' : 'right',
    partialStop: rc.partialStop || '',
    partialLabel: rc.partialLabel || 'Terminus partiel (certaines courses)',
    importantStops: Array.isArray(rc.importantStops) ? [...rc.importantStops] : [],
    stopNotes: (rc.stopNotes && typeof rc.stopNotes === 'object') ? JSON.parse(JSON.stringify(rc.stopNotes)) : {},
    stopDotStyles: (rc.stopDotStyles && typeof rc.stopDotStyles === 'object') ? JSON.parse(JSON.stringify(rc.stopDotStyles)) : {},
    stopDirections: (rc.stopDirections && typeof rc.stopDirections === 'object') ? JSON.parse(JSON.stringify(rc.stopDirections)) : {}
  };
}

function getPlanEditorTabContentHtml() {
  if (!selectedPlanLineId && linesData.length > 0) {
    selectedPlanLineId = linesData[0].id;
  }
  const line = linesData.find(l => l.id === selectedPlanLineId) || linesData[0];
  if (line && _planEditorLoadedLineId !== line.id) {
    loadPlanEditorStateFromLine(line);
  }

  const mode = currentEditingRouteConfig.mode || 'linear';
  const modeOptions = [
    { id: 'linear', label: 'Linéaire (A ↔ B)', icon: 'move-right', desc: 'Parcours classique direct' },
    { id: 'circular', label: 'Circulaire (Boucle ↺)', icon: 'rotate-ccw', desc: 'Boucle retour au départ' },
    { id: 'y_branch', label: 'En Y (Fourche ⑂)', icon: 'git-branch', desc: '2 terminus alternés (ex: 1/2)' },
    { id: 'partial', label: 'Arrêt important / Partiel', icon: 'star', desc: 'Terminus partiel sur une partie' }
  ];

  return `
    <div class="space-y-6 max-h-[72vh] overflow-y-auto pr-1">
      <!-- Top banner & Line picker -->
      <div class="bg-gradient-to-r from-emerald-600/10 to-slate-100 dark:from-emerald-950/40 dark:to-slate-800/60 p-4 rounded-2xl border border-emerald-300/40 dark:border-emerald-700/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-0.5 text-xs font-black rounded-lg bg-emerald-600 text-white uppercase tracking-wider">Outil Facile</span>
            <h3 class="text-base font-black text-slate-900 dark:text-white">Éditeur de Plans de Lignes</h3>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Choisissez le type de parcours (linéaire, circulaire, en Y, desserte partielle), gérez les arrêts importants, correspondances et PMR.
          </p>
        </div>
        <!-- Line Selector dropdown & Plan Scanner trigger -->
        <div class="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          <button type="button" onclick="if(typeof togglePlanScannerPanel==='function') togglePlanScannerPanel();" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition shadow-sm whitespace-nowrap" title="Importer automatiquement les arrêts depuis une photo, une image ou un PDF">
            <i data-lucide="scan-line" class="w-4 h-4"></i> Scanner un plan (Photo / PDF)
          </button>
          <label class="text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">Ligne :</label>
          <select id="pe-line-select" onchange="handlePlanEditorLineChange(this.value)" class="w-full sm:w-60 px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none">
            ${linesData.map(l => `
              <option value="${l.id}" ${l.id === selectedPlanLineId ? 'selected' : ''}>
                ${l.number} - ${l.name} (${l.stops ? l.stops.length : 0} arrêts)
              </option>
            `).join('')}
          </select>
        </div>
      </div>

      <div id="pe-scanner-panel-host">
        ${typeof renderPlanScannerPanelHtml === 'function' ? renderPlanScannerPanelHtml() : ''}
      </div>

      <!-- Type de parcours / Configuration du plan -->
      <div class="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
            <i data-lucide="git-fork" class="w-4 h-4 text-emerald-600"></i> Configuration du Tracé
          </h4>
          <span class="text-[11px] text-slate-400">Sélectionnez la structure du plan</span>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
          ${modeOptions.map(opt => {
            const active = mode === opt.id;
            return `
              <button type="button" onclick="setPlanEditorMode('${opt.id}')" class="p-2.5 rounded-xl border text-left transition ${active ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'}">
                <div class="flex items-center gap-1.5 font-bold text-xs">
                  <i data-lucide="${opt.icon}" class="w-3.5 h-3.5"></i>
                  <span>${opt.label}</span>
                </div>
                <div class="text-[10px] mt-0.5 ${active ? 'text-emerald-100' : 'text-slate-400'}">${opt.desc}</div>
              </button>
            `;
          }).join('')}
        </div>

        <div id="pe-mode-config-panel">
          ${renderPlanEditorModeConfigHtml()}
        </div>
      </div>

      <!-- Live Preview Section -->
      <div class="space-y-2">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <i data-lucide="eye" class="w-4 h-4 text-emerald-600"></i> Aperçu Direct du Plan
          </h4>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" id="pe-preview-dir-forward" onclick="setPlanEditorPreviewDir('forward')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${planEditorPreviewDir === 'forward' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}">
              → Sens Aller (A → B)
            </button>
            <button type="button" id="pe-preview-dir-reverse" onclick="setPlanEditorPreviewDir('reverse')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${planEditorPreviewDir === 'reverse' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}">
              ← Sens Retour (B → A)
            </button>
          </div>
        </div>
        <div id="pe-live-preview" class="naotc-editor-preview">
          ${renderPlanEditorPreview(line)}
        </div>
      </div>

      <!-- Edit Controls & Stop list -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Stop creation & Quick tools -->
        <div class="space-y-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
          <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
            <i data-lucide="plus-circle" class="w-4 h-4 text-emerald-600"></i> Ajouter un Arrêt (${mode === 'y_branch' ? 'Tronc commun' : 'Ligne'})
          </h4>
          <div class="space-y-2">
            <div>
              <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Nom du nouvel arrêt :</label>
              <input type="text" id="pe-new-stop-name" placeholder="ex: Gare SNCF, Hôtel de Ville..." class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Correspondances (séparées par des virgules) :</label>
              <input type="text" id="pe-new-stop-conns" placeholder="ex: T1, T2, 6, 11" class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Style de point :</label>
                <select id="pe-new-stop-dot" class="w-full px-2 py-1.5 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none">
                  <option value="auto">Auto (défaut)</option>
                  <option value="minor">○ Petit point</option>
                  <option value="major">● Point moyen</option>
                  <option value="terminus">⬤ Gros point</option>
                  <option value="ring">◎ Point cerclé</option>
                  <option value="partial">◈ Point halo</option>
                </select>
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Sens desservi :</label>
                <select id="pe-new-stop-dir" class="w-full px-2 py-1.5 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none">
                  <option value="both">⇄ Les deux sens</option>
                  <option value="forward">→ Sens Aller seul.</option>
                  <option value="reverse">← Sens Retour seul.</option>
                </select>
              </div>
            </div>
            <div class="flex items-center gap-4 pt-1 flex-wrap">
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" id="pe-new-stop-pmr" checked class="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500" />
                <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">PMR ♿</span>
              </label>
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" id="pe-new-stop-important" class="w-4 h-4 rounded text-amber-500 focus:ring-amber-500" />
                <span class="text-xs font-semibold text-amber-700 dark:text-amber-300">Arrêt important ★</span>
              </label>
            </div>
            <button type="button" onclick="handleAddStopFromEditor()" class="w-full mt-2 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Insérer l'Arrêt à la fin
            </button>
          </div>

          <!-- Validity dates editor -->
          <div class="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
            <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <i data-lucide="calendar" class="w-4 h-4 text-emerald-600"></i> Dates de Validité
            </h4>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[10px] font-bold text-slate-500">Valable du :</label>
                <input type="text" id="pe-valid-from" value="${line ? (line.validFrom || '31 août 2026') : ''}" class="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none font-medium" />
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500">Jusqu'au :</label>
                <input type="text" id="pe-valid-until" value="${line ? (line.validUntil || '27 juin 2027') : ''}" class="w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none font-medium" />
              </div>
            </div>
          </div>
        </div>

        <!-- Stop list reordering & inline editing -->
        <div class="lg:col-span-2 space-y-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h4 class="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <i data-lucide="list-ordered" class="w-4 h-4 text-emerald-600"></i> ${mode === 'y_branch' ? 'Tronc Commun' : 'Tracé des Arrêts'} (${currentEditingStops.length})
              </h4>
              <p class="text-[11px] text-slate-400">Glissez pour réordonner • ★ Arrêt important • ♿ PMR • Note (ex: 1/2)</p>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="handleReverseStopsInEditor()" class="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 rounded-lg transition flex items-center gap-1" title="Inverser tous les arrêts">
                <i data-lucide="arrow-left-right" class="w-3 h-3"></i> Inverser
              </button>
            </div>
          </div>

          <!-- Drag and drop stops list -->
          <div id="pe-stops-container" class="space-y-1.5 max-h-80 overflow-y-auto pr-1">
            ${renderPlanEditorStopsList()}
          </div>
        </div>
      </div>

      <!-- Action buttons bottom bar -->
      <div class="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 sticky bottom-0 py-2">
        <div class="flex items-center gap-2">
          <button type="button" onclick="exportPlanJson()" class="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 transition">
            <i data-lucide="download" class="w-3.5 h-3.5"></i> Exporter JSON du plan
          </button>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="savePlanEditorChanges()" class="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition shadow-lg shadow-emerald-600/25">
            <i data-lucide="check" class="w-4 h-4"></i> Enregistrer les Modifications du Plan
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderPlanEditorModeConfigHtml() {
  const rc = currentEditingRouteConfig;
  if (rc.mode === 'circular') {
    return `
      <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Libellé du parcours circulaire (↺)</label>
          <input type="text" value="${(rc.circularLabel || '').replace(/"/g, '&quot;')}" oninput="currentEditingRouteConfig.circularLabel = this.value; refreshPlanEditorPreviewOnly();" placeholder="ex: Boucle Twisto — Retour au départ" class="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500" />
        </div>
        <div>
          <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Forme de la boucle (Début de boucle)</label>
          <select onchange="currentEditingRouteConfig.circularLoopStart = this.value; refreshPlanEditorUi();" class="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold">
            <option value="">Boucle complète (tous les arrêts sur la boucle)</option>
            ${currentEditingStops.slice(1, -1).map(s => `<option value="${s.replace(/"/g, '&quot;')}" ${rc.circularLoopStart === s ? 'selected' : ''}>Tronc + Boucle dès : ${s}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Sens de rotation des flèches</label>
          <select onchange="currentEditingRouteConfig.circularReverse = (this.value === 'true'); refreshPlanEditorPreviewOnly();" class="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold">
            <option value="false" ${!rc.circularReverse ? 'selected' : ''}>Sens horaire (▶ en haut / ◀ en bas)</option>
            <option value="true" ${rc.circularReverse ? 'selected' : ''}>Sens anti-horaire (◀ en haut / ▶ en bas)</option>
          </select>
        </div>
      </div>
    `;
  }
  if (rc.mode === 'partial') {
    return `
      <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Arrêt important / Terminus partiel sur la ligne</label>
          <select onchange="currentEditingRouteConfig.partialStop = this.value; refreshPlanEditorUi();" class="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none font-semibold">
            <option value="">-- Choisir un arrêt --</option>
            ${currentEditingStops.map(s => `<option value="${s.replace(/"/g, '&quot;')}" ${rc.partialStop === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Mention de la partie de ligne (ex: 1 course/2 après cet arrêt)</label>
          <input type="text" value="${(rc.partialLabel || '').replace(/"/g, '&quot;')}" oninput="currentEditingRouteConfig.partialLabel = this.value; refreshPlanEditorPreviewOnly();" placeholder="ex: Terminus partiel (certaines courses)" class="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
        </div>
      </div>
    `;
  }
  if (rc.mode === 'y_branch') {
    const renderBranchEditor = (branchNum, labelKey, stopsKey) => {
      const stopsList = rc[stopsKey] || [];
      return `
        <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">⑂ Branche ${branchNum}</span>
            <input type="text" value="${(rc[labelKey] || '').replace(/"/g, '&quot;')}" oninput="currentEditingRouteConfig['${labelKey}'] = this.value; refreshPlanEditorPreviewOnly();" placeholder="ex: 1 course sur 2 • Terminus B${branchNum}" class="flex-1 min-w-[160px] px-2.5 py-1 text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
          </div>
          <div class="space-y-1.5 max-h-44 overflow-y-auto">
            ${stopsList.length > 0 ? stopsList.map((st, idx) => {
              const conns = (currentEditingConnections[st] || []).join(', ');
              const isPmr = currentEditingAccessibility.includes(st);
              const isImp = (rc.importantStops || []).includes(st);
              const dotVal = (rc.stopDotStyles && rc.stopDotStyles[st]) || 'auto';
              const dirVal = (rc.stopDirections && rc.stopDirections[st]) || 'both';
              return `
                <div class="flex flex-wrap items-center gap-1 p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                  <span class="text-[10px] font-bold text-slate-400 w-4 text-center">${idx + 1}</span>
                  <input type="text" value="${st.replace(/"/g, '&quot;')}" onchange="updateBranchStopName('${stopsKey}', ${idx}, this.value)" class="flex-1 min-w-[100px] px-1.5 py-0.5 bg-transparent font-bold outline-none truncate" />
                  <input type="text" value="${conns.replace(/"/g, '&quot;')}" placeholder="Corr." onchange="updateBranchStopConns('${stopsKey}', ${idx}, this.value)" class="w-16 px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded outline-none" />
                  <select onchange="updateBranchStopDotStyle('${stopsKey}', ${idx}, this.value)" class="px-1 py-0.5 text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded outline-none" title="Style du point">
                    <option value="auto" ${dotVal === 'auto' ? 'selected' : ''}>Point: Auto</option>
                    <option value="minor" ${dotVal === 'minor' ? 'selected' : ''}>○ Petit</option>
                    <option value="major" ${dotVal === 'major' ? 'selected' : ''}>● Moyen</option>
                    <option value="terminus" ${dotVal === 'terminus' ? 'selected' : ''}>⬤ Gros</option>
                    <option value="ring" ${dotVal === 'ring' ? 'selected' : ''}>◎ Cerclé</option>
                    <option value="partial" ${dotVal === 'partial' ? 'selected' : ''}>◈ Halo</option>
                  </select>
                  <select onchange="updateBranchStopDirection('${stopsKey}', ${idx}, this.value)" class="px-1 py-0.5 text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded outline-none" title="Sens desservi">
                    <option value="both" ${dirVal === 'both' ? 'selected' : ''}>⇄ 2 sens</option>
                    <option value="forward" ${dirVal === 'forward' ? 'selected' : ''}>→ Aller</option>
                    <option value="reverse" ${dirVal === 'reverse' ? 'selected' : ''}>← Retour</option>
                  </select>
                  <button type="button" onclick="toggleBranchStopImportant('${stopsKey}', ${idx})" class="p-1 rounded ${isImp ? 'text-amber-500 bg-amber-50 dark:bg-amber-950' : 'text-slate-300'}" title="Arrêt important">★</button>
                  <button type="button" onclick="toggleBranchStopPmr('${stopsKey}', ${idx})" class="p-1 rounded ${isPmr ? 'text-blue-600 bg-blue-50 dark:bg-blue-950' : 'text-slate-300'}" title="PMR">♿</button>
                  <button type="button" onclick="moveBranchStop('${stopsKey}', ${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="p-0.5 text-slate-400 disabled:opacity-30">▲</button>
                  <button type="button" onclick="moveBranchStop('${stopsKey}', ${idx}, 1)" ${idx >= stopsList.length - 1 ? 'disabled' : ''} class="p-0.5 text-slate-400 disabled:opacity-30">▼</button>
                  <button type="button" onclick="removeBranchStop('${stopsKey}', ${idx})" class="p-1 text-slate-400 hover:text-red-500">✕</button>
                </div>
              `;
            }).join('') : `<p class="text-[11px] text-slate-400 italic">Aucun arrêt dans cette branche.</p>`}
          </div>
          <div class="flex gap-1.5">
            <input type="text" id="pe-branch-${branchNum}-new" placeholder="Ajouter un arrêt à la branche ${branchNum}..." class="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none" />
            <button type="button" onclick="addBranchStop('${stopsKey}', 'pe-branch-${branchNum}-new')" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold">+ Ajouter</button>
          </div>
        </div>
      `;
    };
    const forkSide = rc.yForkSide === 'left' ? 'left' : 'right';
    return `
      <div class="space-y-3">
        <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <i data-lucide="git-branch" class="w-4 h-4 text-emerald-600"></i> Position de la fourche (Y) :
          </span>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" onclick="currentEditingRouteConfig.yForkSide = 'left'; renderAdminModalContent();" class="px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${forkSide === 'left' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'}">
              Branches ⑃ Tronc (Y à gauche)
            </button>
            <button type="button" onclick="currentEditingRouteConfig.yForkSide = 'right'; renderAdminModalContent();" class="px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${forkSide === 'right' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'}">
              Tronc ⑂ Branches (Y à droite)
            </button>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderBranchEditor(1, 'yBranchLabel1', 'yBranchStops1')}
          ${renderBranchEditor(2, 'yBranchLabel2', 'yBranchStops2')}
        </div>
      </div>
    `;
  }
  return '';
}

function setPlanEditorMode(mode) {
  currentEditingRouteConfig.mode = mode;
  if (mode === 'partial' && !currentEditingRouteConfig.partialStop && currentEditingStops.length > 2) {
    currentEditingRouteConfig.partialStop = currentEditingStops[Math.floor(currentEditingStops.length / 2)];
  }
  renderAdminModalContent();
}

function addBranchStop(stopsKey, inputId) {
  const input = document.getElementById(inputId);
  if (!input || !input.value.trim()) return;
  const name = input.value.trim();
  if (!Array.isArray(currentEditingRouteConfig[stopsKey])) currentEditingRouteConfig[stopsKey] = [];
  currentEditingRouteConfig[stopsKey].push(name);
  if (!currentEditingAccessibility.includes(name)) currentEditingAccessibility.push(name);
  input.value = '';
  refreshPlanEditorUi();
}

function removeBranchStop(stopsKey, idx) {
  if (!Array.isArray(currentEditingRouteConfig[stopsKey])) return;
  currentEditingRouteConfig[stopsKey].splice(idx, 1);
  refreshPlanEditorUi();
}

function moveBranchStop(stopsKey, idx, delta) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr)) return;
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  const tmp = arr[idx];
  arr[idx] = arr[target];
  arr[target] = tmp;
  refreshPlanEditorUi();
}

function updateBranchStopName(stopsKey, idx, newName) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr) || !arr[idx]) return;
  const oldName = arr[idx];
  const clean = newName.trim();
  if (!clean) return;
  arr[idx] = clean;
  if (currentEditingConnections[oldName]) {
    currentEditingConnections[clean] = currentEditingConnections[oldName];
    delete currentEditingConnections[oldName];
  }
  const pmrIdx = currentEditingAccessibility.indexOf(oldName);
  if (pmrIdx !== -1) currentEditingAccessibility[pmrIdx] = clean;
  const impIdx = currentEditingRouteConfig.importantStops.indexOf(oldName);
  if (impIdx !== -1) currentEditingRouteConfig.importantStops[impIdx] = clean;
  if (currentEditingRouteConfig.stopDotStyles && currentEditingRouteConfig.stopDotStyles[oldName]) {
    currentEditingRouteConfig.stopDotStyles[clean] = currentEditingRouteConfig.stopDotStyles[oldName];
    delete currentEditingRouteConfig.stopDotStyles[oldName];
  }
  if (currentEditingRouteConfig.stopDirections && currentEditingRouteConfig.stopDirections[oldName]) {
    currentEditingRouteConfig.stopDirections[clean] = currentEditingRouteConfig.stopDirections[oldName];
    delete currentEditingRouteConfig.stopDirections[oldName];
  }
  refreshPlanEditorUi();
}

function updateBranchStopDotStyle(stopsKey, idx, styleVal) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr) || !arr[idx]) return;
  setStopDotStyleByName(arr[idx], styleVal);
}

function updateBranchStopDirection(stopsKey, idx, dirVal) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr) || !arr[idx]) return;
  setStopDirectionByName(arr[idx], dirVal);
}

function updateBranchStopConns(stopsKey, idx, connsStr) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr) || !arr[idx]) return;
  handleUpdateStopConns(arr[idx], connsStr);
}

function toggleBranchStopPmr(stopsKey, idx) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr) || !arr[idx]) return;
  handleTogglePmr(arr[idx]);
}

function toggleBranchStopImportant(stopsKey, idx) {
  const arr = currentEditingRouteConfig[stopsKey];
  if (!Array.isArray(arr) || !arr[idx]) return;
  toggleImportantStopByName(arr[idx]);
}

function toggleImportantStopByName(stopName) {
  if (!Array.isArray(currentEditingRouteConfig.importantStops)) currentEditingRouteConfig.importantStops = [];
  const idx = currentEditingRouteConfig.importantStops.indexOf(stopName);
  if (idx !== -1) {
    currentEditingRouteConfig.importantStops.splice(idx, 1);
  } else {
    currentEditingRouteConfig.importantStops.push(stopName);
  }
  refreshPlanEditorUi();
}

function handleToggleImportantStopByIdx(idx) {
  const stopName = currentEditingStops[idx];
  if (stopName) toggleImportantStopByName(stopName);
}

function handleUpdateStopNoteByIdx(idx, noteVal) {
  const stopName = currentEditingStops[idx];
  if (!stopName) return;
  if (!currentEditingRouteConfig.stopNotes) currentEditingRouteConfig.stopNotes = {};
  const clean = noteVal.trim();
  if (clean) currentEditingRouteConfig.stopNotes[stopName] = clean;
  else delete currentEditingRouteConfig.stopNotes[stopName];
  refreshPlanEditorPreviewOnly();
}

function handleUpdateStopConnsByIdx(idx, connsString) {
  const stopName = currentEditingStops[idx];
  if (stopName) handleUpdateStopConns(stopName, connsString);
}

function handleTogglePmrByIdx(idx) {
  const stopName = currentEditingStops[idx];
  if (stopName) handleTogglePmr(stopName);
}

function setStopDotStyleByName(stopName, styleVal) {
  if (!stopName) return;
  if (!currentEditingRouteConfig.stopDotStyles) currentEditingRouteConfig.stopDotStyles = {};
  if (!styleVal || styleVal === 'auto') {
    delete currentEditingRouteConfig.stopDotStyles[stopName];
  } else {
    currentEditingRouteConfig.stopDotStyles[stopName] = styleVal;
  }
  refreshPlanEditorUi();
}

function setStopDirectionByName(stopName, dirVal) {
  if (!stopName) return;
  if (!currentEditingRouteConfig.stopDirections) currentEditingRouteConfig.stopDirections = {};
  if (!dirVal || dirVal === 'both') {
    delete currentEditingRouteConfig.stopDirections[stopName];
  } else {
    currentEditingRouteConfig.stopDirections[stopName] = dirVal;
  }
  refreshPlanEditorUi();
}

function handleUpdateStopDotStyleByIdx(idx, styleVal) {
  const stopName = currentEditingStops[idx];
  if (stopName) setStopDotStyleByName(stopName, styleVal);
}

function handleUpdateStopDirectionByIdx(idx, dirVal) {
  const stopName = currentEditingStops[idx];
  if (stopName) setStopDirectionByName(stopName, dirVal);
}

function setPlanEditorPreviewDir(dir) {
  planEditorPreviewDir = dir === 'reverse' ? 'reverse' : 'forward';
  const fBtn = document.getElementById('pe-preview-dir-forward');
  const rBtn = document.getElementById('pe-preview-dir-reverse');
  if (fBtn) {
    fBtn.className = `px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${planEditorPreviewDir === 'forward' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`;
  }
  if (rBtn) {
    rBtn.className = `px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${planEditorPreviewDir === 'reverse' ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`;
  }
  refreshPlanEditorPreviewOnly();
}

function handlePlanEditorLineChange(lineId) {
  selectedPlanLineId = lineId;
  const line = linesData.find(l => l.id === lineId);
  if (line) {
    loadPlanEditorStateFromLine(line);
  }
  renderAdminModalContent();
}

function renderPlanEditorPreview(line) {
  if (!line) return '<p class="text-xs text-slate-400">Aucune ligne sélectionnée</p>';
  const rcCopy = JSON.parse(JSON.stringify(currentEditingRouteConfig));
  const previewStops = typeof filterStopsByDirection === 'function'
    ? filterStopsByDirection(currentEditingStops, rcCopy, planEditorPreviewDir)
    : currentEditingStops;
  const dummyLine = {
    ...line,
    _previewDir: planEditorPreviewDir,
    stops: previewStops,
    connections: currentEditingConnections,
    accessibility: currentEditingAccessibility,
    routeConfig: rcCopy,
    validFrom: document.getElementById('pe-valid-from') ? document.getElementById('pe-valid-from').value : (line.validFrom || '31 août 2026'),
    validUntil: document.getElementById('pe-valid-until') ? document.getElementById('pe-valid-until').value : (line.validUntil || '27 juin 2027')
  };
  return `
    ${typeof renderPlanModeBanner === 'function' ? renderPlanModeBanner(dummyLine.routeConfig) : ''}
    <div class="naotc-plan-scroll" style="padding: 44px 20px 16px;">
      ${typeof renderNaotcPlan === 'function' ? renderNaotcPlan(dummyLine, previewStops) : '<p class="text-xs">Chargement plan...</p>'}
    </div>
  `;
}

function refreshPlanEditorPreviewOnly() {
  const line = linesData.find(l => l.id === selectedPlanLineId);
  const preview = document.getElementById('pe-live-preview');
  if (preview && line) preview.innerHTML = renderPlanEditorPreview(line);
}

function renderPlanEditorStopsList() {
  if (currentEditingStops.length === 0) {
    return '<p class="text-xs text-slate-400 italic">Aucun arrêt configuré.</p>';
  }

  const impList = currentEditingRouteConfig.importantStops || [];
  const notesMap = currentEditingRouteConfig.stopNotes || {};
  const dotsMap = currentEditingRouteConfig.stopDotStyles || {};
  const dirsMap = currentEditingRouteConfig.stopDirections || {};

  return currentEditingStops.map((stop, idx) => {
    const conns = (currentEditingConnections[stop] || []).join(', ');
    const isPmr = currentEditingAccessibility.includes(stop);
    const isImportant = impList.includes(stop);
    const stopNote = notesMap[stop] || '';
    const dotVal = dotsMap[stop] || 'auto';
    const dirVal = dirsMap[stop] || 'both';

    return `
      <div class="naotc-editor-stop-row flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs" draggable="true" ondragstart="handleStopDragStart(event, ${idx})" ondragover="handleStopDragOver(event, ${idx})" ondrop="handleStopDrop(event, ${idx})">
        <span class="cursor-grab text-slate-400 hover:text-slate-600 px-1 font-bold">⋮⋮</span>
        <span class="w-5 text-center font-bold text-slate-400 text-[10px]">${idx + 1}</span>
        <div class="flex-1 min-w-[120px]">
          <input type="text" value="${stop.replace(/"/g, '&quot;')}" onchange="handleUpdateStopName(${idx}, this.value)" class="w-full px-2 py-1 bg-transparent font-bold text-slate-800 dark:text-slate-100 border-b border-transparent focus:border-emerald-500 outline-none truncate" />
        </div>
        <!-- Connections input -->
        <div class="w-24 flex-shrink-0">
          <input type="text" value="${conns.replace(/"/g, '&quot;')}" placeholder="Corr. (T1, 6)" onchange="handleUpdateStopConnsByIdx(${idx}, this.value)" class="w-full px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-mono outline-none" title="Correspondances séparées par des virgules" />
        </div>
        <!-- Note / Course mention input -->
        <div class="w-16 flex-shrink-0 hidden sm:block">
          <input type="text" value="${stopNote.replace(/"/g, '&quot;')}" placeholder="Note" oninput="handleUpdateStopNoteByIdx(${idx}, this.value)" class="w-full px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] outline-none" title="Mention courte (ex: 1 course/2, Terminus partiel)" />
        </div>
        <!-- Dot Style selector -->
        <select onchange="handleUpdateStopDotStyleByIdx(${idx}, this.value)" class="px-1.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-semibold outline-none ${dotVal !== 'auto' ? 'text-emerald-700 dark:text-emerald-300 border-emerald-400' : 'text-slate-600 dark:text-slate-300'}" title="Style du point sur le plan">
          <option value="auto" ${dotVal === 'auto' ? 'selected' : ''}>Point: Auto</option>
          <option value="minor" ${dotVal === 'minor' ? 'selected' : ''}>○ Petit</option>
          <option value="major" ${dotVal === 'major' ? 'selected' : ''}>● Moyen</option>
          <option value="terminus" ${dotVal === 'terminus' ? 'selected' : ''}>⬤ Gros</option>
          <option value="ring" ${dotVal === 'ring' ? 'selected' : ''}>◎ Cerclé</option>
          <option value="partial" ${dotVal === 'partial' ? 'selected' : ''}>◈ Halo</option>
        </select>
        <!-- Direction selector -->
        <select onchange="handleUpdateStopDirectionByIdx(${idx}, this.value)" class="px-1.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] font-semibold outline-none ${dirVal !== 'both' ? 'text-blue-700 dark:text-blue-300 border-blue-400 bg-blue-50 dark:bg-blue-950/40' : 'text-slate-600 dark:text-slate-300'}" title="Sens de desserte de cet arrêt">
          <option value="both" ${dirVal === 'both' ? 'selected' : ''}>⇄ 2 sens</option>
          <option value="forward" ${dirVal === 'forward' ? 'selected' : ''}>→ Aller seul.</option>
          <option value="reverse" ${dirVal === 'reverse' ? 'selected' : ''}>← Retour seul.</option>
        </select>
        <!-- Important Stop Toggle -->
        <button type="button" onclick="handleToggleImportantStopByIdx(${idx})" class="p-1 rounded-lg transition ${isImportant ? 'text-amber-500 bg-amber-50 dark:bg-amber-950' : 'text-slate-300 hover:text-amber-400'}" title="Marquer comme arrêt important ★">
          <span class="text-sm">★</span>
        </button>
        <!-- PMR Toggle -->
        <button type="button" onclick="handleTogglePmrByIdx(${idx})" class="p-1 rounded-lg transition ${isPmr ? 'text-blue-600 bg-blue-50 dark:bg-blue-950' : 'text-slate-300 hover:text-slate-500'}" title="Toggle accessibilité PMR">
          <span class="text-sm">♿</span>
        </button>
        <!-- Delete stop -->
        <button type="button" onclick="handleDeleteStop(${idx})" class="p-1 text-slate-300 hover:text-red-500 rounded-lg transition" title="Supprimer cet arrêt">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `;
  }).join('');
}

function handleStopDragStart(e, idx) {
  currentDragStopIdx = idx;
  e.dataTransfer.effectAllowed = 'move';
}

function handleStopDragOver(e, idx) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

function handleStopDrop(e, targetIdx) {
  e.preventDefault();
  if (currentDragStopIdx === null || currentDragStopIdx === targetIdx) return;
  const item = currentEditingStops.splice(currentDragStopIdx, 1)[0];
  currentEditingStops.splice(targetIdx, 0, item);
  currentDragStopIdx = null;
  refreshPlanEditorUi();
}

function handleUpdateStopName(idx, newName) {
  const oldName = currentEditingStops[idx];
  const clean = newName.trim();
  if (!clean) return;
  currentEditingStops[idx] = clean;
  if (currentEditingConnections[oldName]) {
    currentEditingConnections[clean] = currentEditingConnections[oldName];
    delete currentEditingConnections[oldName];
  }
  const pmrIdx = currentEditingAccessibility.indexOf(oldName);
  if (pmrIdx !== -1) {
    currentEditingAccessibility[pmrIdx] = clean;
  }
  const impIdx = (currentEditingRouteConfig.importantStops || []).indexOf(oldName);
  if (impIdx !== -1) {
    currentEditingRouteConfig.importantStops[impIdx] = clean;
  }
  if (currentEditingRouteConfig.stopNotes && currentEditingRouteConfig.stopNotes[oldName]) {
    currentEditingRouteConfig.stopNotes[clean] = currentEditingRouteConfig.stopNotes[oldName];
    delete currentEditingRouteConfig.stopNotes[oldName];
  }
  if (currentEditingRouteConfig.stopDotStyles && currentEditingRouteConfig.stopDotStyles[oldName]) {
    currentEditingRouteConfig.stopDotStyles[clean] = currentEditingRouteConfig.stopDotStyles[oldName];
    delete currentEditingRouteConfig.stopDotStyles[oldName];
  }
  if (currentEditingRouteConfig.stopDirections && currentEditingRouteConfig.stopDirections[oldName]) {
    currentEditingRouteConfig.stopDirections[clean] = currentEditingRouteConfig.stopDirections[oldName];
    delete currentEditingRouteConfig.stopDirections[oldName];
  }
  if (currentEditingRouteConfig.partialStop === oldName) {
    currentEditingRouteConfig.partialStop = clean;
  }
  refreshPlanEditorUi();
}

function handleUpdateStopConns(stopName, connsString) {
  const connsArray = connsString.split(',').map(s => s.trim()).filter(s => s.length > 0);
  if (connsArray.length > 0) {
    currentEditingConnections[stopName] = connsArray;
  } else {
    delete currentEditingConnections[stopName];
  }
  refreshPlanEditorUi();
}

function handleTogglePmr(stopName) {
  const idx = currentEditingAccessibility.indexOf(stopName);
  if (idx !== -1) {
    currentEditingAccessibility.splice(idx, 1);
  } else {
    currentEditingAccessibility.push(stopName);
  }
  refreshPlanEditorUi();
}

function handleDeleteStop(idx) {
  const stopName = currentEditingStops[idx];
  currentEditingStops.splice(idx, 1);
  delete currentEditingConnections[stopName];
  const pmrIdx = currentEditingAccessibility.indexOf(stopName);
  if (pmrIdx !== -1) currentEditingAccessibility.splice(pmrIdx, 1);
  const impIdx = (currentEditingRouteConfig.importantStops || []).indexOf(stopName);
  if (impIdx !== -1) currentEditingRouteConfig.importantStops.splice(impIdx, 1);
  if (currentEditingRouteConfig.stopDotStyles) delete currentEditingRouteConfig.stopDotStyles[stopName];
  if (currentEditingRouteConfig.stopDirections) delete currentEditingRouteConfig.stopDirections[stopName];
  if (currentEditingRouteConfig.stopNotes) delete currentEditingRouteConfig.stopNotes[stopName];
  refreshPlanEditorUi();
}

function handleAddStopFromEditor() {
  const nameInput = document.getElementById('pe-new-stop-name');
  const connsInput = document.getElementById('pe-new-stop-conns');
  const dotInput = document.getElementById('pe-new-stop-dot');
  const dirInput = document.getElementById('pe-new-stop-dir');
  const pmrInput = document.getElementById('pe-new-stop-pmr');
  const impInput = document.getElementById('pe-new-stop-important');
  if (!nameInput || !nameInput.value.trim()) {
    alert('Veuillez saisir un nom pour le nouvel arrêt.');
    return;
  }
  const stopName = nameInput.value.trim();
  currentEditingStops.push(stopName);

  if (connsInput && connsInput.value.trim()) {
    const conns = connsInput.value.split(',').map(s => s.trim()).filter(s => s.length > 0);
    if (conns.length > 0) currentEditingConnections[stopName] = conns;
  }
  if (dotInput && dotInput.value && dotInput.value !== 'auto') {
    if (!currentEditingRouteConfig.stopDotStyles) currentEditingRouteConfig.stopDotStyles = {};
    currentEditingRouteConfig.stopDotStyles[stopName] = dotInput.value;
  }
  if (dirInput && dirInput.value && dirInput.value !== 'both') {
    if (!currentEditingRouteConfig.stopDirections) currentEditingRouteConfig.stopDirections = {};
    currentEditingRouteConfig.stopDirections[stopName] = dirInput.value;
  }
  if (pmrInput && pmrInput.checked && !currentEditingAccessibility.includes(stopName)) {
    currentEditingAccessibility.push(stopName);
  }
  if (impInput && impInput.checked && !currentEditingRouteConfig.importantStops.includes(stopName)) {
    currentEditingRouteConfig.importantStops.push(stopName);
  }

  nameInput.value = '';
  if (connsInput) connsInput.value = '';
  if (dotInput) dotInput.value = 'auto';
  if (dirInput) dirInput.value = 'both';
  if (impInput) impInput.checked = false;
  refreshPlanEditorUi();
  showToast(`Arrêt "${stopName}" ajouté au plan !`);
}

function handleReverseStopsInEditor() {
  currentEditingStops.reverse();
  if (currentEditingRouteConfig.stopDirections) {
    Object.keys(currentEditingRouteConfig.stopDirections).forEach(stop => {
      const d = currentEditingRouteConfig.stopDirections[stop];
      if (d === 'forward') currentEditingRouteConfig.stopDirections[stop] = 'reverse';
      else if (d === 'reverse') currentEditingRouteConfig.stopDirections[stop] = 'forward';
    });
  }
  refreshPlanEditorUi();
}

function refreshPlanEditorUi() {
  const line = linesData.find(l => l.id === selectedPlanLineId);
  const preview = document.getElementById('pe-live-preview');
  const stopsContainer = document.getElementById('pe-stops-container');
  const modePanel = document.getElementById('pe-mode-config-panel');
  if (preview) preview.innerHTML = renderPlanEditorPreview(line);
  if (stopsContainer) stopsContainer.innerHTML = renderPlanEditorStopsList();
  if (modePanel) modePanel.innerHTML = renderPlanEditorModeConfigHtml();
  // Also refresh mode buttons highlight
  const parent = document.getElementById('admin-active-tab-content');
  if (parent && modePanel) {
    // Re-sync mode card active styles without losing focus if needed
  }
  lucide.createIcons();
}

async function savePlanEditorChanges() {
  if (!requireAdminPermission('plan_editor')) return;
  const line = linesData.find(l => l.id === selectedPlanLineId);
  if (!line) return;

  if (typeof checkSupabaseEditConflict === 'function') {
    const conflict = await checkSupabaseEditConflict('lines', line.id);
    if (!conflict.ok) {
      const freshLine = linesData.find(l => l.id === selectedPlanLineId);
      if (freshLine) loadPlanEditorStateFromLine(freshLine);
      refreshPlanEditorUi();
      return;
    }
  }

  const validFromInput = document.getElementById('pe-valid-from');
  const validUntilInput = document.getElementById('pe-valid-until');
  const rcCopy = JSON.parse(JSON.stringify(currentEditingRouteConfig));

  line.stops = [...currentEditingStops];
  line.stopsCount = currentEditingStops.length;
  line.terminusA = currentEditingStops[0] || line.terminusA;
  if (rcCopy.mode === 'y_branch' && (rcCopy.yBranchStops1.length || rcCopy.yBranchStops2.length)) {
    const b1End = rcCopy.yBranchStops1[rcCopy.yBranchStops1.length - 1] || '';
    const b2End = rcCopy.yBranchStops2[rcCopy.yBranchStops2.length - 1] || '';
    line.terminusB = [b1End, b2End].filter(Boolean).join(' / ') || line.terminusB;
  } else {
    line.terminusB = currentEditingStops[currentEditingStops.length - 1] || line.terminusB;
  }
  line.connections = JSON.parse(JSON.stringify(currentEditingConnections));
  line.accessibility = [...currentEditingAccessibility];
  line.routeConfig = rcCopy;

  if (!line.keyConnections || Array.isArray(line.keyConnections) || typeof line.keyConnections !== 'object') {
    line.keyConnections = {};
  }
  line.keyConnections.routeConfig = rcCopy;

  if (validFromInput) line.validFrom = validFromInput.value.trim();
  if (validUntilInput) line.validUntil = validUntilInput.value.trim();
  line.updated_at = new Date().toISOString();

  cacheAdminJsonSafe('histo14_lines_data_v3', linesData);
  if (typeof saveLineToSupabase === 'function') {
    saveLineToSupabase(line);
  }
  if (typeof setCollabEditingSession === 'function') {
    setCollabEditingSession('lines', line.id, line.updated_at);
  }
  if (typeof renderLines === 'function') renderLines();
  if (typeof logAdminAuditEvent === 'function') {
    logAdminAuditEvent('update', 'plan', `Plan Ligne ${line.number}`, [{ field: 'Arrêts', from: '', to: `${Array.isArray(line.stops) ? line.stops.length : 0} arrêt(s)` }]);
  }
  refreshPlanEditorUi();
  showToast(`✅ Plan de la ligne ${line.number} mis à jour avec succès !`);
}

/* =========================================================================
   HISTORIQUE / JOURNAL DES MODIFICATIONS (ADMIN PRINCIPAL)
   ========================================================================= */

const AUDIT_LOG_STORAGE_KEY = 'histo14_admin_audit_log_v1';
let _adminAuditLogCache = [];
let _auditLogLoaded = false;
let _auditFilterMember = 'all';
let _auditFilterType = 'all';
let _auditFilterAction = 'all';
let _auditSearchQuery = '';

function formatAuditValuePreview(val) {
  if (val === undefined || val === null || val === '') return '—';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ').slice(0, 120) : '—';
  const s = String(val).trim();
  return s.length > 120 ? s.slice(0, 117) + '…' : (s || '—');
}

function computeAuditFieldDiff(beforeObj, afterObj, fieldDefs) {
  const changes = [];
  if (!beforeObj || !afterObj || !Array.isArray(fieldDefs)) return changes;
  for (const f of fieldDefs) {
    const rawBefore = beforeObj[f.key];
    const rawAfter = afterObj[f.key];
    const normBefore = Array.isArray(rawBefore) ? rawBefore.join(' | ') : String(rawBefore ?? '').trim();
    const normAfter = Array.isArray(rawAfter) ? rawAfter.join(' | ') : String(rawAfter ?? '').trim();
    if (normBefore !== normAfter) {
      changes.push({
        field: f.label,
        from: formatAuditValuePreview(rawBefore),
        to: formatAuditValuePreview(rawAfter)
      });
    }
  }
  return changes;
}

function getAuditLogLocal() {
  if (_adminAuditLogCache.length > 0) return _adminAuditLogCache;
  try {
    const raw = localStorage.getItem(AUDIT_LOG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        _adminAuditLogCache = parsed;
        return parsed;
      }
    }
  } catch (e) {}
  return [];
}

async function loadAdminAuditLog(forceRefresh = false) {
  if (_auditLogLoaded && !forceRefresh) return _adminAuditLogCache;
  if (typeof fetchAdminAuditLogFromSupabase === 'function') {
    const remote = await fetchAdminAuditLogFromSupabase();
    if (Array.isArray(remote)) {
      _adminAuditLogCache = remote;
      _auditLogLoaded = true;
      cacheAdminJsonSafe(AUDIT_LOG_STORAGE_KEY, remote.slice(0, 150));
      if (activeAdminTab === 'audit') {
        const container = document.getElementById('audit-log-content-area');
        if (container) {
          container.innerHTML = renderAuditLogEntriesHtml();
          if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [container] });
        } else {
          renderAdminModalContent();
        }
      }
      return remote;
    }
  }
  return getAuditLogLocal();
}

async function logAdminAuditEvent(action, entityType, entityLabel, changes = []) {
  try {
    const entry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      by: typeof getAdminUsername === 'function' ? getAdminUsername() : 'Personnel',
      role: typeof getAdminRole === 'function' ? getAdminRole() : '',
      action: String(action || 'update'),
      entityType: String(entityType || 'vehicle'),
      entityLabel: String(entityLabel || ''),
      changes: Array.isArray(changes) ? changes.slice(0, 20) : []
    };
    let current = getAuditLogLocal();
    if (typeof fetchAdminAuditLogFromSupabase === 'function') {
      const remote = await fetchAdminAuditLogFromSupabase();
      if (Array.isArray(remote)) current = remote;
    }
    const next = [entry, ...current.filter(x => x && x.id !== entry.id)].slice(0, 350);
    _adminAuditLogCache = next;
    _auditLogLoaded = true;
    cacheAdminJsonSafe(AUDIT_LOG_STORAGE_KEY, next.slice(0, 150));
    if (typeof saveAdminAuditLogToSupabase === 'function') {
      await saveAdminAuditLogToSupabase(next);
    }
  } catch (e) {
    console.warn('[Audit] Erreur journalisation:', e);
  }
}

function getAuditTypeMeta(type) {
  const map = {
    vehicle: { label: 'Véhicule', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300', icon: 'bus' },
    line: { label: 'Ligne', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300', icon: 'route' },
    plan: { label: 'Plan de ligne', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300', icon: 'pen-tool' },
    photo: { label: 'Galerie', cls: 'bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300', icon: 'camera' },
    news: { label: 'Le MAG', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300', icon: 'newspaper' },
    movement: { label: 'Mouvement', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300', icon: 'repeat' }
  };
  return map[type] || { label: type || 'Élément', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', icon: 'edit' };
}

function getAuditActionMeta(action) {
  const map = {
    create: { label: 'Ajout', cls: 'bg-emerald-600 text-white' },
    update: { label: 'Modification', cls: 'bg-blue-600 text-white' },
    copy: { label: 'Copie', cls: 'bg-amber-600 text-white' },
    delete: { label: 'Suppression', cls: 'bg-red-600 text-white' }
  };
  return map[action] || { label: action || 'Action', cls: 'bg-slate-600 text-white' };
}

function renderAuditLogEntriesHtml() {
  const all = getAuditLogLocal();
  const q = String(_auditSearchQuery || '').trim().toLowerCase();
  const filtered = all.filter(item => {
    if (!item) return false;
    if (_auditFilterMember !== 'all' && item.by !== _auditFilterMember) return false;
    if (_auditFilterType !== 'all' && item.entityType !== _auditFilterType) return false;
    if (_auditFilterAction !== 'all' && item.action !== _auditFilterAction) return false;
    if (!q) return true;
    const changesTxt = Array.isArray(item.changes) ? item.changes.map(c => `${c.field} ${c.from} ${c.to}`).join(' ') : '';
    return `${item.by} ${item.entityLabel} ${item.entityType} ${changesTxt}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    return `<div class="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs text-slate-500">Aucune entrée dans l'historique pour ces filtres. Les nouvelles modifications du personnel apparaîtront ici automatiquement.</div>`;
  }

  return filtered.map(item => {
    const tMeta = getAuditTypeMeta(item.entityType);
    const aMeta = getAuditActionMeta(item.action);
    let dateStr = item.at || '';
    try {
      const d = new Date(item.at);
      if (!isNaN(d.getTime())) dateStr = d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {}
    const changesList = Array.isArray(item.changes) ? item.changes : [];
    return `
      <div class="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2 shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${aMeta.cls}">${escapeMagAttr(aMeta.label)}</span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${tMeta.cls}">
              <i data-lucide="${tMeta.icon}" class="w-3 h-3"></i> ${escapeMagAttr(tMeta.label)}
            </span>
            <span class="font-extrabold text-xs text-slate-900 dark:text-white">${escapeMagAttr(item.entityLabel || '')}</span>
          </div>
          <div class="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span class="font-bold text-emerald-700 dark:text-emerald-400">${escapeMagAttr(item.by || 'Personnel')}</span>
            <span class="font-mono">${escapeMagAttr(dateStr)}</span>
          </div>
        </div>
        ${changesList.length > 0 ? `
          <div class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
            ${changesList.map(c => `
              <div class="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-baseline gap-1.5">
                <span class="font-bold text-slate-800 dark:text-slate-200">${escapeMagAttr(c.field || 'Champ')} :</span>
                ${c.from ? `<span class="line-through text-red-500/80">${escapeMagAttr(c.from)}</span><span class="text-slate-400">→</span>` : ''}
                <span class="text-emerald-700 dark:text-emerald-400 font-semibold">${escapeMagAttr(c.to || '—')}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

function getAuditTabContentHtml() {
  if (!isMainAdminNolhanbj()) {
    return `<div class="p-8 text-center rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm font-bold">Accès réservé à Nolhanbj.</div>`;
  }
  const all = getAuditLogLocal();
  const members = Array.from(new Set(all.map(x => x && x.by).filter(Boolean))).sort();
  return `
    <div class="space-y-4 max-h-[68vh] overflow-y-auto pr-1">
      <div class="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 class="font-black text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <i data-lucide="history" class="w-4 h-4"></i> Historique des Modifications du Personnel
          </h4>
          <p class="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
            Journal en temps réel des ajouts, modifications, copies et suppressions (qui, quand, et quels champs ont changé).
          </p>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="loadAdminAuditLog(true)" class="px-3 py-1.5 bg-white dark:bg-slate-900 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 rounded-xl text-xs font-bold flex items-center gap-1">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Actualiser
          </button>
          <button type="button" onclick="exportAuditLogJson()" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center gap-1">
            <i data-lucide="download" class="w-3.5 h-3.5"></i> JSON
          </button>
          <button type="button" onclick="clearAuditLogConfirm()" class="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold">Vider</button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <input type="text" value="${escapeMagAttr(_auditSearchQuery)}" oninput="_auditSearchQuery = this.value; refreshAuditLogListOnly();" placeholder="Rechercher (N° bus, ligne, champ, membre...)" class="sm:col-span-5 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500" />
        <select onchange="_auditFilterMember = this.value; refreshAuditLogListOnly();" class="sm:col-span-3 px-2.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none">
          <option value="all" ${_auditFilterMember === 'all' ? 'selected' : ''}>Tous les membres</option>
          ${members.map(m => `<option value="${escapeMagAttr(m)}" ${_auditFilterMember === m ? 'selected' : ''}>${escapeMagAttr(m)}</option>`).join('')}
        </select>
        <select onchange="_auditFilterType = this.value; refreshAuditLogListOnly();" class="sm:col-span-2 px-2.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none">
          <option value="all" ${_auditFilterType === 'all' ? 'selected' : ''}>Tous types</option>
          <option value="vehicle" ${_auditFilterType === 'vehicle' ? 'selected' : ''}>Véhicules</option>
          <option value="line" ${_auditFilterType === 'line' ? 'selected' : ''}>Lignes</option>
          <option value="plan" ${_auditFilterType === 'plan' ? 'selected' : ''}>Plans</option>
          <option value="photo" ${_auditFilterType === 'photo' ? 'selected' : ''}>Galerie</option>
          <option value="news" ${_auditFilterType === 'news' ? 'selected' : ''}>Le MAG</option>
          <option value="movement" ${_auditFilterType === 'movement' ? 'selected' : ''}>Mouvements</option>
        </select>
        <select onchange="_auditFilterAction = this.value; refreshAuditLogListOnly();" class="sm:col-span-2 px-2.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none">
          <option value="all" ${_auditFilterAction === 'all' ? 'selected' : ''}>Toutes actions</option>
          <option value="update" ${_auditFilterAction === 'update' ? 'selected' : ''}>Modifications</option>
          <option value="create" ${_auditFilterAction === 'create' ? 'selected' : ''}>Ajouts</option>
          <option value="copy" ${_auditFilterAction === 'copy' ? 'selected' : ''}>Copies</option>
          <option value="delete" ${_auditFilterAction === 'delete' ? 'selected' : ''}>Suppressions</option>
        </select>
      </div>

      <div id="audit-log-content-area" class="space-y-2.5">
        ${renderAuditLogEntriesHtml()}
      </div>
    </div>
  `;
}

function refreshAuditLogListOnly() {
  const area = document.getElementById('audit-log-content-area');
  if (area) {
    area.innerHTML = renderAuditLogEntriesHtml();
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [area] });
  }
}

function exportAuditLogJson() {
  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(getAuditLogLocal(), null, 2));
  const a = document.createElement('a');
  a.setAttribute('href', dataStr);
  a.setAttribute('download', `historique_admin_tc_normandie_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function clearAuditLogConfirm() {
  if (!isMainAdminNolhanbj()) return;
  if (!confirm("Vider tout l'historique des modifications du personnel ? Cette action est irréversible.")) return;
  _adminAuditLogCache = [];
  cacheAdminJsonSafe(AUDIT_LOG_STORAGE_KEY, []);
  if (typeof saveAdminAuditLogToSupabase === 'function') {
    await saveAdminAuditLogToSupabase([]);
  }
  renderAdminModalContent();
  showToast('Historique vidé.');
}

function exportPlanJson() {
  const line = linesData.find(l => l.id === selectedPlanLineId);
  if (!line) return;
  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(line, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute('href', dataStr);
  downloadAnchor.setAttribute('download', `plan_ligne_${line.number}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

/* =========================================================================
   TAB: STUDIO INSTAGRAM PRIVÉ (RÉSERVÉ À NOLHANBJ)
   ========================================================================= */

let _instaStudioSelectedVehicleId = null;
let _instaStudioOnlyWithPhoto = true;
let _instaStudioSearchQuery = '';
let _instaStudioSelectedPhotoIdx = 0;

function isRealInstaVehiclePhoto(url) {
  if (!url || typeof url !== 'string') return false;
  const u = url.trim();
  if (!u) return false;
  if (u.includes('no-photo-bus-tram.jpg')) return false;
  if (u.includes('images.unsplash.com')) return false;
  return true;
}

function getVehicleInstaPhotosList(v) {
  if (!v) return [];
  const list = [];
  const seen = new Set();
  const pushPhoto = (url, author) => {
    if (!isRealInstaVehiclePhoto(url)) return;
    if (seen.has(url)) return;
    seen.add(url);
    list.push({ url: url.trim(), author: String(author || '').trim() });
  };
  const hist = Array.isArray(v.history) ? v.history : [];
  const mainMeta = hist.find(h => h && h.type === 'photo_main_meta');
  pushPhoto(v.photo, v.photoAuthor || (mainMeta && mainMeta.author) || 'TC.Normandie');
  if (Array.isArray(v.photos)) {
    v.photos.forEach(p => {
      if (typeof p === 'string') pushPhoto(p, 'Spotteur');
      else if (p && p.url) pushPhoto(p.url, p.author || 'Spotteur');
    });
  }
  hist.forEach(h => {
    if (h && h.type === 'photo_gallery' && h.url) {
      pushPhoto(h.url, h.author || 'Spotteur');
    }
  });
  return list;
}

function getInstaVehicleSlug(v) {
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const net = String(v?.network || '');
  let netShort = 'Twisto';
  if (/twisto/i.test(net)) netShort = 'Twisto';
  else if (/astuce/i.test(net)) netShort = 'Astuce';
  else if (/\blia\b/i.test(net)) netShort = 'LiA';
  else if (/nomad/i.test(net)) netShort = 'Nomad Car';
  else if (/fil\s*bleu/i.test(net)) netShort = 'Fil Bleu Tours';
  else if (net.trim()) netShort = net.trim();
  return `${norm(netShort)}-${norm(v?.number || 'vehicule')}`;
}

function getInstaVehicleNetworkShort(v) {
  const net = String(v?.network || '');
  if (/twisto/i.test(net)) return 'Twisto';
  if (/astuce/i.test(net)) return 'Astuce';
  if (/\blia\b/i.test(net)) return 'LiA';
  if (/nomad/i.test(net)) return 'Nomad Car';
  if (/fil\s*bleu/i.test(net)) return 'Fil Bleu';
  return net.trim() || 'TC Normandie';
}

function formatInstaDateFr(dateStr) {
  if (!dateStr) return 'Non renseignée';
  const s = String(dateStr).trim();
  const m1 = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m1) return `${String(m1[3]).padStart(2, '0')}/${String(m1[2]).padStart(2, '0')}/${m1[1]}`;
  const m2 = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m2) return `${String(m2[2]).padStart(2, '0')}/${m2[1]}`;
  return s;
}

function buildInstagramCaptionForVehicle(v, photoAuthor = '') {
  if (!v) return '';
  const netShort = getInstaVehicleNetworkShort(v);
  const netFull = String(v.network || netShort);
  const num = String(v.number || '').trim();
  const model = String(v.model || 'Véhicule TC').trim();
  const kind = /tram/i.test(String(v.type || '')) ? 'Tramway' : (/car/i.test(String(v.type || '')) ? 'Autocar' : 'Bus');
  const plate = v.plate || v.registration || 'Non renseignée';
  const energy = v.energy || 'Non renseignée';
  const depot = v.depot || 'Non renseigné';
  const svcFr = formatInstaDateFr(v.serviceDate || v.inServiceDate || v.deliveryDate);
  const author = photoAuthor || 'TC.Normandie';
  const slug = getInstaVehicleSlug(v);
  const pageUrl = `https://historique-tc.github.io/tc-normandie/vehicules/${slug}.html`;
  const netTag = '#' + netShort.replace(/[^a-zA-Z0-9]/g, '');
  const brandTag = model ? '#' + model.split(' ')[0].replace(/[^a-zA-Z0-9]/g, '') : '';
  const cityTag = netShort === 'Twisto' ? '#Caen #CaenLaMer' : (netShort === 'Astuce' ? '#Rouen' : (netShort === 'LiA' ? '#LeHavre' : '#Normandie'));

  return [
    `🚌 ${kind} ${netShort} N° ${num} — ${model}`,
    ``,
    `📍 Réseau : ${netFull}`,
    `🔢 Immatriculation : ${plate}`,
    `⚡ Motorisation : ${energy}`,
    `📅 Mise en service : ${svcFr}`,
    `🏠 Dépôt : ${depot}`,
    `📸 Crédit photo : ${author}`,
    ``,
    `🔎 Fiche complète & historique sur TC Normandie (lien en bio) :`,
    pageUrl,
    ``,
    `🤝 Tu as une photo d'un autre bus ou tram de Normandie ? Envoie-la en DM pour être crédité sur le site !`,
    ``,
    `#TCNormandie ${netTag} ${cityTag} #Normandie #BusSpotting #TransportEnCommun ${brandTag}`.trim()
  ].join('\n');
}

function getInstagramStudioFilteredVehicles() {
  const all = (typeof fleetData !== 'undefined' && Array.isArray(fleetData)) ? fleetData : [];
  const q = _instaStudioSearchQuery.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  return all.filter(v => {
    if (!v) return false;
    if (_instaStudioOnlyWithPhoto && getVehicleInstaPhotosList(v).length === 0) return false;
    if (q) {
      const hay = `${v.number || ''} ${v.model || ''} ${v.network || ''} ${v.plate || v.registration || ''}`
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    const na = parseInt(String(a.number || '').replace(/\D/g, ''), 10);
    const nb = parseInt(String(b.number || '').replace(/\D/g, ''), 10);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return String(a.number || '').localeCompare(String(b.number || ''));
  });
}

function getInstagramStudioTabContentHtml() {
  if (!isMainAdminNolhanbj()) {
    return `<div class="p-8 text-center rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm font-bold">Section réservée à l'administrateur principal.</div>`;
  }

  const vehicles = getInstagramStudioFilteredVehicles();
  let selected = vehicles.find(v => String(v.id) === String(_instaStudioSelectedVehicleId));
  if (!selected && vehicles.length > 0) {
    selected = vehicles[0];
    _instaStudioSelectedVehicleId = selected.id;
    _instaStudioSelectedPhotoIdx = 0;
  }

  const photos = selected ? getVehicleInstaPhotosList(selected) : [];
  if (_instaStudioSelectedPhotoIdx >= photos.length) _instaStudioSelectedPhotoIdx = 0;
  const activePhoto = photos[_instaStudioSelectedPhotoIdx] || null;
  const caption = selected ? buildInstagramCaptionForVehicle(selected, activePhoto ? activePhoto.author : '') : '';

  const optionsHtml = vehicles.map(v => {
    const pCount = getVehicleInstaPhotosList(v).length;
    const sel = selected && String(v.id) === String(selected.id) ? 'selected' : '';
    const net = getInstaVehicleNetworkShort(v);
    return `<option value="${escapeMagAttr(String(v.id))}" ${sel}>N° ${escapeMagAttr(String(v.number || ''))} — ${escapeMagAttr(String(v.model || ''))} (${escapeMagAttr(net)})${pCount > 0 ? ` • ${pCount} photo(s)` : ' • sans photo'}</option>`;
  }).join('');

  const thumbsHtml = photos.length > 1 ? `
    <div class="flex flex-wrap gap-2 mt-3">
      ${photos.map((p, idx) => `
        <button type="button" onclick="selectInstagramStudioPhoto(${idx})" class="w-16 h-12 rounded-lg overflow-hidden border-2 transition ${idx === _instaStudioSelectedPhotoIdx ? 'border-pink-500 ring-2 ring-pink-500/30' : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'}">
          <img src="${escapeMagAttr(p.url)}" alt="Photo ${idx + 1}" class="w-full h-full object-cover" />
        </button>
      `).join('')}
    </div>
  ` : '';

  return `
    <div class="space-y-5">
      <div class="bg-gradient-to-r from-fuchsia-600/10 via-pink-600/10 to-sky-500/10 dark:from-fuchsia-950/40 dark:via-pink-950/30 dark:to-sky-950/30 p-4 rounded-2xl border border-pink-300/40 dark:border-pink-800/50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 text-[10px] font-black rounded-md bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white uppercase tracking-wider">Privé • Admin</span>
            <h4 class="font-black text-base text-slate-900 dark:text-white">Studio Instagram TC.Normandie</h4>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Choisis un véhicule pour générer sa fiche carrée <strong>1440×1440 HD</strong> prête à poster + la légende complète avec hashtags et crédit photo.</p>
        </div>
        <button type="button" onclick="runInstagramStudioOneClick(true)" class="px-3.5 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:opacity-95 text-white text-xs font-bold shadow flex items-center gap-1.5">
          <i data-lucide="send" class="w-3.5 h-3.5"></i> Préparer &amp; Ouvrir Instagram
        </button>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <!-- Colonne gauche : sélection & aperçu 1080x1080 -->
        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <input type="search" value="${escapeMagAttr(_instaStudioSearchQuery)}" oninput="onInstagramStudioSearch(this.value)" placeholder="Rechercher n°, modèle, plaque..." class="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 outline-none focus:ring-2 focus:ring-pink-500" />
            <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input type="checkbox" ${_instaStudioOnlyWithPhoto ? 'checked' : ''} onchange="toggleInstagramStudioOnlyPhotos(this.checked)" class="rounded text-pink-600 focus:ring-pink-500" />
              Avec photo uniquement
            </label>
          </div>

          <select id="insta-studio-vehicle-select" onchange="selectInstagramStudioVehicle(this.value)" class="w-full px-3 py-2.5 text-xs font-bold rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 outline-none focus:ring-2 focus:ring-pink-500">
            ${vehicles.length > 0 ? optionsHtml : '<option value="">Aucun véhicule trouvé</option>'}
          </select>

          ${thumbsHtml}

          <div class="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-lg aspect-square w-full max-w-[420px] mx-auto mt-3">
            <canvas id="insta-studio-canvas" width="1440" height="1440" class="w-full h-full block"></canvas>
            <div id="insta-studio-canvas-status" class="hidden absolute inset-0 flex items-center justify-center bg-slate-950/80 text-white text-xs font-bold p-4 text-center"></div>
          </div>
          <p id="insta-studio-cors-note" class="hidden text-[11px] text-amber-600 dark:text-amber-400 text-center font-semibold">⚠️ Cette photo externe bloque l'export automatique (CORS). Utilise une photo hébergée sur le site/Supabase pour le téléchargement direct.</p>
        </div>

        <!-- Colonne droite : légende & actions -->
        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-4">
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <label for="insta-studio-caption" class="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Légende Instagram prête</label>
              <button type="button" onclick="copyInstagramStudioCaption()" class="text-[11px] font-bold text-pink-600 dark:text-pink-400 hover:underline">Copier la légende</button>
            </div>
            <textarea id="insta-studio-caption" rows="13" class="w-full px-3 py-2.5 text-xs leading-relaxed rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 outline-none focus:ring-2 focus:ring-pink-500 font-sans">${escapeMagAttr(caption)}</textarea>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button type="button" onclick="downloadInstagramStudioImage()" class="py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow transition flex items-center justify-center gap-2">
              <i data-lucide="download" class="w-4 h-4"></i> Télécharger la fiche (PNG HD)
            </button>
            <button type="button" onclick="copyInstagramStudioCaption()" class="py-2.5 px-4 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-xs font-bold shadow transition flex items-center justify-center gap-2">
              <i data-lucide="copy" class="w-4 h-4"></i> Copier la légende
            </button>
          </div>

          <button type="button" onclick="runInstagramStudioOneClick()" class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:opacity-95 text-white text-sm font-black shadow-lg shadow-pink-600/25 transition flex items-center justify-center gap-2">
            <i data-lucide="sparkles" class="w-4 h-4"></i> Télécharger la fiche + Copier la légende
          </button>

          <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <strong>Astuce :</strong> sur l'app Instagram, clique sur <em>Créer → Plus d'options → Programmer ce post</em> pour préparer plusieurs fiches d'avance sans Facebook ni outil externe.
          </p>
        </div>
      </div>
    </div>
  `;
}

function onInstagramStudioSearch(val) {
  _instaStudioSearchQuery = String(val || '');
  _instaStudioSelectedPhotoIdx = 0;
  const sel = document.getElementById('insta-studio-vehicle-select');
  if (!sel) {
    renderAdminModalContent();
    return;
  }
  const vehicles = getInstagramStudioFilteredVehicles();
  if (vehicles.length > 0 && !vehicles.some(v => String(v.id) === String(_instaStudioSelectedVehicleId))) {
    _instaStudioSelectedVehicleId = vehicles[0].id;
  }
  sel.innerHTML = vehicles.length > 0
    ? vehicles.map(v => {
        const pCount = getVehicleInstaPhotosList(v).length;
        const isSel = String(v.id) === String(_instaStudioSelectedVehicleId) ? 'selected' : '';
        return `<option value="${escapeMagAttr(String(v.id))}" ${isSel}>N° ${escapeMagAttr(String(v.number || ''))} — ${escapeMagAttr(String(v.model || ''))} (${escapeMagAttr(getInstaVehicleNetworkShort(v))})${pCount > 0 ? ` • ${pCount} photo(s)` : ' • sans photo'}</option>`;
      }).join('')
    : '<option value="">Aucun véhicule trouvé</option>';
  const capEl = document.getElementById('insta-studio-caption');
  const selected = vehicles.find(v => String(v.id) === String(_instaStudioSelectedVehicleId));
  if (capEl && selected) {
    const photos = getVehicleInstaPhotosList(selected);
    capEl.value = buildInstagramCaptionForVehicle(selected, photos[0] ? photos[0].author : '');
  }
  renderInstagramStudioPreview();
}

function toggleInstagramStudioOnlyPhotos(checked) {
  _instaStudioOnlyWithPhoto = !!checked;
  _instaStudioSelectedPhotoIdx = 0;
  renderAdminModalContent();
}

function selectInstagramStudioVehicle(vehicleId) {
  _instaStudioSelectedVehicleId = vehicleId;
  _instaStudioSelectedPhotoIdx = 0;
  renderAdminModalContent();
}

function selectInstagramStudioPhoto(idx) {
  _instaStudioSelectedPhotoIdx = Math.max(0, Number(idx) || 0);
  renderAdminModalContent();
}

function drawRoundedRectCanvas(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderInstagramStudioPreview() {
  const canvas = document.getElementById('insta-studio-canvas');
  const statusEl = document.getElementById('insta-studio-canvas-status');
  const corsNote = document.getElementById('insta-studio-cors-note');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (corsNote) corsNote.classList.add('hidden');

  const vehicles = (typeof fleetData !== 'undefined' && Array.isArray(fleetData)) ? fleetData : [];
  const v = vehicles.find(x => x && String(x.id) === String(_instaStudioSelectedVehicleId));
  const W = 1080, H = 1080;
  const exportSize = canvas.width || 1440;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, exportSize, exportSize);
  const dpiScale = exportSize / W;
  ctx.scale(dpiScale, dpiScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Base dark background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#050B18');
  bg.addColorStop(1, '#0F1E3A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (!v) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 36px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sélectionnez un véhicule', W / 2, H / 2);
    return;
  }

  const photos = getVehicleInstaPhotosList(v);
  const activePhoto = photos[_instaStudioSelectedPhotoIdx] || photos[0] || null;

  const paintOverlay = (authorText) => {
    // Top subtle vignette
    const topGrad = ctx.createLinearGradient(0, 0, 0, 210);
    topGrad.addColorStop(0, 'rgba(5, 11, 24, 0.85)');
    topGrad.addColorStop(1, 'rgba(5, 11, 24, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 210);

    // Bottom strong gradient for specs card
    const botGrad = ctx.createLinearGradient(0, 560, 0, H);
    botGrad.addColorStop(0, 'rgba(5, 11, 24, 0)');
    botGrad.addColorStop(0.45, 'rgba(5, 11, 24, 0.78)');
    botGrad.addColorStop(1, 'rgba(5, 11, 24, 0.98)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, 560, W, H - 560);

    // Electric blue top accent bar
    const barGrad = ctx.createLinearGradient(0, 0, W, 0);
    barGrad.addColorStop(0, '#0EA5E9');
    barGrad.addColorStop(0.5, '#38BDF8');
    barGrad.addColorStop(1, '#2563EB');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, 0, W, 10);

    // Top-left number badge
    const netShort = getInstaVehicleNetworkShort(v);
    const numLabel = `N° ${String(v.number || '')}`;
    ctx.font = '900 38px "Segoe UI", sans-serif';
    const numW = Math.max(150, ctx.measureText(numLabel).width + 54);
    drawRoundedRectCanvas(ctx, 44, 42, numW, 68, 18);
    ctx.fillStyle = '#0EA5E9';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(numLabel, 71, 77);

    // Network pill next to number
    ctx.font = '700 28px "Segoe UI", sans-serif';
    const netW = ctx.measureText(netShort).width + 44;
    drawRoundedRectCanvas(ctx, 44 + numW + 14, 46, netW, 60, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.fillText(netShort, 44 + numW + 36, 77);

    // Top-right branding
    ctx.textAlign = 'right';
    ctx.font = '800 30px "Segoe UI", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('TC.Normandie', W - 44, 72);
    ctx.font = '600 18px "Segoe UI", sans-serif';
    ctx.fillStyle = '#7DD3FC';
    ctx.fillText('Fiche Parc Officielle', W - 44, 100);

    // Bottom title (Model)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const model = String(v.model || 'Véhicule TC').trim();
    ctx.font = '900 50px "Segoe UI", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(model.length > 30 ? model.slice(0, 29) + '…' : model, 48, 808);

    // Subtitle line (Operator / Status)
    const st = String(v.status || 'En service');
    ctx.font = '600 26px "Segoe UI", sans-serif';
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(`${v.operator || netShort}  •  ${st}`, 48, 848);

    // 4 info cards at bottom
    const cards = [
      { label: 'IMMAT.', value: String(v.plate || v.registration || '-') },
      { label: 'ÉNERGIE', value: String(v.energy || '-').replace(/\s*\(.*?\)\s*/g, '').trim() },
      { label: 'M.E.S.', value: formatInstaDateFr(v.serviceDate || v.inServiceDate || v.deliveryDate) },
      { label: 'DÉPÔT', value: String(v.depot || '-').trim() }
    ];
    const gap = 14;
    const cardW = Math.floor((W - 96 - gap * 3) / 4);
    const cardY = 878;
    const cardH = 112;
    const maxTextW = cardW - 32;
    cards.forEach((c, i) => {
      const cx = 48 + i * (cardW + gap);
      drawRoundedRectCanvas(ctx, cx, cardY, cardW, cardH, 16);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 17px "Segoe UI", sans-serif';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(c.label, cx + 16, cardY + 34);

      let fontSize = 24;
      ctx.font = `800 ${fontSize}px "Segoe UI", sans-serif`;
      let txt = String(c.value || '-');
      while (fontSize > 16 && ctx.measureText(txt).width > maxTextW) {
        fontSize -= 1;
        ctx.font = `800 ${fontSize}px "Segoe UI", sans-serif`;
      }
      if (ctx.measureText(txt).width > maxTextW) {
        while (txt.length > 3 && ctx.measureText(txt + '…').width > maxTextW) {
          txt = txt.slice(0, -1);
        }
        txt = txt + '…';
      }
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(txt, cx + 16, cardY + 76);
    });

    // Footer bar
    ctx.font = '600 20px "Segoe UI", sans-serif';
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'left';
    ctx.fillText(`📸 © ${authorText || 'TC.Normandie'}`, 48, 1036);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7DD3FC';
    ctx.fillText('historique-tc.github.io/tc-normandie', W - 48, 1036);
  };

  if (!activePhoto) {
    if (statusEl) statusEl.classList.add('hidden');
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 34px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Aucune photo disponible pour ce véhicule', W / 2, 470);
    paintOverlay('');
    return;
  }

  if (statusEl) {
    statusEl.textContent = 'Chargement de la photo...';
    statusEl.classList.remove('hidden');
  }

  const img = new Image();
  if (/^https?:\/\//i.test(activePhoto.url)) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    if (statusEl) statusEl.classList.add('hidden');
    // Cover-crop cleanly inside upper/full square shifted slightly up so bus sits nicely above the bottom card
    const scale = Math.max(W / img.width, H / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (W - dw) / 2;
    const dy = (H - dh) * 0.35;
    ctx.drawImage(img, dx, dy, dw, dh);
    paintOverlay(activePhoto.author);
    try {
      canvas.toDataURL('image/jpeg', 0.2);
    } catch (taintErr) {
      if (corsNote) corsNote.classList.remove('hidden');
    }
  };
  img.onerror = () => {
    if (statusEl) statusEl.classList.add('hidden');
    if (corsNote) corsNote.classList.remove('hidden');
    paintOverlay(activePhoto.author);
  };
  img.src = activePhoto.url;
}

function downloadInstagramStudioImage() {
  const canvas = document.getElementById('insta-studio-canvas');
  if (!canvas) return false;
  const vehicles = (typeof fleetData !== 'undefined' && Array.isArray(fleetData)) ? fleetData : [];
  const v = vehicles.find(x => x && String(x.id) === String(_instaStudioSelectedVehicleId));
  const slug = v ? getInstaVehicleSlug(v) : 'tc-normandie';
  try {
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `insta-${slug}-hd.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (typeof showToast === 'function') showToast(`✅ Fiche Insta HD téléchargée : insta-${slug}-hd.png`);
    return true;
  } catch (e) {
    alert("Impossible d'exporter cette image car l'hébergeur externe bloque le téléchargement direct (CORS). Choisis une photo stockée sur le site/Supabase.");
    return false;
  }
}

async function copyInstagramStudioCaption() {
  const el = document.getElementById('insta-studio-caption');
  if (!el) return false;
  const text = el.value || '';
  try {
    await navigator.clipboard.writeText(text);
    if (typeof showToast === 'function') showToast('📋 Légende Instagram copiée !');
    return true;
  } catch (e) {
    el.select();
    document.execCommand('copy');
    if (typeof showToast === 'function') showToast('📋 Légende Instagram copiée !');
    return true;
  }
}

async function runInstagramStudioOneClick(openInstaAfter = false) {
  const canvas = document.getElementById('insta-studio-canvas');
  const caption = document.getElementById('insta-studio-caption')?.value || '';
  const vehicles = (typeof fleetData !== 'undefined' && Array.isArray(fleetData)) ? fleetData : [];
  const v = vehicles.find(x => x && String(x.id) === String(_instaStudioSelectedVehicleId));
  const slug = v ? getInstaVehicleSlug(v) : 'tc-normandie';

  // Sur téléphone : partage natif direct vers l'app Instagram (image + légende) si supporté
  if (openInstaAfter && canvas && navigator.canShare && typeof File === 'function') {
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const file = new File([blob], `insta-${slug}-hd.png`, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await copyInstagramStudioCaption();
          await navigator.share({ files: [file], title: `TC.Normandie — ${slug}`, text: caption });
          return;
        }
      }
    } catch (shareErr) {
      if (shareErr && shareErr.name === 'AbortError') return;
    }
  }

  const okImg = downloadInstagramStudioImage();
  await copyInstagramStudioCaption();
  if (openInstaAfter) {
    window.open('https://www.instagram.com/', '_blank', 'noopener');
  }
  if (okImg && typeof showToast === 'function') {
    showToast('🚀 Fiche téléchargée + légende copiée ! Dans Insta, clique sur Créer puis colle la légende.');
  }
}

/* =========================================================================
   TAB: GUIDE ÉQUIPE INTERACTIF (FORMATION DU PERSONNEL)
   ========================================================================= */

let activeTeamGuideStep = 0;

function getTeamGuideVideoUrl() {
  try {
    return localStorage.getItem('histo14_team_guide_video_url') || '';
  } catch (e) {
    return '';
  }
}

function saveTeamGuideVideoUrl() {
  const input = document.getElementById('guide-video-url-input');
  if (!input) return;
  const val = String(input.value || '').trim();
  try {
    if (val) localStorage.setItem('histo14_team_guide_video_url', val);
    else localStorage.removeItem('histo14_team_guide_video_url');
  } catch (e) {}
  if (typeof showToast === 'function') {
    showToast(val ? 'Lien vidéo de formation enregistré !' : 'Lien vidéo retiré.');
  }
  renderAdminModalContent();
}

function formatGuideVideoEmbed(rawUrl) {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  const ytMatch = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    return `<div class="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-slate-700"><iframe src="https://www.youtube.com/embed/${ytMatch[1]}" class="w-full h-full" allowfullscreen loading="lazy"></iframe></div>`;
  }
  if (/\.(mp4|webm|ogg)(\?|$)/i.test(u)) {
    return `<div class="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-slate-700"><video src="${escapeMagAttr(u)}" controls class="w-full h-full"></video></div>`;
  }
  return `<a href="${escapeMagAttr(u)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition"><i data-lucide="play-circle" class="w-4 h-4"></i> Ouvrir la vidéo de formation</a>`;
}

function setTeamGuideStep(idx) {
  activeTeamGuideStep = Math.max(0, Math.min(4, idx));
  renderAdminModalContent();
}

function getTeamGuideTabContentHtml() {
  const steps = [
    {
      title: 'Connexion & Synchro',
      icon: 'shield-check',
      color: 'emerald',
      duration: '45 s',
      summary: 'Comprendre la barre admin, le voyant temps réel et les droits de chaque rôle.',
      actions: [
        'Vérifie le voyant vert <strong>Temps réel actif</strong> en haut de l\'Espace Admin.',
        'Avant une grosse session de modifications, clique sur <strong>Actualiser</strong> pour récupérer les dernières modifs de l\'équipe.',
        'Seuls les onglets autorisés par ton rôle s\'affichent (ex : <em>Véhicules</em>, <em>Lignes</em>, <em>Galerie</em>).',
        'En cas de doute, pose une question dans le chat d\'équipe (onglet <em>Équipe &amp; Contact</em>).'
      ],
      tip: 'Ne partage jamais tes identifiants admin : chaque membre possède son propre accès tracé dans le journal.',
      ctaLabel: 'Actualiser les données',
      ctaOnclick: "if(typeof refreshAllFromSupabase==='function') refreshAllFromSupabase();"
    },
    {
      title: 'Secteur Bus & Trams',
      icon: 'bus',
      color: 'emerald',
      duration: '2 min',
      summary: 'Ajouter, rechercher et modifier une fiche véhicule complète (blocs 1 à 6).',
      actions: [
        'Ouvre l\'onglet <strong>Véhicules</strong> et recherche le numéro (ex : <code>5210</code>, <code>1001</code>).',
        '<strong>Bloc 1</strong> : Réseau, N° de parc, Statut (<em>En Service, Réformé, Cédé, Préservé</em>), exploitant, dépôt et anciens exploitants (en rouge).',
        '<strong>Bloc 2</strong> : Marque, modèle, énergie, moteur, boîte, plaque, VIN, livrée et dates. <em>Laisse vide si inconnu, n\'invente jamais !</em>',
        '<strong>Bloc 5</strong> : Affectations de lignes actuelles (vert) / anciennes (rouge) avec boutons <strong>Importer d\'un bus</strong> et <strong>Copier vers d\'autres bus</strong>.',
        '<strong>Bloc 6</strong> : Photos (l\'étoile ★ choisit la photo principale). Clique sur <strong>Enregistrer les modifications</strong> en bas.'
      ],
      tip: 'Pense à cocher « Connecter et publier automatiquement dans la Galerie » pour les nouvelles photos de véhicules.',
      ctaLabel: 'Aller dans Véhicules',
      ctaOnclick: "vehicleAdminSubView='list'; switchAdminTab('vehicle');"
    },
    {
      title: 'Modif. en masse (v2.6)',
      icon: 'layers',
      color: 'sky',
      duration: '1 min 30',
      summary: 'Modifier toute une série de bus en une seule fois sans toucher au VIN ni à la plaque.',
      actions: [
        'Dans <strong>Véhicules</strong>, clique sur le bouton bleu <strong>Modifier en masse</strong>.',
        'Tape une plage de numéros (ex : <code>5210-5230, 5240</code>) puis <strong>Sélectionner</strong>, ou coche directement dans la liste des 269 bus.',
        'Utilise <strong>↓ Importer d\'un bus...</strong> sur <em>chaque bloc individuel</em> pour reprendre juste les lignes, juste les girouettes ou juste l\'exploitant d\'un autre bus.',
        '<strong>Seules les cases cochées</strong> sont appliquées. Le N° de parc, l\'immatriculation, le VIN et les photos ne sont <strong>jamais</strong> modifiés.',
        'Clique sur <strong>Appliquer à X bus sélectionnés</strong> : Supabase est mis à jour automatiquement par lots.'
      ],
      tip: 'Parfait lors d\'un changement d\'exploitant, de dépôt, de livrée ou d\'affectation sur toute une série !',
      ctaLabel: 'Ouvrir Modifier en masse',
      ctaOnclick: "switchAdminTab('vehicle'); openBulkEditVehicles();"
    },
    {
      title: 'Secteur Photos & Modération',
      icon: 'camera',
      color: 'violet',
      duration: '1 min 45',
      summary: 'Valider les propositions des visiteurs, créditer les spotteurs et choisir ligne + direction.',
      actions: [
        'Quand un visiteur envoie une photo, une <strong>pastille rouge</strong> apparaît sur le bouton <em>Admin</em> et sur l\'onglet <em>Galerie</em>.',
        'Dans <strong>Propositions en attente</strong> : clique sur <strong>Valider</strong> (ajoute la photo à la Galerie <em>et</em> sur la fiche du bus) ou <strong>Refuser</strong> avec un motif clair (floue, doublon, cadrage 16:9).',
        'Pour ajouter/modifier une photo : format <strong>16:9 paysage</strong> recommandé, <strong>© Auteur</strong> et <strong>date de la photo obligatoires</strong>.',
        'Utilise les 2 menus déroulants <strong>Ligne (bus / tram)</strong> et <strong>Direction (terminus auto)</strong> pour obtenir automatiquement le badge officiel (ex : <code>8 Vers Caen Poincaré</code>).',
        'Dans la galerie publique, les photos du même jour sont automatiquement regroupées par numéro de bus.'
      ],
      tip: 'Renseigne toujours un lieu de prise de vue clair (ex : Caen CHU) : il s\'affiche en légende dans la visionneuse.',
      ctaLabel: 'Aller dans Galerie / Photos',
      ctaOnclick: "switchAdminTab('photo');"
    },
    {
      title: 'Secteur Lignes & Plans',
      icon: 'git-branch',
      color: 'amber',
      duration: '1 min 45',
      summary: 'Gérer les lignes, couleurs officielles, terminus et plans thermomètres (dont tracés en Y).',
      actions: [
        'Ouvre l\'onglet <strong>Lignes</strong> pour créer ou éditer une fiche ligne : numéro, nom, réseau, exploitant, terminus A / B (et terminus C pour les branches).',
        'Respecte toujours les <strong>couleurs officielles</strong> des réseaux : Twisto <code>#00547f</code>, Astuce <code>#dd0071</code>, LiA <code>#1d1d1b</code>, Nomad <code>#ef434d</code>, Fil Bleu <code>#31357D</code>.',
        'Utilise l\'<strong>Éditeur de Plans</strong> pour organiser les arrêts, correspondances et embranchements en <strong>Y</strong>.',
        'Après chaque sauvegarde, vérifie rapidement le rendu dans l\'onglet public <strong>Lignes / Affectations</strong>.'
      ],
      tip: 'Pour les anciennes lignes supprimées, marque-les comme archivées plutôt que de les supprimer afin de garder l\'historique.',
      ctaLabel: 'Aller dans Lignes',
      ctaOnclick: "switchAdminTab('line');"
    }
  ];

  const cur = steps[activeTeamGuideStep] || steps[0];
  const progressPct = Math.round(((activeTeamGuideStep + 1) / steps.length) * 100);
  const videoUrl = getTeamGuideVideoUrl();

  const colorMap = {
    emerald: 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    sky: 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    violet: 'bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
    amber: 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
  };

  return `
    <div class="space-y-4">
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-sky-600 to-emerald-600 text-white shadow-md">
        <div>
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold uppercase tracking-wider">Formation interne • Équipe TC Normandie</span>
          <h3 class="text-lg sm:text-xl font-black mt-1">Guide Interactif du Personnel</h3>
          <p class="text-xs text-white/85 mt-0.5">Tout ce qu'il faut savoir pour gérer les bus, trams, modifications en masse, photos et lignes.</p>
        </div>
        <div class="text-right">
          <span class="text-xs font-bold block">Étape ${activeTeamGuideStep + 1} / ${steps.length}</span>
          <div class="w-32 h-2 rounded-full bg-white/25 overflow-hidden mt-1">
            <div class="h-full bg-white rounded-full transition-all duration-300" style="width:${progressPct}%"></div>
          </div>
        </div>
      </div>

      <!-- Step Pills Navigation -->
      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
        ${steps.map((st, idx) => {
          const isAct = idx === activeTeamGuideStep;
          return `
            <button type="button" onclick="setTeamGuideStep(${idx})" class="p-2.5 rounded-xl border text-left transition cursor-pointer ${isAct ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-md' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'}">
              <div class="flex items-center justify-between text-[10px] font-bold opacity-75">
                <span>${idx + 1}. ${st.duration}</span>
                <i data-lucide="${st.icon}" class="w-3.5 h-3.5"></i>
              </div>
              <div class="text-[11px] font-extrabold mt-1 truncate">${st.title}</div>
            </button>
          `;
        }).join('')}
      </div>

      <!-- Active Step Card -->
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-4 shadow-sm">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="space-y-1">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${colorMap[cur.color] || colorMap.emerald}">
              <i data-lucide="${cur.icon}" class="w-3.5 h-3.5"></i> Chapitre ${activeTeamGuideStep + 1} • ~${cur.duration}
            </span>
            <h4 class="text-lg font-black text-slate-900 dark:text-white">${cur.title}</h4>
            <p class="text-xs text-slate-500 dark:text-slate-400">${cur.summary}</p>
          </div>
          <button type="button" onclick="${cur.ctaOnclick}" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer whitespace-nowrap">
            <i data-lucide="arrow-up-right" class="w-4 h-4"></i> ${cur.ctaLabel}
          </button>
        </div>

        <ol class="space-y-2.5">
          ${cur.actions.map((act, i) => `
            <li class="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              <span class="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center flex-shrink-0 mt-0.5">${i + 1}</span>
              <span>${act}</span>
            </li>
          `).join('')}
        </ol>

        <div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
          <i data-lucide="lightbulb" class="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600"></i>
          <span><strong>Astuce / Règle d'or :</strong> ${cur.tip}</span>
        </div>

        <div class="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <button type="button" onclick="setTeamGuideStep(${activeTeamGuideStep - 1})" ${activeTeamGuideStep === 0 ? 'disabled' : ''} class="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer">
            ← Précédent
          </button>
          <button type="button" onclick="setTeamGuideStep(${activeTeamGuideStep + 1})" ${activeTeamGuideStep === steps.length - 1 ? 'disabled' : ''} class="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer">
            Suivant →
          </button>
        </div>
      </div>

      <!-- Video Embed Slot (ready for future video) -->
      <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h4 class="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <i data-lucide="video" class="w-4 h-4 text-sky-600"></i> Vidéo de formation (optionnelle)
          </h4>
          <span class="text-[10px] font-semibold text-slate-400">YouTube (non répertoriée) ou lien .mp4</span>
        </div>
        ${videoUrl ? formatGuideVideoEmbed(videoUrl) : `<p class="text-xs text-slate-500 dark:text-slate-400 italic">Aucune vidéo liée pour le moment. Colle ci-dessous le lien de ta vidéo dès qu'elle est prête !</p>`}
        ${isMainAdminNolhanbj() ? `
          <div class="flex gap-2">
            <input type="text" id="guide-video-url-input" value="${escapeMagAttr(videoUrl)}" placeholder="https://youtu.be/... ou lien .mp4" class="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-sky-500" />
            <button type="button" onclick="saveTeamGuideVideoUrl()" class="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap">Enregistrer</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

/* =========================================================================
   GRADES D'AUTONOMIE (BRONZE / ARGENT 20 % / GOLD) & FORMATION 10 QUESTIONS
   ========================================================================= */

const PENDING_CHANGES_STORAGE_KEY = 'histo14_pending_changes_v1';
const ONBOARDING_PASS_SCORE = 8; // 8 / 10 minimum (80 %)
let _cachedPendingChanges = null;
let _pendingChangesSynced = false;
function getAutonomyBannerHtml() {
  if (!isAdminAuthenticated()) return '';
  const grade = getCurrentAutonomyLevel();
  const pendingCount = isGoldOrMainAdmin() ? getPendingValidationsCount() : 0;

  if (grade === 'bronze') {
    return `
      <div class="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300/70 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] font-semibold flex flex-wrap items-center gap-2">
        <span class="px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900 text-amber-950 dark:text-amber-100 font-black">🥉 Grade Bronze</span>
        <span>Tes modifications sont enregistrées en <strong>proposition en attente</strong> et doivent être validées par un niveau <strong>Gold</strong> ou <strong>Nolhanbj</strong> avant publication sur le site.</span>
      </div>
    `;
  }
  if (grade === 'silver') {
    return `
      <div class="mb-3 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-300/70 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex flex-wrap items-center gap-2">
        <span class="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-black">🥈 Grade Argent</span>
        <span>Publication directe autorisée — <strong>20 %</strong> de tes modifications sont tirées au sort pour un contrôle qualité par Gold / Nolhanbj.</span>
      </div>
    `;
  }
  return `
    <div class="mb-3 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="px-2 py-0.5 rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-emerald-950 dark:text-emerald-100 font-black">🥇 Grade Gold</span>
        <span>Autonomie complète &amp; droit de validation des propositions Bronze / contrôles Argent (20 %).</span>
      </div>
      ${pendingCount > 0 ? `
        <button type="button" onclick="switchAdminTab('validations')" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-black cursor-pointer">
          ${pendingCount} à vérifier →
        </button>
      ` : ''}
    </div>
  `;
}

function getPendingChangesSync() {
  if (Array.isArray(_cachedPendingChanges)) return _cachedPendingChanges;
  try {
    const raw = localStorage.getItem(PENDING_CHANGES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        _cachedPendingChanges = parsed;
        return _cachedPendingChanges;
      }
    }
  } catch (e) {}
  _cachedPendingChanges = [];
  return _cachedPendingChanges;
}

function savePendingChangesLocal(list) {
  _cachedPendingChanges = Array.isArray(list) ? list : [];
  try {
    cacheAdminJsonSafe(PENDING_CHANGES_STORAGE_KEY, _cachedPendingChanges);
  } catch (e) {}
}

async function syncPendingChangesFromSupabase(force = false) {
  if (_pendingChangesSynced && !force) return getPendingChangesSync();
  if (typeof fetchPendingChangesFromSupabase === 'function') {
    const remote = await fetchPendingChangesFromSupabase();
    if (Array.isArray(remote)) {
      savePendingChangesLocal(remote);
      _pendingChangesSynced = true;
      return remote;
    }
  }
  return getPendingChangesSync();
}

async function enqueueStaffPendingChange(entry) {
  const list = [...(await syncPendingChangesFromSupabase(true))];
  const record = {
    id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
    createdAt: new Date().toISOString()
  };
  list.unshift(record);
  savePendingChangesLocal(list);
  if (typeof savePendingChangesToSupabase === 'function') {
    return await savePendingChangesToSupabase(list);
  }
  return true;
}

function getPendingValidationsCount() {
  const list = getPendingChangesSync();
  return list.filter(c => c && (c.status === 'pending' || c.status === 'qc_pending')).length;
}

async function applyApprovedPendingChange(item) {
  if (!item || !item.payload) return false;
  if (typeof runWithGoldApprovedPublishBypass !== 'function') return false;
  return await runWithGoldApprovedPublishBypass(async () => {
    const sb = typeof getSupabase === 'function' ? getSupabase() : null;
    if (!sb) return false;
    const t = item.entityType;
    if (item.action === 'delete') {
      if (t === 'vehicle') return !(await sb.from('vehicles').delete().or(`id.eq.${item.entityId},number.eq.${item.entityId}`)).error;
      if (t === 'line') return !(await sb.from('lines').delete().or(`id.eq.${item.entityId},number.eq.${item.entityId}`)).error;
      if (t === 'news') return !(await sb.from('news').delete().eq('id', item.entityId)).error;
      if (t === 'movement') return !(await sb.from('movements').delete().eq('id', item.entityId)).error;
      if (t === 'gallery') return !(await sb.from('gallery').delete().eq('id', item.entityId)).error;
      return false;
    }
    const tableMap = { vehicle: 'vehicles', line: 'lines', news: 'news', movement: 'movements', gallery: 'gallery' };
    const table = tableMap[t];
    if (!table) return false;
    const { error } = await sb.from(table).upsert(item.payload, { onConflict: 'id' });
    return !error;
  });
}

async function approvePendingChange(changeId) {
  if (!isGoldOrMainAdmin()) return;
  const list = [...(await syncPendingChangesFromSupabase(true))];
  const idx = list.findIndex(c => c.id === changeId);
  if (idx === -1) return;
  const ok = await applyApprovedPendingChange(list[idx]);
  if (!ok) {
    if (typeof showToast === 'function') showToast('Erreur lors de la publication sur Supabase.');
    return;
  }
  list[idx].status = 'approved';
  list[idx].reviewerName = getAdminUsername();
  list[idx].reviewedAt = new Date().toISOString();
  savePendingChangesLocal(list);
  if (typeof savePendingChangesToSupabase === 'function') await savePendingChangesToSupabase(list);
  if (typeof showToast === 'function') showToast('Proposition validée et publiée sur le site !');
  renderAdminModalContent();
}

async function rejectPendingChange(changeId) {
  if (!isGoldOrMainAdmin()) return;
  const note = window.prompt('Motif du refus (visible par l\'équipe) :', 'Information incomplète ou à vérifier');
  if (note === null) return;
  const list = [...(await syncPendingChangesFromSupabase(true))];
  const idx = list.findIndex(c => c.id === changeId);
  if (idx === -1) return;
  list[idx].status = 'rejected';
  list[idx].reviewNote = String(note || '').trim();
  list[idx].reviewerName = getAdminUsername();
  list[idx].reviewedAt = new Date().toISOString();
  savePendingChangesLocal(list);
  if (typeof savePendingChangesToSupabase === 'function') await savePendingChangesToSupabase(list);
  if (typeof showToast === 'function') showToast('Proposition refusée.');
  renderAdminModalContent();
}

async function markQcChangeOk(changeId) {
  if (!isGoldOrMainAdmin()) return;
  const list = [...(await syncPendingChangesFromSupabase(true))];
  const idx = list.findIndex(c => c.id === changeId);
  if (idx === -1) return;
  list[idx].status = 'qc_ok';
  list[idx].reviewerName = getAdminUsername();
  list[idx].reviewedAt = new Date().toISOString();
  savePendingChangesLocal(list);
  if (typeof savePendingChangesToSupabase === 'function') await savePendingChangesToSupabase(list);
  if (typeof showToast === 'function') showToast('Contrôle qualité validé : conforme.');
  renderAdminModalContent();
}

async function markQcChangeFlagged(changeId) {
  if (!isGoldOrMainAdmin()) return;
  const note = window.prompt('Point à corriger :', 'À vérifier rapidement');
  if (note === null) return;
  const list = [...(await syncPendingChangesFromSupabase(true))];
  const idx = list.findIndex(c => c.id === changeId);
  if (idx === -1) return;
  list[idx].status = 'qc_flagged';
  list[idx].reviewNote = String(note || '').trim();
  list[idx].reviewerName = getAdminUsername();
  list[idx].reviewedAt = new Date().toISOString();
  savePendingChangesLocal(list);
  if (typeof savePendingChangesToSupabase === 'function') await savePendingChangesToSupabase(list);
  if (typeof showToast === 'function') showToast('Modification signalée à corriger.');
  renderAdminModalContent();
}

function getValidationsTabContentHtml() {
  if (!isGoldOrMainAdmin()) {
    return `
      <div class="p-8 text-center rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
        <h4 class="font-black text-base text-amber-800 dark:text-amber-200">Accès réservé aux grades Gold &amp; Nolhanbj</h4>
        <p class="text-xs text-amber-700 dark:text-amber-300">Seuls les comptes Gold et l'administrateur principal peuvent valider les propositions Bronze et les contrôles aléatoires Argent (20 %).</p>
      </div>
    `;
  }

  const list = getPendingChangesSync();
  const bronzePending = list.filter(c => c.status === 'pending');
  const silverQcPending = list.filter(c => c.status === 'qc_pending');
  const reviewed = list.filter(c => ['approved', 'rejected', 'qc_ok', 'qc_flagged'].includes(c.status)).slice(0, 15);
  const typeLabels = { vehicle: 'Véhicule', line: 'Ligne', news: 'Le MAG', movement: 'Mouvement', gallery: 'Photo' };

  return `
    <div class="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
      <div class="flex flex-wrap items-center justify-between gap-2 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
        <div>
          <h4 class="font-black text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <i data-lucide="shield-check" class="w-4 h-4"></i> Validations Bronze &amp; Contrôles Aléatoires Argent (20 %)
          </h4>
          <p class="text-xs text-amber-700 dark:text-amber-300">Valide ou refuse les propositions Bronze avant publication, et vérifie les modifications Argent tirées au sort.</p>
        </div>
        <button type="button" onclick="syncPendingChangesFromSupabase(true).then(() => renderAdminModalContent())" class="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer">
          Actualiser la file
        </button>
      </div>

      <!-- 1. Propositions Bronze -->
      <div class="space-y-2.5">
        <h5 class="text-xs font-black uppercase tracking-wider text-slate-500">🥉 Propositions Bronze en attente (${bronzePending.length})</h5>
        ${bronzePending.length === 0 ? `
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 italic">Aucune proposition Bronze en attente.</div>
        ` : bronzePending.map(item => `
          <div class="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-1 min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">${typeLabels[item.entityType] || item.entityType}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${item.action === 'delete' ? 'Suppression' : 'Ajout / Modif.'}</span>
                <span class="text-[11px] font-bold text-slate-500">par ${escapeMagAttr(item.authorName || 'Membre')}</span>
              </div>
              <p class="text-xs font-bold text-slate-900 dark:text-white">${escapeMagAttr(item.summary || item.entityId)}</p>
              <p class="text-[10px] text-slate-400">${item.createdAt ? new Date(item.createdAt).toLocaleString('fr-FR') : ''}</p>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="approvePendingChange('${item.id}')" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">Valider &amp; publier</button>
              <button type="button" onclick="rejectPendingChange('${item.id}')" class="px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/60 hover:bg-red-100 text-red-600 dark:text-red-300 text-xs font-bold cursor-pointer">Refuser</button>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- 2. Contrôles aléatoires Argent (20 %) -->
      <div class="space-y-2.5">
        <h5 class="text-xs font-black uppercase tracking-wider text-slate-500">🥈 Contrôles aléatoires Argent — 20 % (${silverQcPending.length})</h5>
        ${silverQcPending.length === 0 ? `
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 italic">Aucun contrôle qualité Argent en attente.</div>
        ` : silverQcPending.map(item => `
          <div class="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-1 min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">Tirage 20 % • ${typeLabels[item.entityType] || item.entityType}</span>
                <span class="text-[11px] font-bold text-slate-500">par ${escapeMagAttr(item.authorName || 'Membre')}</span>
              </div>
              <p class="text-xs font-bold text-slate-900 dark:text-white">${escapeMagAttr(item.summary || item.entityId)}</p>
              <p class="text-[10px] text-slate-400">Publié le ${item.createdAt ? new Date(item.createdAt).toLocaleString('fr-FR') : ''}</p>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="markQcChangeOk('${item.id}')" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">Conforme</button>
              <button type="button" onclick="markQcChangeFlagged('${item.id}')" class="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer">À corriger</button>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- 3. Historique récent -->
      ${reviewed.length > 0 ? `
        <div class="space-y-2">
          <h5 class="text-xs font-black uppercase tracking-wider text-slate-400">Dernières décisions (${reviewed.length})</h5>
          <div class="space-y-1.5">
            ${reviewed.map(item => `
              <div class="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <span><strong>${escapeMagAttr(item.summary || item.entityId)}</strong> <span class="text-slate-400">(${escapeMagAttr(item.authorName || 'Membre')})</span>${item.reviewNote ? ` — <em>${escapeMagAttr(item.reviewNote)}</em>` : ''}</span>
                <span class="font-bold ${item.status === 'approved' || item.status === 'qc_ok' ? 'text-emerald-600' : 'text-red-500'}">
                  ${item.status === 'approved' ? '✓ Validé' : item.status === 'rejected' ? '✗ Refusé' : item.status === 'qc_ok' ? '✓ QC OK' : '⚠ À corriger'} (${escapeMagAttr(item.reviewerName || '')})
                </span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function initAdminRuntime() {
  updateAdminUI();
  if (typeof syncAdminConfigFromSupabase === 'function') {
    syncAdminConfigFromSupabase().then(() => updateAdminUI());
  }
  if (typeof syncPendingChangesFromSupabase === 'function') {
    syncPendingChangesFromSupabase().then(() => updateAdminUI());
  }
  // Apply saved site settings on page load
  const savedSettings = getSiteSettings();
  if (localStorage.getItem(SITE_SETTINGS_KEY)) {
    applySiteSettings(savedSettings);
  }
  // Apply saved appearance settings on page load
  if (typeof applyAppearanceSettings === 'function') {
    applyAppearanceSettings(getAppearanceSettings());
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initAdminRuntime);
} else {
  initAdminRuntime();
}

