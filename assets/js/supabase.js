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
  if (typeof str !== 'string' || !str || !/[\u00C2\u00C3\u00E2\u00F0]/.test(str) || !_UTF8_STRICT_DECODER) {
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

async function fetchFleetFromSupabase() {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb
      .from('vehicles')
      .select('*')
      .range(0, 9999);
    if (error) {
      console.warn('[Supabase] fetchFleet error:', error.message);
      return null;
    }
    return Array.isArray(data) ? data.map(sanitizeObjectMojibake) : data;
  } catch (err) {
    console.warn('[Supabase] fetchFleet exception:', err);
    return null;
  }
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
    return Array.isArray(data) ? data.map(sanitizeObjectMojibake) : data;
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
  const def = { location: '', network: '', line: '', lineBg: '', lineText: '#FFFFFF', info: '', showLineInGallery: false };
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
          showLineInGallery: !!(p.sl || p.showLineInGallery)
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
  if (!net && !ln && !bg && !inf && !sl) return loc;
  const compact = {};
  if (loc) compact.loc = loc;
  if (net) compact.net = net;
  if (ln) compact.ln = ln;
  if (bg) compact.bg = bg;
  if (bg && fg && fg !== '#FFFFFF') compact.fg = fg;
  if (inf) compact.inf = inf;
  if (sl) compact.sl = 1;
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
    showLineInGallery: clean.showLineInGallery !== undefined ? !!clean.showLineInGallery : parsed.showLineInGallery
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
    showLineInGallery: p.showLineInGallery !== undefined ? !!p.showLineInGallery : parsed.showLineInGallery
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

async function saveVehicleToSupabase(vehicle) {
  const sb = getSupabase();
  if (!sb || !vehicle) return false;
  try {
    const payload = sanitizeVehicleForSupabase(vehicle);
    const { error } = await sb.from('vehicles').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveVehicle error:', error);
      return false;
    }
    console.log(`[Supabase] Véhicule n°${vehicle.number} synchronisé.`);
    return true;
  } catch (e) {
    console.error('[Supabase] saveVehicle exception:', e);
    return false;
  }
}

async function deleteVehicleFromSupabase(vehicleId) {
  const sb = getSupabase();
  if (!sb || !vehicleId) return false;
  try {
    const { error } = await sb.from('vehicles').delete().or(`id.eq.${vehicleId},number.eq.${vehicleId}`);
    if (error) {
      console.error('[Supabase] deleteVehicle error:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteVehicle exception:', e);
    return false;
  }
}

async function saveLineToSupabase(line) {
  const sb = getSupabase();
  if (!sb || !line) return false;
  try {
    const payload = sanitizeLineForSupabase(line);
    const { error } = await sb.from('lines').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveLine error:', error);
      return false;
    }
    console.log(`[Supabase] Ligne ${line.number} synchronisée.`);
    return true;
  } catch (e) {
    console.error('[Supabase] saveLine exception:', e);
    return false;
  }
}

async function deleteLineFromSupabase(lineId) {
  const sb = getSupabase();
  if (!sb || !lineId) return false;
  try {
    const { error } = await sb.from('lines').delete().or(`id.eq.${lineId},number.eq.${lineId}`);
    if (error) {
      console.error('[Supabase] deleteLine error:', error);
      return false;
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
  const sb = getSupabase();
  if (!sb || !newsItem) return false;
  try {
    const payload = sanitizeNewsForSupabase(newsItem);
    const { error } = await sb.from('news').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveNews error:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveNews exception:', e);
    return false;
  }
}

async function deleteNewsFromSupabase(newsId) {
  const sb = getSupabase();
  if (!sb || !newsId) return false;
  try {
    const { error } = await sb.from('news').delete().eq('id', newsId);
    if (error) {
      console.error('[Supabase] deleteNews error:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[Supabase] deleteNews exception:', e);
    return false;
  }
}

async function saveMovementToSupabase(movement) {
  const sb = getSupabase();
  if (!sb || !movement) return false;
  try {
    const payload = { ...movement, updated_at: movement.updated_at || movement.updatedAt || new Date().toISOString() };
    const { error } = await sb.from('movements').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveMovement error:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveMovement exception:', e);
    return false;
  }
}

async function deleteMovementFromSupabase(movementId) {
  const sb = getSupabase();
  if (!sb || !movementId) return false;
  try {
    const { error } = await sb.from('movements').delete().eq('id', movementId);
    if (error) {
      console.error('[Supabase] deleteMovement error:', error);
      return false;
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
  try {
    const payload = sanitizeGalleryForSupabase(photo);
    const { error } = await sb.from('gallery').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('[Supabase] saveGallery error:', error);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[Supabase] saveGallery exception:', e);
    return false;
  }
}

async function deleteGalleryFromSupabase(photoId) {
  const sb = getSupabase();
  if (!sb || !photoId) return false;
  try {
    const { error } = await sb.from('gallery').delete().eq('id', photoId);
    if (error) {
      console.error('[Supabase] deleteGallery error:', error);
      return false;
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
    return true;
  } catch (err) {
    console.error('[Supabase] saveRolesPermissions exception:', err);
    return false;
  }
}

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
    const parsed = JSON.parse(data.content);
    return (parsed && typeof parsed === 'object') ? sanitizeObjectMojibake(parsed) : null;
  } catch (err) {
    console.warn('[Supabase] fetchLinesDisplayConfig exception:', err);
    return null;
  }
}

async function saveLinesDisplayConfigToSupabase(cfg) {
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
    return true;
  } catch (err) {
    console.error('[Supabase] saveLinesDisplayConfig exception:', err);
    return false;
  }
}

/* =========================================================================
   3. TRANSFERT TOTAL VERS SUPABASE (BOUTON ESPACE ADMIN)
   ========================================================================= */

async function transferAllDataToSupabase(onProgress) {
  const sb = getSupabase();
  if (!sb) {
    throw new Error("Client Supabase non initialisé. Vérifiez la connexion Internet.");
  }

  const report = {
    vehicles: 0,
    lines: 0,
    news: 0,
    movements: 0,
    gallery: 0
  };

  if (typeof onProgress === 'function') onProgress("Transfert de la flotte de bus...", 10);

  // 1. Transfert Véhicules (par lots de 50 pour éviter les timeouts)
  if (typeof fleetData !== 'undefined' && Array.isArray(fleetData) && fleetData.length > 0) {
    const chunkSize = 50;
    for (let i = 0; i < fleetData.length; i += chunkSize) {
      const chunk = fleetData.slice(i, i + chunkSize).map(sanitizeVehicleForSupabase);
      const { error } = await sb.from('vehicles').upsert(chunk, { onConflict: 'id' });
      if (error) throw new Error("Erreur insertion flotte: " + error.message);
      report.vehicles += chunk.length;
      if (typeof onProgress === 'function') {
        const pct = 10 + Math.round((i / fleetData.length) * 40);
        onProgress(`Flotte: ${report.vehicles}/${fleetData.length} véhicules...`, pct);
      }
    }
  }

  // 2. Transfert Lignes
  if (typeof onProgress === 'function') onProgress("Transfert des lignes & plans...", 55);
  if (typeof linesData !== 'undefined' && Array.isArray(linesData) && linesData.length > 0) {
    const sanitizedLines = linesData.map(sanitizeLineForSupabase);
    const { error } = await sb.from('lines').upsert(sanitizedLines, { onConflict: 'id' });
    if (error) throw new Error("Erreur insertion lignes: " + error.message);
    report.lines = sanitizedLines.length;
  }

  // 3. Transfert News
  if (typeof onProgress === 'function') onProgress("Transfert des actualités...", 75);
  if (typeof newsData !== 'undefined' && Array.isArray(newsData) && newsData.length > 0) {
    const cleanNews = newsData
      .filter(n => n && n.category !== '__team_chat__' && n.category !== '__admin_config__' && !String(n.id || '').startsWith('chatmsg-') && !String(n.id || '').startsWith('__admin_'))
      .map(sanitizeNewsForSupabase);
    if (cleanNews.length > 0) {
      const { error } = await sb.from('news').upsert(cleanNews, { onConflict: 'id' });
      if (error) throw new Error("Erreur insertion news: " + error.message);
      report.news = cleanNews.length;
    }
  }

  // 4. Transfert Mouvements
  if (typeof onProgress === 'function') onProgress("Transfert des mouvements...", 85);
  if (typeof movementsData !== 'undefined' && Array.isArray(movementsData) && movementsData.length > 0) {
    const { error } = await sb.from('movements').upsert(movementsData, { onConflict: 'id' });
    if (error) throw new Error("Erreur insertion mouvements: " + error.message);
    report.movements = movementsData.length;
  }

  // 5. Transfert Galerie
  if (typeof onProgress === 'function') onProgress("Transfert de la galerie photo...", 95);
  if (typeof galleryData !== 'undefined' && Array.isArray(galleryData) && galleryData.length > 0) {
    const cleanGallery = galleryData.map(sanitizeGalleryForSupabase).filter(Boolean);
    const { error } = await sb.from('gallery').upsert(cleanGallery, { onConflict: 'id' });
    if (error) throw new Error("Erreur insertion galerie: " + error.message);
    report.gallery = cleanGallery.length;
  }

  if (typeof onProgress === 'function') onProgress("Synchronisation terminée avec succès !", 100);
  return report;
}
