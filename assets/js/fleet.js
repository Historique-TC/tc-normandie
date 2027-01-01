/**
 * TC Normandie - Fleet Management & Rendering Engine with Multi-Network Support
 * Vehicle Detailed Specifications, Equipments, History Timeline & Editing Integration
 */

let fleetData = [];
let activeFilters = {
  search: '',
  status: 'all',
  type: 'all',
  energy: 'all',
  network: 'all',
  series: 'all'
};
let fleetSort = 'asc'; // 'asc', 'desc', 'year-desc', 'year-asc'
let viewMode = 'table'; // 'table' (N° de Parc), 'naotc' (Par Modèle), or 'grid' (Cartes)
let currentVehicleIndex = -1;

function hasVehiclePhoto(v) {
  if (!v || !v.photo) return false;
  const p = String(v.photo).trim();
  return p.length > 0 && !p.includes('no-photo-bus-tram.jpg');
}

function toSeoSlugPart(str, fallback = 'item') {
  const clean = String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

function getVehicleNetworkSlug(network) {
  const n = String(network || '');
  if (/twisto/i.test(n)) return 'twisto';
  if (/astuce/i.test(n)) return 'astuce';
  if (/\blia\b/i.test(n)) return 'lia';
  if (/nomad/i.test(n)) return 'nomad-car';
  return toSeoSlugPart(n, 'reseau');
}

function getVehicleSeoSlug(vehicle) {
  if (!vehicle) return '';
  const netSlug = getVehicleNetworkSlug(vehicle.network);
  const numSlug = toSeoSlugPart(vehicle.number, 'vehicule');
  const base = `${netSlug}-${numSlug}`;
  const list = Array.isArray(fleetData) ? fleetData : [];
  const sameBase = list
    .filter(v => `${getVehicleNetworkSlug(v.network)}-${toSeoSlugPart(v.number, 'vehicule')}` === base)
    .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')));
  if (sameBase.length > 1 && sameBase[0] && String(sameBase[0].id) !== String(vehicle.id)) {
    return `${base}-${toSeoSlugPart(vehicle.id, 'id')}`;
  }
  return base;
}

function getVehicleSeoPagePath(vehicle) {
  const slug = getVehicleSeoSlug(vehicle);
  return slug ? `vehicules/${slug}.html` : '#fleet';
}

function getVehicleEngine(v) {
  if (!v) return '';
  if (v.engine && String(v.engine).trim()) return String(v.engine).trim();
  if (v.motorType && String(v.motorType).trim()) return String(v.motorType).trim();
  if (Array.isArray(v.history)) {
    const spec = v.history.find(h => h && h.type === 'engine_spec' && h.engine);
    if (spec) return String(spec.engine).trim();
  }
  return '';
}

function getVehicleGearbox(v) {
  if (!v) return '';
  if (v.gearbox && String(v.gearbox).trim()) return String(v.gearbox).trim();
  if (v.transmission && String(v.transmission).trim()) return String(v.transmission).trim();
  if (Array.isArray(v.history)) {
    const spec = v.history.find(h => h && h.type === 'gearbox_spec' && h.gearbox);
    if (spec) return String(spec.gearbox).trim();
  }
  return '';
}

function getVehicleBattery(v) {
  if (!v) return '';
  if (v.battery && String(v.battery).trim()) return String(v.battery).trim();
  if (v.batteryType && String(v.batteryType).trim()) return String(v.batteryType).trim();
  if (v.batteryCapacity && String(v.batteryCapacity).trim()) return String(v.batteryCapacity).trim();
  if (Array.isArray(v.history)) {
    const spec = v.history.find(h => h && h.type === 'battery_spec' && h.battery);
    if (spec) return String(spec.battery).trim();
  }
  return '';
}

function getVehicleVin(v) {
  if (!v) return '';
  if (v.vin && String(v.vin).trim()) return String(v.vin).trim();
  if (v.chassis && String(v.chassis).trim()) return String(v.chassis).trim();
  if (Array.isArray(v.history)) {
    const spec = v.history.find(h => h && h.type === 'vin_spec' && h.vin);
    if (spec) return String(spec.vin).trim();
  }
  return '';
}

function getVehicleEnergyBadgeClass(energy) {
  const e = String(energy || '').toLowerCase();
  if (e.includes('gnv') || e.includes('gaz')) return 'badge-gnv';
  if (e.includes('électrique') || e.includes('electrique') || e.includes('hydrogène') || e.includes('hydrogene') || e.includes('caténaire') || e.includes('catenaire') || e.includes('trolley')) return 'badge-electric';
  if (e.includes('hybride')) return 'badge-hybrid';
  return 'badge-diesel';
}

function isVehicleActiveStatus(status) {
  if (!status) return true;
  const s = String(status).trim().toLowerCase();
  return s === 'actuel' || s === 'en service' || s === 'en service actif';
}

function formatVehicleStatusLabel(status) {
  if (isVehicleActiveStatus(status)) return 'En Service';
  return String(status || 'Réformé').trim();
}

function getVehicleAltNumbers(v) {
  if (!v) return [];
  let list = [];
  if (Array.isArray(v.altNumbers)) list = v.altNumbers;
  else if (Array.isArray(v.history)) {
    const meta = v.history.find(h => h && h.type === 'alt_numbers' && Array.isArray(h.numbers));
    if (meta) list = meta.numbers;
  }
  return list
    .map(item => typeof item === 'string'
      ? { number: item.trim(), label: '', period: '' }
      : {
          number: String((item && item.number) || '').trim(),
          label: String((item && item.label) || '').trim(),
          period: String((item && item.period) || '').trim()
        })
    .filter(item => item.number.length > 0);
}

function matchesNetworkFilter(candidate, targetNetwork) {
  const c = String(candidate || '').trim().toLowerCase();
  const t = String(targetNetwork || '').trim().toLowerCase();
  if (!c || !t || t === 'all') return false;
  if (t === 'twisto') return c.includes('twisto');
  if (t.includes('astuce')) return c.includes('astuce');
  if (t.includes('lia')) return /\blia\b/i.test(c);
  if (t.includes('nomad')) return c.includes('nomad');
  if (c === t) return true;
  const baseT = t.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const baseC = c.replace(/\s*\([^)]*\)\s*/g, '').trim();
  return baseT.length >= 3 && (baseC === baseT || c.includes(baseT));
}

function getVehicleNetworkViewContext(v, activeNetwork = (typeof activeFilters !== 'undefined' ? activeFilters.network : 'all')) {
  const altNums = getVehicleAltNumbers(v);
  const net = String(activeNetwork || 'all').trim();
  const baseActive = isVehicleActiveStatus(v && v.status);
  const baseStatusLabel = formatVehicleStatusLabel(v && v.status);

  if (!net || net === 'all' || matchesNetworkFilter(v && v.network, net)) {
    return {
      belongsToNetwork: true,
      isTransferredView: false,
      displayNumber: v ? v.number : '',
      otherNumbers: altNums,
      isActiveInView: baseActive,
      displayStatusLabel: baseStatusLabel,
      targetNetwork: v ? (v.network || 'Twisto') : 'Twisto'
    };
  }

  const matchedAlt = altNums.find(a => a.label && matchesNetworkFilter(a.label, net));
  const assignMeta = getVehicleLineAssignmentsMeta(v);
  const hasPastNetAssign = assignMeta.some(m => m && m.network && matchesNetworkFilter(m.network, net));

  if (!matchedAlt && !hasPastNetAssign) {
    return {
      belongsToNetwork: false,
      isTransferredView: false,
      displayNumber: v ? v.number : '',
      otherNumbers: altNums,
      isActiveInView: baseActive,
      displayStatusLabel: baseStatusLabel,
      targetNetwork: v ? (v.network || 'Twisto') : 'Twisto'
    };
  }

  const displayNumber = matchedAlt ? matchedAlt.number : (v ? v.number : '');
  const otherNumbers = [];
  if (v && v.number && v.number !== displayNumber) {
    otherNumbers.push({ number: v.number, label: v.network || 'Actuel' });
  }
  altNums.forEach(a => {
    if (a !== matchedAlt && a.number !== displayNumber) otherNumbers.push(a);
  });

  return {
    belongsToNetwork: true,
    isTransferredView: true,
    displayNumber,
    otherNumbers,
    isActiveInView: false,
    displayStatusLabel: 'Transféré',
    targetNetwork: v ? (v.network || '') : ''
  };
}

function isUnknownFleetNumber(numStr) {
  const s = String(numStr || '').trim().toLowerCase();
  if (!s) return true;
  if (/^(\?+|-+|n\/?[ca]|inconnu|inconnue|aucun|none|null|undefined)$/i.test(s)) return true;
  return s.replace(/[^0-9]/g, '').length === 0;
}

function isUnknownNetworkName(name) {
  const s = String(name || '').trim().toLowerCase();
  if (!s) return true;
  return /^(\?+|-+|n\/?[ca]|inconnu|inconnue|aucun|none|null|undefined)$/i.test(s);
}

function getHiddenFilterNetworks() {
  try {
    if (typeof getAppearanceSettings === 'function') {
      const app = getAppearanceSettings();
      if (app && Array.isArray(app.hiddenFilterNetworks)) {
        return app.hiddenFilterNetworks.filter(x => typeof x === 'string');
      }
    }
    const raw = localStorage.getItem('histo14_appearance_settings_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.hiddenFilterNetworks)) {
        return parsed.hiddenFilterNetworks.filter(x => typeof x === 'string');
      }
    }
  } catch (e) {}
  return [];
}

function getAllFilterableNetworks() {
  const builtinKeys = ['twisto', 'astuce', 'lia', 'nomad'];
  const customNets = new Set();
  (fleetData || []).forEach(v => {
    const net = String(v && v.network ? v.network : '').trim();
    if (!net || isUnknownNetworkName(net)) return;
    const lower = net.toLowerCase();
    if (!builtinKeys.some(k => lower.includes(k))) {
      customNets.add(net);
    }
  });
  return Array.from(customNets).sort((a, b) => a.localeCompare(b, 'fr'));
}

function getVehiclePassengerInfo(v) {
  const def = { siv: '', girouettes: [] };
  if (!v) return def;
  let raw = (v.passengerInfo && typeof v.passengerInfo === 'object') ? v.passengerInfo : null;
  if (!raw && Array.isArray(v.history)) {
    const meta = v.history.find(h => h && h.type === 'passenger_info');
    if (meta) raw = meta;
  }
  if (!raw) return def;
  const girouettes = Array.isArray(raw.girouettes)
    ? raw.girouettes.filter(g => g && (g.label || g.position)).map(g => ({
        position: String(g.position || 'Girouette').trim(),
        label: String(g.label || '').trim(),
        style: String(g.style || '').trim()
      }))
    : [];
  return {
    siv: String(raw.siv || '').trim(),
    girouettes
  };
}

function getVehicleReformInfo(v) {
  if (!v) return { date: '', note: '' };
  let date = v.reformDate ? String(v.reformDate).trim() : '';
  let note = v.reformNote ? String(v.reformNote).trim() : '';
  if (Array.isArray(v.history)) {
    const sc = v.history.find(h => h && h.type === 'status_change');
    if (sc) {
      if (!date && sc.date) date = String(sc.date).trim();
      if (!note && sc.note) note = String(sc.note).trim();
    }
  }
  return { date, note };
}

function getVehicleLineAssignmentsMeta(v) {
  if (!v || !Array.isArray(v.history)) return [];
  const meta = v.history.find(h => h && h.type === 'line_assignments_meta' && Array.isArray(h.items));
  return meta ? meta.items : [];
}

function hydrateVehicleTechSpecs(v) {
  if (!v || typeof v !== 'object') return v;
  if (typeof sanitizeObjectMojibake === 'function') {
    v = sanitizeObjectMojibake(v);
  }
  const eng = getVehicleEngine(v);
  const gbx = getVehicleGearbox(v);
  const bat = getVehicleBattery(v);
  const vin = getVehicleVin(v);
  const altNums = getVehicleAltNumbers(v);
  const pInfo = getVehiclePassengerInfo(v);
  const refInfo = getVehicleReformInfo(v);
  const mainPhotoMeta = Array.isArray(v.history) ? v.history.find(h => h && h.type === 'photo_main_meta') : null;
  if (eng && !v.engine) v.engine = eng;
  if (gbx && !v.gearbox) v.gearbox = gbx;
  if (bat && !v.battery) v.battery = bat;
  if (vin) {
    if (!v.vin) v.vin = vin;
    if (!v.chassis) v.chassis = vin;
  }
  if (altNums.length > 0 && !v.altNumbers) v.altNumbers = altNums;
  if ((pInfo.siv || pInfo.girouettes.length > 0) && !v.passengerInfo) v.passengerInfo = pInfo;
  if (refInfo.date && !v.reformDate) v.reformDate = refInfo.date;
  if (refInfo.note && !v.reformNote) v.reformNote = refInfo.note;
  if (!v.photoAuthor && mainPhotoMeta && mainPhotoMeta.author) {
    v.photoAuthor = String(mainPhotoMeta.author).trim();
  }
  return v;
}

/**
 * Détermine si une affectation de ligne est ancienne (rouge) ou actuelle (verte).
 * Reconnaît les plages avec date de fin ex: "(Septembre 2025 - Janvier 2026)" ou "(Ancien)".
 */
function isPastLineAssignment(entry) {
  if (!entry) return false;
  if (typeof entry === 'object') return entry.status === 'past';
  const str = String(entry).trim();
  const lower = str.toLowerCase();
  if (/\((ancien|ancienne|passé|ex|réformé)/i.test(lower) || /\[(ancien|ancienne)\]/i.test(lower)) {
    return true;
  }
  const parenMatch = str.match(/\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const inner = parenMatch[1].trim();
    if (/^(depuis|actuel)/i.test(inner)) return false;
    if (/[-–→]|\bau\b/i.test(inner)) return true;
  }
  return false;
}

function formatLineAssignmentLabel(entry) {
  if (!entry) return '';
  if (typeof entry === 'object') {
    return entry.period ? `${entry.lines || ''} (${entry.period})` : (entry.lines || '');
  }
  return String(entry);
}

function parseFrenchPeriodSortValue(str) {
  if (!str) return 0;
  const s = String(str).trim().toLowerCase();
  // Format ISO YYYY-MM-DD ou DD/MM/YYYY
  const isoMatch = s.match(/(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
  if (isoMatch) {
    return parseInt(isoMatch[1], 10) * 10000 + parseInt(isoMatch[2], 10) * 100 + parseInt(isoMatch[3] || '1', 10);
  }
  const frSlash = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (frSlash) {
    return parseInt(frSlash[3], 10) * 10000 + parseInt(frSlash[2], 10) * 100 + parseInt(frSlash[1], 10);
  }
  const months = {
    janvier: 1, janv: 1,
    fevrier: 2, février: 2, fev: 2, fév: 2,
    mars: 3,
    avril: 4, avr: 4,
    mai: 5,
    juin: 6,
    juillet: 7, juil: 7,
    aout: 8, août: 8,
    septembre: 9, sept: 9,
    octobre: 10, oct: 10,
    novembre: 11, nov: 11,
    decembre: 12, décembre: 12, dec: 12, déc: 12
  };
  const monthNames = Object.keys(months).join('|');
  const regex = new RegExp(`(?:(${monthNames})\\s+)?(\\d{4})`, 'gi');
  let match;
  let best = 0;
  while ((match = regex.exec(s)) !== null) {
    const m = match[1] ? (months[match[1].toLowerCase()] || 12) : 12;
    const y = parseInt(match[2], 10);
    const val = y * 10000 + m * 100 + 1;
    if (val > best) best = val;
  }
  return best;
}

function splitLineAssignmentParts(entry) {
  const str = formatLineAssignmentLabel(entry).trim();
  const parenMatch = str.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    return { linesText: parenMatch[1].trim(), period: parenMatch[2].trim() };
  }
  return { linesText: str, period: '' };
}

function findMatchingLineObj(token, networkHint = '') {
  if (typeof linesData === 'undefined' || !Array.isArray(linesData)) return null;
  if (networkHint && !/twisto/i.test(networkHint)) return null;
  const clean = String(token || '').trim().toUpperCase();
  if (!clean) return null;
  const stripped = clean.replace(/^(LIGNE|LIANE|TRAM|TRAMWAY)\s+/i, '').trim();
  return linesData.find(l => {
    const num = String(l.number || '').toUpperCase();
    const id = String(l.id || '').toUpperCase();
    if (num === clean || id === clean || num === stripped || id === stripped) return true;
    if ((stripped === '6A' || stripped === '6B') && (num === '6' || id === '6')) return true;
    return false;
  }) || null;
}

function openLinePlanFromVehicle(token, networkHint = '') {
  const match = findMatchingLineObj(token, networkHint);
  if (!match) return;
  if (typeof closeVehicleModal === 'function') closeVehicleModal();
  if (typeof switchTab === 'function') switchTab('lines');
  if (typeof openLineModal === 'function') {
    setTimeout(() => openLineModal(match.id), 150);
  }
}

function escapeHtmlSafe(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLineBadgeShapeClass(shape) {
  if (shape === 'pill') return 'rounded-full px-3';
  if (shape === 'circle') return 'rounded-full w-7 h-7 p-0';
  return 'rounded-lg px-2.5';
}

function renderPhotoWatermarkOverlayHtml(author) {
  const clean = String(author || '').trim();
  if (!clean) return '';
  return `<span class="photo-copyright-watermark pointer-events-none select-none" aria-label="Copyright ${escapeHtmlSafe(clean)}">&copy; ${escapeHtmlSafe(clean)}</span>`;
}

function resolvePhotoLineBadgeHtml(lineRef, networkHint = '', customBg = '', customText = '') {
  const raw = String(lineRef || '').trim();
  if (!raw) return '';
  const tokens = raw.split(/[,/]+/).map(t => t.trim()).filter(Boolean);
  return tokens.map(token => {
    const match = findMatchingLineObj(token, networkHint);
    let style;
    if (customBg) {
      style = { bg: customBg, text: customText || '#FFFFFF' };
    } else if (match) {
      style = { bg: match.color || '#00875A', text: match.textColor || '#FFFFFF' };
    } else if (!networkHint || /twisto/i.test(networkHint)) {
      style = (typeof getLineBadgeStyle === 'function' ? getLineBadgeStyle(token) : { bg: '#00875A', text: '#FFFFFF' });
    } else {
      style = { bg: '#334155', text: '#FFFFFF' };
    }
    const label = token.replace(/^(Liane|Ligne)\s+/i, '');
    return `<span class="inline-flex items-center justify-center min-w-[22px] max-w-full overflow-hidden px-1.5 py-0.5 rounded-md text-[10px] font-black shadow border border-white/25" style="background:${style.bg};color:${style.text};" title="${networkHint ? escapeHtmlSafe(networkHint) + ' • ' : ''}Ligne ${escapeHtmlSafe(token)}"><span class="block min-w-0 truncate">${escapeHtmlSafe(label)}</span></span>`;
  }).join(' ');
}

function renderLineLogoBadgesHtml(linesText, assignmentMeta = null) {
  if (assignmentMeta && Array.isArray(assignmentMeta.customBadges) && assignmentMeta.customBadges.length > 0) {
    return assignmentMeta.customBadges.filter(b => b && (b.label || b.logoUrl)).map(b => {
      const label = String(b.label || '').trim();
      const net = String(b.network || assignmentMeta.network || '').trim();
      const match = findMatchingLineObj(label, net);
      const bg = b.bg || (match ? (match.color || '#00875A') : '#00875A');
      const text = b.text || (match ? (match.textColor || '#FFFFFF') : '#FFFFFF');
      const shapeCls = getLineBadgeShapeClass(b.shape || 'square');
      const canOpenPlan = !!match;
      const safeToken = label.replace(/'/g, "\\'");
      const safeNet = net.replace(/'/g, "\\'");
      const inner = b.logoUrl
        ? `<img src="${escapeHtmlSafe(b.logoUrl)}" alt="${escapeHtmlSafe(label)}" class="h-5 w-auto max-w-[44px] object-contain rounded" />${label ? `<span>${escapeHtmlSafe(label)}</span>` : ''}`
        : escapeHtmlSafe(label.replace(/^(Liane|Ligne)\s+/i, ''));
      const netTag = net ? `<span class="text-[9px] font-bold opacity-80 ml-1">${escapeHtmlSafe(net)}</span>` : '';
      if (canOpenPlan) {
        return `<button type="button" onclick="openLinePlanFromVehicle('${safeToken}', '${safeNet}')" class="py-1 ${shapeCls} text-xs font-black shadow-sm hover:scale-105 hover:shadow-md transition cursor-pointer inline-flex items-center justify-center min-w-[32px] gap-1" style="background:${bg};color:${text};" title="Ouvrir le plan de la ligne ${escapeHtmlSafe(label)}">${inner}</button>${netTag}`;
      }
      return `<span class="py-1 ${shapeCls} text-xs font-black shadow-sm inline-flex items-center justify-center min-w-[32px] gap-1" style="background:${bg};color:${text};" title="${net ? escapeHtmlSafe(net) + ' — ' : ''}Ligne ${escapeHtmlSafe(label)}">${inner}</span>${netTag}`;
    }).join(' ');
  }

  const tokens = String(linesText || '')
    .split(/[,/]+/)
    .map(t => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return '';
  const net = assignmentMeta && assignmentMeta.network ? String(assignmentMeta.network).trim() : '';
  const hasCustom = assignmentMeta && (assignmentMeta.customBg || assignmentMeta.shape || assignmentMeta.logoUrl);

  return tokens.map(token => {
    const match = findMatchingLineObj(token, net);
    let style;
    if (assignmentMeta && assignmentMeta.customBg) {
      style = { bg: assignmentMeta.customBg, text: assignmentMeta.customText || '#FFFFFF' };
    } else if (match) {
      style = { bg: match.color || '#00875A', text: match.textColor || '#FFFFFF' };
    } else if (!net || /twisto/i.test(net)) {
      style = (typeof getLineBadgeStyle === 'function' ? getLineBadgeStyle(token) : { bg: '#00875A', text: '#FFFFFF' });
    } else {
      let hash = 0;
      for (let i = 0; i < token.length; i++) hash = token.charCodeAt(i) + ((hash << 5) - hash);
      style = { bg: `hsl(${Math.abs(hash) % 360}, 62%, 38%)`, text: '#FFFFFF' };
    }
    const shapeCls = getLineBadgeShapeClass((assignmentMeta && assignmentMeta.shape) || 'square');
    const safeToken = token.replace(/'/g, "\\'");
    const safeNet = net.replace(/'/g, "\\'");
    const label = token.replace(/^(Liane|Ligne)\s+/i, '');
    const inner = (hasCustom && assignmentMeta.logoUrl)
      ? `<img src="${escapeHtmlSafe(assignmentMeta.logoUrl)}" alt="${escapeHtmlSafe(label)}" class="h-5 w-auto max-w-[44px] object-contain rounded" /><span>${escapeHtmlSafe(label)}</span>`
      : escapeHtmlSafe(label);
    const netTag = net ? `<span class="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 text-[10px] font-bold">${escapeHtmlSafe(net)}</span>` : '';

    if (match) {
      return `
        <button type="button" onclick="openLinePlanFromVehicle('${safeToken}', '${safeNet}')" class="py-1 ${shapeCls} text-xs font-black shadow-sm hover:scale-105 hover:shadow-md transition cursor-pointer inline-flex items-center justify-center min-w-[32px] gap-1" style="background:${style.bg};color:${style.text};" title="Ouvrir le plan de la ligne ${escapeHtmlSafe(token)}">
          ${inner}
        </button>${netTag}
      `;
    }
    return `
      <span class="py-1 ${shapeCls} text-xs font-black shadow-sm inline-flex items-center justify-center min-w-[32px] gap-1" style="background:${style.bg};color:${style.text};" title="${net ? escapeHtmlSafe(net) + ' • ' : ''}Ligne ${escapeHtmlSafe(token)}">
        ${inner}
      </span>${netTag}
    `;
  }).join('');
}

function getGirouetteMatrixVariant(styleHint, label) {
  const s = `${styleHint || ''} ${label || ''}`.toLowerCase();
  if (s.includes('pastille') || s.includes('flip')) return 'pastille';
  if (s.includes('film') || s.includes('rouleau')) return 'film';
  if (s.includes('lcd') || s.includes('tft')) return 'lcd';
  if (s.includes('polychrome') || s.includes('couleur')) {
    return (s.includes('blanc') || s.includes('white')) ? 'polychrome-white' : 'polychrome-orange';
  }
  if (s.includes('blanc') || s.includes('white')) return 'white';
  return 'orange';
}

function renderGirouetteMatrixHtml(girouette) {
  const label = String((girouette && girouette.label) || '').trim();
  if (!label) return '';
  const variant = getGirouetteMatrixVariant(girouette.style, label);
  if (variant === 'lcd') {
    return `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 text-sky-200 font-semibold text-xs border border-slate-600 shadow-inner">${escapeHtmlSafe(label)}</span>`;
  }
  if (variant === 'film') {
    return `<span class="inline-flex items-center px-3 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs border-2 border-slate-400 dark:border-slate-600 tracking-wide uppercase">${escapeHtmlSafe(label)}</span>`;
  }
  if (variant === 'polychrome-orange' || variant === 'polychrome-white') {
    const words = label.split(/\s+/);
    const firstPart = words[0] || '';
    const restPart = words.slice(1).join(' ');
    const lead = firstPart.slice(0, Math.min(3, firstPart.length));
    const tailLead = firstPart.slice(Math.min(3, firstPart.length));
    const restClass = variant === 'polychrome-white' ? 'led-text-white' : 'led-text-orange';
    return `
      <span class="girouette-matrix-box is-polychrome">
        <span class="led-text-poly">${escapeHtmlSafe(lead)}</span><span class="${restClass}">${escapeHtmlSafe(tailLead)}${restPart ? ' ' + escapeHtmlSafe(restPart) : ''}</span>
      </span>
    `;
  }
  const cls = variant === 'pastille' ? 'is-pastille' : (variant === 'white' ? 'is-white' : 'is-orange');
  return `<span class="girouette-matrix-box ${cls}">${escapeHtmlSafe(label)}</span>`;
}

function renderPassengerInfoSectionHtml(vehicle) {
  const pInfo = getVehiclePassengerInfo(vehicle);
  const rawFeatures = []
    .concat(Array.isArray(vehicle.features) ? vehicle.features : [])
    .concat(Array.isArray(vehicle.equipments) ? vehicle.equipments : []);
  const fallbackSiv = rawFeatures.find(f => {
    const s = String(f || '').trim();
    return s && !/girouette/i.test(s) && (/\b(siv|tft|lcd)\b|écran|bandeau\s*led/i.test(s));
  }) || '';
  const sivValue = (pInfo.siv && pInfo.siv.toLowerCase() !== 'aucun')
    ? pInfo.siv
    : (pInfo.siv && pInfo.siv.toLowerCase() === 'aucun' ? '' : String(fallbackSiv).trim());
  const legacyGirouettes = (!pInfo.girouettes || pInfo.girouettes.length === 0)
    ? (vehicle.features || []).filter(f => /girouette/i.test(String(f)))
        .map(f => ({ position: 'Girouette', label: String(f), style: '' }))
    : [];
  const girouettes = pInfo.girouettes.length > 0 ? pInfo.girouettes : legacyGirouettes;
  if (!sivValue && girouettes.length === 0) return '';

  const isScreenSiv = /tft|lcd|écran/i.test(sivValue);
  const sivLabel = isScreenSiv ? 'Écrans TFT / SIV' : 'SIV (Affichage intérieur)';
  const sivValueHtml = isScreenSiv
    ? `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 text-sky-200 font-semibold text-xs border border-slate-600 shadow-inner"><i data-lucide="tv" class="w-3.5 h-3.5 text-sky-300"></i>${escapeHtmlSafe(sivValue)}</span>`
    : `<span class="text-sm font-bold text-slate-800 dark:text-slate-100">${escapeHtmlSafe(sivValue)}</span>`;

  return `
    <div>
      <h3 class="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
        <i data-lucide="monitor" class="w-5 h-5 text-emerald-600"></i> Informations voyageurs
      </h3>
      <div class="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 divide-y divide-slate-100 dark:divide-slate-800">
        ${sivValue ? `
          <div class="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 px-4 py-3">
            <div class="sm:col-span-4 text-xs font-bold text-slate-500 dark:text-slate-400">${sivLabel}</div>
            <div class="sm:col-span-8 flex flex-wrap items-center gap-2">${sivValueHtml}</div>
          </div>
        ` : ''}
        ${girouettes.map(g => `
          <div class="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 px-4 py-3">
            <div class="sm:col-span-4 text-xs font-bold text-slate-500 dark:text-slate-400">${escapeHtmlSafe(g.position || 'Girouette')}</div>
            <div class="sm:col-span-8 flex flex-wrap items-center gap-2">${renderGirouetteMatrixHtml(g)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

let _fleetFullHydrationPromise = null;

function mergeVehicleDetailsIntoFleet(sbFullData) {
  if (!Array.isArray(sbFullData) || sbFullData.length === 0) return;
  const existingMap = new Map((fleetData || []).map(v => [v.id, v]));
  const merged = sbFullData.map(raw => {
    const v = hydrateVehicleTechSpecs(raw);
    v._detailsLoaded = true;
    return v;
  });
  fleetData = merged;

  if (typeof safeCacheJsonToLocalStorage === 'function') {
    safeCacheJsonToLocalStorage('histo14_fleet_data', fleetData);
  } else {
    try { localStorage.setItem('histo14_fleet_data', JSON.stringify(fleetData)); } catch (e) {}
  }

  // Ne rafraîchir que ce qui est nécessaire pour éviter le scintillement
  const prevCount = existingMap.size;
  if (prevCount !== fleetData.length || viewMode === 'grid') {
    updateFleetStats();
    updateNetworkCardCounts();
    populateDynamicNetworkFilters();
    populateSeriesDropdown();
    renderFleet();
  }

  // Si une fiche véhicule est actuellement ouverte, la rafraîchir avec la photo/historique complet
  const modal = document.getElementById('vehicle-modal');
  if (modal && !modal.classList.contains('hidden') && modal.dataset.vehicleId) {
    const openId = modal.dataset.vehicleId;
    if (fleetData.some(v => v.id === openId)) {
      openVehicleModal(openId, true);
    }
  }
}

function hydrateFullFleetInBackground() {
  if (_fleetFullHydrationPromise) return _fleetFullHydrationPromise;
  if (typeof fetchFleetFromSupabase !== 'function') return Promise.resolve();
  _fleetFullHydrationPromise = (async () => {
    try {
      const sbData = await fetchFleetFromSupabase();
      if (sbData && Array.isArray(sbData) && sbData.length > 0) {
        mergeVehicleDetailsIntoFleet(sbData);
        console.info(`[TC Normandie] ${sbData.length} véhicules complets synchronisés en arrière-plan.`);
      }
    } catch (e) {
      console.warn('[TC Normandie] Synchronisation complète en arrière-plan échouée:', e);
    }
  })();
  return _fleetFullHydrationPromise;
}

async function initFleet() {
  try {
    const FLEET_VERSION = "2026_v6_utf8_fix";
    const storedVersion = localStorage.getItem('histo14_fleet_version');
    if (storedVersion !== FLEET_VERSION) {
      try { localStorage.removeItem('histo14_fleet_data'); } catch (e) {}
      if (typeof safeSetLocalStorageItem === 'function') {
        safeSetLocalStorageItem('histo14_fleet_version', FLEET_VERSION);
      } else {
        try { localStorage.setItem('histo14_fleet_version', FLEET_VERSION); } catch (e) {}
      }
      fleetData = [];
    } else {
      const localFleet = localStorage.getItem('histo14_fleet_data');
      if (localFleet) {
        try {
          const parsed = JSON.parse(localFleet);
          if (Array.isArray(parsed) && parsed.length >= 50) {
            fleetData = parsed.map(hydrateVehicleTechSpecs);
          }
        } catch (e) {
          console.warn('Erreur lecture localFleet:', e);
        }
      }
    }

    let renderedImmediately = false;
    if (Array.isArray(fleetData) && fleetData.length >= 50) {
      // Affichage instantané depuis le cache local (0 ms)
      updateFleetStats();
      updateNetworkCardCounts();
      populateDynamicNetworkFilters();
      populateSeriesDropdown();
      renderFleet();
      renderedImmediately = true;
    } else if (typeof fetchFleetMetaFromSupabase === 'function') {
      // Premier chargement : métadonnées légères (~225 Ko / ~180 ms au lieu de 7 Mo)
      try {
        const metaData = await fetchFleetMetaFromSupabase();
        if (metaData && Array.isArray(metaData) && metaData.length > 0) {
          fleetData = metaData.map(v => {
            const hv = hydrateVehicleTechSpecs(v);
            hv._detailsLoaded = false;
            return hv;
          });
          console.info(`[TC Normandie] ${metaData.length} véhicules (métadonnées rapides) affichés.`);
          updateFleetStats();
          updateNetworkCardCounts();
          populateDynamicNetworkFilters();
          populateSeriesDropdown();
          renderFleet();
          renderedImmediately = true;
        }
      } catch (metaErr) {
        console.warn('[TC Normandie] Chargement rapide Supabase indisponible:', metaErr);
      }
    }

    if (!renderedImmediately) {
      const response = await fetch('data/fleet.json?t=' + Date.now());
      const rawJson = await response.json();
      fleetData = Array.isArray(rawJson) ? rawJson.map(hydrateVehicleTechSpecs) : [];
      if (typeof safeCacheJsonToLocalStorage === 'function') {
        safeCacheJsonToLocalStorage('histo14_fleet_data', fleetData);
      } else {
        try { localStorage.setItem('histo14_fleet_data', JSON.stringify(fleetData)); } catch (e) {}
      }
      updateFleetStats();
      updateNetworkCardCounts();
      populateDynamicNetworkFilters();
      populateSeriesDropdown();
      renderFleet();
    }

    // Check URL parameters for direct vehicle deep-linking (e.g. ?bus=5220 or ?network=Twisto)
    const urlParams = new URLSearchParams(window.location.search);
    const networkParam = urlParams.get('network');
    if (networkParam) {
      selectNetworkFilter(networkParam);
    }

    const busParam = urlParams.get('bus') || window.location.hash.replace('#bus-', '');
    if (busParam && !['fleet', 'lines', 'old-lines', 'movements', 'news', 'gallery', 'about'].includes(busParam)) {
      const targetVehicle = fleetData.find(v => v.number === busParam || v.id === busParam);
      if (targetVehicle) {
        openVehicleModal(targetVehicle.id);
      }
    }

    // Synchronisation des photos & historiques complets en arrière-plan (sans bloquer l'affichage)
    setTimeout(() => {
      hydrateFullFleetInBackground();
    }, 50);
  } catch (error) {
    console.error('Erreur lors du chargement du parc:', error);
    document.getElementById('fleet-container').innerHTML = `
      <div class="col-span-full text-center py-12 text-red-500">
        <i data-lucide="alert-triangle" class="w-10 h-10 mx-auto mb-2"></i>
        <p class="text-lg font-semibold">Impossible de charger les données du parc.</p>
        <p class="text-sm opacity-80">Vérifiez que le fichier data/fleet.json est bien accessible.</p>
      </div>
    `;
    lucide.createIcons();
  }
}

function parseVehicleDate(dateStr) {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3] || 1));
    return isNaN(d.getTime()) ? null : d;
  }
  const fr = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (fr) {
    const d = new Date(Number(fr[3]), Number(fr[2]) - 1, Number(fr[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  if (/^\d{4}$/.test(s)) {
    return new Date(Number(s), 0, 1);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function calculateAgeMonths(dateStr) {
  const d = parseVehicleDate(dateStr);
  if (!d) return null;
  const now = new Date();
  let months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months -= 1;
  return months;
}

function formatMonthsAsAge(totalMonths) {
  if (totalMonths === null || totalMonths === undefined || isNaN(totalMonths)) return '';
  if (totalMonths < 0) return 'À venir';
  const rounded = Math.round(totalMonths);
  const years = Math.floor(rounded / 12);
  const rem = rounded % 12;
  if (years <= 0) return `${rem} mois`;
  return `${years} an${years > 1 ? 's' : ''}${rem > 0 ? ` et ${rem} mois` : ''}`;
}

function updateFleetStats() {
  const net = (typeof activeFilters !== 'undefined' && activeFilters.network) ? activeFilters.network : 'all';
  const scoped = (net && net !== 'all')
    ? fleetData.filter(v => getVehicleNetworkViewContext(v, net).belongsToNetwork)
    : fleetData;

  const total = scoped.length;
  const activeList = scoped.filter(v => getVehicleNetworkViewContext(v, net).isActiveInView);
  const active = activeList.length;
  const reformed = scoped.filter(v => {
    const ctx = getVehicleNetworkViewContext(v, net);
    return !ctx.isTransferredView && v.status && v.status.includes('Réformé');
  }).length;
  const trams = scoped.filter(v => v.type && v.type.toLowerCase().includes('tramway')).length;
  const buses = Math.max(0, total - trams);
  const greenEnergy = scoped.filter(v => {
    const e = String(v.energy || '').toLowerCase();
    return e.includes('gnv') || e.includes('électrique') || e.includes('electrique') || e.includes('hybride') || e.includes('hydrogène');
  }).length;
  const greenPercent = total > 0 ? Math.round((greenEnergy / total) * 100) : 0;

  // Âge moyen du parc (priorité aux véhicules en service, sinon tout le parc du réseau)
  const getAgeSample = (list) => list
    .map(v => calculateAgeMonths(v.serviceDate || v.inServiceDate || v.deliveryDate))
    .filter(m => m !== null && m >= 0);

  let ageMonthsList = getAgeSample(activeList);
  let ageScopeLabel = 'Parc en service';
  if (ageMonthsList.length === 0) {
    ageMonthsList = getAgeSample(scoped);
    ageScopeLabel = 'Parc total';
  }

  animateValue('stat-total', 0, total, 500);
  animateValue('stat-active', 0, active, 500);
  animateValue('stat-reformed', 0, reformed, 500);
  animateValue('stat-bus', 0, buses, 500);
  animateValue('stat-tram', 0, trams, 500);
  animateValue('stat-green', 0, greenPercent, 500, '%');

  const statsGrid = document.getElementById('hero-fleet-stats-grid');
  const greenCard = document.getElementById('stat-green-card');
  const avgCard = document.getElementById('stat-avg-age-card');
  const avgEl = document.getElementById('stat-avg-age');
  const avgSubEl = document.getElementById('stat-avg-age-sub');
  const showAvgAge = !!(net && net !== 'all');

  if (avgCard) {
    avgCard.classList.toggle('hidden', !showAvgAge);
  }
  if (statsGrid) {
    if (showAvgAge) {
      statsGrid.classList.remove('sm:grid-cols-5');
      statsGrid.classList.add('sm:grid-cols-3', 'lg:grid-cols-6');
    } else {
      statsGrid.classList.remove('sm:grid-cols-3', 'lg:grid-cols-6');
      statsGrid.classList.add('sm:grid-cols-5');
    }
  }
  if (greenCard) {
    greenCard.classList.toggle('col-span-2', !showAvgAge);
    greenCard.classList.toggle('sm:col-span-1', !showAvgAge);
  }

  if (avgEl && showAvgAge) {
    if (avgEl._animFrameId) {
      cancelAnimationFrame(avgEl._animFrameId);
      avgEl._animFrameId = null;
    }
    if (ageMonthsList.length === 0) {
      avgEl.textContent = '-';
      avgEl.removeAttribute('title');
      if (avgSubEl) avgSubEl.textContent = net;
    } else {
      const avgMonths = ageMonthsList.reduce((sum, m) => sum + m, 0) / ageMonthsList.length;
      const avgYears = avgMonths / 12;
      const exactAgeLabel = formatMonthsAsAge(avgMonths);
      avgEl.title = `Âge moyen (${ageScopeLabel.toLowerCase()}) : ${exactAgeLabel} sur ${ageMonthsList.length} véhicule${ageMonthsList.length > 1 ? 's' : ''}`;
      if (avgYears < 1) {
        animateValue('stat-avg-age', 0, Math.round(avgMonths), 500, ' mois', 0);
      } else {
        const roundedYears = Math.round(avgYears * 10) / 10;
        const unit = roundedYears >= 2 ? ' ans' : ' an';
        animateValue('stat-avg-age', 0, roundedYears, 500, unit, 1);
      }
      if (avgSubEl) {
        avgSubEl.textContent = `${ageScopeLabel} • ${net}`;
      }
    }
  }
}

function updateNetworkCardCounts() {
  const countAll = fleetData.length;
  const countTwisto = fleetData.filter(v => getVehicleNetworkViewContext(v, 'Twisto').belongsToNetwork).length;
  const countAstuce = fleetData.filter(v => getVehicleNetworkViewContext(v, 'Astuce (Rouen)').belongsToNetwork).length;
  const countLia = fleetData.filter(v => getVehicleNetworkViewContext(v, 'LiA (Le Havre)').belongsToNetwork).length;
  const countNomad = fleetData.filter(v => getVehicleNetworkViewContext(v, 'Nomad Car (Normandie)').belongsToNetwork).length;

  const elAll = document.getElementById('count-net-all');
  if (elAll) elAll.textContent = `${countAll} bus`;

  const elTwisto = document.getElementById('count-net-twisto');
  if (elTwisto) elTwisto.textContent = `${countTwisto} bus`;

  const elAstuce = document.getElementById('count-net-astuce');
  if (elAstuce) elAstuce.textContent = `${countAstuce} bus`;

  const elLia = document.getElementById('count-net-lia');
  if (elLia) elLia.textContent = `${countLia} bus`;

  const elNomad = document.getElementById('count-net-nomad');
  if (elNomad) elNomad.textContent = `${countNomad} bus`;
}

function populateDynamicNetworkFilters() {
  const row = document.getElementById('network-filter-row');
  if (!row) return;
  const hidden = new Set(getHiddenFilterNetworks());

  // Appliquer la visibilité configurée par l'admin dans Apparence sur les boutons intégrés
  row.querySelectorAll('.net-btn:not(.dynamic-net-btn)').forEach(btn => {
    const val = btn.dataset.value;
    if (!val || val === 'all') return;
    btn.classList.toggle('hidden', hidden.has(val));
  });

  row.querySelectorAll('.dynamic-net-btn').forEach(el => el.remove());

  const customNets = getAllFilterableNetworks();
  customNets.forEach(net => {
    if (hidden.has(net)) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-btn net-btn dynamic-net-btn px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold transition flex items-center gap-1${activeFilters.network === net ? ' active' : ''}`;
    btn.dataset.value = net;
    btn.onclick = () => selectNetworkFilter(net, btn);
    const lowerNet = net.toLowerCase();
    const dotColor = lowerNet.includes('fil bleu') ? 'bg-[#31357D]' : 'bg-indigo-500';
    btn.innerHTML = `<span class="w-2 h-2 rounded-full ${dotColor}"></span> ${escapeHtmlSafe(net)}`;
    row.appendChild(btn);
  });
}

function selectNetworkFilter(network, triggerElement) {
  activeFilters.network = network;

  document.querySelectorAll('.network-card').forEach(card => {
    card.classList.remove('border-emerald-600', 'border-[#00547f]', 'border-[#dd0071]', 'border-[#1d1d1b]', 'border-[#a99887]', 'border-[#ef434d]', 'border-blue-600', 'border-sky-600', 'border-amber-600', 'shadow-md', 'scale-[1.02]');
    card.classList.add('border-slate-200', 'dark:border-slate-700');
  });

  document.querySelectorAll('.net-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.value === network) {
      btn.classList.add('active');
    }
  });

  if (triggerElement && triggerElement.classList.contains('network-card')) {
    let activeBorder = 'border-emerald-600';
    if (network === 'Twisto') activeBorder = 'border-[#00547f]';
    else if (String(network).includes('Astuce')) activeBorder = 'border-[#dd0071]';
    else if (String(network).includes('LiA')) activeBorder = 'border-[#1d1d1b]';
    else if (String(network).includes('Nomad')) activeBorder = 'border-[#ef434d]';
    triggerElement.classList.add(activeBorder, 'shadow-md', 'scale-[1.02]');
    triggerElement.classList.remove('border-slate-200', 'dark:border-slate-700');
  }

  updateFleetStats();
  renderFleet();
}

function animateValue(id, start, end, duration, suffix = '', decimals = 0) {
  const obj = document.getElementById(id);
  if (!obj) return;
  if (obj._animFrameId) {
    cancelAnimationFrame(obj._animFrameId);
    obj._animFrameId = null;
  }
  const formatNum = (val) => {
    if (decimals > 0) {
      return val.toFixed(decimals).replace('.', ',');
    }
    return String(Math.floor(val));
  };
  let startTimestamp = null;
  const step = (timestamp) => {
    if (!startTimestamp) startTimestamp = timestamp;
    const progress = Math.min((timestamp - startTimestamp) / duration, 1);
    const current = progress >= 1 ? end : (progress * (end - start) + start);
    obj.textContent = formatNum(current) + suffix;
    if (progress < 1) {
      obj._animFrameId = window.requestAnimationFrame(step);
    } else {
      obj._animFrameId = null;
    }
  };
  obj._animFrameId = window.requestAnimationFrame(step);
}

function populateSeriesDropdown() {
  const seriesSelect = document.getElementById('filter-series');
  if (!seriesSelect) return;

  const seriesRanges = [
    { label: 'Toutes les séries', value: 'all' },
    { label: 'Série 1000 (Tramway Citadis 305)', value: '1000' },
    { label: 'Série 5200 (Standards GNV Citaro NGT & Scania)', value: '5200' },
    { label: 'Série 6200 (Articulés GNV Scania LFA II)', value: '6200' },
    { label: 'Série 7200 (Standards GNV Citaro NGT - KPN)', value: '7200' },
    { label: 'Série 8200 (Autocars Intouro / Crossway Scolaires & Périurbains)', value: '8200' },
    { label: 'Série 400 / 450 (Citaro C2 & Citaro G C2)', value: '400' },
    { label: 'Série 330 / 360 / 370 (Citelis 18, Crealis 18, GX 427)', value: '300' },
    { label: 'Série 140 / 170 (GX 327 & Crealis 12)', value: '100' },
    { label: 'Série 50 / 90 / 190 / 3200 (Minibus & Midibus)', value: 'minibus' }
  ];

  seriesSelect.innerHTML = seriesRanges.map(s => `<option value="${s.value}">${s.label}</option>`).join('');
}

function getFilteredFleet() {
  return fleetData.filter(vehicle => {
    // Search query
    if (activeFilters.search) {
      const q = activeFilters.search.toLowerCase().trim();
      const matchNumber = vehicle.number ? vehicle.number.toLowerCase().includes(q) : false;
      const altNums = getVehicleAltNumbers(vehicle);
      const matchAltNumbers = altNums.some(a => a.number.toLowerCase().includes(q) || a.label.toLowerCase().includes(q));
      const matchModel = vehicle.model ? vehicle.model.toLowerCase().includes(q) : false;
      const matchBrand = vehicle.brand ? vehicle.brand.toLowerCase().includes(q) : false;
      const matchReg = vehicle.plate ? vehicle.plate.toLowerCase().includes(q) : (vehicle.registration ? vehicle.registration.toLowerCase().includes(q) : false);
      const matchLines = vehicle.lines ? vehicle.lines.some(l => formatLineAssignmentLabel(l).toLowerCase().includes(q)) : false;
      const matchNetwork = vehicle.network ? vehicle.network.toLowerCase().includes(q) : false;
      const matchOperator = vehicle.operator ? vehicle.operator.toLowerCase().includes(q) : false;
      const eng = getVehicleEngine(vehicle);
      const matchEngine = eng ? eng.toLowerCase().includes(q) : false;
      if (!matchNumber && !matchAltNumbers && !matchModel && !matchBrand && !matchReg && !matchLines && !matchNetwork && !matchOperator && !matchEngine) {
        return false;
      }
    }

    // Network filter
    const netCtx = getVehicleNetworkViewContext(vehicle, activeFilters.network);
    if (activeFilters.network !== 'all' && !netCtx.belongsToNetwork) {
      return false;
    }

    // Status filter
    if (activeFilters.status !== 'all') {
      if (activeFilters.status === 'Actuel' || activeFilters.status === 'En Service') {
        if (!netCtx.isActiveInView) return false;
      } else if (netCtx.isTransferredView) {
        if (String(activeFilters.status).toLowerCase() !== 'transféré' && String(activeFilters.status).toLowerCase() !== 'cédé') {
          return false;
        }
      } else if (String(activeFilters.status).toLowerCase() === 'transféré') {
        const sLow = String(vehicle.status || '').toLowerCase();
        const hasOtherNetAlt = getVehicleAltNumbers(vehicle).some(a =>
          a.label && !matchesNetworkFilter(vehicle.network, a.label) &&
          (['twisto', 'astuce', 'lia', 'nomad'].some(k => a.label.toLowerCase().includes(k)) ||
           fleetData.some(other => other.network && other.network !== vehicle.network && matchesNetworkFilter(a.label, other.network)))
        );
        if (sLow !== 'transféré' && sLow !== 'cédé' && !hasOtherNetAlt) return false;
      } else if (vehicle.status !== activeFilters.status) {
        return false;
      }
    }

    // Type filter
    if (activeFilters.type !== 'all') {
      const normType = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (!vehicle.type || !normType(vehicle.type).includes(normType(activeFilters.type))) {
        return false;
      }
    }

    // Energy filter
    if (activeFilters.energy !== 'all') {
      const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (!vehicle.energy || !norm(vehicle.energy).includes(norm(activeFilters.energy))) {
        return false;
      }
    }

    // Series filter
    if (activeFilters.series !== 'all') {
      const numInt = parseInt(String(netCtx.displayNumber).replace(/[^0-9]/g, ''), 10);
      if (activeFilters.series === '1000' && (isNaN(numInt) || numInt < 1000 || numInt > 1099)) return false;
      if (activeFilters.series === '5200' && (isNaN(numInt) || numInt < 5200 || numInt > 5299)) return false;
      if (activeFilters.series === '6200' && (isNaN(numInt) || numInt < 6200 || numInt > 6299)) return false;
      if (activeFilters.series === '7200' && (isNaN(numInt) || numInt < 7200 || numInt > 7299)) return false;
      if (activeFilters.series === '8200' && (isNaN(numInt) || numInt < 8200 || numInt > 8299)) return false;
      if (activeFilters.series === '400' && (isNaN(numInt) || numInt < 400 || numInt > 499)) return false;
      if (activeFilters.series === '300' && (isNaN(numInt) || numInt < 300 || numInt > 399)) return false;
      if (activeFilters.series === '100' && (isNaN(numInt) || numInt < 100 || numInt > 199)) return false;
      if (activeFilters.series === 'minibus' && (isNaN(numInt) || (numInt >= 100 && numInt < 3200 && numInt !== 190 && numInt !== 191 && numInt !== 192 && numInt !== 91 && numInt !== 92 && numInt !== 93 && numInt !== 94 && numInt !== 96 && numInt !== 99))) return false;
    }

    return true;
  }).sort((a, b) => {
    const ctxA = getVehicleNetworkViewContext(a, activeFilters.network);
    const ctxB = getVehicleNetworkViewContext(b, activeFilters.network);
    const unknownA = isUnknownFleetNumber(ctxA.displayNumber);
    const unknownB = isUnknownFleetNumber(ctxB.displayNumber);
    const numA = unknownA ? 0 : (parseInt(String(ctxA.displayNumber).replace(/[^0-9]/g, ''), 10) || 0);
    const numB = unknownB ? 0 : (parseInt(String(ctxB.displayNumber).replace(/[^0-9]/g, ''), 10) || 0);
    const dateA = a.serviceDate || a.inServiceDate || '';
    const dateB = b.serviceDate || b.inServiceDate || '';

    if (fleetSort === 'desc') {
      if (unknownA !== unknownB) return unknownA ? 1 : -1;
      if (unknownA && unknownB) return String(a.model || '').localeCompare(String(b.model || ''), 'fr');
      return numB - numA;
    } else if (fleetSort === 'year-desc') {
      const cmp = dateB.localeCompare(dateA);
      if (cmp !== 0) return cmp;
      if (unknownA !== unknownB) return unknownA ? 1 : -1;
      return numB - numA;
    } else if (fleetSort === 'year-asc') {
      const cmp = dateA.localeCompare(dateB);
      if (cmp !== 0) return cmp;
      if (unknownA !== unknownB) return unknownA ? 1 : -1;
      return numA - numB;
    }
    // Default: 'asc'
    if (unknownA !== unknownB) return unknownA ? 1 : -1;
    if (unknownA && unknownB) return String(a.model || '').localeCompare(String(b.model || ''), 'fr');
    return numA - numB;
  });
}

function setFleetSort(sortValue) {
  fleetSort = sortValue;
  renderFleet();
}

function renderFleet() {
  const container = document.getElementById('fleet-container');
  const countEl = document.getElementById('fleet-results-count');
  if (!container) return;

  const filtered = getFilteredFleet();

  if (countEl) {
    countEl.textContent = `${filtered.length} véhicule${filtered.length > 1 ? 's' : ''} trouvé${filtered.length > 1 ? 's' : ''}`;
  }

  if (filtered.length === 0) {
    container.className = 'col-span-full';
    container.innerHTML = `
      <div class="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
        <div class="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
          <i data-lucide="bus-front" class="w-8 h-8"></i>
        </div>
        <h4 class="text-lg font-bold text-slate-800 dark:text-slate-200">Aucun véhicule ne correspond aux filtres</h4>
        <p class="text-xs text-slate-400 mt-1 max-w-sm mx-auto">Essayez de modifier votre recherche ou de réinitialiser les filtres pour afficher l'ensemble du parc.</p>
        <button onclick="resetFleetFilters()" class="mt-4 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition">
          Réinitialiser tous les filtres
        </button>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  if (viewMode === 'naotc') {
    container.className = 'col-span-full space-y-6';
    container.innerHTML = renderVehicleNaotc(filtered);
  } else if (viewMode === 'grid') {
    container.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
    container.innerHTML = filtered.map(v => renderVehicleCard(v)).join('');
  } else {
    container.className = 'col-span-full';
    container.innerHTML = renderVehicleTable(filtered);
  }

  lucide.createIcons();
}

function setFleetViewMode(mode) {
  viewMode = mode;
  ['naotc', 'grid', 'table'].forEach(m => {
    const btn = document.getElementById(`view-mode-${m}`);
    if (btn) {
      if (m === mode) {
        btn.classList.add('bg-white', 'dark:bg-slate-700', 'shadow-sm', 'text-emerald-600', 'dark:text-emerald-400');
        btn.classList.remove('text-slate-500');
      } else {
        btn.classList.remove('bg-white', 'dark:bg-slate-700', 'shadow-sm', 'text-emerald-600', 'dark:text-emerald-400');
        btn.classList.add('text-slate-500');
      }
    }
  });
  renderFleet();
}

function calculateAge(dateStr) {
  const months = calculateAgeMonths(dateStr);
  if (months === null) return '';
  return formatMonthsAsAge(months);
}

const collapsedGabarits = {};
const collapsedModels = {};

function toggleGabaritCollapse(key) {
  collapsedGabarits[key] = !collapsedGabarits[key];
  const body = document.getElementById(`body-gab-${key}`);
  const chev = document.getElementById(`chev-gab-${key}`);
  if (body) body.classList.toggle('hidden', collapsedGabarits[key]);
  if (chev) chev.style.transform = collapsedGabarits[key] ? 'rotate(-90deg)' : 'rotate(0deg)';
}

function toggleModelCollapse(key) {
  collapsedModels[key] = !collapsedModels[key];
  const table = document.getElementById(`table-mod-${key}`);
  const chev = document.getElementById(`chev-mod-${key}`);
  if (table) table.classList.toggle('hidden', collapsedModels[key]);
  if (chev) chev.style.transform = collapsedModels[key] ? 'rotate(-90deg)' : 'rotate(0deg)';
}

function renderVehicleNaotc(vehicles) {
  const GABARIT_LIST = [
    { title: "Tramway", icon: "tram-front", matcher: v => (v.type && v.type.includes('Tramway')) || (v.gabarit && v.gabarit.includes('Tramway')) },
    { title: "Bus Articulés (18 m)", icon: "bus", matcher: v => (v.type && v.type.includes('Articulé')) || (v.gabarit && v.gabarit.includes('Articulé')) },
    { title: "Bus Standards (12 m)", icon: "bus", matcher: v => (v.type && v.type.includes('Standard')) || (v.gabarit && v.gabarit.includes('Standard')) },
    { title: "Midibus & Minibus", icon: "van", matcher: v => (v.type && (v.type.includes('Mini') || v.type.includes('Midi') || v.type.includes('Navette'))) || (v.gabarit && v.gabarit.includes('Mini')) },
    { title: "Autocars interurbains & scolaires", icon: "shield", matcher: v => (v.type && v.type.includes('Autocar')) || (v.gabarit && v.gabarit.includes('Autocar')) }
  ];
  GABARIT_LIST.push({
    title: "Autres matériels",
    icon: "bus",
    matcher: v => !GABARIT_LIST.slice(0, 5).some(g => g.matcher(v))
  });

  let html = '';

  GABARIT_LIST.forEach((gab, gIndex) => {
    const matchedVehicles = vehicles.filter(gab.matcher);
    if (matchedVehicles.length === 0) return;

    // Regrouper par Modèle
    const modelGroups = {};
    matchedVehicles.forEach(v => {
      const modelKey = `${v.brand || ''} ${v.model || 'Inconnu'}`.trim();
      if (!modelGroups[modelKey]) modelGroups[modelKey] = [];
      modelGroups[modelKey].push(v);
    });

    const isGabCollapsed = !!collapsedGabarits[gIndex];

    const modelsHtml = Object.keys(modelGroups).sort().map((mKey, mIndex) => {
      const mVehicles = modelGroups[mKey];
      const firstV = mVehicles[0];
      const fullModelKey = `${gIndex}_${mIndex}`;
      const isModCollapsed = !!collapsedModels[fullModelKey];

      const energyBadgeClass = getVehicleEnergyBadgeClass(firstV.energy);

      return `
        <div class="naotc-model-card" id="card-mod-${fullModelKey}">
          <div class="naotc-model-head" onclick="toggleModelCollapse('${fullModelKey}')">
            <div class="flex items-center gap-3 flex-wrap">
              <span class="naotc-model-title">${firstV.model}</span>
              <span class="naotc-model-brand">${firstV.brand || ''}</span>
              <span class="px-2.5 py-0.5 text-[10px] font-bold rounded-full whitespace-nowrap ${energyBadgeClass}">
                ${firstV.energy || 'Diesel'}
              </span>
            </div>
            <div class="naotc-model-count">
              ${mVehicles.length} véhicule${mVehicles.length > 1 ? 's' : ''}
            </div>
            <i data-lucide="chevron-down" id="chev-mod-${fullModelKey}" class="w-4 h-4 text-slate-400 transition-transform ml-2" style="transform:${isModCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)'}"></i>
          </div>

          <div class="overflow-x-auto ${isModCollapsed ? 'hidden' : ''}" id="table-mod-${fullModelKey}">
            <table class="naotc-vtable">
              <thead>
                <tr>
                  <th>N° Parc</th>
                  <th>Immatriculation</th>
                  <th>Mise en circulation</th>
                  <th>Exploitant</th>
                  <th>Dépôt</th>
                  <th>Statut</th>
                  <th class="text-right">Fiche</th>
                </tr>
              </thead>
              <tbody>
                ${mVehicles.map(v => {
                  const ctx = getVehicleNetworkViewContext(v);
                  const alts = ctx.otherNumbers;
                  const statusClass = ctx.isTransferredView
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : (ctx.isActiveInView
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300');
                  return `
                  <tr onclick="openVehicleModal('${v.id}')">
                    <td class="font-bold text-slate-900 dark:text-white">
                      <span class="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                        N° ${escapeHtmlSafe(ctx.displayNumber)}
                      </span>
                      ${alts.length > 0 ? `<span class="ml-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">(${alts.map(a => 'N° ' + escapeHtmlSafe(a.number) + (ctx.isTransferredView && a.label ? ' • ' + escapeHtmlSafe(a.label) : '')).join(', ')})</span>` : ''}
                    </td>
                    <td>${renderLicensePlate(v.plate || v.registration)}</td>
                    <td class="font-medium">${formatDate(v.serviceDate || v.inServiceDate)} <span class="text-[10px] text-slate-400">(${calculateAge(v.serviceDate || v.inServiceDate)})</span></td>
                    <td>${v.operator || '-'}</td>
                    <td>${v.depot || '-'}</td>
                    <td>
                      <span class="px-2 py-0.5 text-[10px] font-bold rounded-full whitespace-nowrap ${statusClass}" title="${ctx.isTransferredView && ctx.targetNetwork ? `Transféré vers ${escapeHtmlSafe(ctx.targetNetwork)}` : ''}">
                        ${escapeHtmlSafe(ctx.displayStatusLabel)}
                      </span>
                    </td>
                    <td class="text-right">
                      <a href="${getVehicleSeoPagePath(v)}" onclick="event.preventDefault(); event.stopPropagation(); openVehicleModal('${v.id}');" class="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline">Voir fiche →</a>
                    </td>
                  </tr>
                `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    html += `
      <div class="naotc-gabarit-section">
        <div class="naotc-gabarit-head" onclick="toggleGabaritCollapse('${gIndex}')">
          <div class="naotc-gabarit-title">
            <i data-lucide="${gab.icon}" class="w-5 h-5 text-emerald-600"></i>
            <span>${gab.title}</span>
          </div>
          <div class="flex items-center gap-3">
            <span class="naotc-gabarit-badge">${matchedVehicles.length} véhicules</span>
            <i data-lucide="chevron-down" id="chev-gab-${gIndex}" class="w-4 h-4 text-slate-400 transition-transform" style="transform:${isGabCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)'}"></i>
          </div>
        </div>

        <div class="naotc-gabarit-body ${isGabCollapsed ? 'hidden' : ''}" id="body-gab-${gIndex}">
          ${modelsHtml}
        </div>
      </div>
    `;
  });

  return html;
}


function renderVehicleCard(v) {
  const isTram = v.type === 'Tramway';
  const ctx = getVehicleNetworkViewContext(v);
  const isActif = ctx.isActiveInView;
  const statusLabel = ctx.displayStatusLabel;
  const altNums = ctx.otherNumbers;
  const cardStatusBadgeClass = ctx.isTransferredView
    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
    : (isActif
      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
      : 'bg-red-500/20 text-red-300 border border-red-500/30');
  
  // Badges styling
  const energyBadgeClass = getVehicleEnergyBadgeClass(v.energy);

  // Network badge color (official logo colors)
  let networkBadgeBg = 'bg-slate-900/80 text-slate-200';
  if (v.network && /twisto/i.test(v.network)) networkBadgeBg = 'bg-[#00547f]/95 text-white';
  else if (v.network && /astuce/i.test(v.network)) networkBadgeBg = 'bg-[#dd0071]/95 text-white';
  else if (v.network && /\blia\b/i.test(v.network)) networkBadgeBg = 'bg-[#1d1d1b]/95 text-white border border-[#a99887]/50';
  else if (v.network && /nomad/i.test(v.network)) networkBadgeBg = 'bg-[#ef434d]/95 text-white';
  else if (v.network && /fil bleu/i.test(v.network)) networkBadgeBg = 'bg-[#31357D]/95 text-white';

  // Extract unique line badges with their official colors (active lines first, fallback to latest past lines)
  const rawLines = Array.isArray(v.lines) ? v.lines : [];
  const activeRawLines = rawLines.filter(l => !isPastLineAssignment(l));
  const sourceLines = activeRawLines.length > 0 ? activeRawLines : rawLines.slice(0, 1);
  const netName = String(v.network || '').trim();
  const seenTokens = new Set();
  const lineTokens = [];
  sourceLines.forEach(entry => {
    const { linesText } = splitLineAssignmentParts(entry);
    String(linesText || '')
      .split(/[,/]+/)
      .map(t => t.trim())
      .filter(Boolean)
      .forEach(tok => {
        const key = tok.toLowerCase();
        if (!seenTokens.has(key)) {
          seenTokens.add(key);
          lineTokens.push(tok);
        }
      });
  });

  const maxCardBadges = 5;
  const visibleTokens = lineTokens.slice(0, maxCardBadges);
  const extraCount = lineTokens.length - visibleTokens.length;

  const linesHtml = visibleTokens.length > 0
    ? visibleTokens.map(token => {
        const match = findMatchingLineObj(token, netName);
        let style;
        if (match) {
          style = { bg: match.color || '#00875A', text: match.textColor || '#FFFFFF' };
        } else if (!netName || /twisto/i.test(netName)) {
          style = (typeof getLineBadgeStyle === 'function' ? getLineBadgeStyle(token) : { bg: '#00875A', text: '#FFFFFF' });
        } else {
          let hash = 0;
          for (let i = 0; i < token.length; i++) hash = token.charCodeAt(i) + ((hash << 5) - hash);
          style = { bg: `hsl(${Math.abs(hash) % 360}, 62%, 38%)`, text: '#FFFFFF' };
        }
        const label = token.replace(/^(Liane|Ligne)\s+/i, '');
        return `<span class="inline-flex items-center justify-center min-w-[26px] h-6 px-2 rounded-md text-[11px] font-black shadow-sm whitespace-nowrap" style="background:${style.bg};color:${style.text};" title="Ligne ${escapeHtmlSafe(token)}">${escapeHtmlSafe(label)}</span>`;
      }).join('') + (extraCount > 0 ? `<span class="inline-flex items-center justify-center h-6 px-1.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 whitespace-nowrap" title="${extraCount} autre(s) ligne(s)">+${extraCount}</span>` : '')
    : '<span class="text-[11px] text-slate-400 italic">Non affecté</span>';

  return `
    <div class="transit-card bg-white dark:bg-slate-800/90 rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-700/80 shadow-sm hover:shadow-xl flex flex-col group cursor-pointer" onclick="openVehicleModal('${v.id}')">
      <!-- Card Image Header -->
      <div class="relative aspect-video w-full overflow-hidden bg-slate-900">
        <img src="${v.photo || 'assets/img/no-photo-bus-tram.jpg'}" alt="${v.model} n°${v.number}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" onerror="this.src='assets/img/no-photo-bus-tram.jpg'" />
        <div class="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-black/30"></div>
        
        <!-- Fleet Number Badge -->
        <div class="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          <span class="px-3 py-1 bg-emerald-600/95 backdrop-blur-md text-white font-extrabold text-sm rounded-lg shadow-lg flex items-center gap-1.5 border border-emerald-400/30">
            <i data-lucide="${isTram ? 'tram-front' : 'bus'}" class="w-4 h-4"></i>
            N° ${escapeHtmlSafe(ctx.displayNumber)}${altNums.length > 0 ? ` <span class="text-[11px] font-bold opacity-85">/ ${altNums.map(a => escapeHtmlSafe(a.number)).join(' / ')}</span>` : ''}
          </span>
          <span class="px-2.5 py-1 text-xs font-semibold rounded-lg backdrop-blur-md whitespace-nowrap ${cardStatusBadgeClass}">
            ${escapeHtmlSafe(statusLabel)}
          </span>
        </div>

        <!-- Network Badge -->
        <div class="absolute top-3 right-3" onclick="event.stopPropagation(); selectNetworkFilter('${v.network}');">
          <span class="px-2.5 py-1 text-xs font-bold rounded-lg backdrop-blur-md ${networkBadgeBg} border border-white/20 hover:scale-105 transition-transform flex items-center gap-1 shadow">
            <i data-lucide="map-pin" class="w-3 h-3"></i> ${v.network || 'Twisto'}
          </span>
        </div>

        <!-- Bottom Image Content: Model -->
        <div class="absolute bottom-3 left-3 right-3 text-white">
          <h4 class="font-bold text-lg leading-tight drop-shadow-md truncate">${v.model}</h4>
          <p class="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
            <i data-lucide="calendar" class="w-3.5 h-3.5"></i> Mise en service : ${formatDate(v.serviceDate)}
          </p>
        </div>
      </div>

      <!-- Card Body -->
      <div class="p-4 flex-1 flex flex-col justify-between gap-3">
        <!-- License Plate & Energy -->
        <div class="flex items-center justify-between gap-2">
          ${renderLicensePlate(v.registration)}
          <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold flex-shrink-0 ${energyBadgeClass}">
            ${v.energy ? v.energy.split(' ')[0] : 'Diesel'}
          </span>
        </div>

        <!-- Quick Specs Grid -->
        <div class="grid grid-cols-2 gap-2.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-50/90 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
          <div class="min-w-0">
            <span class="block text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500 font-semibold">${isActif ? 'Exploitant' : 'Dernier exploitant'}</span>
            <span class="font-bold text-slate-800 dark:text-slate-200 truncate block mt-0.5">${v.operator || (isActif ? 'Keolis Caen la mer' : '-')}</span>
          </div>
          <div class="min-w-0">
            <span class="block text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500 font-semibold">${isActif ? 'Dépôt' : 'Dernier dépôt'}</span>
            <span class="font-semibold text-slate-700 dark:text-slate-300 truncate block mt-0.5">${v.depot || (isActif ? 'Dépôt de Caen' : '-')}</span>
          </div>
        </div>

        <!-- Lines and Action -->
        <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            <span class="text-[11px] font-semibold text-slate-400 whitespace-nowrap flex-shrink-0">Lignes :</span>
            <div class="flex flex-wrap items-center gap-1 min-w-0">
              ${linesHtml}
            </div>
          </div>
          <a href="${getVehicleSeoPagePath(v)}" onclick="event.preventDefault(); event.stopPropagation(); openVehicleModal('${v.id}');" class="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 flex-shrink-0 whitespace-nowrap group-hover:translate-x-0.5 transition-transform">
            Détails <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
          </a>
        </div>
      </div>
    </div>
  `;
}

function renderVehicleTable(vehicles) {
  return `
    <div class="overflow-x-auto bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
      <table class="w-full text-left text-xs sm:text-[13px] text-slate-600 dark:text-slate-300">
        <thead class="bg-slate-50 dark:bg-slate-900/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase border-b border-slate-200 dark:border-slate-700">
          <tr>
            <th class="py-3 px-2.5 sm:px-3 whitespace-nowrap">N° Parc</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Réseau</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Modèle</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Exploitant</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Type</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Immat.</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Énergie</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Mise en circulation</th>
            <th class="py-3 px-2.5 whitespace-nowrap">Statut</th>
            <th class="py-3 px-2.5 sm:px-3 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-700/60">
          ${vehicles.map(v => {
            const ctx = getVehicleNetworkViewContext(v);
            const alts = ctx.otherNumbers;
            const dotClass = ctx.isTransferredView
              ? 'bg-amber-500'
              : (ctx.isActiveInView ? 'bg-emerald-500' : 'bg-red-500');
            const statusClass = ctx.isTransferredView
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              : (ctx.isActiveInView
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300');
            const networkDisplay = ctx.isTransferredView
              ? `<span class="text-amber-600 dark:text-amber-400" title="Ancien n° sur ${escapeHtmlSafe(activeFilters.network)}, transféré vers ${escapeHtmlSafe(ctx.targetNetwork)}">${escapeHtmlSafe(activeFilters.network)} → ${escapeHtmlSafe(ctx.targetNetwork)}</span>`
              : escapeHtmlSafe(v.network || 'Twisto');
            return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition cursor-pointer" onclick="openVehicleModal('${v.id}')">
              <td class="py-3 px-2.5 sm:px-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                <div class="flex items-center gap-1.5 whitespace-nowrap">
                  <span class="w-2 h-2 rounded-full flex-shrink-0 ${dotClass}"></span>
                  <span>N° ${escapeHtmlSafe(ctx.displayNumber)}</span>
                  ${alts.length > 0 ? `<span class="text-[10px] font-semibold text-slate-400">(${alts.map(a => 'N° ' + escapeHtmlSafe(a.number) + (ctx.isTransferredView && a.label ? ' • ' + escapeHtmlSafe(a.label) : '')).join(', ')})</span>` : ''}
                </div>
              </td>
              <td class="py-3 px-2.5 font-bold text-xs text-emerald-600 dark:text-emerald-400">${networkDisplay}</td>
              <td class="py-3 px-2.5 font-medium text-slate-800 dark:text-slate-200">${v.model}</td>
              <td class="py-3 px-2.5 text-xs">${v.operator || '-'}</td>
              <td class="py-3 px-2.5 text-xs">${v.type || 'Bus'}</td>
              <td class="py-3 px-2.5 font-mono text-xs whitespace-nowrap">${v.registration || '-'}</td>
              <td class="py-3 px-2.5 whitespace-nowrap align-middle">
                <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${getVehicleEnergyBadgeClass(v.energy)}">
                  ${v.energy || '-'}
                </span>
              </td>
              <td class="py-3 px-2.5 text-xs whitespace-nowrap">${formatDate(v.serviceDate)}</td>
              <td class="py-3 px-2.5 whitespace-nowrap">
                <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${statusClass}" title="${ctx.isTransferredView && ctx.targetNetwork ? `Transféré vers ${escapeHtmlSafe(ctx.targetNetwork)}` : ''}">
                  ${escapeHtmlSafe(ctx.displayStatusLabel)}
                </span>
              </td>
              <td class="py-3 px-2.5 sm:px-3 text-right whitespace-nowrap">
                <a href="${getVehicleSeoPagePath(v)}" onclick="event.preventDefault(); event.stopPropagation(); openVehicleModal('${v.id}');" class="inline-block px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 rounded-lg text-xs font-semibold transition whitespace-nowrap">
                  Voir fiche
                </a>
              </td>
            </tr>
          `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderLicensePlate(plate) {
  if (!plate || plate.includes('Rame')) {
    return `<span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-700/60 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600">${plate || 'Sans immat'}</span>`;
  }

  const cleanPlate = plate.replace(/\s*\(\d+\)/g, '').trim();
  const regMatch = plate.match(/\((\d+)\)/);
  const depNumber = regMatch ? regMatch[1] : '14';

  return `
    <div class="license-plate" title="Immatriculation Région Normandie (${depNumber})">
      <div class="band-f">
        <span>★</span>
        <span>F</span>
      </div>
      <div class="plate-text">${cleanPlate}</div>
      <div class="band-region">
        <span>🏛</span>
        <span>${depNumber}</span>
      </div>
    </div>
  `;
}

function openVehicleModal(id, skipLazyFetch = false) {
  const filtered = getFilteredFleet();
  currentVehicleIndex = filtered.findIndex(v => v.id === id);
  const vehicle = fleetData.find(v => v.id === id);
  if (!vehicle) return;

  // Charger photo & historique de ce véhicule à la demande si pas encore synchronisés
  if (!skipLazyFetch && !vehicle._detailsLoaded && typeof fetchVehicleDetailsFromSupabase === 'function' && (!vehicle.photo || !Array.isArray(vehicle.history))) {
    fetchVehicleDetailsFromSupabase(vehicle.id).then(details => {
      if (!details) return;
      vehicle.photo = details.photo || '';
      vehicle.history = details.history || [];
      vehicle._detailsLoaded = true;
      hydrateVehicleTechSpecs(vehicle);
      const modalEl = document.getElementById('vehicle-modal');
      if (modalEl && !modalEl.classList.contains('hidden') && modalEl.dataset.vehicleId === String(vehicle.id)) {
        openVehicleModal(vehicle.id, true);
      }
    });
  }

  const modal = document.getElementById('vehicle-modal');
  const modalContent = document.getElementById('vehicle-modal-content');
  if (!modal || !modalContent) return;
  modal.dataset.vehicleId = String(vehicle.id || '');

  // Update URL hash for sharing & SEO title
  const seoPath = getVehicleSeoPagePath(vehicle);
  const seoCanonical = `https://historique-tc.github.io/tc-normandie/${seoPath}`;
  window.history.replaceState(null, '', `?bus=${vehicle.number}`);
  if (typeof updateDocumentSeoMeta === 'function') {
    updateDocumentSeoMeta(
      `${vehicle.type || 'Bus'} N° ${vehicle.number} — ${vehicle.model || ''} (${vehicle.network || 'Twisto'}) | TC Normandie`,
      `Fiche technique, immatriculation, affectations de lignes et historique du ${vehicle.type || 'bus'} N° ${vehicle.number} (${vehicle.model || ''}) sur le réseau ${vehicle.network || 'Twisto'}.`,
      seoCanonical
    );
  }

  const isTram = vehicle.type === 'Tramway';
  const isActif = isVehicleActiveStatus(vehicle.status);
  const statusLabel = formatVehicleStatusLabel(vehicle.status);
  const altNums = getVehicleAltNumbers(vehicle);
  const reformInfo = getVehicleReformInfo(vehicle);
  const lineAssignmentsMeta = getVehicleLineAssignmentsMeta(vehicle);
  const svcDate = vehicle.serviceDate || vehicle.inServiceDate || vehicle.deliveryDate || '';
  const vehAge = calculateAge(svcDate);
  const hasPhotoAuthor = hasVehiclePhoto(vehicle) && vehicle.photoAuthor;

  modalContent.innerHTML = `
    <!-- Modal Header with Image -->
    <div class="relative h-56 sm:h-72 w-full overflow-hidden bg-slate-950 rounded-t-2xl sm:rounded-t-3xl flex-shrink-0">
      <img src="${vehicle.photo || 'assets/img/no-photo-bus-tram.jpg'}" alt="${vehicle.model} n°${vehicle.number}" class="w-full h-full object-cover ${hasVehiclePhoto(vehicle) ? 'cursor-pointer' : ''}" ${hasVehiclePhoto(vehicle) ? `onclick="openVehiclePhotoLightbox('${vehicle.id}', 0)"` : ''} onerror="this.src='assets/img/no-photo-bus-tram.jpg'" />
      <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-black/60 pointer-events-none"></div>
      
      <!-- Close Button -->
      <button onclick="closeVehicleModal()" class="absolute top-3 right-3 sm:top-4 sm:right-4 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/60 backdrop-blur-md text-white hover:bg-black/80 flex items-center justify-center transition z-10">
        <i data-lucide="x" class="w-5 h-5"></i>
      </button>

      <!-- Prev / Next Navigation buttons -->
      <div class="absolute top-1/2 -translate-y-1/2 left-3 right-3 sm:left-4 sm:right-4 flex justify-between pointer-events-none">
        <button onclick="navigateVehicle(-1)" class="pointer-events-auto w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/60 backdrop-blur-md text-white hover:bg-black/80 flex items-center justify-center transition ${currentVehicleIndex <= 0 ? 'opacity-40 cursor-not-allowed' : ''}">
          <i data-lucide="chevron-left" class="w-5 h-5"></i>
        </button>
        <button onclick="navigateVehicle(1)" class="pointer-events-auto w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/60 backdrop-blur-md text-white hover:bg-black/80 flex items-center justify-center transition ${currentVehicleIndex >= filtered.length - 1 ? 'opacity-40 cursor-not-allowed' : ''}">
          <i data-lucide="chevron-right" class="w-5 h-5"></i>
        </button>
      </div>

      <!-- Header Vehicle Badges -->
      <div class="absolute top-3 left-3 right-14 sm:top-4 sm:left-4 sm:right-16 flex flex-wrap gap-1.5 sm:gap-2">
        <span class="px-2.5 py-1 sm:px-3.5 sm:py-1.5 bg-emerald-600 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg flex items-center gap-1.5">
          <i data-lucide="${isTram ? 'tram-front' : 'bus'}" class="w-3.5 h-3.5 sm:w-4 sm:h-4"></i>
          N° ${vehicle.number}
        </span>
        ${altNums.map(a => `
          <span class="px-2 py-1 sm:px-2.5 sm:py-1.5 bg-slate-800/85 backdrop-blur-md text-white font-bold text-[11px] sm:text-xs rounded-xl border border-white/20" title="${a.label ? escapeHtmlSafe(a.label) : 'Autre numéro de parc'}">
            N° ${escapeHtmlSafe(a.number)}${a.label ? ` <span class="opacity-75 font-normal">(${escapeHtmlSafe(a.label)})</span>` : ''}
          </span>
        `).join('')}
        <span class="px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold rounded-xl backdrop-blur-md text-white border border-white/20 ${/twisto/i.test(vehicle.network || 'Twisto') ? 'bg-[#00547f]/90' : /astuce/i.test(vehicle.network || '') ? 'bg-[#dd0071]/90' : /\blia\b/i.test(vehicle.network || '') ? 'bg-[#1d1d1b]/90 border-[#a99887]/60' : /nomad/i.test(vehicle.network || '') ? 'bg-[#ef434d]/90' : /fil bleu/i.test(vehicle.network || '') ? 'bg-[#31357D]/90' : 'bg-slate-800/85'}">
          ${vehicle.network || 'Twisto'}
        </span>
        <span class="px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-xl backdrop-blur-md ${isActif ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-red-500/20 text-red-300 border border-red-500/40'}">
          ${statusLabel}
        </span>
      </div>

      <!-- Photo Author attribution -->
      ${hasPhotoAuthor ? `
        <div class="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 text-[11px] sm:text-xs text-white/90 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-md flex items-center gap-1 pointer-events-none border border-white/15">
          <span class="font-bold">&copy;</span> ${escapeHtmlSafe(vehicle.photoAuthor)}
        </div>
      ` : ''}

      <!-- Bottom Title -->
      <div class="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 ${hasPhotoAuthor ? 'right-24 sm:right-32' : 'right-3 sm:right-4'} text-white pointer-events-none">
        <p class="text-[11px] sm:text-xs font-semibold text-emerald-400 tracking-wider uppercase truncate">${vehicle.type || 'Bus'}${vehicle.operator ? ` • ${escapeHtmlSafe(vehicle.operator)}` : ''}</p>
        <h2 class="text-xl sm:text-3xl font-extrabold drop-shadow-md leading-tight line-clamp-2">${vehicle.model}</h2>
      </div>
    </div>

    <!-- Modal Body -->
    <div class="vehicle-modal-body p-4 sm:p-8 space-y-6 sm:space-y-8 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-b-2xl sm:rounded-b-3xl flex-1 min-h-0 overflow-y-auto">
      
      <!-- Top Action Bar -->
      <div class="flex flex-col items-end gap-1.5 pb-4 border-b border-slate-100 dark:border-slate-800">
        ${(() => {
          const hist = Array.isArray(vehicle.history) ? vehicle.history : [];
          const explicitMod = hist.find(h => h && h.type === 'last_modified' && h.at);
          const rawUpd = explicitMod ? explicitMod.at : (vehicle.updated_at || vehicle.updatedAt);
          if (!rawUpd) return '';
          const d = new Date(rawUpd);
          if (isNaN(d.getTime())) return '';
          const dd = String(d.getDate()).padStart(2, '0');
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          const yy = String(d.getFullYear()).slice(-2);
          return `<span class="text-[11px] font-medium text-slate-400 dark:text-slate-500">Mise à jour le : ${dd}/${mm}/${yy}</span>`;
        })()}
        <div class="flex flex-wrap items-center justify-end gap-2">
          <button onclick="closeVehicleModal(); setTimeout(() => openEditVehicleModal('${vehicle.id}'), 120);" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-md shadow-emerald-600/25" title="Modifier la fiche complète de ce véhicule">
            <i data-lucide="edit-3" class="w-4 h-4"></i> 
            <span>Modifier la fiche</span>
          </button>
          <button onclick="shareVehicle('${vehicle.number}', '${vehicle.model}')" class="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="share-2" class="w-3.5 h-3.5"></i> Partager
          </button>
        </div>
      </div>

      <!-- 1. Technical Specifications Grid (Fiche Technique & Informations) -->
      <div>
        <h3 class="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
          <i data-lucide="info" class="w-5 h-5 text-emerald-600"></i> Fiche Technique & Informations
        </h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">${altNums.length > 0 ? 'Numéros de parc' : 'Numéro de parc'}</span>
            ${altNums.length > 0 ? `
              <div class="font-bold text-sm text-slate-800 dark:text-slate-200 space-y-0.5">
                <div>N° ${escapeHtmlSafe(vehicle.number)}${vehicle.network ? ` <span class="font-semibold text-xs text-slate-500 dark:text-slate-400">(${escapeHtmlSafe(vehicle.network)})</span>` : ''}</div>
                ${altNums.map(a => `<div>N° ${escapeHtmlSafe(a.number)}${a.label ? ` <span class="font-semibold text-xs text-slate-500 dark:text-slate-400">(${escapeHtmlSafe(a.label)})</span>` : ''}</div>`).join('')}
              </div>
            ` : `
              <span class="font-bold text-sm text-slate-800 dark:text-slate-200">N° ${escapeHtmlSafe(vehicle.number)}</span>
            `}
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Réseau de transport</span>
            <span class="font-bold text-sm text-emerald-600 dark:text-emerald-400">${vehicle.network || 'Twisto'}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">${isActif ? 'Exploitant / Transporteur' : 'Dernier exploitant'}</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.operator || (isActif ? 'Keolis Caen la mer' : '-')}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Motorisation / Énergie</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.energy || 'GNV'}</span>
          </div>
          ${(() => {
            const eng = getVehicleEngine(vehicle);
            return eng ? `
              <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                <span class="text-xs text-slate-400 block mb-0.5">Type de moteur</span>
                <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${eng}</span>
              </div>
            ` : '';
          })()}
          ${(() => {
            const gbx = getVehicleGearbox(vehicle);
            return gbx ? `
              <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                <span class="text-xs text-slate-400 block mb-0.5">Boîte de vitesses</span>
                <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${gbx}</span>
              </div>
            ` : '';
          })()}
          ${(() => {
            const bat = getVehicleBattery(vehicle);
            return bat ? `
              <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                <span class="text-xs text-slate-400 block mb-0.5">Batterie</span>
                <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${bat}</span>
              </div>
            ` : '';
          })()}
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Mise en circulation</span>
            <div class="flex flex-wrap items-baseline gap-1.5">
              <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${formatDate(svcDate)}</span>
              ${vehAge ? `<span class="text-xs font-semibold text-emerald-600 dark:text-emerald-400">(${vehAge})</span>` : ''}
            </div>
          </div>
          ${!isActif && reformInfo.date ? `
            <div class="p-3.5 bg-red-50/70 dark:bg-red-950/30 rounded-xl border border-red-200/70 dark:border-red-900/60">
              <span class="text-xs text-red-500 dark:text-red-400 block mb-0.5">Date de ${/^r[ée]form[ée]$/i.test(statusLabel) ? 'réforme' : statusLabel.toLowerCase()}</span>
              <span class="font-bold text-sm text-red-700 dark:text-red-300">${formatDate(reformInfo.date)}</span>
            </div>
          ` : ''}
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">${isActif ? 'Dépôt d\'attache' : 'Dernier dépôt'}</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.depot || (isActif ? 'Dépôt de Caen' : '-')}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Capacité passagers</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.capacity || '102 places'}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Longueur du véhicule</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.length || '12 mètres'}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Nombre de portes</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.doors || '3 portes'}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-0.5">Livrée actuelle</span>
            <span class="font-bold text-sm text-slate-800 dark:text-slate-200">${vehicle.livery || 'Twisto'}</span>
          </div>
          <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
            <span class="text-xs text-slate-400 block mb-1">Immatriculation</span>
            ${renderLicensePlate(vehicle.registration)}
          </div>
          ${(() => {
            const vinVal = getVehicleVin(vehicle);
            return vinVal ? `
              <div class="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800 col-span-2 sm:col-span-1">
                <span class="text-xs text-slate-400 block mb-0.5">Numéro de Châssis (VIN)</span>
                <span class="font-mono text-xs text-slate-800 dark:text-slate-200">${vinVal}</span>
              </div>
            ` : '';
          })()}
        </div>
      </div>

      <!-- 2. Assigned Lines (Affectation actuelle vs Anciennes affectations) -->
      ${(() => {
        const allLines = vehicle.lines || [];
        const currentLines = allLines.filter(l => !isPastLineAssignment(l));
        const pastLines = allLines
          .filter(l => isPastLineAssignment(l))
          .sort((a, b) => parseFrenchPeriodSortValue(formatLineAssignmentLabel(b)) - parseFrenchPeriodSortValue(formatLineAssignmentLabel(a)));
        if (allLines.length === 0) return '';
        const renderAssignmentCard = (entry, isPast, origIdx) => {
          const { linesText, period } = splitLineAssignmentParts(entry);
          const metaObj = lineAssignmentsMeta.find(m => m && (m.lines === linesText || m.raw === entry)) || lineAssignmentsMeta[origIdx] || null;
          const badges = renderLineLogoBadgesHtml(linesText, metaObj);
          const cardClass = isPast
            ? 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900/70 text-red-900 dark:text-red-200'
            : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70 text-emerald-900 dark:text-emerald-200';
          const periodClass = isPast
            ? 'bg-red-100/80 dark:bg-red-900/50 text-red-700 dark:text-red-300'
            : 'bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300';
          return `
            <div class="p-3 rounded-2xl border ${cardClass} flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
              <div class="flex flex-wrap items-center gap-1.5">
                ${badges}
              </div>
              ${period ? `<span class="px-2.5 py-1 rounded-lg text-xs font-bold ${periodClass}">${period}</span>` : ''}
            </div>
          `;
        };
        return `
          <div class="space-y-4">
            ${currentLines.length > 0 ? `
              <div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white mb-2.5 flex items-center gap-2">
                  <i data-lucide="route" class="w-5 h-5 text-emerald-600"></i> ${isActif ? 'Affectation actuelle' : 'Dernière affectation'}
                  <span class="text-[11px] font-medium text-slate-400">(cliquez sur une ligne Twisto pour voir son plan)</span>
                </h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  ${currentLines.map(l => renderAssignmentCard(l, !isActif, allLines.indexOf(l))).join('')}
                </div>
              </div>
            ` : ''}

            ${pastLines.length > 0 ? `
              <div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white mb-2.5 flex items-center gap-2">
                  <i data-lucide="history" class="w-5 h-5 text-red-600"></i> Anciennes affectations
                </h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  ${pastLines.map(l => renderAssignmentCard(l, true, allLines.indexOf(l))).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        `;
      })()}

      <!-- 2b. Exploitants & Dépôts (Actuel en vert, Anciens en rouge) -->
      ${(() => {
        const hist = Array.isArray(vehicle.history) ? vehicle.history : [];
        const currentOpMeta = hist.find(h => h.type === 'operator_current');
        const pastOps = hist
          .filter(h => h.type === 'operator_past')
          .sort((a, b) => parseFrenchPeriodSortValue(b.period || b.date) - parseFrenchPeriodSortValue(a.period || a.date));
        const currentOpName = vehicle.operator ? String(vehicle.operator).trim() : (isActif ? 'Keolis Caen la mer' : '');
        const currentDepot = vehicle.depot ? String(vehicle.depot).trim() : (isActif ? 'Dépôt de Caen' : '');
        const currentPeriod = currentOpMeta && currentOpMeta.period
          ? currentOpMeta.period
          : (isActif && vehicle.serviceDate ? `Depuis ${formatDate(vehicle.serviceDate)}` : '');

        const showCurrentOrLastCard = isActif || !!(currentOpName || currentDepot || currentPeriod);
        if (!showCurrentOrLastCard && pastOps.length === 0) return '';

        const renderOperatorCard = (opName, depotName, periodText, isPast) => {
          const cardCls = isPast
            ? 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900/70'
            : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70';
          const titleCls = isPast ? 'text-red-900 dark:text-red-200' : 'text-emerald-900 dark:text-emerald-200';
          const badgeCls = isPast
            ? 'bg-red-100/80 dark:bg-red-900/50 text-red-700 dark:text-red-300'
            : 'bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300';
          const iconCls = isPast ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400';

          return `
            <div class="p-3.5 rounded-2xl border ${cardCls} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-sm">
              <div class="space-y-1">
                <div class="flex items-center gap-2 font-bold text-sm ${titleCls}">
                  <i data-lucide="${isPast ? 'history' : 'check-circle-2'}" class="w-4 h-4 ${iconCls} flex-shrink-0"></i>
                  <span>${escapeHtmlSafe(opName || 'Non renseigné')}</span>
                </div>
                ${depotName ? `
                  <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 pl-6">
                    <i data-lucide="building-2" class="w-3.5 h-3.5 ${iconCls} flex-shrink-0"></i>
                    <span>${escapeHtmlSafe(depotName)}</span>
                  </div>
                ` : ''}
              </div>
              ${periodText ? `<span class="px-2.5 py-1 rounded-lg text-xs font-bold self-start sm:self-center ${badgeCls}">${escapeHtmlSafe(periodText)}</span>` : ''}
            </div>
          `;
        };

        return `
          <div class="space-y-4">
            ${showCurrentOrLastCard ? `
              <div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white mb-2.5 flex items-center gap-2">
                  <i data-lucide="building-2" class="w-5 h-5 ${isActif ? 'text-emerald-600' : 'text-red-600'}"></i> ${isActif ? 'Exploitant actuel et Dépôt' : 'Dernier exploitant et Dépôt'}
                </h3>
                <div class="grid grid-cols-1 gap-2.5">
                  ${renderOperatorCard(currentOpName, currentDepot, currentPeriod, !isActif)}
                </div>
              </div>
            ` : ''}

            ${pastOps.length > 0 ? `
              <div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white mb-2.5 flex items-center gap-2">
                  <i data-lucide="building-2" class="w-5 h-5 text-red-600"></i> Anciens exploitants et Dépôts
                </h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  ${pastOps.map(op => renderOperatorCard(op.operator || 'Exploitant', op.depot || '', op.period || '', true)).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        `;
      })()}

      <!-- 2c. Photos du Véhicule -->
      ${(() => {
        const galleryItems = getVehicleGalleryItems(vehicle);
        if (galleryItems.length === 0) return '';
        return `
          <div>
            <h3 class="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <i data-lucide="camera" class="w-5 h-5 text-emerald-600"></i> Photos du Véhicule
              <span class="px-2 py-0.5 text-[11px] font-bold rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">${galleryItems.length}</span>
            </h3>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              ${galleryItems.map((p, idx) => `
                <button type="button" onclick="openVehiclePhotoLightbox('${vehicle.id}', ${idx})" class="group relative aspect-video rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-sm hover:shadow-md transition text-left cursor-pointer" title="${p.info ? escapeHtmlSafe(p.info) : ''}">
                  <img src="${p.url}" alt="${vehicle.model} n°${vehicle.number}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300" loading="lazy" />
                  <div class="absolute left-2 right-2 top-2 z-10 flex items-start gap-1.5 pointer-events-none">
                    ${p.line ? `<div class="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">${resolvePhotoLineBadgeHtml(p.line, p.network || vehicle.network, p.lineBg, p.lineText)}</div>` : ''}
                    ${p.date ? `<span class="ml-auto shrink-0 whitespace-nowrap px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-white text-[10px] font-semibold border border-white/20">${formatDate(p.date)}</span>` : ''}
                  </div>
                  <div class="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-2 flex items-end justify-between gap-2 text-white pointer-events-none">
                    ${p.author ? `<span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-900/75 backdrop-blur-sm border border-white/15 text-[10px] font-bold leading-none text-white/95 max-w-full truncate" aria-label="Copyright ${escapeHtmlSafe(p.author)}">&copy; ${escapeHtmlSafe(p.author)}</span>` : '<span></span>'}
                    <i data-lucide="maximize-2" class="w-3.5 h-3.5 opacity-85 shrink-0"></i>
                  </div>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      })()}

      <!-- 3a. Informations voyageurs (SIV & Girouettes) -->
      ${renderPassengerInfoSectionHtml(vehicle)}

      <!-- 3. Equipment & Features (Équipements & Confort) -->
      <div>
        <h3 class="text-base font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
          <i data-lucide="check-circle" class="w-5 h-5 text-emerald-600"></i> Équipements & Confort du Véhicule
        </h3>
        ${vehicle.features && vehicle.features.length > 0 ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
            ${vehicle.features.map(f => `
              <div class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <span class="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                  <i data-lucide="check" class="w-3.5 h-3.5"></i>
                </span>
                <span class="font-medium">${escapeHtmlSafe(f)}</span>
              </div>
            `).join('')}
          </div>
        ` : `
          <p class="text-xs text-slate-400 italic">Aucun équipement spécifié pour le moment.</p>
        `}
      </div>

      <!-- 4. History Timeline (Historique Chronologique du Véhicule - du plus récent au plus ancien) -->
      ${(() => {
        const extractPeriod = (ev) => {
          const m = String(ev || '').match(/\(([^)]+)\)\s*\.?\s*$/);
          return m ? m[1].trim() : '';
        };
        const normalizePeriod = (p) => String(p || '').toLowerCase().replace(/\s+/g, ' ').trim();

        const rawList = (vehicle.history || [])
          .filter(h => h && !['photo_gallery', 'photo_main_meta', 'engine_spec', 'gearbox_spec', 'battery_spec', 'vin_spec', 'last_modified', 'passenger_info', 'alt_numbers', 'line_assignments_meta'].includes(h.type));

        const structuredOpPeriods = new Set(
          rawList
            .filter(h => h.type === 'operator_past' || h.type === 'operator_current')
            .map(h => normalizePeriod(h.period))
            .filter(Boolean)
        );

        // Supprimer les doublons manuels "Exploité par ..." si déjà couverts par Exploitant actuel / Anciens exploitants
        const seenEvents = new Set();
        const timelineHistory = rawList
          .filter(h => {
            if (h.type !== 'operator_past' && h.type !== 'operator_current') {
              const evStr = String(h.event || '').trim();
              if (/^exploit[ée]\s+par/i.test(evStr) && structuredOpPeriods.size > 0) {
                const evPeriod = normalizePeriod(extractPeriod(evStr));
                if (!evPeriod || structuredOpPeriods.has(evPeriod)) return false;
              }
            }
            const dedupKey = `${h.type || 'ev'}|${normalizePeriod(h.period || extractPeriod(h.event) || h.date)}|${String(h.event || '').trim().toLowerCase()}`;
            if (seenEvents.has(dedupKey)) return false;
            seenEvents.add(dedupKey);
            return true;
          })
          .map(h => {
            if (!isActif && h.type === 'operator_current') {
              return {
                ...h,
                type: 'operator_last',
                event: String(h.event || '').replace(/^Exploitant actuel\s*:/i, 'Dernier exploitant :')
              };
            }
            return h;
          });

        // Synthèse automatique d'un événement de transfert si un ancien numéro indique un autre réseau et qu'aucun événement transfert n'est déjà saisi
        const hasTransferEvent = timelineHistory.some(h =>
          h.type === 'transfer' || /transf[ée]r[ée]/i.test(String(h.event || ''))
        );
        if (!hasTransferEvent && vehicle.network) {
          const currentOpMeta = rawList.find(h => h.type === 'operator_current');
          const pastOpList = rawList.filter(h => h.type === 'operator_past');
          getVehicleAltNumbers(vehicle).forEach(alt => {
            if (!alt.label || matchesNetworkFilter(vehicle.network, alt.label)) return;
            const looksLikeNetwork = ['twisto', 'astuce', 'lia', 'nomad', 'fil bleu', 'keolis', 'transdev', 'ratp', 'cap', 'astro', 'mantois']
              .some(k => alt.label.toLowerCase().includes(k)) ||
              (typeof fleetData !== 'undefined' && fleetData.some(other => other.network && matchesNetworkFilter(alt.label, other.network)));
            if (!looksLikeNetwork) return;
            const matchedPastOp = pastOpList.find(po =>
              (alt.label.toLowerCase().includes('twisto') && /caen|twisto/i.test(String(po.operator || '') + ' ' + String(po.depot || ''))) ||
              (po.operator && po.operator.toLowerCase().includes(alt.label.toLowerCase()))
            );
            const periodText = alt.period
              || (matchedPastOp && matchedPastOp.period ? matchedPastOp.period : '')
              || (currentOpMeta && currentOpMeta.period ? currentOpMeta.period : '');
            timelineHistory.push({
              type: 'transfer',
              date: '',
              period: periodText || 'Transfert de réseau',
              event: `Transféré de ${alt.label} (N° ${alt.number}) vers ${vehicle.network} (N° ${vehicle.number})${alt.period ? ` — ${alt.period}` : ''}`
            });
          });
        }

        // Garantir l'affichage de la réforme / cession / préservation dans l'historique si le statut n'est plus en service
        if (!isActif) {
          const hasReformEvent = timelineHistory.some(h =>
            h.type === 'status_change' ||
            /r[ée]form[ée]|retrait\s+du\s+service|radi[ée]|c[ée]d[ée]|vendu|pr[ée]serv[ée]/i.test(String(h.event || ''))
          );
          if (!hasReformEvent) {
            const st = String(vehicle.status || 'Réformé').trim();
            let defaultEv = `Véhicule ${st.toLowerCase()} (retiré du service actif).`;
            if (/c[ée]d[ée]/i.test(st)) defaultEv = `Véhicule cédé / vendu à un tiers.`;
            else if (/pr[ée]serv[ée]/i.test(st)) defaultEv = `Véhicule préservé (collection).`;
            timelineHistory.unshift({
              type: 'status_change',
              status: st,
              date: reformInfo.date || '',
              period: reformInfo.date ? formatDate(reformInfo.date) : st,
              event: reformInfo.note ? `${defaultEv} ${reformInfo.note}` : defaultEv
            });
          }
        }

        timelineHistory.sort((a, b) => {
          const isStatusA = a.type === 'status_change' || /r[ée]form[ée]|retrait\s+du\s+service|c[ée]d[ée]|pr[ée]serv[ée]/i.test(String(a.event || ''));
          const isStatusB = b.type === 'status_change' || /r[ée]form[ée]|retrait\s+du\s+service|c[ée]d[ée]|pr[ée]serv[ée]/i.test(String(b.event || ''));
          const pA = a.period || extractPeriod(a.event) || a.date;
          const pB = b.period || extractPeriod(b.event) || b.date;
          const valA = parseFrenchPeriodSortValue(pA);
          const valB = parseFrenchPeriodSortValue(pB);
          if (!valA && isStatusA && valB) return -1;
          if (!valB && isStatusB && valA) return 1;
          if (valB !== valA) return valB - valA;
          if (isStatusA && !isStatusB) return -1;
          if (isStatusB && !isStatusA) return 1;
          if (a.type === 'operator_current' && b.type !== 'operator_current') return -1;
          if (b.type === 'operator_current' && a.type !== 'operator_current') return 1;
          return 0;
        });

        return `
          <div>
            <h3 class="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <i data-lucide="history" class="w-5 h-5 text-emerald-600"></i> Historique Chronologique du Véhicule
            </h3>
            ${timelineHistory.length > 0 ? `
              <div class="relative pl-6 border-l-2 border-emerald-500/40 space-y-6 ml-2">
                ${timelineHistory.map(h => {
                  const isRedDot = h.type === 'operator_past' || h.type === 'operator_last' || h.type === 'status_change' || /r[ée]form[ée]|retrait|radi[ée]/i.test(String(h.event || ''));
                  const isTransferDot = !isRedDot && (h.type === 'transfer' || /transf[ée]r[ée]/i.test(String(h.event || '')));
                  const dotCls = isRedDot ? 'bg-red-500' : (isTransferDot ? 'bg-amber-500' : 'bg-emerald-600');
                  const dateTextCls = isRedDot ? 'text-red-600 dark:text-red-400' : (isTransferDot ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400');
                  const evPeriod = extractPeriod(h.event);
                  const dateLabel = h.period || evPeriod || formatDate(h.date);
                  return `
                    <div class="relative group">
                      <div class="absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full ${dotCls} border-2 border-white dark:border-slate-900 shadow"></div>
                      <span class="text-xs font-bold ${dateTextCls} block">${escapeHtmlSafe(dateLabel)}</span>
                      <p class="text-sm text-slate-700 dark:text-slate-200 mt-0.5 font-medium">${escapeHtmlSafe(h.event)}</p>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `
              <p class="text-xs text-slate-400 italic">Historique non renseigné.</p>
            `}
          </div>
        `;
      })()}

      <!-- Observations / Notes -->
      ${vehicle.notes ? `
        <div class="p-4 bg-amber-50 dark:bg-amber-950/40 rounded-2xl border border-amber-200/60 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-sm">
          <div class="flex items-center gap-2 font-bold mb-1">
            <i data-lucide="message-square" class="w-4 h-4 text-amber-600"></i> Note d'observation :
          </div>
          <p>${vehicle.notes}</p>
        </div>
      ` : ''}

    </div>
  `;

  modal.classList.remove('hidden');
  modal.scrollTop = 0;
  const bodyEl = modalContent.querySelector('.vehicle-modal-body');
  if (bodyEl) bodyEl.scrollTop = 0;
  document.body.classList.add('overflow-hidden');
  lucide.createIcons();
}

function closeVehicleModal() {
  const modal = document.getElementById('vehicle-modal');
  if (modal) {
    modal.classList.add('hidden');
    delete modal.dataset.vehicleId;
  }
  document.body.classList.remove('overflow-hidden');
  window.history.replaceState(null, '', window.location.pathname);
  if (typeof updateDocumentSeoMeta === 'function' && typeof SEO_TAB_META !== 'undefined') {
    const m = SEO_TAB_META[typeof currentActiveTab !== 'undefined' ? currentActiveTab : 'fleet'] || SEO_TAB_META.fleet;
    updateDocumentSeoMeta(m.title, m.desc, 'https://historique-tc.github.io/tc-normandie/');
  }
}

function getVehicleGalleryItems(vehicle) {
  if (!vehicle) return [];
  const hist = Array.isArray(vehicle.history) ? vehicle.history : [];
  const mainMeta = hist.find(h => h.type === 'photo_main_meta');
  const items = [];
  if (hasVehiclePhoto(vehicle)) {
    items.push({
      url: vehicle.photo,
      author: vehicle.photoAuthor || (mainMeta && mainMeta.author) || 'Alexs_14',
      line: (mainMeta && mainMeta.line) || '',
      network: (mainMeta && mainMeta.network) || vehicle.network || '',
      lineBg: (mainMeta && mainMeta.lineBg) || '',
      lineText: (mainMeta && mainMeta.lineText) || '',
      date: (mainMeta && mainMeta.date) || '',
      info: (mainMeta && mainMeta.info) || ''
    });
  }
  if (Array.isArray(vehicle.photos)) {
    vehicle.photos.forEach(p => {
      const url = typeof p === 'string' ? p : (p && p.url);
      if (url && !url.includes('no-photo-bus-tram.jpg') && !items.some(g => g.url === url)) {
        items.push({
          url,
          author: (p && p.author) || vehicle.photoAuthor || 'Spotteur',
          line: (p && p.line) || '',
          network: (p && p.network) || vehicle.network || '',
          lineBg: (p && p.lineBg) || '',
          lineText: (p && p.lineText) || '',
          date: (p && p.date) || '',
          info: (p && p.info) || ''
        });
      }
    });
  }
  hist.filter(h => h.type === 'photo_gallery' && h.url && !String(h.url).includes('no-photo-bus-tram.jpg')).forEach(p => {
    if (!items.some(g => g.url === p.url)) {
      items.push({
        url: p.url,
        author: p.author || 'Spotteur',
        line: p.line || '',
        network: p.network || vehicle.network || '',
        lineBg: p.lineBg || '',
        lineText: p.lineText || '',
        date: p.date || '',
        info: p.info || ''
      });
    }
  });
  if (typeof galleryData !== 'undefined' && Array.isArray(galleryData)) {
    const vehNum = String(vehicle.number || '').trim().toLowerCase();
    const vehNet = String(vehicle.network || '').trim().toLowerCase();
    if (vehNum) {
      galleryData.forEach(rawG => {
        if (!rawG) return;
        const g = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(rawG) : rawG;
        if (!g || g.status === 'pending' || g.status === 'rejected') return;
        const url = String(g.url || '').trim();
        if (!url || url.includes('no-photo-bus-tram.jpg') || items.some(it => it.url === url)) return;
        const gNum = String(g.vehicleNumber || '').trim().toLowerCase();
        if (!gNum || gNum !== vehNum) return;
        const gNet = String(g.network || '').trim().toLowerCase();
        if (gNet && vehNet && !gNet.includes(vehNet) && !vehNet.includes(gNet)) return;
        items.push({
          url,
          author: g.author || 'Spotteur',
          line: g.line || '',
          network: g.network || vehicle.network || '',
          lineBg: g.lineBg || '',
          lineText: g.lineText || '',
          date: g.date || '',
          info: g.info || ''
        });
      });
    }
  }
  return items;
}

function openVehiclePhotoLightbox(vehicleId, index = 0) {
  const vehicle = fleetData.find(v => v.id === vehicleId || v.number === vehicleId);
  const items = getVehicleGalleryItems(vehicle);
  const safeIndex = Math.max(0, Math.min(index, items.length - 1));
  const item = items[safeIndex];
  if (!item) return;

  let lb = document.getElementById('vehicle-photo-lightbox');
  if (!lb) {
    lb = document.createElement('div');
    lb.id = 'vehicle-photo-lightbox';
    lb.className = 'fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-start sm:items-center justify-center p-4 overflow-y-auto';
    lb.onclick = (e) => {
      if (e.target === lb) closeVehiclePhotoLightbox();
    };
    document.body.appendChild(lb);
  }

  const netVal = item.network || (vehicle ? vehicle.network : '');
  const lineBadge = item.line ? resolvePhotoLineBadgeHtml(item.line, netVal, item.lineBg, item.lineText) : '';
  const firstLineToken = item.line ? String(item.line).split(/[,/]+/)[0].trim() : '';
  const matchedLine = (firstLineToken && typeof findMatchingLineObj === 'function')
    ? findMatchingLineObj(firstLineToken, netVal)
    : null;
  const safeVehId = String(vehicle ? (vehicle.id || vehicle.number) : vehicleId).replace(/'/g, "\\'");
  const prevIdx = (safeIndex - 1 + items.length) % items.length;
  const nextIdx = (safeIndex + 1) % items.length;

  const metaParts = [];
  if (netVal) {
    metaParts.push(`<span class="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px] font-bold border border-white/10">${escapeHtmlSafe(netVal)}</span>`);
  }
  if (lineBadge) {
    if (matchedLine) {
      const safeLineId = String(matchedLine.id || '').replace(/'/g, "\\'");
      metaParts.push(`<button type="button" onclick="closeVehiclePhotoLightbox(); if(typeof closeVehicleModal==='function') closeVehicleModal(); if(typeof switchTab==='function') switchTab('lines', false); if(typeof openLineModal==='function') openLineModal('${safeLineId}');" class="inline-flex items-center gap-1.5 text-[11px] font-bold text-white hover:opacity-85 transition cursor-pointer" title="Voir le plan de la ligne">${lineBadge}<i data-lucide="external-link" class="w-3 h-3 text-slate-400"></i></button>`);
    } else {
      metaParts.push(`<span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-white">${lineBadge}</span>`);
    }
  }

  const titleText = vehicle
    ? `${escapeHtmlSafe(vehicle.model || 'Véhicule')} • N°${escapeHtmlSafe(vehicle.number)}`
    : 'Photographie';

  const detailItems = [];
  if (item.date) {
    detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="calendar" class="w-3.5 h-3.5 text-slate-400 flex-shrink-0"></i><span>${formatDate(item.date)}</span></span>`);
  }
  if (item.author) {
    detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="camera" class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0"></i><span>${escapeHtmlSafe(item.author)}</span></span>`);
  }
  if (vehicle && vehicle.livery) {
    detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="palette" class="w-3.5 h-3.5 text-amber-300 flex-shrink-0"></i><span>${escapeHtmlSafe(vehicle.livery)}</span></span>`);
  }
  if (vehicle && vehicle.operator) {
    detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="building-2" class="w-3.5 h-3.5 text-sky-300 flex-shrink-0"></i><span>${escapeHtmlSafe(vehicle.operator)}</span></span>`);
  }
  if (vehicle && vehicle.depot) {
    detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="warehouse" class="w-3.5 h-3.5 text-violet-300 flex-shrink-0"></i><span>Dépôt : ${escapeHtmlSafe(vehicle.depot)}</span></span>`);
  }

  let infoHtml = '';
  const infoTxt = item.info ? String(item.info).trim() : '';
  if (infoTxt) {
    const looksLikePlace = infoTxt.length <= 50 && !/[.!?;\n]/.test(infoTxt) && !/lieu/i.test(infoTxt);
    infoHtml = looksLikePlace
      ? `<p class="text-slate-300 text-xs bg-white/5 border-l-2 border-emerald-400/70 px-3 py-2 rounded-r-lg leading-relaxed"><span class="inline-flex items-center gap-1.5"><i data-lucide="map-pin" class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0"></i><span><strong class="text-white font-bold">Lieu de prise de la photo :</strong> ${escapeHtmlSafe(infoTxt)}</span></span></p>`
      : `<p class="text-slate-300 text-xs bg-white/5 border-l-2 border-emerald-400/70 px-3 py-2 rounded-r-lg leading-relaxed">${escapeHtmlSafe(infoTxt)}</p>`;
  }

  lb.innerHTML = `
    <button type="button" onclick="closeVehiclePhotoLightbox()" class="fixed top-4 right-4 sm:top-6 sm:right-6 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition z-10 cursor-pointer" title="Fermer">
      <i data-lucide="x" class="w-6 h-6"></i>
    </button>
    <div class="relative w-full max-w-5xl my-auto flex flex-col items-center" onclick="event.stopPropagation()">
      <div class="relative w-full max-w-[92vw] max-h-[75vh] aspect-video overflow-hidden rounded-2xl shadow-2xl bg-black">
        <img src="${item.url}" alt="${vehicle ? escapeHtmlSafe(vehicle.model) : 'Photo'}" class="w-full h-full object-cover block" />
        ${renderPhotoWatermarkOverlayHtml(item.author)}
        ${items.length > 1 ? `
          <button type="button" onclick="openVehiclePhotoLightbox('${safeVehId}', ${prevIdx})" class="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition cursor-pointer" title="Photo précédente">
            <i data-lucide="chevron-left" class="w-5 h-5"></i>
          </button>
          <button type="button" onclick="openVehiclePhotoLightbox('${safeVehId}', ${nextIdx})" class="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition cursor-pointer" title="Photo suivante">
            <i data-lucide="chevron-right" class="w-5 h-5"></i>
          </button>
          <span class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-bold border border-white/15">${safeIndex + 1} / ${items.length}</span>
        ` : ''}
      </div>
      <div class="mt-3 w-full max-w-[92vw] sm:max-w-4xl bg-slate-900/85 backdrop-blur-xl border border-white/10 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3" onclick="event.stopPropagation()">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="min-w-0 space-y-1.5">
            ${metaParts.length ? `<div class="flex flex-wrap items-center gap-2">${metaParts.join('')}</div>` : ''}
            <p class="text-white text-base sm:text-lg font-black tracking-tight leading-snug">${titleText}</p>
          </div>
        </div>
        ${detailItems.length ? `<div class="pt-3 border-t border-white/10 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">${detailItems.join('')}</div>` : ''}
        ${infoHtml}
      </div>
    </div>
  `;
  lb.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [lb] });
}

function closeVehiclePhotoLightbox() {
  const lb = document.getElementById('vehicle-photo-lightbox');
  if (lb) lb.classList.add('hidden');
}

function navigateVehicle(direction) {
  const filtered = getFilteredFleet();
  const nextIndex = currentVehicleIndex + direction;
  if (nextIndex >= 0 && nextIndex < filtered.length) {
    openVehicleModal(filtered[nextIndex].id);
  }
}

function shareVehicle(number, model) {
  const url = `${window.location.origin}${window.location.pathname}?bus=${number}`;
  if (navigator.share) {
    navigator.share({
      title: `Bus n°${number} (${model})`,
      text: `Découvrez la fiche détaillée du bus n°${number} sur TC Normandie !`,
      url: url
    }).catch(() => {});
  } else {
    navigator.clipboard.writeText(url);
    showToast(`Lien du bus n°${number} copié !`);
  }
}

function resetFleetFilters() {
  activeFilters = {
    search: '',
    status: 'all',
    type: 'all',
    energy: 'all',
    network: 'all',
    series: 'all'
  };

  const searchInput = document.getElementById('fleet-search');
  if (searchInput) searchInput.value = '';

  const seriesSelect = document.getElementById('filter-series');
  if (seriesSelect) seriesSelect.value = 'all';

  document.querySelectorAll('.filter-btn').forEach(btn => {
    if (btn.dataset.value === 'all') {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  document.querySelectorAll('.network-card').forEach(c => {
    c.classList.remove('border-emerald-600', 'shadow-md', 'scale-[1.02]');
    c.classList.add('border-slate-200', 'dark:border-slate-700');
  });

  const allCard = document.querySelector('.network-card[onclick*="all"]');
  if (allCard) {
    allCard.classList.add('border-emerald-600', 'shadow-md', 'scale-[1.02]');
    allCard.classList.remove('border-slate-200', 'dark:border-slate-700');
  }

  updateFleetStats();
  renderFleet();
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

window.addEventListener('DOMContentLoaded', initFleet);
