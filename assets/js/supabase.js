/**
 * TC Normandie - Intégration Supabase (PostgreSQL & API Temps Réel)
 * URL: https://ovtldavqzacgjtjcjarv.supabase.co
 */

const SUPABASE_CONFIG = {
  url: 'https://ovtldavqzacgjtjcjarv.supabase.co',
  anonKey: 'sb_publishable_VGkYNWrb6YOeGK3B0SydEw_AUViiYf9'
};

let _supabaseClient = null;

function getSupabase() {
  if (!_supabaseClient && window.supabase && typeof window.supabase.createClient === 'function') {
    try {
      _supabaseClient = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
    } catch (e) {
      console.warn('[Supabase] Erreur initialisation client:', e);
    }
  }
  return _supabaseClient;
}

// Exposer globalement
window.getSupabase = getSupabase;

const _BULKY_CACHE_KEYS = [
  'histo14_lines_data',
  'histo14_gallery_data',
  'histo14_news_data',
  'histo14_fleet_data',
  'histo14_lines_data_v3',
  'histo14_movements_data'
];

function stripInlineBase64ForCache(val) {
  if (typeof val === 'string') {
    return val.startsWith('data:image/') && val.length > 512 ? '' : val;
  }
  if (Array.isArray(val)) return val.map(stripInlineBase64ForCache);
  if (val && typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val)) {
      out[k] = stripInlineBase64ForCache(val[k]);
    }
    return out;
  }
  return val;
}

function safeSetLocalStorageItem(key, value) {
  if (typeof localStorage === 'undefined' || !key) return false;
  try {
    // Nettoyer l'ancienne clé dupliquée des lignes pour libérer du quota
    if (key === 'histo14_lines_data_v3') {
      try { localStorage.removeItem('histo14_lines_data'); } catch (e) {}
    }
    localStorage.setItem(key, String(value));
    return true;
  } catch (err) {
    // QuotaExceededError ou stockage saturé : libérer d'abord les caches volumineux
    try { localStorage.removeItem('histo14_lines_data'); } catch (e) {}
    const isBulkyKey = _BULKY_CACHE_KEYS.includes(key);
    if (!isBulkyKey) {
      for (const k of _BULKY_CACHE_KEYS) {
        try { localStorage.removeItem(k); } catch (e) {}
        try {
          localStorage.setItem(key, String(value));
          return true;
        } catch (retryErr) {}
      }
    } else {
      for (const k of _BULKY_CACHE_KEYS) {
        if (k === key) continue;
        try { localStorage.removeItem(k); } catch (e) {}
      }
      try {
        localStorage.setItem(key, String(value));
        return true;
      } catch (retryErr) {}
    }
    console.warn(`[Cache] Impossible d'écrire "${key}" dans localStorage (quota dépassé), fonctionnement en mémoire/Supabase uniquement.`);
    return false;
  }
}

function safeCacheJsonToLocalStorage(key, data) {
  if (typeof localStorage === 'undefined' || !key) return false;
  try {
    const raw = JSON.stringify(data);
    if (safeSetLocalStorageItem(key, raw)) return true;
    // Repli allégé sans images base64 si trop volumineux (> quota)
    if (_BULKY_CACHE_KEYS.includes(key) && data) {
      const compactRaw = JSON.stringify(stripInlineBase64ForCache(data));
      return safeSetLocalStorageItem(key, compactRaw);
    }
  } catch (e) {
    console.warn(`[Cache] Erreur sérialisation "${key}":`, e);
  }
  return false;
}

window.safeSetLocalStorageItem = safeSetLocalStorageItem;
window.safeCacheJsonToLocalStorage = safeCacheJsonToLocalStorage;

const _WIN1252_REVERSE = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
  0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
  0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
  0x017E: 0x9E, 0x0178: 0x9F
};
const _UTF8_STRICT_DECODER = (typeof TextDecoder !== 'undefined') ? new TextDecoder('utf-8', { fatal: true }) : null;

function fixMojibakeString(str) {
  if (typeof str !== 'string' || !str || str.startsWith('data:') || !/[\u00C2\u00C3\u00E2\u00F0]/.test(str) || !_UTF8_STRICT_DECODER) {
    return str;
  }
  const cpClass = '[\\u0080-\\u00BF\\u20AC\\u201A\\u0192\\u201E\\u2026\\u2020\\u2021\\u02C6\\u2030\\u0160\\u2039\\u0152\\u017D\\u2018\\u2019\\u201C\\u201D\\u2022\\u2013\\u2014\\u02DC\\u2122\\u0161\\u203A\\u0153\\u017E\\u0178]';
  const re = new RegExp(`(?:\\u00C3${cpClass}|\\u00C2${cpClass}|\\u00E2${cpClass}{2}|\\u00F0${cpClass}{3})+`, 'g');
  return str.replace(re, (seg) => {
    try {
      const bytes = new Uint8Array(seg.length);
      for (let i = 0; i < seg.length; i++) {
        const code = seg.charCodeAt(i);
        if (code <= 0xFF) bytes[i] = code;
        else if (_WIN1252_REVERSE[code] !== undefined) bytes[i] = _WIN1252_REVERSE[code];
        else return seg;
      }
      return _UTF8_STRICT_DECODER.decode(bytes);
    } catch (e) {
      return seg;
    }
  });
}

function sanitizeObjectMojibake(val) {
  if (typeof val === 'string') return fixMojibakeString(val);
  if (Array.isArray(val)) return val.map(sanitizeObjectMojibake);
  if (val && typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val)) {
      out[k] = sanitizeObjectMojibake(val[k]);
    }
    return out;
  }
  return val;
}

/* =========================================================================
   1. CHARGEMENT DES DONNÉES (FETCH AVEC RETOUR EN CAS DE SUCCÈS)
   ========================================================================= */

const FLEET_META_COLUMNS = 'id,network,operator,number,brand,model,type,gabarit,energy,status,livery,depot,plate,registration,vin,deliveryDate,inServiceDate,serviceDate,length,doors,capacity,lines,equipments,features,notes,updated_at,created_at';

async function fetchFleetMetaFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('vehicles')
      .select(FLEET_META_COLUMNS)
      .range(0, 9999);
    if (!error && Array.isArray(data)) {
      return data.map(sanitizeObjectMojibake);
    }
    if (error) {
      console.warn('[Supabase] fetchFleetMeta error:', error.message);
    }
  } catch (err) {
    console.warn('[Supabase] fetchFleetMeta exception:', err);
  }
  return null;
}

async function fetchVehicleDetailsFromSupabase(vehicleId) {
  const sb = getSupabase();
  if (!sb || !vehicleId) return null;
  try {
    const { data, error } = await sb
      .from('vehicles')
      .select('id,photo,history')
      .eq('id', vehicleId)
      .maybeSingle();
    if (!error && data) {
      return sanitizeObjectMojibake(data);
    }
  } catch (err) {
    console.warn('[Supabase] fetchVehicleDetails exception:', err);
  }
  return null;
}

window.fetchFleetMetaFromSupabase = fetchFleetMetaFromSupabase;
window.fetchVehicleDetailsFromSupabase = fetchVehicleDetailsFromSupabase;

async function fetchFleetFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await sb
        .from('vehicles')
        .select('*')
        .range(0, 9999);
      if (!error && Array.isArray(data)) {
        return data.map(sanitizeObjectMojibake);
      }
      if (error) {
        console.warn(`[Supabase] fetchFleet error (tentative ${attempt + 1}):`, error.message);
      }
    } catch (err) {
      console.warn(`[Supabase] fetchFleet exception (tentative ${attempt + 1}):`, err);
    }
    if (attempt === 0) await new Promise(r => setTimeout(r, 450));
  }
  return null;
}

function hydrateLineRowFromSupabase(row) {
  const clean = sanitizeObjectMojibake(row);
  if (clean && clean.keyConnections && typeof clean.keyConnections === 'object' && !Array.isArray(clean.keyConnections)) {
    const kc = clean.keyConnections;
    if (!clean.weekendFrequency && kc.weekendFrequency) clean.weekendFrequency = kc.weekendFrequency;
    if (kc.archived !== undefined && clean.archived === undefined) clean.archived = !!kc.archived;
    if (kc.retiredPeriod && !clean.retiredPeriod) clean.retiredPeriod = kc.retiredPeriod;
    if (kc.retiredNote && !clean.retiredNote) clean.retiredNote = kc.retiredNote;
    if (kc.replacedByLineId && !clean.replacedByLineId) clean.replacedByLineId = kc.replacedByLineId;
    if (kc.notReplaced !== undefined && clean.notReplaced === undefined) clean.notReplaced = !!kc.notReplaced;
    if (kc.terminusC && !clean.terminusC) clean.terminusC = kc.terminusC;
  }
  return clean;
}

async function fetchLinesFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('lines')
      .select('*')
      .range(0, 9999);
    if (error) {
      console.warn('[Supabase] fetchLines error:', error.message);
      return null;
    }
    return Array.isArray(data) ? data.map(hydrateLineRowFromSupabase) : data;
  } catch (err) {
    console.warn('[Supabase] fetchLines exception:', err);
    return null;
  }
}

async function fetchNewsFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('news')
      .select('*')
      .order('date', { ascending: false });
    if (error) {
      console.warn('[Supabase] fetchNews error:', error.message);
      return null;
    }
    return Array.isArray(data)
      ? data.filter(n => n && n.category !== '__admin_config__' && !String(n.id || '').startsWith('__admin_')).map(sanitizeObjectMojibake)
      : data;
  } catch (err) {
    console.warn('[Supabase] fetchNews exception:', err);
    return null;
  }
}

async function fetchMovementsFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('movements')
      .select('*')
      .order('date', { ascending: false });
    if (error) {
      console.warn('[Supabase] fetchMovements error:', error.message);
      return null;
    }
    return Array.isArray(data) ? data.map(sanitizeObjectMojibake) : data;
  } catch (err) {
    console.warn('[Supabase] fetchMovements exception:', err);
    return null;
  }
}

function parseGalleryLocationMeta(rawLocation) {
  const def = { location: '', network: '', line: '', lineBg: '', lineText: '#FFFFFF', info: '', showLineInGallery: false, status: '', vehicleNumber: '', submittedAt: '', rejectReason: '', rejectedAt: '', rejectedBy: '' };
  if (!rawLocation) return def;
  const s = String(rawLocation).trim();
  if (s.startsWith('{')) {
    try {
      const p = JSON.parse(s);
      if (p && typeof p === 'object') {
        return {
          location: p.loc !== undefined ? String(p.loc || '') : String(p.location || ''),
          network: String(p.net || p.network || ''),
          line: String(p.ln || p.line || ''),
          lineBg: String(p.bg || p.lineBg || ''),
          lineText: String(p.fg || p.lineText || '#FFFFFF'),
          info: String(p.inf || p.info || ''),
          showLineInGallery: !!(p.sl || p.showLineInGallery),
          status: String(p.st || p.status || ''),
          vehicleNumber: String(p.vn || p.vehicleNumber || ''),
          submittedAt: String(p.sa || p.submittedAt || ''),
          rejectReason: String(p.rr || p.rejectReason || ''),
          rejectedAt: String(p.ra || p.rejectedAt || ''),
          rejectedBy: String(p.rb || p.rejectedBy || '')
        };
      }
    } catch (e) {}
  }
  return { ...def, location: s };
}

function serializeGalleryLocationMeta(meta) {
  if (!meta || typeof meta !== 'object') return '';
  const loc = String(meta.location || '').trim();
  const net = String(meta.network || '').trim();
  const ln = String(meta.line || '').trim();
  const bg = String(meta.lineBg || '').trim();
  const fg = String(meta.lineText || '#FFFFFF').trim();
  const inf = String(meta.info || '').trim();
  const sl = !!meta.showLineInGallery;
  const st = String(meta.status || '').trim();
  const vn = String(meta.vehicleNumber || '').trim();
  const sa = String(meta.submittedAt || '').trim();
  const rr = String(meta.rejectReason || '').trim();
  const ra = String(meta.rejectedAt || '').trim();
  const rb = String(meta.rejectedBy || '').trim();
  if (!net && !ln && !bg && !inf && !sl && !st && !vn && !sa && !rr && !ra && !rb) return loc;
  const compact = {};
  if (loc) compact.loc = loc;
  if (net) compact.net = net;
  if (ln) compact.ln = ln;
  if (bg) compact.bg = bg;
  if (bg && fg && fg !== '#FFFFFF') compact.fg = fg;
  if (inf) compact.inf = inf;
  if (sl) compact.sl = 1;
  if (st) compact.st = st;
  if (vn) compact.vn = vn;
  if (sa) compact.sa = sa;
  if (rr) compact.rr = rr;
  if (ra) compact.ra = ra;
  if (rb) compact.rb = rb;
  return JSON.stringify(compact);
}

function hydrateGalleryPhoto(p) {
  if (!p || typeof p !== 'object') return p;
  const clean = sanitizeObjectMojibake(p);
  const parsed = parseGalleryLocationMeta(clean.location);
  return {
    ...clean,
    location: clean.displayLocation !== undefined ? clean.displayLocation : parsed.location,
    displayLocation: parsed.location,
    network: clean.network !== undefined ? clean.network : parsed.network,
    line: clean.line !== undefined ? clean.line : parsed.line,
    lineBg: clean.lineBg !== undefined ? clean.lineBg : parsed.lineBg,
    lineText: clean.lineText !== undefined ? clean.lineText : parsed.lineText,
    info: clean.info !== undefined ? clean.info : parsed.info,
    showLineInGallery: clean.showLineInGallery !== undefined ? !!clean.showLineInGallery : parsed.showLineInGallery,
    status: clean.status !== undefined ? clean.status : parsed.status,
    vehicleNumber: clean.vehicleNumber !== undefined ? clean.vehicleNumber : parsed.vehicleNumber,
    submittedAt: clean.submittedAt !== undefined ? clean.submittedAt : parsed.submittedAt,
    rejectReason: clean.rejectReason !== undefined ? clean.rejectReason : parsed.rejectReason,
    rejectedAt: clean.rejectedAt !== undefined ? clean.rejectedAt : parsed.rejectedAt,
    rejectedBy: clean.rejectedBy !== undefined ? clean.rejectedBy : parsed.rejectedBy
  };
}

function sanitizeGalleryForSupabase(p) {
  if (!p) return null;
  const parsed = parseGalleryLocationMeta(p.location);
  const locText = p.displayLocation !== undefined ? p.displayLocation : (String(p.location || '').trim().startsWith('{') ? parsed.location : (p.location || ''));
  const packedLocation = serializeGalleryLocationMeta({
    location: locText,
    network: p.network !== undefined ? p.network : parsed.network,
    line: p.line !== undefined ? p.line : parsed.line,
    lineBg: p.lineBg !== undefined ? p.lineBg : parsed.lineBg,
    lineText: p.lineText !== undefined ? p.lineText : parsed.lineText,
    info: p.info !== undefined ? p.info : parsed.info,
    showLineInGallery: p.showLineInGallery !== undefined ? !!p.showLineInGallery : parsed.showLineInGallery,
    status: p.status !== undefined ? p.status : parsed.status,
    vehicleNumber: p.vehicleNumber !== undefined ? p.vehicleNumber : parsed.vehicleNumber,
    submittedAt: p.submittedAt !== undefined ? p.submittedAt : parsed.submittedAt,
    rejectReason: p.rejectReason !== undefined ? p.rejectReason : parsed.rejectReason,
    rejectedAt: p.rejectedAt !== undefined ? p.rejectedAt : parsed.rejectedAt,
    rejectedBy: p.rejectedBy !== undefined ? p.rejectedBy : parsed.rejectedBy
  });
  return {
    id: String(p.id || `photo-${Date.now()}`),
    title: String(p.title || 'Photo TC Normandie'),
    author: p.author || null,
    location: packedLocation || null,
    url: p.url || null,
    date: p.date || null,
    updated_at: p.updated_at || p.updatedAt || new Date().toISOString()
  };
}

async function fetchGalleryRangeFromSupabase(offset = 0, limit = 12) {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const end = Math.max(offset, offset + limit - 1);
    const { data, error } = await sb
      .from('gallery')
      .select('*')
      .order('date', { ascending: false })
      .range(offset, end);
    if (error) {
      console.warn('[Supabase] fetchGalleryRange error:', error.message);
      return null;
    }
    return Array.isArray(data) ? data.map(hydrateGalleryPhoto) : [];
  } catch (err) {
    console.warn('[Supabase] fetchGalleryRange exception:', err);
    return null;
  }
}

async function fetchGalleryFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('gallery')
      .select('*')
      .order('date', { ascending: false });
    if (error) {
      console.warn('[Supabase] fetchGallery error:', error.message);
      return null;
    }
    return Array.isArray(data) ? data.map(hydrateGalleryPhoto) : data;
  } catch (err) {
    console.warn('[Supabase] fetchGallery exception:', err);
    return null;
  }
}

/* =========================================================================
   2. SAUVEGARDE & SYNCHRONISATION (ÉCRITURE SUPABASE)
   ========================================================================= */

function sanitizeVehicleForSupabase(v) {
  if (!v) return null;
  const parsedDoors = typeof v.doors === 'number'
    ? v.doors
    : (v.doors ? parseInt(String(v.doors), 10) : null);
  return {
    id: String(v.id || `bus_${v.number}`),
    number: String(v.number || ''),
    brand: v.brand || null,
    model: v.model || null,
    type: v.type || null,
    gabarit: v.gabarit || null,
    network: v.network || null,
    operator: v.operator || null,
    depot: v.depot || null,
    energy: v.energy || null,
    status: v.status || 'Actuel',
    plate: v.plate || v.registration || null,
    registration: v.registration || v.plate || null,
    deliveryDate: v.deliveryDate || null,
    inServiceDate: v.inServiceDate || v.serviceDate || null,
    serviceDate: v.serviceDate || v.inServiceDate || null,
    capacity: v.capacity || null,
    doors: Number.isFinite(parsedDoors) ? parsedDoors : null,
    length: v.length || null,
    livery: v.livery || null,
    lines: Array.isArray(v.lines) ? v.lines : [],
    equipments: Array.isArray(v.equipments) ? v.equipments : (Array.isArray(v.features) ? v.features : []),
    photo: v.photo || null,
    history: Array.isArray(v.history) ? v.history : [],
    notes: v.notes || null,
    ...(v.updated_at || v.updatedAt ? { updated_at: v.updated_at || v.updatedAt } : {})
  };
}

function sanitizeLineForSupabase(l) {
  if (!l) return null;
  const stockStr = Array.isArray(l.rollingStock)
    ? l.rollingStock.join(', ')
    : (l.rollingStock || null);
  return {
    id: String(l.id || l.number),
    number: String(l.number || ''),
    name: l.name || null,
    type: l.type || null,
    category: l.category || null,
    color: l.color || null,
    textColor: l.textColor || '#FFFFFF',
    terminusA: l.terminusA || null,
    terminusB: l.terminusB || null,
    stationsCount: typeof l.stationsCount === 'number' ? l.stationsCount : (Array.isArray(l.stops) ? l.stops.length : null),
    stopsCount: typeof l.stopsCount === 'number' ? l.stopsCount : (Array.isArray(l.stops) ? l.stops.length : null),
    frequency: l.frequency || null,
    validFrom: l.validFrom || null,
    validUntil: l.validUntil || null,
    planDate: l.planDate || null,
    planUrl: l.planUrl || null,
    schedulePdfUrl: l.schedulePdfUrl || null,
    connections: (l.connections && typeof l.connections === 'object') ? l.connections : {},
    accessibility: Array.isArray(l.accessibility) ? l.accessibility : [],
    stops: Array.isArray(l.stops) ? l.stops : [],
    description: l.description || null,
    rollingStock: stockStr,
    keyConnections: l.keyConnections || [],
    history: typeof l.history === 'string' ? l.history : (l.history ? JSON.stringify(l.history) : null),
    ...(l.updated_at || l.updatedAt ? { updated_at: l.updated_at || l.updatedAt } : {})
  };
}

function requireClientAdminWrite(actionLabel = 'write') {
  if (typeof isAdminAuthenticated === 'function' && isAdminAuthenticated()) {
    return true;
  }
  console.warn(`[Security] Écriture bloquée (${actionLabel}) : session admin non authentifiée.`);
  return false;
}

const SILVER_QC_SAMPLE_RATE = 0.20; // 20 % des modifications Argent contrôlées aléatoirement
let _goldApprovedPublishBypass = false;

function runWithGoldApprovedPublishBypass(fn) {
  const prev = _goldApprovedPublishBypass;
  _goldApprovedPublishBypass = true;
  return Promise.resolve()
    .then(fn)
    .finally(() => { _goldApprovedPublishBypass = prev; });
}

function getEffectiveAutonomyLevel() {
  if (typeof isMainAdminNolhanbj === 'function' && isMainAdminNolhanbj()) return 'gold';
  if (typeof getCurrentAutonomyLevel === 'function') return getCurrentAutonomyLevel();
  return 'bronze';
}

async function fetchPendingChangesFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('news')
      .select('id, content, updated_at')
      .eq('id', '__admin_pending_changes__')
      .maybeSingle();
    if (error || !data || !data.content) return [];
    const parsed = JSON.parse(data.content);
    return Array.isArray(parsed) ? sanitizeObjectMojibake(parsed) : [];
  } catch (err) {
    console.warn('[Supabase] fetchPendingChanges exception:', err);
    return null;
  }
}

async function savePendingChangesToSupabase(entries) {
  const sb = getSupabase();
  if (!sb || !Array.isArray(entries)) return false;
  try {
    const trimmed = entries.slice(0, 300);
    const payload = {
      id: '__admin_pending_changes__',
      title: 'File de Validation & Contrôles Qualité',
      date: '1970-01-01',
      category: '__admin_config__',
      badge: 'pending_changes',
      badgeColor: '#d97706',
      author: 'Système',
      summary: 'Propositions Bronze en attente et contrôles aléatoires Argent (20 %)',
      content: JSON.stringify(trimmed),
      image: null,
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] savePendingChanges error:', error);
      return false;
    }
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('news', 'upsert', '__admin_pending_changes__', 'Validations équipe');
    }
    return true;
  } catch (err) {
    console.error('[Supabase] savePendingChanges exception:', err);
    return false;
  }
}

async function queueStaffChangeEntry(entry) {
  try {
    if (typeof enqueueStaffPendingChange === 'function') {
      return await enqueueStaffPendingChange(entry);
    }
    const existing = await fetchPendingChangesFromSupabase();
    const list = Array.isArray(existing) ? existing : [];
    const record = {
      id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...entry,
      createdAt: new Date().toISOString()
    };
    list.unshift(record);
    return await savePendingChangesToSupabase(list);
  } catch (e) {
    console.error('[Security] queueStaffChangeEntry error:', e);
    return false;
  }
}

async function checkAutonomyWriteGate(meta) {
  if (_goldApprovedPublishBypass) return { allowDirect: true, grade: 'gold', qcTriggered: false };
  const grade = getEffectiveAutonomyLevel();
  const authorName = (typeof getAdminUsername === 'function' ? getAdminUsername() : 'Membre');
  const authorId = (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem('histo14_admin_uid') || '') : '');

  if (grade === 'bronze') {
    const ok = await queueStaffChangeEntry({
      entityType: meta.entityType,
      entityId: String(meta.entityId || ''),
      action: meta.action || 'upsert',
      payload: meta.payload || null,
      summary: String(meta.summary || `${meta.entityType} ${meta.entityId || ''}`),
      authorId,
      authorName,
      autonomyLevel: 'bronze',
      status: 'pending'
    });
    if (ok && typeof showToast === 'function') {
      showToast('Bronze : modification envoyée en validation (Gold / Nolhanbj).');
    }
    return { allowDirect: false, queued: ok, grade: 'bronze', qcTriggered: false };
  }

  if (grade === 'silver') {
    const qcTriggered = Math.random() < SILVER_QC_SAMPLE_RATE;
    return { allowDirect: true, grade: 'silver', qcTriggered, authorId, authorName };
  }

  return { allowDirect: true, grade: 'gold', qcTriggered: false };
}

async function finalizeSilverRandomQc(gate, meta) {
  if (!gate || !gate.qcTriggered) return;
  await queueStaffChangeEntry({
    entityType: meta.entityType,
    entityId: String(meta.entityId || ''),
    action: meta.action || 'upsert',
    payload: meta.payload || null,
    summary: String(meta.summary || `${meta.entityType} ${meta.entityId || ''}`),
    authorId: gate.authorId || '',
    authorName: gate.authorName || 'Membre',
    autonomyLevel: 'silver',
    status: 'qc_pending'
  });
  if (typeof showToast === 'function') {
    showToast('Publié ! (Contrôle aléatoire 20 % activé pour vérification qualité).');
  }
}

async function saveVehicleToSupabase(vehicle) {
  if (!requireClientAdminWrite('saveVehicle')) return false;
  const sb = getSupabase();
  if (!sb || !vehicle) return false;
  try {
    const payload = sanitizeVehicleForSupabase(vehicle);
    const meta = {
      entityType: 'vehicle',
      entityId: payload.id,
      action: 'upsert',
      payload,
      summary: `Véhicule n°${vehicle.number || payload.id} (${vehicle.model || vehicle.brand || 'fiche'})`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('vehicles').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveVehicle error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    console.log(`[Supabase] Véhicule n°${vehicle.number} synchronisé.`);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('vehicles', 'upsert', payload.id, `N°${vehicle.number}`);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveVehicle exception:', e);
    return false;
  }
}

async function deleteVehicleFromSupabase(vehicleId) {
  if (!requireClientAdminWrite('deleteVehicle')) return false;
  const sb = getSupabase();
  if (!sb || !vehicleId) return false;
  try {
    const meta = {
      entityType: 'vehicle',
      entityId: vehicleId,
      action: 'delete',
      payload: { id: vehicleId },
      summary: `Suppression véhicule ${vehicleId}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('vehicles').delete().or(`id.eq.${vehicleId},number.eq.${vehicleId}`);
    if (error) {
      console.error('[Supabase] deleteVehicle error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('vehicles', 'delete', vehicleId, vehicleId);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteVehicle exception:', e);
    return false;
  }
}

async function saveLineToSupabase(line) {
  if (!requireClientAdminWrite('saveLine')) return false;
  const sb = getSupabase();
  if (!sb || !line) return false;
  try {
    const payload = sanitizeLineForSupabase(line);
    const meta = {
      entityType: 'line',
      entityId: payload.id,
      action: 'upsert',
      payload,
      summary: `Ligne ${line.number || payload.id}${line.name ? ' — ' + line.name : ''}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('lines').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveLine error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    console.log(`[Supabase] Ligne ${line.number} synchronisée.`);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('lines', 'upsert', payload.id, `Ligne ${line.number}`);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveLine exception:', e);
    return false;
  }
}

async function deleteLineFromSupabase(lineId) {
  if (!requireClientAdminWrite('deleteLine')) return false;
  const sb = getSupabase();
  if (!sb || !lineId) return false;
  try {
    const meta = {
      entityType: 'line',
      entityId: lineId,
      action: 'delete',
      payload: { id: lineId },
      summary: `Suppression ligne ${lineId}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('lines').delete().or(`id.eq.${lineId},number.eq.${lineId}`);
    if (error) {
      console.error('[Supabase] deleteLine error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('lines', 'delete', lineId, lineId);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteLine exception:', e);
    return false;
  }
}

function parseNewsMetaFromBadgeColor(raw) {
  const def = {
    color: '#059669',
    subtitle: '',
    tags: [],
    externalUrl: '',
    featured: false,
    extraImages: [],
    editedAt: null,
    editedBy: ''
  };
  if (!raw) return def;
  const s = String(raw).trim();
  if (s.startsWith('{')) {
    try {
      const p = JSON.parse(s);
      if (p && typeof p === 'object') {
        return {
          color: p.c || p.color || '#059669',
          subtitle: p.s || p.subtitle || '',
          tags: Array.isArray(p.t || p.tags) ? (p.t || p.tags).filter(Boolean) : [],
          externalUrl: p.u || p.externalUrl || '',
          featured: !!(p.f || p.featured),
          extraImages: Array.isArray(p.g || p.extraImages) ? (p.g || p.extraImages).filter(Boolean) : [],
          editedAt: p.ea || p.editedAt || null,
          editedBy: p.eb || p.editedBy || ''
        };
      }
    } catch (e) {}
  }
  return { ...def, color: s || '#059669' };
}

function serializeNewsMetaForBadgeColor(meta) {
  if (!meta || typeof meta !== 'object') return '#059669';
  const color = meta.color || '#059669';
  const hasRich = !!(
    meta.subtitle ||
    (Array.isArray(meta.tags) && meta.tags.length > 0) ||
    meta.externalUrl ||
    meta.featured ||
    (Array.isArray(meta.extraImages) && meta.extraImages.length > 0) ||
    meta.editedAt ||
    meta.editedBy
  );
  if (!hasRich) return color;
  const compact = { c: color };
  if (meta.subtitle) compact.s = meta.subtitle;
  if (Array.isArray(meta.tags) && meta.tags.length > 0) compact.t = meta.tags;
  if (meta.externalUrl) compact.u = meta.externalUrl;
  if (meta.featured) compact.f = 1;
  if (Array.isArray(meta.extraImages) && meta.extraImages.length > 0) compact.g = meta.extraImages;
  if (meta.editedAt) compact.ea = meta.editedAt;
  if (meta.editedBy) compact.eb = meta.editedBy;
  return JSON.stringify(compact);
}

function sanitizeNewsForSupabase(n) {
  if (!n) return null;
  const parsedMeta = parseNewsMetaFromBadgeColor(n.badgeColor);
  const mergedMeta = {
    color: n.color || parsedMeta.color || '#059669',
    subtitle: n.subtitle !== undefined ? n.subtitle : parsedMeta.subtitle,
    tags: Array.isArray(n.tags) ? n.tags : parsedMeta.tags,
    externalUrl: n.externalUrl !== undefined ? n.externalUrl : parsedMeta.externalUrl,
    featured: n.featured !== undefined ? !!n.featured : parsedMeta.featured,
    extraImages: Array.isArray(n.extraImages) ? n.extraImages : parsedMeta.extraImages,
    editedAt: n.editedAt !== undefined ? n.editedAt : parsedMeta.editedAt,
    editedBy: n.editedBy !== undefined ? n.editedBy : parsedMeta.editedBy
  };
  return {
    id: String(n.id || `news-${Date.now()}`),
    title: String(n.title || 'Article TC Normandie'),
    date: n.date || null,
    category: n.category || null,
    badge: n.badge || null,
    badgeColor: serializeNewsMetaForBadgeColor(mergedMeta),
    author: n.author || null,
    summary: n.summary || null,
    content: n.content || null,
    image: n.image || null,
    updated_at: n.updated_at || n.updatedAt || new Date().toISOString()
  };
}

async function saveNewsToSupabase(newsItem) {
  if (!requireClientAdminWrite('saveNews')) return false;
  const sb = getSupabase();
  if (!sb || !newsItem) return false;
  try {
    const payload = sanitizeNewsForSupabase(newsItem);
    const meta = {
      entityType: 'news',
      entityId: payload.id,
      action: 'upsert',
      payload,
      summary: `Article Le MAG : ${payload.title || payload.id}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveNews error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('news', 'upsert', payload.id, payload.title || 'Article');
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveNews exception:', e);
    return false;
  }
}

async function deleteNewsFromSupabase(newsId) {
  if (!requireClientAdminWrite('deleteNews')) return false;
  const sb = getSupabase();
  if (!sb || !newsId) return false;
  try {
    const meta = {
      entityType: 'news',
      entityId: newsId,
      action: 'delete',
      payload: { id: newsId },
      summary: `Suppression article ${newsId}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('news').delete().eq('id', newsId);
    if (error) {
      console.error('[Supabase] deleteNews error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('news', 'delete', newsId, newsId);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteNews exception:', e);
    return false;
  }
}

async function saveMovementToSupabase(movement) {
  if (!requireClientAdminWrite('saveMovement')) return false;
  const sb = getSupabase();
  if (!sb || !movement) return false;
  try {
    const payload = { ...movement, updated_at: movement.updated_at || movement.updatedAt || new Date().toISOString() };
    const meta = {
      entityType: 'movement',
      entityId: payload.id,
      action: 'upsert',
      payload,
      summary: `Mouvement n°${payload.vehicleNumber || payload.id}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('movements').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveMovement error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('movements', 'upsert', payload.id, `Mouvement N°${payload.vehicleNumber || ''}`);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveMovement exception:', e);
    return false;
  }
}

async function deleteMovementFromSupabase(movementId) {
  if (!requireClientAdminWrite('deleteMovement')) return false;
  const sb = getSupabase();
  if (!sb || !movementId) return false;
  try {
    const meta = {
      entityType: 'movement',
      entityId: movementId,
      action: 'delete',
      payload: { id: movementId },
      summary: `Suppression mouvement ${movementId}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('movements').delete().eq('id', movementId);
    if (error) {
      console.error('[Supabase] deleteMovement error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('movements', 'delete', movementId, movementId);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteMovement exception:', e);
    return false;
  }
}

async function saveGalleryToSupabase(photo) {
  const sb = getSupabase();
  if (!sb || !photo) return false;
  const isStaff = (typeof isAdminAuthenticated === 'function' && isAdminAuthenticated());
  const isPendingProposal = photo.status === 'pending' && String(photo.id || '').startsWith('prop-');
  if (!isStaff && !isPendingProposal) {
    console.warn('[Security] Écriture galerie bloquée : seuls les admins peuvent publier/modifier une photo.');
    return false;
  }
  try {
    const payload = sanitizeGalleryForSupabase(photo);
    let gate = null;
    if (isStaff && !isPendingProposal) {
      const meta = {
        entityType: 'gallery',
        entityId: payload.id,
        action: 'upsert',
        payload,
        summary: `Photo galerie : ${payload.title || payload.id}`
      };
      gate = await checkAutonomyWriteGate(meta);
      if (!gate.allowDirect) return !!gate.queued;
    }
    const { error } = isStaff
      ? await sb.from('gallery').upsert(payload, { onConflict: 'id' })
      : await sb.from('gallery').insert(payload);
    if (error) {
      console.error('[Supabase] saveGallery error:', error);
      if (typeof showToast === 'function') showToast('Erreur sauvegarde galerie Supabase : ' + error.message);
      return false;
    }
    if (gate) {
      await finalizeSilverRandomQc(gate, {
        entityType: 'gallery',
        entityId: payload.id,
        action: 'upsert',
        payload,
        summary: `Photo galerie : ${payload.title || payload.id}`
      });
    }
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('gallery', 'upsert', payload.id, payload.title || 'Photo');
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveGallery exception:', e);
    if (typeof showToast === 'function') showToast('Erreur réseau lors de la sauvegarde galerie.');
    return false;
  }
}

async function deleteGalleryFromSupabase(photoId) {
  if (!requireClientAdminWrite('deleteGallery')) return false;
  const sb = getSupabase();
  if (!sb || !photoId) return false;
  try {
    const meta = {
      entityType: 'gallery',
      entityId: photoId,
      action: 'delete',
      payload: { id: photoId },
      summary: `Suppression photo ${photoId}`
    };
    const gate = await checkAutonomyWriteGate(meta);
    if (!gate.allowDirect) return !!gate.queued;
    const { error } = await sb.from('gallery').delete().eq('id', photoId);
    if (error) {
      console.error('[Supabase] deleteGallery error:', error);
      return false;
    }
    await finalizeSilverRandomQc(gate, meta);
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('gallery', 'delete', photoId, photoId);
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteGallery exception:', e);
    return false;
  }
}

/* =========================================================================
   2b. CHAT EN LIGNE ÉQUIPE & COMMUNAUTÉ (team_chat avec repli sur table news)
   ========================================================================= */

let _useTeamChatFallbackTable = false;

function parseChatMetaFromBadgeColor(raw) {
  if (!raw || typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return {};
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function serializeChatMetaForBadgeColor(msg) {
  return JSON.stringify({
    resolvedAt: msg.resolvedAt || null,
    archived: !!msg.archived,
    archivedAt: msg.archivedAt || null
  });
}

function mapNewsRowToChatMsg(row) {
  const meta = parseChatMetaFromBadgeColor(row.badgeColor);
  const status = row.summary || 'Nouveau';
  const createdAt = row.date || row.created_at || new Date().toISOString();
  const resolvedAt = meta.resolvedAt || (status === 'Traité' ? (row.updated_at || createdAt) : null);
  return {
    id: row.id,
    author: row.author || 'Visiteur',
    category: row.badge || 'Suggestion',
    vehicleRef: (row.title && row.title !== (row.badge || '')) ? row.title : '',
    message: row.content || '',
    photoUrl: row.image || '',
    status,
    resolvedAt,
    archived: !!meta.archived,
    archivedAt: meta.archivedAt || null,
    createdAt
  };
}

async function fetchTeamChatFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  if (!_useTeamChatFallbackTable) {
    try {
      const { data, error } = await sb
        .from('team_chat')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(250);
      if (!error && Array.isArray(data)) {
        return data.map(r => {
          const status = r.status || 'Nouveau';
          const createdAt = r.created_at || new Date().toISOString();
          return {
            id: r.id,
            author: r.author || 'Visiteur',
            category: r.category || 'Suggestion',
            vehicleRef: r.vehicleRef || '',
            message: r.message || '',
            photoUrl: r.photoUrl || '',
            status,
            resolvedAt: r.resolvedAt || (status === 'Traité' ? createdAt : null),
            archived: !!r.archived,
            archivedAt: r.archivedAt || null,
            createdAt
          };
        });
      }
      _useTeamChatFallbackTable = true;
    } catch (e) {
      _useTeamChatFallbackTable = true;
    }
  }
  try {
    const { data, error } = await sb
      .from('news')
      .select('*')
      .eq('category', '__team_chat__')
      .order('date', { ascending: false })
      .limit(250);
    if (error) return null;
    return Array.isArray(data) ? data.map(mapNewsRowToChatMsg) : [];
  } catch (err) {
    console.warn('[Supabase] fetchTeamChat exception:', err);
    return null;
  }
}

async function saveTeamChatMessageToSupabase(msg) {
  const sb = getSupabase();
  if (!sb || !msg) return false;
  if (!_useTeamChatFallbackTable) {
    try {
      const payload = {
        id: String(msg.id),
        author: String(msg.author || 'Visiteur'),
        category: String(msg.category || 'Suggestion'),
        vehicleRef: msg.vehicleRef || null,
        message: String(msg.message || ''),
        photoUrl: msg.photoUrl || null,
        status: msg.status || 'Nouveau',
        resolvedAt: msg.resolvedAt || null,
        archived: !!msg.archived,
        archivedAt: msg.archivedAt || null,
        created_at: msg.createdAt || new Date().toISOString()
      };
      const { error } = await sb.from('team_chat').upsert(payload, { onConflict: 'id' });
      if (!error) return true;
      _useTeamChatFallbackTable = true;
    } catch (e) {
      _useTeamChatFallbackTable = true;
    }
  }
  try {
    const fallbackPayload = {
      id: String(msg.id),
      title: String(msg.vehicleRef || msg.category || 'Message'),
      date: msg.createdAt || new Date().toISOString(),
      category: '__team_chat__',
      badge: String(msg.category || 'Suggestion'),
      badgeColor: serializeChatMetaForBadgeColor(msg),
      author: String(msg.author || 'Visiteur'),
      summary: msg.status || 'Nouveau',
      content: String(msg.message || ''),
      image: msg.photoUrl || null,
      updated_at: msg.resolvedAt || msg.archivedAt || msg.createdAt || new Date().toISOString()
    };
    const { error } = await sb.from('news').upsert(fallbackPayload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveTeamChat fallback error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase] saveTeamChat exception:', err);
    return false;
  }
}

async function deleteTeamChatMessageFromSupabase(msgId) {
  const sb = getSupabase();
  if (!sb || !msgId) return false;
  if (!_useTeamChatFallbackTable) {
    try {
      const { error } = await sb.from('team_chat').delete().eq('id', msgId);
      if (!error) return true;
    } catch (e) {}
  }
  try {
    const { error } = await sb.from('news').delete().eq('id', msgId);
    return !error;
  } catch (err) {
    return false;
  }
}

/* =========================================================================
   2c. COMPTES PERSONNEL & DROITS D'ACCÈS (STOCKÉS DANS SUPABASE)
   ========================================================================= */

async function fetchAdminConfigFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('news')
      .select('id, content, updated_at')
      .in('id', ['__admin_accounts__', '__admin_roles__']);
    if (error || !Array.isArray(data)) {
      if (error) console.warn('[Supabase] fetchAdminConfig error:', error.message);
      return null;
    }
    const result = { accounts: null, roles: null };
    data.forEach(row => {
      if (!row || !row.content) return;
      try {
        const parsed = JSON.parse(row.content);
        if (row.id === '__admin_accounts__' && Array.isArray(parsed)) {
          result.accounts = parsed;
        } else if (row.id === '__admin_roles__' && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          result.roles = parsed;
        }
      } catch (parseErr) {
        console.warn('[Supabase] parse admin config error:', parseErr);
      }
    });
    return result;
  } catch (err) {
    console.warn('[Supabase] fetchAdminConfig exception:', err);
    return null;
  }
}

async function saveAdminAccountsToSupabase(accounts) {
  const sb = getSupabase();
  if (!sb || !Array.isArray(accounts)) return false;
  try {
    const payload = {
      id: '__admin_accounts__',
      title: 'Configuration Comptes Personnel',
      date: '1970-01-01',
      category: '__admin_config__',
      badge: 'accounts',
      badgeColor: '#059669',
      author: 'Système',
      summary: 'Comptes administrateurs et personnel',
      content: JSON.stringify(accounts),
      image: null,
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveAdminAccounts error:', error);
      return false;
    }
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('news', 'upsert', '__admin_accounts__', 'Comptes personnel');
    }
    return true;
  } catch (err) {
    console.error('[Supabase] saveAdminAccounts exception:', err);
    return false;
  }
}

async function saveRolesPermissionsToSupabase(rolesMap) {
  const sb = getSupabase();
  if (!sb || !rolesMap || typeof rolesMap !== 'object') return false;
  try {
    const payload = {
      id: '__admin_roles__',
      title: 'Configuration Droits et Rôles',
      date: '1970-01-01',
      category: '__admin_config__',
      badge: 'roles',
      badgeColor: '#059669',
      author: 'Système',
      summary: 'Droits d\'accès par rôle',
      content: JSON.stringify(rolesMap),
      image: null,
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveRolesPermissions error:', error);
      return false;
    }
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('news', 'upsert', '__admin_roles__', 'Droits et rôles');
    }
    return true;
  } catch (err) {
    console.error('[Supabase] saveRolesPermissions exception:', err);
    return false;
  }
}

async function fetchAdminAuditLogFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('news')
      .select('id, content, updated_at')
      .eq('id', '__admin_audit_log__')
      .maybeSingle();
    if (error || !data || !data.content) return [];
    const parsed = JSON.parse(data.content);
    return Array.isArray(parsed) ? sanitizeObjectMojibake(parsed) : [];
  } catch (err) {
    console.warn('[Supabase] fetchAdminAuditLog exception:', err);
    return null;
  }
}

async function saveAdminAuditLogToSupabase(entries) {
  const sb = getSupabase();
  if (!sb || !Array.isArray(entries)) return false;
  try {
    const trimmed = entries.slice(0, 350);
    const payload = {
      id: '__admin_audit_log__',
      title: 'Journal Historique des Modifications',
      date: '1970-01-01',
      category: '__admin_config__',
      badge: 'audit_log',
      badgeColor: '#059669',
      author: 'Système',
      summary: 'Historique des actions du personnel',
      content: JSON.stringify(trimmed),
      image: null,
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveAdminAuditLog error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase] saveAdminAuditLog exception:', err);
    return false;
  }
}

let _lastLinesDisplayConfigUpdatedAt = '';

async function fetchLinesDisplayConfigFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('news')
      .select('id, content, updated_at')
      .eq('id', '__lines_display_config__')
      .maybeSingle();
    if (error || !data || !data.content) return null;
    if (data.updated_at) _lastLinesDisplayConfigUpdatedAt = String(data.updated_at);
    const parsed = JSON.parse(data.content);
    return (parsed && typeof parsed === 'object') ? sanitizeObjectMojibake(parsed) : null;
  } catch (err) {
    console.warn('[Supabase] fetchLinesDisplayConfig exception:', err);
    return null;
  }
}

async function saveLinesDisplayConfigToSupabase(cfg) {
  if (!requireClientAdminWrite('saveLinesDisplayConfig')) return false;
  const sb = getSupabase();
  if (!sb || !cfg || typeof cfg !== 'object') return false;
  try {
    const payload = {
      id: '__lines_display_config__',
      title: 'Configuration Affichage Lignes',
      date: '1970-01-01',
      category: '__admin_config__',
      badge: 'lines_display',
      badgeColor: '#059669',
      author: 'Système',
      summary: 'Configuration des filtres et de l\'affichage des lignes',
      content: JSON.stringify(cfg),
      image: null,
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveLinesDisplayConfig error:', error);
      return false;
    }
    if (typeof broadcastCollabChange === 'function') {
      broadcastCollabChange('news', 'upsert', '__lines_display_config__', 'Affichage des lignes');
    }
    return true;
  } catch (err) {
    console.error('[Supabase] saveLinesDisplayConfig exception:', err);
    return false;
  }
}

/* =========================================================================
   3. TRANSFERT TOTAL SÉCURISÉ VERS SUPABASE (FUSION ANTI-ÉCRASEMENT)
   ========================================================================= */

async function fetchRemoteUpdatedAtMap(table) {
  const sb = getSupabase();
  const map = new Map();
  if (!sb) return map;
  try {
    const { data, error } = await sb.from(table).select('id, updated_at').range(0, 9999);
    if (!error && Array.isArray(data)) {
      data.forEach(r => {
        if (r && r.id) map.set(String(r.id), r.updated_at || '');
      });
    }
  } catch (e) {}
  return map;
}

function isRemoteStrictlyNewer(remoteIso, localIso, toleranceMs = 1500) {
  if (!remoteIso) return false;
  const rMs = Date.parse(remoteIso);
  if (!Number.isFinite(rMs)) return false;
  if (!localIso) return true;
  const lMs = Date.parse(localIso);
  if (!Number.isFinite(lMs)) return true;
  return rMs > (lMs + toleranceMs);
}

function estimateRowPayloadBytes(row) {
  try {
    return JSON.stringify(row).length;
  } catch (e) {
    return 1024;
  }
}

function buildAdaptiveBatches(rows, maxRows = 20, maxBytes = 350 * 1024) {
  const batches = [];
  let current = [];
  let currentBytes = 0;
  for (const row of rows) {
    const rowBytes = estimateRowPayloadBytes(row);
    if (current.length > 0 && (current.length >= maxRows || currentBytes + rowBytes > maxBytes)) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(row);
    currentBytes += rowBytes;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function isStatementTimeoutError(error) {
  const msg = String(error && error.message || '').toLowerCase();
  const code = String(error && error.code || '');
  return code === '57014' || msg.includes('statement timeout') || msg.includes('canceling statement');
}

async function upsertRowsWithRetry(sb, table, batch, label) {
  const { error } = await sb.from(table).upsert(batch, { onConflict: 'id' });
  if (!error) return batch.length;

  if (isStatementTimeoutError(error)) {
    if (batch.length > 1) {
      const mid = Math.ceil(batch.length / 2);
      const first = await upsertRowsWithRetry(sb, table, batch.slice(0, mid), label);
      const second = await upsertRowsWithRetry(sb, table, batch.slice(mid), label);
      return first + second;
    }
    // Une seule ligne trop lourde ou timeout passager : 1 nouvelle tentative
    await new Promise(r => setTimeout(r, 400));
    const retry = await sb.from(table).upsert(batch, { onConflict: 'id' });
    if (!retry.error) return 1;
    const item = batch[0] || {};
    const itemInfo = item.id ? ` (id: ${item.id}${item.title ? `, "${item.title}"` : ''})` : '';
    throw new Error(`Erreur insertion ${label}${itemInfo}: ${retry.error.message} — l'image/entrée est probablement trop volumineuse pour le délai Supabase.`);
  }

  throw new Error(`Erreur insertion ${label}: ${error.message}`);
}

async function upsertRowsInChunks(sb, table, rows, options = {}) {
  const {
    label = table,
    maxRows = 25,
    maxBytes = 350 * 1024,
    onBatchDone = null
  } = options;
  if (!Array.isArray(rows) || rows.length === 0) return 0;

  const batches = buildAdaptiveBatches(rows, maxRows, maxBytes);
  let done = 0;
  for (const batch of batches) {
    done += await upsertRowsWithRetry(sb, table, batch, label);
    if (typeof onBatchDone === 'function') {
      onBatchDone(done, rows.length);
    }
  }
  return done;
}

async function transferAllDataToSupabase(onProgress, options = {}) {
  const sb = getSupabase();
  if (!sb) {
    throw new Error("Client Supabase non initialisé. Vérifiez la connexion Internet.");
  }

  const safeMerge = options.safeMerge !== false;
  const report = {
    vehicles: 0,
    lines: 0,
    news: 0,
    movements: 0,
    gallery: 0,
    skippedNewer: 0
  };

  if (typeof onProgress === 'function') onProgress("Vérification et transfert de la flotte de bus...", 10);

  // 1. Transfert Véhicules (lots adaptatifs, protection des fiches plus récentes sur le serveur)
  if (typeof fleetData !== 'undefined' && Array.isArray(fleetData) && fleetData.length > 0) {
    const remoteVehMap = safeMerge ? await fetchRemoteUpdatedAtMap('vehicles') : new Map();
    const vehiclesToPush = fleetData
      .filter(v => {
        if (!v) return false;
        if (!safeMerge) return true;
        const remoteAt = remoteVehMap.get(String(v.id || `bus_${v.number}`));
        if (isRemoteStrictlyNewer(remoteAt, v.updated_at || v.updatedAt)) {
          report.skippedNewer++;
          return false;
        }
        return true;
      })
      .map(sanitizeVehicleForSupabase)
      .filter(Boolean);
    report.vehicles = await upsertRowsInChunks(sb, 'vehicles', vehiclesToPush, {
      label: 'flotte',
      maxRows: 40,
      maxBytes: 350 * 1024,
      onBatchDone: (done, total) => {
        if (typeof onProgress === 'function') {
          const pct = 10 + Math.round((done / Math.max(1, total)) * 40);
          onProgress(`Flotte: ${done}/${total} véhicules...`, pct);
        }
      }
    });
  }

  // 2. Transfert Lignes (lots adaptatifs)
  if (typeof onProgress === 'function') onProgress("Transfert des lignes & plans...", 55);
  if (typeof linesData !== 'undefined' && Array.isArray(linesData) && linesData.length > 0) {
    const remoteLineMap = safeMerge ? await fetchRemoteUpdatedAtMap('lines') : new Map();
    const linesToPush = linesData
      .filter(l => {
        if (!l) return false;
        if (!safeMerge) return true;
        const remoteAt = remoteLineMap.get(String(l.id || l.number));
        if (isRemoteStrictlyNewer(remoteAt, l.updated_at || l.updatedAt)) {
          report.skippedNewer++;
          return false;
        }
        return true;
      })
      .map(sanitizeLineForSupabase)
      .filter(Boolean);
    report.lines = await upsertRowsInChunks(sb, 'lines', linesToPush, {
      label: 'lignes',
      maxRows: 20,
      maxBytes: 350 * 1024,
      onBatchDone: (done, total) => {
        if (typeof onProgress === 'function') {
          const pct = 55 + Math.round((done / Math.max(1, total)) * 18);
          onProgress(`Lignes: ${done}/${total}...`, pct);
        }
      }
    });
  }

  // 3. Transfert News (lots adaptatifs)
  if (typeof onProgress === 'function') onProgress("Transfert des actualités...", 75);
  if (typeof newsData !== 'undefined' && Array.isArray(newsData) && newsData.length > 0) {
    const remoteNewsMap = safeMerge ? await fetchRemoteUpdatedAtMap('news') : new Map();
    const cleanNews = newsData
      .filter(n => n && n.category !== '__team_chat__' && n.category !== '__admin_config__' && !String(n.id || '').startsWith('chatmsg-') && !String(n.id || '').startsWith('__admin_'))
      .filter(n => {
        if (!safeMerge) return true;
        const remoteAt = remoteNewsMap.get(String(n.id));
        if (isRemoteStrictlyNewer(remoteAt, n.updated_at || n.updatedAt)) {
          report.skippedNewer++;
          return false;
        }
        return true;
      })
      .map(sanitizeNewsForSupabase)
      .filter(Boolean);
    report.news = await upsertRowsInChunks(sb, 'news', cleanNews, {
      label: 'news',
      maxRows: 10,
      maxBytes: 250 * 1024,
      onBatchDone: (done, total) => {
        if (typeof onProgress === 'function') {
          const pct = 75 + Math.round((done / Math.max(1, total)) * 8);
          onProgress(`Actualités: ${done}/${total}...`, pct);
        }
      }
    });
  }

  // 4. Transfert Mouvements (lots adaptatifs)
  if (typeof onProgress === 'function') onProgress("Transfert des mouvements...", 85);
  if (typeof movementsData !== 'undefined' && Array.isArray(movementsData) && movementsData.length > 0) {
    const remoteMovMap = safeMerge ? await fetchRemoteUpdatedAtMap('movements') : new Map();
    const movsToPush = movementsData.filter(m => {
      if (!m) return false;
      if (!safeMerge) return true;
      const remoteAt = remoteMovMap.get(String(m.id));
      if (isRemoteStrictlyNewer(remoteAt, m.updated_at || m.updatedAt)) {
        report.skippedNewer++;
        return false;
      }
      return true;
    });
    report.movements = await upsertRowsInChunks(sb, 'movements', movsToPush, {
      label: 'mouvements',
      maxRows: 25,
      maxBytes: 300 * 1024
    });
  }

  // 5. Transfert Galerie (petits lots adaptatifs pour éviter le statement timeout Supabase)
  if (typeof onProgress === 'function') onProgress("Transfert de la galerie photo...", 90);
  if (typeof galleryData !== 'undefined' && Array.isArray(galleryData) && galleryData.length > 0) {
    const remoteGalMap = safeMerge ? await fetchRemoteUpdatedAtMap('gallery') : new Map();
    const cleanGallery = galleryData
      .filter(p => {
        if (!p) return false;
        if (!safeMerge) return true;
        const remoteAt = remoteGalMap.get(String(p.id));
        if (isRemoteStrictlyNewer(remoteAt, p.updated_at || p.updatedAt)) {
          report.skippedNewer++;
          return false;
        }
        return true;
      })
      .map(sanitizeGalleryForSupabase)
      .filter(Boolean);
    report.gallery = await upsertRowsInChunks(sb, 'gallery', cleanGallery, {
      label: 'galerie',
      maxRows: 5,
      maxBytes: 200 * 1024,
      onBatchDone: (done, total) => {
        if (typeof onProgress === 'function') {
          const pct = 90 + Math.round((done / Math.max(1, total)) * 6);
          onProgress(`Galerie: ${done}/${total} photos...`, pct);
        }
      }
    });
  }

  if (safeMerge) {
    if (typeof onProgress === 'function') onProgress("Récupération des dernières modifications des collègues...", 97);
    await refreshAllFromSupabase({ silent: true });
  }
  broadcastCollabChange('all', 'bulk_sync', 'all', 'Synchronisation globale');

  if (typeof onProgress === 'function') onProgress("Synchronisation terminée avec succès !", 100);
  return report;
}

/* =========================================================================
   4. SYNCHRONISATION TEMPS RÉEL MULTI-UTILISATEURS & ANTI-CONFLIT
   ========================================================================= */

const _collabClientId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let _collabChannel = null;
let _collabRealtimeConnected = false;
let _collabPollingTimer = null;
let _collabPollInProgress = false;
let _lastCollabToastAt = 0;

const _collabEditingSession = {
  vehicles: { id: null, loadedAt: null },
  lines: { id: null, loadedAt: null },
  gallery: { id: null, loadedAt: null },
  news: { id: null, loadedAt: null }
};

function setCollabEditingSession(table, id, loadedAt) {
  if (!_collabEditingSession[table]) return;
  _collabEditingSession[table] = {
    id: id ? String(id) : null,
    loadedAt: loadedAt || null
  };
}

function clearCollabEditingSession(table) {
  if (!table) {
    Object.keys(_collabEditingSession).forEach(k => {
      _collabEditingSession[k] = { id: null, loadedAt: null };
    });
    return;
  }
  if (_collabEditingSession[table]) {
    _collabEditingSession[table] = { id: null, loadedAt: null };
  }
}

function getCollabSyncStatus() {
  return {
    connected: _collabRealtimeConnected,
    clientId: _collabClientId
  };
}

function notifyCollabToast(message, visitorMessage = '') {
  const now = Date.now();
  if (now - _lastCollabToastAt < 2500) return;
  const isStaff = (typeof isAdminAuthenticated === 'function' && isAdminAuthenticated());
  const finalMsg = isStaff ? message : visitorMessage;
  if (!finalMsg) return;
  _lastCollabToastAt = now;
  if (typeof showToast === 'function') {
    showToast(finalMsg);
  }
}

function broadcastCollabChange(table, action, id, label = '') {
  if (!_collabChannel || !_collabRealtimeConnected) return;
  try {
    const by = (typeof getAdminUsername === 'function' && getAdminUsername()) ? getAdminUsername() : 'Personnel';
    _collabChannel.send({
      type: 'broadcast',
      event: 'data_change',
      payload: {
        clientId: _collabClientId,
        table,
        action,
        id: String(id || ''),
        label: String(label || ''),
        by,
        at: new Date().toISOString()
      }
    });
  } catch (e) {}
}

async function checkSupabaseEditConflict(table, id) {
  const sb = getSupabase();
  const sess = _collabEditingSession[table];
  if (!sb || !id || !sess || String(sess.id) !== String(id) || !sess.loadedAt) {
    return { ok: true };
  }
  try {
    const { data, error } = await sb.from(table).select('updated_at').eq('id', String(id)).maybeSingle();
    if (error || !data || !data.updated_at) return { ok: true };
    if (isRemoteStrictlyNewer(data.updated_at, sess.loadedAt, 1500)) {
      const formattedTime = new Date(data.updated_at).toLocaleString('fr-FR');
      const overwrite = confirm(
        `⚠️ Conflit d'édition détecté !\n\n` +
        `Cette fiche a déjà été modifiée sur Supabase par un autre membre (à ${formattedTime}) pendant que vous l'éditiez.\n\n` +
        `• Cliquez sur OK pour ÉCRASER la version du serveur avec la vôtre.\n` +
        `• Cliquez sur Annuler pour annuler l'envoi, conserver son travail et recharger la dernière version.`
      );
      if (!overwrite) {
        await syncSingleRowFromSupabase(table, id, { silent: true });
        return { ok: false, cancelled: true };
      }
    }
    return { ok: true };
  } catch (e) {
    return { ok: true };
  }
}

function applySyncedVehicleRow(rawRow) {
  if (!rawRow || typeof fleetData === 'undefined' || !Array.isArray(fleetData)) return false;
  const clean = typeof hydrateVehicleTechSpecs === 'function'
    ? hydrateVehicleTechSpecs(sanitizeObjectMojibake(rawRow))
    : sanitizeObjectMojibake(rawRow);
  const idx = fleetData.findIndex(v => v && (String(v.id) === String(clean.id) || String(v.number) === String(clean.number)));
  if (idx !== -1) {
    fleetData[idx] = { ...fleetData[idx], ...clean };
  } else {
    fleetData.unshift(clean);
  }
  safeCacheJsonToLocalStorage('histo14_fleet_data', fleetData);
  return true;
}

function applySyncedLineRow(rawRow) {
  if (!rawRow || typeof linesData === 'undefined' || !Array.isArray(linesData)) return false;
  const clean = hydrateLineRowFromSupabase(rawRow);
  const idx = linesData.findIndex(l => l && String(l.id) === String(clean.id));
  if (idx !== -1) {
    linesData[idx] = { ...linesData[idx], ...clean };
  } else {
    linesData.push(clean);
  }
  safeCacheJsonToLocalStorage('histo14_lines_data_v3', linesData);
  return true;
}

function applySyncedGalleryRow(rawRow) {
  if (!rawRow || typeof galleryData === 'undefined' || !Array.isArray(galleryData)) return false;
  const clean = hydrateGalleryPhoto(rawRow);
  const idx = galleryData.findIndex(p => p && String(p.id) === String(clean.id));
  if (idx !== -1) {
    galleryData[idx] = clean;
  } else {
    galleryData.unshift(clean);
  }
  safeCacheJsonToLocalStorage('histo14_gallery_data', galleryData);
  return true;
}

function applySyncedNewsRow(rawRow) {
  if (!rawRow) return false;
  const clean = sanitizeObjectMojibake(rawRow);
  if (clean.id === '__admin_accounts__' || clean.id === '__admin_roles__') {
    if (typeof syncAdminConfigFromSupabase === 'function') {
      syncAdminConfigFromSupabase().then(() => {
        if (typeof updateAdminUI === 'function') updateAdminUI();
      });
    }
    return false;
  }
  if (clean.id === '__lines_display_config__') {
    if (typeof fetchLinesDisplayConfigFromSupabase === 'function' && typeof saveLinesDisplayConfig === 'function') {
      fetchLinesDisplayConfigFromSupabase().then(cfg => {
        if (cfg) {
          saveLinesDisplayConfig(cfg, false);
          if (typeof renderLines === 'function') renderLines();
        }
      });
    }
    return false;
  }
  if (clean.category === '__team_chat__' || String(clean.id || '').startsWith('chatmsg-')) {
    if (typeof loadTeamChat === 'function') loadTeamChat();
    return false;
  }
  if (clean.category === '__admin_config__' || String(clean.id || '').startsWith('__admin_')) return false;
  if (typeof newsData === 'undefined' || !Array.isArray(newsData)) return false;
  const idx = newsData.findIndex(n => n && String(n.id) === String(clean.id));
  if (idx !== -1) newsData[idx] = clean;
  else newsData.unshift(clean);
  safeCacheJsonToLocalStorage('histo14_news_data', newsData);
  return true;
}

function applySyncedMovementRow(rawRow) {
  if (!rawRow || typeof movementsData === 'undefined' || !Array.isArray(movementsData)) return false;
  const clean = sanitizeObjectMojibake(rawRow);
  const idx = movementsData.findIndex(m => m && String(m.id) === String(clean.id));
  if (idx !== -1) movementsData[idx] = clean;
  else movementsData.unshift(clean);
  safeCacheJsonToLocalStorage('histo14_movements_data', movementsData);
  return true;
}

function refreshUiAfterRemoteTableUpdate(table, changedId = null, meta = {}) {
  const adminModalOpen = (() => {
    const m = document.getElementById('admin-modal');
    return m && !m.classList.contains('hidden');
  })();

  if (table === 'vehicles') {
    if (typeof updateFleetStats === 'function') updateFleetStats();
    if (typeof updateNetworkCardCounts === 'function') updateNetworkCardCounts();
    if (typeof populateDynamicNetworkFilters === 'function') populateDynamicNetworkFilters();
    if (typeof renderFleet === 'function') renderFleet();
    const vModal = document.getElementById('vehicle-modal');
    if (vModal && !vModal.classList.contains('hidden') && vModal.dataset.vehicleId && typeof openVehicleModal === 'function') {
      if (!changedId || String(vModal.dataset.vehicleId) === String(changedId)) {
        openVehicleModal(vModal.dataset.vehicleId);
      }
    }
    if (adminModalOpen && typeof activeAdminTab !== 'undefined' && activeAdminTab === 'vehicle') {
      if (typeof vehicleAdminSubView !== 'undefined' && vehicleAdminSubView === 'list' && typeof renderAdminModalContent === 'function') {
        renderAdminModalContent();
      } else if (changedId && _collabEditingSession.vehicles.id === String(changedId) && !meta.silent) {
        notifyCollabToast(`⚠️ ${meta.by || 'Un collègue'} vient de modifier ce véhicule !`);
        return;
      }
    }
  } else if (table === 'lines') {
    if (typeof renderLines === 'function') renderLines();
    if (adminModalOpen && typeof activeAdminTab !== 'undefined' && activeAdminTab === 'line') {
      if (typeof lineAdminSubView !== 'undefined' && lineAdminSubView === 'list' && typeof renderAdminModalContent === 'function') {
        renderAdminModalContent();
      } else if (changedId && _collabEditingSession.lines.id === String(changedId) && !meta.silent) {
        notifyCollabToast(`⚠️ ${meta.by || 'Un collègue'} vient de modifier cette ligne !`);
        return;
      }
    }
  } else if (table === 'gallery') {
    if (typeof renderGallery === 'function') renderGallery();
    if (adminModalOpen && typeof activeAdminTab !== 'undefined' && activeAdminTab === 'photo') {
      if (typeof editingPhotoId !== 'undefined' && !editingPhotoId && typeof renderAdminModalContent === 'function') {
        renderAdminModalContent();
      } else if (changedId && _collabEditingSession.gallery.id === String(changedId) && !meta.silent) {
        notifyCollabToast(`⚠️ ${meta.by || 'Un collègue'} vient de modifier cette photo !`);
        return;
      }
    }
  } else if (table === 'news') {
    if (typeof renderNews === 'function') renderNews();
    if (adminModalOpen && typeof activeAdminTab !== 'undefined' && activeAdminTab === 'news') {
      if (typeof editingNewsId !== 'undefined' && !editingNewsId && typeof renderAdminModalContent === 'function') {
        renderAdminModalContent();
      } else if (changedId && _collabEditingSession.news.id === String(changedId) && !meta.silent) {
        notifyCollabToast(`⚠️ ${meta.by || 'Un collègue'} vient de modifier cet article !`);
        return;
      }
    }
  } else if (table === 'movements') {
    if (typeof renderMovements === 'function') renderMovements();
    if (adminModalOpen && typeof activeAdminTab !== 'undefined' && activeAdminTab === 'news' && typeof newsAdminSubView !== 'undefined' && newsAdminSubView === 'movements' && typeof renderAdminModalContent === 'function') {
      renderAdminModalContent();
    }
  }

  if (!meta.silent && meta.label) {
    notifyCollabToast(
      `🔄 Mis à jour en direct (${meta.label}${meta.by ? ' par ' + meta.by : ''})`,
      '🔄 Données actualisées en direct'
    );
  }
}

async function syncSingleRowFromSupabase(table, id, meta = {}) {
  const sb = getSupabase();
  if (!sb || !table || !id) return false;
  if (id === '__admin_accounts__' || id === '__admin_roles__') {
    if (typeof syncAdminConfigFromSupabase === 'function') {
      await syncAdminConfigFromSupabase();
      if (typeof updateAdminUI === 'function') updateAdminUI();
    }
    return true;
  }
  if (id === '__lines_display_config__') {
    if (typeof fetchLinesDisplayConfigFromSupabase === 'function' && typeof saveLinesDisplayConfig === 'function') {
      const cfg = await fetchLinesDisplayConfigFromSupabase();
      if (cfg) {
        saveLinesDisplayConfig(cfg, false);
        if (typeof renderLines === 'function') renderLines();
      }
    }
    return true;
  }
  try {
    const { data, error } = await sb.from(table).select('*').eq('id', String(id)).maybeSingle();
    if (error || !data) return false;
    let updated = false;
    if (table === 'vehicles') updated = applySyncedVehicleRow(data);
    else if (table === 'lines') updated = applySyncedLineRow(data);
    else if (table === 'gallery') updated = applySyncedGalleryRow(data);
    else if (table === 'news') updated = applySyncedNewsRow(data);
    else if (table === 'movements') updated = applySyncedMovementRow(data);
    if (updated) {
      refreshUiAfterRemoteTableUpdate(table, id, meta);
    }
    return updated;
  } catch (e) {
    return false;
  }
}

function removeDeletedRowLocally(table, id, meta = {}) {
  if (!table || !id) return;
  const sid = String(id);
  if (table === 'vehicles' && typeof fleetData !== 'undefined' && Array.isArray(fleetData)) {
    fleetData = fleetData.filter(v => v && String(v.id) !== sid && String(v.number) !== sid);
    safeCacheJsonToLocalStorage('histo14_fleet_data', fleetData);
  } else if (table === 'lines' && typeof linesData !== 'undefined' && Array.isArray(linesData)) {
    linesData = linesData.filter(l => l && String(l.id) !== sid && String(l.number) !== sid);
    safeCacheJsonToLocalStorage('histo14_lines_data_v3', linesData);
  } else if (table === 'gallery' && typeof galleryData !== 'undefined' && Array.isArray(galleryData)) {
    galleryData = galleryData.filter(p => p && String(p.id) !== sid);
    safeCacheJsonToLocalStorage('histo14_gallery_data', galleryData);
  } else if (table === 'news' && typeof newsData !== 'undefined' && Array.isArray(newsData)) {
    newsData = newsData.filter(n => n && String(n.id) !== sid);
    safeCacheJsonToLocalStorage('histo14_news_data', newsData);
  } else if (table === 'movements' && typeof movementsData !== 'undefined' && Array.isArray(movementsData)) {
    movementsData = movementsData.filter(m => m && String(m.id) !== sid);
    safeCacheJsonToLocalStorage('histo14_movements_data', movementsData);
  }
  refreshUiAfterRemoteTableUpdate(table, id, { ...meta, silent: true });
}

async function pollSupabaseNewerChanges() {
  const sb = getSupabase();
  if (!sb || _collabPollInProgress || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
  _collabPollInProgress = true;
  try {
    const checks = [
      { table: 'vehicles', list: typeof fleetData !== 'undefined' ? fleetData : [] },
      { table: 'lines', list: typeof linesData !== 'undefined' ? linesData : [] },
      { table: 'gallery', list: typeof galleryData !== 'undefined' ? galleryData : [] },
      { table: 'news', list: typeof newsData !== 'undefined' ? newsData : [] },
      { table: 'movements', list: typeof movementsData !== 'undefined' ? movementsData : [] }
    ];
    for (const c of checks) {
      const localList = Array.isArray(c.list) ? c.list : [];
      const localMap = new Map();
      localList.forEach(item => {
        if (item && item.id) localMap.set(String(item.id), item.updated_at || item.updatedAt || '');
      });
      const remoteMap = await fetchRemoteUpdatedAtMap(c.table);
      if (remoteMap.size === 0) continue;
      const changedIds = [];
      let linesDisplayConfigChanged = false;
      remoteMap.forEach((remoteAt, rid) => {
        if (c.table === 'news') {
          if (rid === '__lines_display_config__') {
            if (remoteAt && isRemoteStrictlyNewer(remoteAt, _lastLinesDisplayConfigUpdatedAt, 1500)) {
              linesDisplayConfigChanged = true;
            }
            return;
          }
          if (rid.startsWith('__') || rid.startsWith('chatmsg-')) return;
        }
        if (!localMap.has(rid) || isRemoteStrictlyNewer(remoteAt, localMap.get(rid), 1500)) {
          changedIds.push(rid);
        }
      });
      const deletedIds = [];
      localMap.forEach((_, lid) => {
        if (c.table === 'news' && (lid.startsWith('__') || lid.startsWith('chatmsg-'))) return;
        if (!remoteMap.has(lid)) deletedIds.push(lid);
      });
      if (linesDisplayConfigChanged) {
        await syncSingleRowFromSupabase('news', '__lines_display_config__', { silent: true });
      }
      if (deletedIds.length > 0) {
        deletedIds.forEach(did => removeDeletedRowLocally(c.table, did, { silent: true }));
      }
      if (changedIds.length > 0) {
        if (changedIds.length <= 8) {
          for (const rid of changedIds) {
            await syncSingleRowFromSupabase(c.table, rid, { silent: true });
          }
        } else {
          await refreshSingleTableFromSupabase(c.table);
        }
        refreshUiAfterRemoteTableUpdate(c.table, changedIds.length === 1 ? changedIds[0] : null, { silent: false, label: `${changedIds.length} modif(s)` });
      } else if (deletedIds.length > 0) {
        refreshUiAfterRemoteTableUpdate(c.table, null, { silent: false, label: `${deletedIds.length} suppression(s)` });
      }
    }
  } catch (e) {
  } finally {
    _collabPollInProgress = false;
  }
}

async function refreshSingleTableFromSupabase(table) {
  if (table === 'vehicles' && typeof fetchFleetFromSupabase === 'function') {
    const data = await fetchFleetFromSupabase();
    if (Array.isArray(data) && data.length > 0) {
      fleetData = typeof hydrateVehicleTechSpecs === 'function' ? data.map(hydrateVehicleTechSpecs) : data;
      safeCacheJsonToLocalStorage('histo14_fleet_data', fleetData);
      refreshUiAfterRemoteTableUpdate('vehicles', null, { silent: true });
    }
  } else if (table === 'lines' && typeof fetchLinesFromSupabase === 'function') {
    const data = await fetchLinesFromSupabase();
    if (Array.isArray(data) && data.length > 0) {
      linesData = typeof sortLinesByOrder === 'function' ? sortLinesByOrder(data) : data;
      safeCacheJsonToLocalStorage('histo14_lines_data_v3', linesData);
      refreshUiAfterRemoteTableUpdate('lines', null, { silent: true });
    }
  } else if (table === 'gallery' && typeof fetchGalleryFromSupabase === 'function') {
    const data = await fetchGalleryFromSupabase();
    if (Array.isArray(data)) {
      galleryData = data;
      safeCacheJsonToLocalStorage('histo14_gallery_data', galleryData);
      refreshUiAfterRemoteTableUpdate('gallery', null, { silent: true });
    }
  } else if (table === 'news' && typeof fetchNewsFromSupabase === 'function') {
    const data = await fetchNewsFromSupabase();
    if (Array.isArray(data)) {
      newsData = typeof isChatInternalNewsRow === 'function' ? data.filter(n => !isChatInternalNewsRow(n)) : data;
      safeCacheJsonToLocalStorage('histo14_news_data', newsData);
      refreshUiAfterRemoteTableUpdate('news', null, { silent: true });
    }
  } else if (table === 'movements' && typeof fetchMovementsFromSupabase === 'function') {
    const data = await fetchMovementsFromSupabase();
    if (Array.isArray(data)) {
      movementsData = data;
      safeCacheJsonToLocalStorage('histo14_movements_data', movementsData);
      refreshUiAfterRemoteTableUpdate('movements', null, { silent: true });
    }
  }
}

async function refreshAllFromSupabase(options = {}) {
  const silent = !!options.silent;
  try {
    await Promise.all([
      refreshSingleTableFromSupabase('vehicles'),
      refreshSingleTableFromSupabase('lines'),
      refreshSingleTableFromSupabase('gallery'),
      refreshSingleTableFromSupabase('news'),
      refreshSingleTableFromSupabase('movements'),
      typeof syncAdminConfigFromSupabase === 'function' ? syncAdminConfigFromSupabase() : Promise.resolve()
    ]);
    const modal = document.getElementById('admin-modal');
    if (modal && !modal.classList.contains('hidden') && typeof renderAdminModalContent === 'function') {
      const isFormOpen = (typeof activeAdminTab !== 'undefined') && (
        (activeAdminTab === 'vehicle' && vehicleAdminSubView === 'form') ||
        (activeAdminTab === 'line' && lineAdminSubView === 'form') ||
        (activeAdminTab === 'photo' && !!editingPhotoId) ||
        (activeAdminTab === 'news' && !!editingNewsId)
      );
      if (!isFormOpen) renderAdminModalContent();
    }
    if (!silent && typeof showToast === 'function') {
      showToast('✅ Données actualisées depuis Supabase !');
    }
    return true;
  } catch (e) {
    if (!silent && typeof showToast === 'function') {
      showToast('❌ Impossible d\'actualiser depuis Supabase.');
    }
    return false;
  }
}

function initSupabaseRealtimeCollab() {
  const sb = getSupabase();
  if (!sb) return;
  if (_collabChannel) return;
  try {
    const channel = sb.channel('tc-normandie-collab-sync', {
      config: { broadcast: { self: false } }
    });

    channel.on('broadcast', { event: 'data_change' }, async ({ payload }) => {
      if (!payload || payload.clientId === _collabClientId) return;
      const { table, action, id, label, by } = payload;
      if (table === 'all' || action === 'bulk_sync') {
        await refreshAllFromSupabase({ silent: true });
        notifyCollabToast(
          `🔄 Synchronisation reçue (${by || 'Collègue'})`,
          '🔄 Données actualisées en direct'
        );
        return;
      }
      if (id === '__lines_display_config__' || String(id || '').startsWith('__admin_')) {
        await syncSingleRowFromSupabase(table, id, { silent: true });
        return;
      }
      if (action === 'delete' && id) {
        removeDeletedRowLocally(table, id, { by, label });
      } else if (id) {
        await syncSingleRowFromSupabase(table, id, { by, label });
      }
    });

    channel.on('postgres_changes', { event: '*', schema: 'public' }, (pgPayload) => {
      if (!pgPayload || !pgPayload.table) return;
      const table = pgPayload.table;
      if (!['vehicles', 'lines', 'gallery', 'news', 'movements'].includes(table)) return;
      if (pgPayload.eventType === 'DELETE' && pgPayload.old && pgPayload.old.id) {
        removeDeletedRowLocally(table, pgPayload.old.id, { silent: true });
      } else if (pgPayload.new) {
        if (table === 'vehicles') applySyncedVehicleRow(pgPayload.new);
        else if (table === 'lines') applySyncedLineRow(pgPayload.new);
        else if (table === 'gallery') applySyncedGalleryRow(pgPayload.new);
        else if (table === 'news') applySyncedNewsRow(pgPayload.new);
        else if (table === 'movements') applySyncedMovementRow(pgPayload.new);
        refreshUiAfterRemoteTableUpdate(table, pgPayload.new.id, { silent: true });
      }
    });

    channel.subscribe((status) => {
      _collabRealtimeConnected = (status === 'SUBSCRIBED');
      const pill = document.getElementById('adm-realtime-status-pill');
      if (pill) {
        pill.innerHTML = _collabRealtimeConnected
          ? '<span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span><span>Temps réel actif</span>'
          : '<span class="w-2 h-2 rounded-full bg-amber-400"></span><span>Synchro auto</span>';
      }
    });

    _collabChannel = channel;
    if (!_collabPollingTimer) {
      _collabPollingTimer = setInterval(pollSupabaseNewerChanges, 25000);
    }
  } catch (e) {
    console.warn('[Supabase] Realtime collab init error:', e);
  }
}
