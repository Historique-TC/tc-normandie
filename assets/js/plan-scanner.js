/**
 * TC Normandie - Plan Scanner Engine v2 (Photo, Image, PDF, JSON, TXT)
 * Détecte automatiquement les rangées du tracé (simple ou 2 rangées en serpentin),
 * tous les points d'arrêt (creux, pleins, terminus), les boucles/détours en sens unique,
 * l'accessibilité PMR et les noms d'arrêts par redressement d'angle + OCR / PDF vectoriel,
 * sans jamais importer les correspondances.
 */

const PLAN_SCANNER_PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PLAN_SCANNER_PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const PLAN_SCANNER_TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const PLAN_SCANNER_GEMINI_KEY_STORAGE = 'tc_normandie_gemini_api_key_v1';

let planScannerOpen = false;
let planScannerBusy = false;
let planScannerProgress = '';
let planScannerProgressPct = 0;
let planScannerLayoutMode = 'auto'; // 'auto' | 'serpentine' | 'horizontal'
let planScannerIgnoreConns = true;
let planScannerAngleMode = 'auto'; // 'auto' | '60' | '52' | '45' | '0'
let planScannerPreviewDataUrl = '';
let planScannerResult = null;
let _planScannerTesseractWorker = null;
let _planScannerPasteBound = false;

function togglePlanScannerPanel(forceState = null) {
  planScannerOpen = forceState !== null ? !!forceState : !planScannerOpen;
  if (planScannerOpen && !_planScannerPasteBound) {
    document.addEventListener('paste', handlePlanScannerPaste);
    _planScannerPasteBound = true;
  }
  refreshPlanScannerPanel();
}

function refreshPlanScannerPanel() {
  const host = document.getElementById('pe-scanner-panel-host');
  if (host) {
    host.innerHTML = renderPlanScannerPanelHtml();
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [host] });
  }
}

function setPlanScannerProgress(msg, pct = 0) {
  planScannerProgress = msg || '';
  planScannerProgressPct = Math.max(0, Math.min(100, Math.round(pct)));
  const msgEl = document.getElementById('pe-scan-progress-msg');
  const pctEl = document.getElementById('pe-scan-progress-pct');
  const barEl = document.getElementById('pe-scan-progress-bar');
  if (msgEl) msgEl.textContent = planScannerProgress;
  if (pctEl) pctEl.textContent = `${planScannerProgressPct}%`;
  if (barEl) barEl.style.width = `${planScannerProgressPct}%`;
}

function escapeScannerAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getSavedGeminiVisionKey() {
  try { return localStorage.getItem(PLAN_SCANNER_GEMINI_KEY_STORAGE) || ''; } catch (e) { return ''; }
}

function saveGeminiVisionKey(val) {
  try {
    const clean = String(val || '').trim();
    if (clean) localStorage.setItem(PLAN_SCANNER_GEMINI_KEY_STORAGE, clean);
    else localStorage.removeItem(PLAN_SCANNER_GEMINI_KEY_STORAGE);
  } catch (e) {}
}

function loadExternalScriptOnce(src, globalCheckFn) {
  if (typeof globalCheckFn === 'function' && globalCheckFn()) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (typeof globalCheckFn === 'function' && globalCheckFn()) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error(`Impossible de charger ${src}`)));
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Impossible de charger ${src}`));
    document.head.appendChild(s);
  });
}

async function ensurePdfJsLoaded() {
  await loadExternalScriptOnce(PLAN_SCANNER_PDFJS_URL, () => typeof window.pdfjsLib !== 'undefined');
  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PLAN_SCANNER_PDFJS_WORKER_URL;
  }
  return window.pdfjsLib;
}

async function ensureTesseractWorker() {
  await loadExternalScriptOnce(PLAN_SCANNER_TESSERACT_URL, () => typeof window.Tesseract !== 'undefined');
  if (!_planScannerTesseractWorker && window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
    _planScannerTesseractWorker = await window.Tesseract.createWorker('fra');
  }
  return _planScannerTesseractWorker;
}

function handlePlanScannerPaste(e) {
  if (!planScannerOpen || planScannerBusy) return;
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (let i = 0; i < items.length; i++) {
    if (items[i].type && items[i].type.startsWith('image/')) {
      const file = items[i].getAsFile();
      if (file) {
        e.preventDefault();
        processScannedPlanFile(file);
        return;
      }
    }
  }
}

function handlePlanScannerFileInput(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  processScannedPlanFile(file);
  inputEl.value = '';
}

function handlePlanScannerDrop(e) {
  e.preventDefault();
  e.currentTarget.classList.remove('ring-2', 'ring-emerald-500');
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) processScannedPlanFile(file);
}

/* =========================================================================
   DICTIONNAIRE DES ARRÊTS & NETTOYAGE TEXTE
   ========================================================================= */

function getKnownStopsVocabulary() {
  const set = new Set();
  if (typeof linesData !== 'undefined' && Array.isArray(linesData)) {
    linesData.forEach(l => {
      if (!l) return;
      if (Array.isArray(l.stops)) l.stops.forEach(s => { if (s && String(s).trim()) set.add(String(s).trim()); });
      const kc = (l.keyConnections && !Array.isArray(l.keyConnections)) ? l.keyConnections : null;
      if (kc && Array.isArray(kc.oldPlans)) {
        kc.oldPlans.forEach(op => {
          if (op && Array.isArray(op.stops)) op.stops.forEach(s => { if (s && String(s).trim()) set.add(String(s).trim()); });
        });
      }
      const rc = typeof getLineRouteConfig === 'function' ? getLineRouteConfig(l) : null;
      if (rc) {
        (rc.yBranchStops1 || []).forEach(s => { if (s) set.add(String(s).trim()); });
        (rc.yBranchStops2 || []).forEach(s => { if (s) set.add(String(s).trim()); });
      }
    });
  }
  return Array.from(set);
}

function normalizeStopMatchStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`\-_.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinDist(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

const GENERIC_STOP_TOKENS = new Set([
  'c', 'cc', 'centre', 'commercial', 'commerc', 'mairie', 'eglise', 'lycee', 'college',
  'gymnase', 'parc', 'place', 'gare', 'quai', 'campus', 'hopital', 'cimetiere', 'route',
  'piscine', 'residence', 'cite', 'za', 'zi', 'pole', 'st', 'ste', 'saint', 'sainte',
  'de', 'du', 'des', 'la', 'le', 'les', 'd', 'l', 'en', 'sur', 'au', 'aux', 'et', 'a',
  '1', '2', '3', '4', '5', 'jean', 'charles'
]);

function getDistinctiveStopTokens(normStr) {
  return String(normStr || '')
    .split(' ')
    .map(t => t.trim())
    .filter(t => t.length >= 3 && !GENERIC_STOP_TOKENS.has(t));
}

function hasCompatibleDistinctiveTokens(normA, normB) {
  const tokA = getDistinctiveStopTokens(normA);
  const tokB = getDistinctiveStopTokens(normB);
  if (tokA.length === 0 || tokB.length === 0) return true;
  // Vérifier que le mot distinctif principal de l'OCR correspond bien à un mot distinctif du candidat
  const primaryA = tokA[0];
  let bestPrimarySim = 0;
  for (const tb of tokB) {
    if (tb === primaryA) return true;
    const mLen = Math.max(tb.length, primaryA.length);
    const sim = 1 - (levenshteinDist(primaryA, tb) / mLen);
    if (sim > bestPrimarySim) bestPrimarySim = sim;
  }
  return bestPrimarySim >= 0.72;
}

function cleanOcrStopArtifacts(rawName) {
  let clean = String(rawName || '')
    .replace(/[|_•·~^*=+[\]{}<>«»"\\\/©®™%$€@#]/g, ' ')
    .replace(/^\s*[-–.,:;!()&]+\s*/, '')
    .replace(/\s*[-–.,:;!&]+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  // Supprimer les codes de correspondances isolés en fin/début (ex: "12 10 8", "T1 T2")
  clean = clean.replace(/(?:\b(?:T[1-4]|N[1-3]|C[1-9]|F[1-9]|SNCF|TER|[0-9]{1,2}(?:EX)?)\b\s*){2,}$/i, '').trim();
  clean = clean.replace(/^(?:\b(?:T[1-4]|N[1-3]|SNCF|[0-9]{1,2}(?:EX)?)\b\s*){2,}/i, '').trim();

  // Supprimer les petits artefacts OCR en début (ex: "Z o Parc Tertiaire", "x Le Bois", "7 Reine Mathilde")
  clean = clean.replace(/^[0-9]{1,2}\s+(?=[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüç]{2,})/, '').trim();
  clean = clean.replace(/^(?:[A-Za-zÀ-ÿ]{1,2}\s+){1,2}(?=(?:Le|La|Les|L'|D'|Du|De|Au|[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ][a-zàâäéèêëîïôöùûüç]{2,}))/, (prefix) => {
    const pLow = prefix.trim().toLowerCase();
    if (/^(le|la|les|du|de|des|au|st|ste|c\.?|ifs)$/.test(pLow)) return prefix;
    return '';
  }).trim();

  // Supprimer les fragments de labels voisins en fin de chaîne (ex: "( . a", "PA (", "& wv", "& w")
  clean = clean.replace(/\s*\([^)]*$/, '').trim();
  clean = clean.replace(/\s+[A-Z]{1,3}\s*\(?$/, (m) => (/^(CHR|IFS|ZAC|SNCF|TER)$/i.test(m.trim()) ? m : '')).trim();
  clean = clean.replace(/\s+(?:&|\.)\s*[A-Za-z.]{0,4}$/, '').trim();
  clean = clean.replace(/\s+[a-z]{1,2}$/, (m) => (/^(de|du|la|le|et|en|au)$/i.test(m.trim()) ? m : '')).trim();
  clean = clean.replace(/\s*[-–.,:;!()&]+\s*$/, '').trim();

  // Corrections OCR typiques sur plans français / Twisto
  clean = clean
    .replace(/\bC\.?\s*Commerc\.?$/i, 'C. Commercial')
    .replace(/^(?:1|l|\|)FS\b/i, 'IFS')
    .replace(/£glise/gi, 'Église')
    .replace(/\bCo[lt]{1,3}[èe]ge\b/gi, 'Collège')
    .replace(/\bVar[ñn]?ignon\b/gi, 'Varignon')
    .replace(/\bChartes\b/gi, 'Charles')
    .replace(/\bCarretettes\b/gi, 'Carrelettes')
    .replace(/\bFresnet\b/gi, 'Fresnel')
    .replace(/\bLapa[ir]te\b/gi, 'Laporte')
    .replace(/\bValais\b/gi, 'Valois')
    .replace(/\bLe\s+Vat\b/gi, 'Le Val')
    .replace(/\bFleury\s+Maine\b/gi, 'Fleury Mairie')
    .replace(/\buisse\s+Normande\b/gi, 'Suisse Normande')
    .replace(/\bNnrmande\b/gi, 'Normande')
    .replace(/\b(?:Lavigene|Langene|tavigene|tangene)\b/gi, 'Lavigerie')
    .replace(/\bVateuse\b/gi, 'Valeuse')
    .replace(/\bCHRIS\b/g, 'CHR')
    .replace(/\bBranvitle\b/gi, 'Branville')
    .replace(/\bDrabkar\b/gi, 'Drakkar')
    .replace(/\btyautey\b/gi, 'Lyautey')
    .replace(/\bGues\s+de\b/gi, 'Guesde')
    .replace(/\bMa[îi]her[bd]e\b/gi, 'Malherbe')
    .replace(/\bd['’]Harcnurt\b/gi, "d'Harcourt")
    .replace(/\bd['’]F\s*au\b/gi, "d'Eau")
    .replace(/\bLours\b/gi, 'Louis')
    .replace(/\s+(?:[—\-_]+|e{2,}|L\.?\d+)$/i, '')
    .replace(/\s+\d{2,6}$/, '')
    .replace(/(?<=\S\s+\S+)\s+[6789]$/, '')
    .trim();
  return clean;
}

function fuzzyCorrectStopName(rawName, vocab) {
  const clean = cleanOcrStopArtifacts(rawName);
  if (!clean) return '';

  const norm = normalizeStopMatchStr(clean);
  if (!norm || norm.length < 2) return clean;

  const normNums = norm.match(/\d+/g) || [];
  const normWords = norm.split(' ').filter(Boolean);

  let bestMatch = null;
  let bestScore = 0;
  for (const candidate of vocab) {
    const cNorm = normalizeStopMatchStr(candidate);
    if (!cNorm) continue;
    if (cNorm === norm) return candidate;

    // Ne jamais confondre des numéros différents (ex: "Campus 3" vs "Campus 2", "Quai 1" vs "Quai 2")
    const cNums = cNorm.match(/\d+/g) || [];
    if (normNums.length > 0 || cNums.length > 0) {
      if (normNums.join(',') !== cNums.join(',')) continue;
    }

    if (!hasCompatibleDistinctiveTokens(norm, cNorm)) continue;
    if (norm.length >= 7 && (cNorm.startsWith(norm) || norm.startsWith(cNorm))) {
      const lenRatio = Math.min(norm.length, cNorm.length) / Math.max(norm.length, cNorm.length);
      if (lenRatio >= 0.72 && lenRatio > bestScore) {
        bestScore = Math.max(lenRatio, 0.80);
        bestMatch = candidate;
      }
    }
    const maxLen = Math.max(cNorm.length, norm.length);
    if (Math.abs(cNorm.length - norm.length) > Math.max(4, maxLen * 0.35)) continue;
    const dist = levenshteinDist(norm, cNorm);
    const sim = 1 - (dist / maxLen);
    if (sim > bestScore) {
      bestScore = sim;
      bestMatch = candidate;
    }
  }
  const minThreshold = (normWords.length <= 1 && norm.length <= 12) ? 0.86 : 0.78;
  if (bestMatch && bestScore >= minThreshold) {
    return bestMatch;
  }
  return clean;
}

function extractValidityDatesFromText(text) {
  const s = String(text || '').replace(/\s+/g, ' ');
  const m = s.match(/du\s+(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)?\s*([0-9]{1,2}(?:er)?\s+[a-zéûîôà]+\s+20[0-9]{2})\s+(?:jusqu['’]au|au)\s+(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)?\s*([0-9]{1,2}(?:er)?\s+[a-zéûîôà]+\s+20[0-9]{2})/i);
  if (m) {
    return { validFrom: m[1].trim(), validUntil: m[2].trim() };
  }
  return { validFrom: '', validUntil: '' };
}

function isCorrespondenceBadgeText(str) {
  const s = String(str || '').trim();
  if (!s) return true;
  if (/^(T[1-4]|N[1-3]|C[1-9]|F[1-9]|SNCF|TER|RER|[0-9]{1,3}(?:EX|A|B)?)$/i.test(s)) return true;
  if (/^(\d+\s+){1,6}\d+$/.test(s)) return true;
  return false;
}

function isLegendOrZoneHeader(str) {
  const s = String(str || '').trim();
  if (!s) return true;
  if (/^(horaires valables|arrêt accessible|arret accessible|dans les deux sens|mobilité réduite|mobilite reduite|sens unique|terminus|édition|edition|twisto|correspondance|document non contractuel|légende|legende)/i.test(s)) {
    return true;
  }
  return false;
}

/* =========================================================================
   ANALYSE GÉOMÉTRIQUE CANVAS (TRACÉS, TOUS LES POINTS, DÉTOURS, PMR, SERPENTIN)
   ========================================================================= */

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}

function hexToRgb(hex) {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}

function colorDist(r1, g1, b1, r2, g2, b2) {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function analyzeTrackGeometryFromCanvas(canvas, preferredLineColor = '') {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const prefRgb = hexToRgb(preferredLineColor);
  const yStart = Math.floor(h * 0.08);
  const yEnd = Math.max(yStart + 20, h - 2);

  // 1. Trouver la couleur de tracé dominante : lignes fines et vives (rejette les fonds gris/bleus pâles et gros blocs)
  const hueBuckets = new Array(36).fill(0);
  const bucketRgbSum = Array.from({ length: 36 }, () => ({ r: 0, g: 0, b: 0, n: 0 }));

  for (let y = yStart; y < yEnd; y += 2) {
    let spanStart = -1;
    let gap = 0;
    let bestSpan = 0;
    let bestMidX = 0;
    for (let x = 0; x < w; x += 2) {
      const idx = (y * w + x) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      const { s, l } = rgbToHsl(r, g, b);
      if (s >= 0.30 && l >= 0.16 && l <= 0.78) {
        if (spanStart === -1) spanStart = x;
        gap = 0;
        const span = x - spanStart + 2;
        if (span > bestSpan) {
          bestSpan = span;
          bestMidX = Math.floor((spanStart + x) / 2);
        }
      } else if (spanStart !== -1) {
        gap += 2;
        if (gap > 14) {
          spanStart = -1;
          gap = 0;
        }
      }
    }
    if (bestSpan >= Math.max(50, w * 0.16)) {
      const mIdx = (y * w + bestMidX) * 4;
      const mr = data[mIdx], mg = data[mIdx + 1], mb = data[mIdx + 2];
      const mh = rgbToHsl(mr, mg, mb);
      if (mh.s >= 0.30) {
        const bi = Math.min(35, Math.floor(mh.h / 10));
        const prefBonus = (prefRgb && colorDist(mr, mg, mb, prefRgb.r, prefRgb.g, prefRgb.b) < 75) ? 3 : 1;
        hueBuckets[bi] += bestSpan * (mh.s * mh.s) * prefBonus;
        bucketRgbSum[bi].r += mr;
        bucketRgbSum[bi].g += mg;
        bucketRgbSum[bi].b += mb;
        bucketRgbSum[bi].n += 1;
      }
    }
  }

  let bestBucket = 0;
  let bestBucketScore = -1;
  for (let i = 0; i < 36; i++) {
    if (hueBuckets[i] > bestBucketScore) {
      bestBucketScore = hueBuckets[i];
      bestBucket = i;
    }
  }

  let trackRgb = prefRgb || { r: 220, g: 80, b: 150 };
  if (bestBucketScore > 0 && bucketRgbSum[bestBucket].n > 0) {
    trackRgb = {
      r: Math.round(bucketRgbSum[bestBucket].r / bucketRgbSum[bestBucket].n),
      g: Math.round(bucketRgbSum[bestBucket].g / bucketRgbSum[bestBucket].n),
      b: Math.round(bucketRgbSum[bestBucket].b / bucketRgbSum[bestBucket].n)
    };
  }

  const trackChroma = Math.max(trackRgb.r, trackRgb.g, trackRgb.b) - Math.min(trackRgb.r, trackRgb.g, trackRgb.b);
  const isTrackPixel = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const idx = (y * w + x) * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    if (trackChroma >= 28) {
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      if ((maxC - minC) < 22) return false;
    }
    return colorDist(r, g, b, trackRgb.r, trackRgb.g, trackRgb.b) < 70;
  };

  const getPixelInfo = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return { lum: 255, sat: 0, dist: 999 };
    const idx = (y * w + x) * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    return {
      lum: 0.299 * r + 0.587 * g + 0.114 * b,
      sat: maxC === 0 ? 0 : (maxC - minC) / maxC,
      dist: colorDist(r, g, b, trackRgb.r, trackRgb.g, trackRgb.b)
    };
  };

  const getPixelLum = (x, y) => getPixelInfo(x, y).lum;
  const getPixelDistToTrack = (x, y) => getPixelInfo(x, y).dist;

  const isBluePmrPixel = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const idx = (y * w + x) * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    return b > 85 && b > r + 24 && b > g + 8 && r < 120;
  };

  const isDarkNeutralPixel = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const idx = (y * w + x) * 4;
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum < 150 && sat < 0.38;
  };

  // 2. Détecter toutes les rangées horizontales du tracé (tolère les petits points creux / gaps <= 16px)
  const rowScore = new Array(h).fill(0);
  const rowXMin = new Array(h).fill(w);
  const rowXMax = new Array(h).fill(0);

  for (let y = yStart; y < yEnd; y++) {
    let curSpan = 0;
    let gap = 0;
    let spanStart = -1;
    let bestSpan = 0;
    let bestStart = w;
    let bestEnd = 0;
    let totalTrack = 0;

    for (let x = 0; x < w; x++) {
      if (isTrackPixel(x, y)) {
        if (spanStart === -1) spanStart = x;
        curSpan = x - spanStart + 1;
        gap = 0;
        totalTrack++;
        if (curSpan > bestSpan) {
          bestSpan = curSpan;
          bestStart = spanStart;
          bestEnd = x;
        }
      } else if (spanStart !== -1) {
        gap++;
        if (gap > 16) {
          spanStart = -1;
          curSpan = 0;
          gap = 0;
        }
      }
    }
    rowScore[y] = bestSpan >= Math.max(60, w * 0.18) ? totalTrack : 0;
    rowXMin[y] = bestStart;
    rowXMax[y] = bestEnd;
  }

  const maxRowScore = Math.max(...rowScore, 1);
  const bandThresh = Math.max(w * 0.16, maxRowScore * 0.32);
  const rawBands = [];
  let curBand = null;

  for (let y = yStart; y < yEnd; y++) {
    if (rowScore[y] >= bandThresh) {
      if (!curBand) {
        curBand = { yMin: y, yMax: y, xMin: rowXMin[y], xMax: rowXMax[y] };
      } else if (y - curBand.yMax <= 6) {
        curBand.yMax = y;
        curBand.xMin = Math.min(curBand.xMin, rowXMin[y]);
        curBand.xMax = Math.max(curBand.xMax, rowXMax[y]);
      } else {
        rawBands.push(curBand);
        curBand = { yMin: y, yMax: y, xMin: rowXMin[y], xMax: rowXMax[y] };
      }
    }
  }
  if (curBand) rawBands.push(curBand);

  const mergedBands = [];
  rawBands.forEach(b => {
    b.yCenter = Math.round((b.yMin + b.yMax) / 2);
    b.thickness = Math.max(3, b.yMax - b.yMin + 1);
    // Rejeter d'éventuels blocs pleins épais (> 24px de haut) qui ne sont pas des tracés de ligne
    if (b.thickness > Math.max(24, Math.round(h * 0.045))) return;
    const prev = mergedBands[mergedBands.length - 1];
    if (prev && (b.yCenter - prev.yCenter) < Math.max(35, h * 0.08)) {
      prev.yMax = b.yMax;
      prev.yCenter = Math.round((prev.yMin + prev.yMax) / 2);
      prev.thickness = Math.max(3, prev.yMax - prev.yMin + 1);
      prev.xMin = Math.min(prev.xMin, b.xMin);
      prev.xMax = Math.max(prev.xMax, b.xMax);
    } else {
      mergedBands.push(b);
    }
  });

  // 3. Vérifier s'il y a un virage vertical à droite reliant la rangée 1 et la rangée 2 (serpentin)
  let isRightSerpentine = false;
  if (mergedBands.length >= 2) {
    const b0 = mergedBands[0];
    const b1 = mergedBands[1];
    const xCheckStart = Math.max(0, Math.min(b0.xMax, b1.xMax) - Math.round(w * 0.05));
    const xCheckEnd = Math.min(w - 1, Math.max(b0.xMax, b1.xMax) + Math.round(w * 0.04));
    let verticalHits = 0;
    const stepY = Math.max(1, Math.floor((b1.yCenter - b0.yCenter) / 24));
    let totalSample = 0;
    for (let y = b0.yCenter + 8; y < b1.yCenter - 8; y += stepY) {
      totalSample++;
      for (let x = xCheckStart; x <= xCheckEnd; x++) {
        if (isTrackPixel(x, y)) {
          verticalHits++;
          break;
        }
      }
    }
    if (totalSample > 0 && (verticalHits / totalSample) > 0.40) {
      isRightSerpentine = true;
    }
  }

  // 4. Détecter TOUS les arrêts sur chaque bande (simple rail ou double rail Twisto) + boucles/détours
  const rawStops = [];
  const minStopDist = Math.max(20, Math.round(w * 0.015));

  mergedBands.forEach((band, bandIdx) => {
    const yC = band.yCenter;
    const halfT = Math.max(2, Math.ceil(band.thickness / 2));

    // A0) Déterminer si cette bande est un tracé double-rail (2 filets colorés parallèles séparés par un cœur clair)
    const rowFracs = [];
    const spanSampleW = Math.max(1, Math.floor((band.xMax - band.xMin - 20) / 3));
    for (let y = Math.max(0, band.yMin - 1); y <= Math.min(h - 1, band.yMax + 1); y++) {
      let hits = 0;
      let total = 0;
      for (let x = band.xMin + 10; x <= band.xMax - 10; x += 3) {
        total++;
        if (isTrackPixel(x, y)) hits++;
      }
      rowFracs.push({ y, frac: total > 0 ? hits / total : 0 });
    }
    let topPeakY = yC, topPeakFrac = 0;
    let botPeakY = yC, botPeakFrac = 0;
    rowFracs.forEach(rf => {
      if (rf.y <= yC && rf.frac >= topPeakFrac) {
        topPeakFrac = rf.frac;
        topPeakY = rf.y;
      }
      if (rf.y >= yC && rf.frac >= botPeakFrac) {
        botPeakFrac = rf.frac;
        botPeakY = rf.y;
      }
    });
    let midMinFrac = 1;
    rowFracs.forEach(rf => {
      if (rf.y > topPeakY && rf.y < botPeakY && rf.frac < midMinFrac) {
        midMinFrac = rf.frac;
      }
    });
    const isDualRail = (botPeakY - topPeakY >= 3) && topPeakFrac >= 0.25 && botPeakFrac >= 0.25 && midMinFrac < 0.62 * Math.min(topPeakFrac, botPeakFrac);
    band.isDualRail = isDualRail;
    band.railTopOffset = isDualRail ? (topPeakY - yC) : 0;
    band.railBotOffset = isDualRail ? (botPeakY - yC) : 0;

    // Mesurer la luminance et la saturation médianes exactes sur les rails colorés
    const sampleLums = [];
    const sampleSats = [];
    const sampleYs = isDualRail ? [topPeakY, botPeakY] : [yC];
    for (let x = band.xMin; x <= band.xMax; x += 3) {
      sampleYs.forEach(sy => {
        const pInfo = getPixelInfo(x, sy);
        if (pInfo.dist < 72) {
          sampleLums.push(pInfo.lum);
          sampleSats.push(pInfo.sat);
        }
      });
    }
    sampleLums.sort((a, b) => a - b);
    sampleSats.sort((a, b) => a - b);
    const medTrackLum = sampleLums.length > 0 ? sampleLums[Math.floor(sampleLums.length / 2)] : 140;
    const medTrackSat = sampleSats.length > 0 ? sampleSats[Math.floor(sampleSats.length / 2)] : 0.45;

    // A1) Détecter d'abord les boucles / crochets en sens unique sous la barre et leurs jambes verticales
    const detourYMin = yC + halfT + Math.max(10, Math.round(h * 0.022));
    const detourYMax = Math.min(h - 10, yC + Math.max(64, Math.round(h * 0.13)));
    const detourHits = [];
    for (let y = detourYMin; y <= detourYMax; y += 2) {
      let runStart = -1;
      for (let x = band.xMin + 12; x < band.xMax - 12; x++) {
        if (isTrackPixel(x, y)) {
          if (runStart === -1) runStart = x;
        } else {
          if (runStart !== -1 && (x - runStart) >= 8 && (x - runStart) <= w * 0.11) {
            detourHits.push({ x: Math.round((runStart + x) / 2), xMin: runStart, xMax: x - 1, y });
          }
          runStart = -1;
        }
      }
    }
    const detourClusters = [];
    detourHits.sort((a, b) => a.x - b.x).forEach(dh => {
      const prev = detourClusters[detourClusters.length - 1];
      if (prev && Math.abs(dh.x - prev.x) < Math.max(24, w * 0.032)) {
        prev.xSum += dh.x;
        prev.yMax = Math.max(prev.yMax, dh.y);
        prev.xMin = Math.min(prev.xMin, dh.xMin);
        prev.xMax = Math.max(prev.xMax, dh.xMax);
        prev.count++;
        prev.x = Math.round(prev.xSum / prev.count);
      } else {
        detourClusters.push({ x: dh.x, xSum: dh.x, xMin: dh.xMin, xMax: dh.xMax, yMax: dh.y, count: 1 });
      }
    });

    const validDetours = [];
    const detourLegXs = [];
    detourClusters.forEach(dc => {
      if (dc.count < 2) return;
      // Localiser les jambes verticales gauche/droite montant vers la barre principale
      let legLeft = null;
      let legRight = null;
      const scanTop = band.yMax + 2;
      const scanBot = Math.max(scanTop + 4, dc.yMax - 2);
      for (let lx = Math.max(band.xMin + 8, dc.x - Math.round(w * 0.055)); lx <= dc.x; lx++) {
        let vHits = 0;
        let vTot = 0;
        for (let ly = scanTop; ly <= scanBot; ly += 2) {
          vTot++;
          if (isTrackPixel(lx, ly) || isTrackPixel(lx + 1, ly)) vHits++;
        }
        if (vTot > 0 && vHits / vTot >= 0.45) {
          legLeft = lx;
          break;
        }
      }
      for (let rx = Math.min(band.xMax - 8, dc.x + Math.round(w * 0.055)); rx >= dc.x; rx--) {
        let vHits = 0;
        let vTot = 0;
        for (let ly = scanTop; ly <= scanBot; ly += 2) {
          vTot++;
          if (isTrackPixel(rx, ly) || isTrackPixel(rx - 1, ly)) vHits++;
        }
        if (vTot > 0 && vHits / vTot >= 0.45) {
          legRight = rx;
          break;
        }
      }
      // Un vrai détour en U possède les deux jambes verticales reliées à la barre principale
      if (legLeft === null || legRight === null || (legRight - legLeft) < 10) return;
      detourLegXs.push(legLeft);
      detourLegXs.push(legRight);

      let blueHits = 0;
      for (let py = dc.yMax - 6; py <= Math.min(h - 2, dc.yMax + 16); py += 2) {
        for (let px = dc.x - 8; px <= dc.x + 8; px += 2) {
          if (isBluePmrPixel(px, py)) blueHits++;
        }
      }
      validDetours.push({
        x: Math.round((legLeft + legRight) / 2),
        yMax: dc.yMax,
        xLeft: legLeft,
        xRight: legRight,
        pmr: blueHits >= 2
      });
    });

    // B) Calculer le profil colonne par colonne le long de la barre
    const xFrom = Math.max(6, band.xMin - 6);
    const xTo = Math.min(w - 7, band.xMax + 6);

    // Passe B0 : estimer le centre Y géométrique lissé de la barre (centroïde des pixels du tracé)
    const rawColY = [];
    const ySearchPad = halfT + 3;
    for (let x = xFrom; x <= xTo; x++) {
      let ySum = 0;
      let yCnt = 0;
      for (let dy = -ySearchPad; dy <= ySearchPad; dy++) {
        if (isTrackPixel(x, yC + dy)) {
          ySum += (yC + dy);
          yCnt++;
        }
      }
      rawColY.push(yCnt >= 3 ? Math.round(ySum / yCnt) : null);
    }

    const smoothColY = new Array(rawColY.length).fill(yC);
    for (let i = 0; i < rawColY.length; i++) {
      const vals = [];
      for (let j = Math.max(0, i - 24); j <= Math.min(rawColY.length - 1, i + 24); j++) {
        if (rawColY[j] !== null) vals.push(rawColY[j]);
      }
      if (vals.length > 0) {
        vals.sort((a, b) => a - b);
        smoothColY[i] = vals[Math.floor(vals.length / 2)];
      }
    }

    const colInfo = [];

    for (let x = xFrom; x <= xTo; x++) {
      const localYC = smoothColY[x - xFrom];

      // Extension verticale au-dessus et en-dessous (gros point plein de terminus / majeur)
      let topExt = 0, botExt = 0;
      let outerArcHits = 0;
      for (let dy = halfT + 2; dy <= halfT + 11; dy++) {
        const upTrack = isTrackPixel(x, localYC - dy);
        const dnTrack = isTrackPixel(x, localYC + dy);
        if (upTrack) topExt++;
        if (dnTrack) botExt++;
        if (dy <= halfT + 5 && (upTrack || dnTrack || isDarkNeutralPixel(x, localYC - dy) || isDarkNeutralPixel(x, localYC + dy))) {
          outerArcHits++;
        }
      }

      // Point sombre/noir sur la barre (terminus noir ou point plein sombre)
      let darkDotHits = 0;
      for (let dy = -halfT - 1; dy <= halfT + 1; dy++) {
        if (isDarkNeutralPixel(x, localYC + dy)) darkDotHits++;
      }

      // Point bleu PMR sous le tracé (et compact au-dessus pour arrêts sens unique sur rail supérieur)
      let blueHitsBelow = 0;
      for (let py = localYC + halfT + 3; py <= Math.min(h - 2, localYC + halfT + 30); py += 2) {
        if (isBluePmrPixel(x, py)) blueHitsBelow++;
      }
      let blueHitsAbove = 0;
      for (let py = Math.max(0, localYC - halfT - 18); py <= Math.max(0, localYC - halfT - 3); py += 2) {
        if (isBluePmrPixel(x, py)) blueHitsAbove++;
      }

      // Ancrage de texte noir incliné juste au-dessus de la barre
      let textAnchorHits = 0;
      for (let ty = Math.max(0, localYC - halfT - 30); ty <= Math.max(0, localYC - halfT - 4); ty += 2) {
        if (isDarkNeutralPixel(x, ty)) textAnchorHits++;
      }

      let isHollowSignal = false;
      let bothRailsBrokenWhite = false;
      let isTrackGap = false;
      let maxCoreLum = 0;

      if (isDualRail) {
        const yTopR = localYC + band.railTopOffset;
        const yBotR = localYC + band.railBotOffset;
        let topMinDist = 999, topMaxLum = 0, topHits = 0;
        let botMinDist = 999, botMaxLum = 0, botHits = 0;
        for (let ddy = -1; ddy <= 1; ddy++) {
          const pT = getPixelInfo(x, yTopR + ddy);
          if (pT.dist < topMinDist) topMinDist = pT.dist;
          if (pT.lum > topMaxLum) topMaxLum = pT.lum;
          if (pT.dist < 72) topHits++;

          const pB = getPixelInfo(x, yBotR + ddy);
          if (pB.dist < botMinDist) botMinDist = pB.dist;
          if (pB.lum > botMaxLum) botMaxLum = pB.lum;
          if (pB.dist < 72) botHits++;
        }
        const midInfo = getPixelInfo(x, localYC);
        maxCoreLum = Math.max(topMaxLum, botMaxLum, midInfo.lum);
        const whiteThresh = Math.max(182, medTrackLum + 22);
        const topBroken = topHits === 0 && topMaxLum >= whiteThresh && topMinDist >= 42;
        const botBroken = botHits === 0 && botMaxLum >= whiteThresh && botMinDist >= 42;
        bothRailsBrokenWhite = topBroken && botBroken && midInfo.lum >= whiteThresh - 10;
        const oneRailStop = (topBroken || botBroken) && (outerArcHits >= 1 || blueHitsBelow >= 2 || blueHitsAbove >= 2);
        isHollowSignal = bothRailsBrokenWhite || oneRailStop;
        isTrackGap = topHits === 0 && botHits === 0 && topExt === 0 && botExt === 0;
      } else {
        // Sur tracé simple : un rond blanc creux éclaire TOUT le cœur strict (dy = -1..+1) -> on utilise minCoreLum (le pixel le plus sombre du cœur)
        // pour ne jamais déclencher sur la bordure anti-aliasée d'une barre continue.
        const coreHalf = 1;
        let minCoreLum = 255;
        let maxCoreSat = 0;
        let minCoreDist = 999;
        let trackCoreHits = 0;
        for (let dy = -coreHalf; dy <= coreHalf; dy++) {
          const pInfo = getPixelInfo(x, localYC + dy);
          if (pInfo.lum < minCoreLum) minCoreLum = pInfo.lum;
          if (pInfo.sat > maxCoreSat) maxCoreSat = pInfo.sat;
          if (pInfo.dist < minCoreDist) minCoreDist = pInfo.dist;
          if (pInfo.dist < 70 && isTrackPixel(x, localYC + dy)) trackCoreHits++;
          if (pInfo.lum > maxCoreLum) maxCoreLum = pInfo.lum;
        }
        const lumBoost = minCoreLum - medTrackLum;
        const satDrop = medTrackSat - maxCoreSat;
        isHollowSignal =
          (trackCoreHits === 0 && minCoreLum >= Math.max(185, medTrackLum + 28) && minCoreDist >= 40) ||
          (lumBoost >= 24 && minCoreDist >= 32 && satDrop >= 0.16);
        bothRailsBrokenWhite = isHollowSignal;
        isTrackGap = trackCoreHits === 0 && topExt === 0 && botExt === 0;
      }

      const isBigFilledSignal =
        (topExt >= 2 && botExt >= 2 && maxCoreLum < Math.max(210, medTrackLum + 55)) ||
        (darkDotHits >= Math.max(3, Math.round(band.thickness * 0.55)));

      colInfo.push({
        x,
        y: localYC,
        isHollowSignal,
        bothRailsBrokenWhite,
        isBigFilledSignal,
        isTrackGap,
        blueHitsBelow,
        blueHitsAbove,
        outerArcHits,
        textAnchorHits
      });
    }

    // Regrouper les colonnes contiguës avec signal de point (creux ou gros point plein)
    const dotGroups = [];
    let g = null;
    colInfo.forEach(c => {
      const hasDot = c.isHollowSignal || c.isBigFilledSignal;
      if (hasDot) {
        if (!g) {
          g = {
            xStart: c.x,
            xEnd: c.x,
            xSum: c.x,
            count: 1,
            filledHits: c.isBigFilledSignal ? 1 : 0,
            bothBrokenHits: c.bothRailsBrokenWhite ? 1 : 0,
            gapHits: c.isTrackGap ? 1 : 0,
            arcHits: c.outerArcHits > 0 ? 1 : 0
          };
        } else if (c.x - g.xEnd <= 6) {
          g.xEnd = c.x;
          g.xSum += c.x;
          g.count++;
          if (c.isBigFilledSignal) g.filledHits++;
          if (c.bothRailsBrokenWhite) g.bothBrokenHits++;
          if (c.isTrackGap) g.gapHits++;
          if (c.outerArcHits > 0) g.arcHits++;
        } else {
          dotGroups.push(g);
          g = {
            xStart: c.x,
            xEnd: c.x,
            xSum: c.x,
            count: 1,
            filledHits: c.isBigFilledSignal ? 1 : 0,
            bothBrokenHits: c.bothRailsBrokenWhite ? 1 : 0,
            gapHits: c.isTrackGap ? 1 : 0,
            arcHits: c.outerArcHits > 0 ? 1 : 0
          };
        }
      }
    });
    if (g) dotGroups.push(g);

    const bandConfirmed = [];
    dotGroups.forEach(dg => {
      const width = dg.xEnd - dg.xStart + 1;
      const cx = Math.round(dg.xSum / dg.count);
      // Ignorer les larges brèches blanches d'ouverture d'un U de détour
      if (dg.gapHits >= Math.max(12, Math.round(w * 0.013)) && dg.filledHits === 0) {
        return;
      }

      const nearCenterIdx = cx - xFrom;
      let pmrBelowCount = 0;
      let pmrAboveCount = 0;
      let textCount = 0;
      for (let k = Math.max(0, nearCenterIdx - 6); k <= Math.min(colInfo.length - 1, nearCenterIdx + 12); k++) {
        if (k <= nearCenterIdx + 6) {
          pmrBelowCount += colInfo[k].blueHitsBelow;
          pmrAboveCount += colInfo[k].blueHitsAbove;
        }
        textCount += colInfo[k].textAnchorHits;
      }
      const pmrCount = Math.max(pmrBelowCount, pmrAboveCount);
      const isBig = dg.filledHits >= 2 || width >= Math.max(10, band.thickness * 1.9);

      const insideDetourSpan = validDetours.some(vd => cx > vd.xLeft + 8 && cx < vd.xRight - 8);
      // Ignorer la flèche directionnelle (← / →) à l'intérieur d'une ouverture de détour sans arrêt sur le rail principal
      if (insideDetourSpan && pmrCount < 2 && textCount < 3) {
        return;
      }

      // Rejeter les faux positifs aux angles d'embranchement d'une boucle U de détour (ex: raccordement sans arrêt)
      const nearDetourLeg = detourLegXs.some(lx => Math.abs(cx - lx) <= Math.max(10, Math.round(w * 0.008)));
      if (nearDetourLeg && pmrCount < 2 && dg.bothBrokenHits < 2 && !isBig) {
        return;
      }

      if (!isBig && width <= 1 && textCount < 2 && pmrCount < 2) return;
      if (!isBig && dg.bothBrokenHits === 0 && pmrCount < 2 && dg.arcHits === 0) return;
      // Ignorer un faux positif sur le virage vertical tout à droite sans label au-dessus
      if (isRightSerpentine && cx > band.xMax - Math.max(22, band.thickness * 3.2) && textCount < 2 && pmrCount < 2) return;

      // Fusionner si trop proche d'un arrêt déjà ajouté
      const prev = bandConfirmed[bandConfirmed.length - 1];
      if (prev && Math.abs(cx - prev.x) < minStopDist) {
        if (isBig && prev.dotStyle !== 'terminus') {
          prev.dotStyle = 'terminus';
          prev.x = cx;
        }
        if (pmrCount >= 2) prev.pmr = true;
        return;
      }

      let stopDirection = 'both';
      if (insideDetourSpan && (pmrAboveCount >= 2 || dg.bothBrokenHits === 0)) {
        stopDirection = (bandIdx % 2 === 1 && isRightSerpentine) ? 'reverse' : 'forward';
      }

      const centerSample = colInfo[Math.max(0, Math.min(colInfo.length - 1, cx - xFrom))];
      bandConfirmed.push({
        trackIdx: bandIdx,
        bandYMin: band.yMin,
        bandYMax: band.yMax,
        x: cx,
        y: centerSample ? centerSample.y : yC,
        dotStyle: isBig ? 'terminus' : 'minor',
        direction: stopDirection,
        pmr: pmrCount >= 2,
        isDetour: false
      });
    });

    // B2) Seconde passe : combler d'éventuels arrêts manqués (si point bleu PMR dessous OU dessus + texte au-dessus)
    const fillMissingFromBlue = (useAbove) => {
      for (let i = 0; i < colInfo.length; i++) {
        const c = colInfo[i];
        const hits = useAbove ? c.blueHitsAbove : c.blueHitsBelow;
        if (hits < 2) continue;
        let bxSum = c.x, bCount = 1, bEnd = c.x;
        while (i + 1 < colInfo.length && colInfo[i + 1].x - bEnd <= 6 && ((useAbove ? colInfo[i + 1].blueHitsAbove : colInfo[i + 1].blueHitsBelow) >= 1 || hits >= 2)) {
          i++;
          const nHits = useAbove ? colInfo[i].blueHitsAbove : colInfo[i].blueHitsBelow;
          if (nHits >= 1) {
            bxSum += colInfo[i].x;
            bCount++;
            bEnd = colInfo[i].x;
          }
        }
        const bx = Math.round(bxSum / bCount);
        const already = bandConfirmed.some(s => Math.abs(s.x - bx) < minStopDist);
        if (!already) {
          let hasText = 0;
          for (let k = Math.max(0, bx - xFrom - 3); k <= Math.min(colInfo.length - 1, bx - xFrom + 14); k++) {
            hasText += colInfo[k].textAnchorHits;
          }
          const nearLeg = detourLegXs.some(lx => Math.abs(bx - lx) <= 8);
          if (hasText >= 2 && !nearLeg) {
            const insideDetour = validDetours.some(vd => bx > vd.xLeft + 8 && bx < vd.xRight - 8);
            bandConfirmed.push({
              trackIdx: bandIdx,
              bandYMin: band.yMin,
              bandYMax: band.yMax,
              x: bx,
              y: yC,
              dotStyle: 'minor',
              direction: (useAbove && insideDetour) ? ((bandIdx % 2 === 1 && isRightSerpentine) ? 'reverse' : 'forward') : 'both',
              pmr: true,
              isDetour: false
            });
          }
        }
      }
    };
    fillMissingFromBlue(false);
    fillMissingFromBlue(true);

    bandConfirmed.forEach(s => rawStops.push(s));

    validDetours.forEach(vd => {
      rawStops.push({
        trackIdx: bandIdx,
        bandYMin: band.yMin,
        bandYMax: band.yMax,
        x: vd.x,
        y: vd.yMax,
        dotStyle: 'minor',
        direction: (bandIdx % 2 === 1 && isRightSerpentine) ? 'forward' : 'reverse',
        pmr: vd.pmr,
        isDetour: true
      });
    });
  });

  // 5. Ordonner les arrêts (serpentin : rangée 1 G->D, rangée 2 D->G)
  const useSerpentine = planScannerLayoutMode === 'serpentine' || (planScannerLayoutMode === 'auto' && isRightSerpentine);
  const ordered = [];

  mergedBands.forEach((band, bIdx) => {
    const bandStops = rawStops.filter(s => s.trackIdx === bIdx);
    const reverseThisRow = useSerpentine && (bIdx % 2 === 1);
    bandStops.sort((a, b) => reverseThisRow ? (b.x - a.x) : (a.x - b.x));
    bandStops.forEach(s => {
      if (s.dotStyle === 'terminus') {
        const isFirstBand = bIdx === 0;
        const isLastBand = bIdx === mergedBands.length - 1;
        const nearStart = Math.abs(s.x - band.xMin) < Math.max(45, w * 0.05);
        const nearEnd = Math.abs(s.x - band.xMax) < Math.max(45, w * 0.05);
        if (!((isFirstBand && nearStart) || (isLastBand && nearEnd))) {
          s.dotStyle = 'major';
        }
      }
      ordered.push(s);
    });
  });

  if (ordered.length >= 2) {
    ordered[0].dotStyle = 'terminus';
    ordered[ordered.length - 1].dotStyle = 'terminus';
  }

  return {
    trackRgb,
    bands: mergedBands,
    isRightSerpentine: useSerpentine,
    stops: ordered
  };
}

/* =========================================================================
   EXTRACTION TEXTE PDF VECTORIEL (PDF.JS) + ASSOCIATION AUX ARRÊTS
   ========================================================================= */

async function scanPdfPlanFile(file, preferredLineColor) {
  setPlanScannerProgress('Chargement du lecteur PDF...', 12);
  const pdfjsLib = await ensurePdfJsLoaded();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);

  setPlanScannerProgress('Rendu du plan et détection de tous les arrêts...', 28);
  const viewport = page.getViewport({ scale: 2.2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({ canvasContext: ctx, viewport }).promise;

  const geom = analyzeTrackGeometryFromCanvas(canvas, preferredLineColor);

  setPlanScannerProgress('Lecture des noms d\'arrêts dans le PDF...', 62);
  const textContent = await page.getTextContent();
  const items = (textContent.items || []).map(it => {
    const tx = window.pdfjsLib.Util.transform(viewport.transform, it.transform);
    const angle = Math.atan2(tx[1], tx[0]) * (180 / Math.PI);
    return {
      str: String(it.str || '').trim(),
      x: tx[4],
      y: tx[5],
      angle
    };
  }).filter(it => it.str.length > 0);

  const fullRawText = items.map(i => i.str).join(' ');
  const dates = extractValidityDatesFromText(fullRawText);
  const vocab = getKnownStopsVocabulary();

  const extractedStops = [];
  if (geom.stops.length >= 2) {
    const labelItems = items.filter(it => {
      if (isCorrespondenceBadgeText(it.str)) return false;
      if (isLegendOrZoneHeader(it.str)) return false;
      const onBand = geom.bands.some(b => {
        const belowHorizZone = Math.abs(it.angle) < 10 && it.y > b.yCenter + 12 && it.y < b.yCenter + canvas.height * 0.09;
        if (belowHorizZone && /^[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ\s\-']{2,30}$/.test(it.str)) return false;
        return it.y >= (b.yCenter - canvas.height * 0.28) && it.y <= (b.yCenter + canvas.height * 0.16);
      });
      return onBand;
    });

    const clusters = [];
    labelItems.forEach(it => {
      const target = clusters.find(c =>
        Math.abs(c.anchorX - it.x) < Math.max(20, canvas.width * 0.02) &&
        Math.abs(c.anchorY - it.y) < Math.max(28, canvas.height * 0.035) &&
        Math.abs(c.angle - it.angle) < 18
      );
      if (target) {
        target.parts.push(it.str);
        target.anchorY = Math.max(target.anchorY, it.y);
      } else {
        clusters.push({
          anchorX: it.x,
          anchorY: it.y,
          angle: it.angle,
          parts: [it.str],
          used: false
        });
      }
    });

    geom.stops.forEach((st, idx) => {
      let bestCluster = null;
      let bestDist = Infinity;
      clusters.forEach(cl => {
        if (cl.used) return;
        const dx = cl.anchorX - st.x;
        const dy = st.y - cl.anchorY;
        if (!st.isDetour && dy < -canvas.height * 0.035) return;
        if (Math.abs(dx) > canvas.width * 0.05) return;
        const dist = Math.hypot(dx * 1.4, st.isDetour ? Math.abs(dy) : Math.max(0, dy));
        if (dist < bestDist && dist < canvas.height * 0.16) {
          bestDist = dist;
          bestCluster = cl;
        }
      });

      let name = '';
      if (bestCluster) {
        bestCluster.used = true;
        name = fuzzyCorrectStopName(bestCluster.parts.join(' '), vocab);
      }
      extractedStops.push({
        ...st,
        name: name || `Arrêt ${idx + 1}`,
        important: st.dotStyle === 'major' || st.dotStyle === 'terminus',
        note: ''
      });
    });
  } else {
    const angled = items.filter(it => Math.abs(it.angle) > 15 && !isCorrespondenceBadgeText(it.str) && !isLegendOrZoneHeader(it.str));
    angled.sort((a, b) => a.y - b.y || a.x - b.x);
    angled.forEach((it, idx) => {
      extractedStops.push({
        name: fuzzyCorrectStopName(it.str, vocab),
        dotStyle: (idx === 0 || idx === angled.length - 1) ? 'terminus' : 'minor',
        direction: 'both',
        pmr: true,
        important: idx === 0 || idx === angled.length - 1,
        note: ''
      });
    });
  }

  const annotatedDataUrl = drawAnnotatedPreviewCanvas(canvas, geom);
  return {
    previewDataUrl: annotatedDataUrl,
    validFrom: dates.validFrom,
    validUntil: dates.validUntil,
    mode: 'linear',
    stops: extractedStops
  };
}

/* =========================================================================
   EXTRACTION TEXTE PHOTO / IMAGE (REDRESSEMENT PAR ARRÊT + SUPPRESSION BADGES)
   ========================================================================= */

function stripColoredBadgesAndBinarize(ctx, w, h, scaleFactor = 2.0) {
  const idata = ctx.getImageData(0, 0, w, h);
  const px = idata.data;

  // 1. Identifier les pixels fortement chromatiques et leur canal dominant (1=R, 2=G, 3=B)
  // On exige ensuite une densité 5x5 espacée (step proportionnel à scaleFactor) de la MÊME couleur
  // dominante afin d'éliminer les badges pleins tout en préservant 100% du sous-pixellage ClearType du texte.
  const domChroma = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const r = px[p], g = px[p + 1], b = px[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC > 48 && maxC > 55) {
      if (r >= g && r >= b) domChroma[i] = 1;
      else if (g >= r && g >= b) domChroma[i] = 2;
      else domChroma[i] = 3;
    }
  }

  const step = Math.max(2, Math.round(scaleFactor * 1.4));
  const badgeMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dom = domChroma[y * w + x];
      if (!dom) continue;
      let count = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy * step;
        if (ny < 0 || ny >= h) continue;
        const row = ny * w;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx * step;
          if (nx >= 0 && nx < w && domChroma[row + nx] === dom) count++;
        }
      }
      if (count >= 14) {
        badgeMask[y * w + x] = 1;
      }
    }
  }

  // 2. Dilater uniquement les vrais blocs de badges pour effacer les chiffres blancs/noirs à l'intérieur
  const dilated = new Uint8Array(w * h);
  const rad = Math.max(5, Math.round(scaleFactor * 3.5));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!badgeMask[y * w + x]) continue;
      for (let dy = -rad; dy <= rad; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const row = ny * w;
        for (let dx = -rad; dx <= rad; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < w) dilated[row + nx] = 1;
        }
      }
    }
  }

  // 3. Convertir le texte noir/gris ClearType restant avec contraste fort (lettres nettes et noires même sur JPEG compressé)
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (dilated[i]) {
      px[p] = 255; px[p + 1] = 255; px[p + 2] = 255;
      continue;
    }
    const r = px[p], g = px[p + 1], b = px[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 200) {
      const v = lum <= 138 ? 0 : Math.min(255, Math.round((lum - 138) * 4.0));
      px[p] = v; px[p + 1] = v; px[p + 2] = v;
    } else {
      px[p] = 255; px[p + 1] = 255; px[p + 2] = 255;
    }
  }
  ctx.putImageData(idata, 0, 0);
}

function findStopTextInkAnchor(sourceCanvas, st) {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const bandTop = st.bandYMin ? (st.bandYMin - 3) : (st.y - 10);
  if (st.isDetour) {
    return { ax: st.x + Math.round(w * 0.005), ay: st.y + Math.round(h * 0.022), bandTop: st.y - 6 };
  }
  const xMin = Math.max(0, Math.round(st.x - Math.max(12, w * 0.008)));
  const xMax = Math.min(w - 1, Math.round(st.x + Math.max(18, w * 0.014)));
  const yMin = Math.max(0, Math.round(bandTop - Math.max(26, h * 0.036)));
  const yMax = Math.max(yMin + 2, Math.round(bandTop - 2));
  const img = ctx.getImageData(xMin, yMin, Math.max(1, xMax - xMin + 1), Math.max(1, yMax - yMin + 1));
  const px = img.data;
  const bw = img.width;
  const bh = img.height;

  // Repérer le bord GAUCHE et la ligne de base de la première lettre (évite de rogner la 1ère lettre)
  let minInkX = w;
  let sumY = 0, cnt = 0;
  for (let y = Math.max(0, bh - Math.round(bh * 0.65)); y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const idx = (y * bw + x) * 4;
      const r = px[idx], g = px[idx + 1], b = px[idx + 2];
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 155 && sat < 0.35) {
        const absX = xMin + x;
        if (absX < minInkX) minInkX = absX;
        sumY += yMin + y;
        cnt++;
      }
    }
  }
  if (cnt >= 3 && minInkX < w) {
    return {
      ax: Math.max(0, minInkX - 2),
      ay: Math.round(sumY / cnt),
      bandTop
    };
  }
  return { ax: Math.max(0, st.x - 4), ay: bandTop - 7, bandTop };
}

function isolateMainLabelInStrip(ctx, w, h, pad, yTargetRatio = 0.56, isDetour = false, scaleFactor = 2.0) {
  const idata = ctx.getImageData(0, 0, w, h);
  const px = idata.data;
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if ((0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2]) < 180) {
      bin[i] = 1;
    }
  }

  // 1. Extraire les composantes connexes (8-voisins)
  const visited = new Uint8Array(w * h);
  const comps = [];
  const stack = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!bin[start] || visited[start]) continue;
      let sp = 0;
      stack[sp++] = start;
      visited[start] = 1;
      let minX = x, maxX = x, minY = y, maxY = y, area = 0;
      const pixels = [];
      while (sp > 0) {
        const idx = stack[--sp];
        const cy = (idx / w) | 0;
        const cx = idx - cy * w;
        pixels.push(idx);
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          const row = ny * w;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = row + nx;
            if (bin[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              stack[sp++] = nIdx;
            }
          }
        }
      }
      comps.push({ minX, maxX, minY, maxY, area, pixels });
    }
  }
  if (comps.length === 0) return;

  // 2. Effacer les fragments coupés contre le bord haut/bas, les traits de rappel et les textes hors bande
  const innerTop = pad + 3;
  const innerBot = h - pad - 3;
  const targetY = Math.round(h * yTargetRatio);

  const coreComps = comps.filter(c => {
    const touchesEdge = c.minY <= innerTop || c.maxY >= innerBot;
    if (touchesEdge && (c.maxY - c.minY) < 28 && Math.abs(((c.minY + c.maxY) / 2) - targetY) > 16) return false;
    return c.area >= 5;
  });

  const anchorSideX = isDetour ? (w - pad - 24) : (pad + 20);
  const anchorComps = coreComps.filter(c => Math.abs(((c.minX + c.maxX) / 2) - anchorSideX) < Math.max(120, w * 0.36));
  const upAllowance = isDetour ? Math.round(h * 0.44) : Math.round(h * 0.36);
  const dnAllowance = isDetour ? Math.round(h * 0.46) : Math.round(h * 0.44);
  let bandYMin = Math.max(innerTop, targetY - upAllowance);
  let bandYMax = Math.min(innerBot, targetY + dnAllowance);
  if (!isDetour && anchorComps.length > 0) {
    const nearTarget = anchorComps.filter(c => {
      const cMidY = (c.minY + c.maxY) / 2;
      return cMidY >= targetY - upAllowance && cMidY <= targetY + dnAllowance;
    });
    if (nearTarget.length > 0) {
      bandYMin = Math.min(...nearTarget.map(c => c.minY)) - Math.round(h * 0.14);
      bandYMax = Math.max(targetY + Math.round(h * 0.34), Math.max(...nearTarget.map(c => c.maxY)) + Math.round(h * 0.24));
    }
  }

  const clearComp = (c) => {
    for (let k = 0; k < c.pixels.length; k++) {
      const p = c.pixels[k] * 4;
      px[p] = 255; px[p + 1] = 255; px[p + 2] = 255;
      bin[c.pixels[k]] = 0;
    }
  };

  let changed = false;
  comps.forEach(c => {
    const cMidY = (c.minY + c.maxY) / 2;
    const cw = c.maxX - c.minX + 1;
    const ch = c.maxY - c.minY + 1;
    const touchesTopOrBotClip = (c.minY <= pad + 1 && cMidY < bandYMin) || (c.maxY >= h - pad - 1 && cMidY > bandYMax);
    const outsideBand = (c.maxY < bandYMin - 4) || (c.minY > bandYMax + 4);
    const isLeaderLine = (cw >= Math.round(14 * scaleFactor) && ch <= Math.round(5 * scaleFactor)) ||
      (cw >= Math.round(16 * scaleFactor) && ch <= Math.round(16 * scaleFactor) && c.area <= Math.max(cw, ch) * 3.6);
    if (touchesTopOrBotClip || outsideBand || isLeaderLine) {
      clearComp(c);
      changed = true;
    }
  });

  // 3. Troncature au premier grand espace blanc horizontal (>= 28px scaled) après le début du nom d'arrêt
  //    Supprime les textes d'en-tête ("Horaires", "2026") ou d'une autre rangée situés plus loin dans le strip.
  const colHasInk = new Uint8Array(w);
  for (let x = pad; x < w - pad; x++) {
    for (let y = pad; y < h - pad; y++) {
      if (bin[y * w + x]) {
        colHasInk[x] = 1;
        break;
      }
    }
  }
  const maxWordGap = Math.round(22 * scaleFactor);
  if (isDetour) {
    let seenText = false;
    let gapRun = 0;
    let cutLeftX = pad;
    for (let x = w - pad - 1; x >= pad; x--) {
      if (colHasInk[x]) {
        seenText = true;
        gapRun = 0;
      } else if (seenText) {
        gapRun++;
        if (gapRun >= maxWordGap) {
          cutLeftX = x + gapRun - 2;
          break;
        }
      }
    }
    if (cutLeftX > pad) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < cutLeftX; x++) {
          const p = (y * w + x) * 4;
          if (px[p] < 255 || px[p + 1] < 255 || px[p + 2] < 255) {
            px[p] = 255; px[p + 1] = 255; px[p + 2] = 255;
            changed = true;
          }
        }
      }
    }
  } else {
    let seenText = false;
    let gapRun = 0;
    let cutRightX = w - pad;
    for (let x = pad; x < w - pad; x++) {
      if (colHasInk[x]) {
        seenText = true;
        gapRun = 0;
      } else if (seenText) {
        gapRun++;
        if (gapRun >= maxWordGap) {
          cutRightX = x - gapRun + 2;
          break;
        }
      }
    }
    if (cutRightX < w - pad) {
      for (let y = 0; y < h; y++) {
        for (let x = cutRightX; x < w; x++) {
          const p = (y * w + x) * 4;
          if (px[p] < 255 || px[p + 1] < 255 || px[p + 2] < 255) {
            px[p] = 255; px[p + 1] = 255; px[p + 2] = 255;
            changed = true;
          }
        }
      }
    }
  }

  if (changed) ctx.putImageData(idata, 0, 0);
}

function buildSingleStopOcrCanvas(sourceCanvas, st, angleDeg, avgStopSpacing = 60, bands = []) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const rad = (angleDeg * Math.PI) / 180;
  const anchor = findStopTextInkAnchor(sourceCanvas, st);

  // Limiter la longueur pour ne pas mordre sur la rangée voisine ou l'en-tête
  let maxVertClear = anchor.ay - 4;
  if (st.isDetour && Array.isArray(bands) && bands[st.trackIdx + 1]) {
    const nextBand = bands[st.trackIdx + 1];
    maxVertClear = Math.max(60, (nextBand.yMin - Math.round(srcH * 0.11)) - anchor.ay);
  } else if (!st.isDetour && Array.isArray(bands) && st.trackIdx > 0 && bands[st.trackIdx - 1]) {
    const prevBand = bands[st.trackIdx - 1];
    maxVertClear = Math.max(70, anchor.ay - (prevBand.yMax + Math.round(srcH * 0.04)));
  }
  const sinA = Math.max(0.35, Math.sin(rad));
  const maxDiagByRow = angleDeg > 15 ? Math.round(maxVertClear / sinA) : Math.round(srcW * 0.25);
  const stripLen = Math.max(175, Math.min(maxDiagByRow, Math.round(Math.min(srcH * 0.42, srcW * 0.32))));

  const perpSpacing = angleDeg > 15 ? avgStopSpacing * Math.sin(rad) : avgStopSpacing;
  const safeHalfBySpacing = Math.max(18, Math.min(34, Math.round(perpSpacing * 0.49)));
  const stripHalfThick = st.isDetour
    ? Math.max(30, Math.min(48, Math.round(safeHalfBySpacing * 1.65)))
    : safeHalfBySpacing;
  const pad = 20;
  const scaleFactor = Math.min(3.2, Math.max(2.0, 360 / Math.max(140, stripLen)));
  const innerW = Math.round(stripLen * scaleFactor);
  const innerH = Math.round(stripHalfThick * 2 * scaleFactor);

  // Copier une version où le tracé principal (ou point détour) et ses points sont masqués en blanc pur
  const cleanSrc = document.createElement('canvas');
  cleanSrc.width = srcW;
  cleanSrc.height = srcH;
  const cCtx = cleanSrc.getContext('2d');
  cCtx.drawImage(sourceCanvas, 0, 0);
  cCtx.fillStyle = '#FFFFFF';
  if (st.isDetour) {
    cCtx.fillRect(Math.max(0, st.x - 28), Math.max(0, st.y - 24), 56, 28);
  } else if (anchor.bandTop > 0) {
    cCtx.fillRect(
      Math.max(0, st.x - 70),
      Math.max(0, anchor.bandTop - 2),
      230,
      Math.min(srcH - Math.max(0, anchor.bandTop - 2), (st.bandYMax || anchor.bandTop + 20) - anchor.bandTop + 34)
    );
  }

  const yOriginInStrip = st.isDetour ? stripHalfThick : Math.round(stripHalfThick * 0.90);
  const temp = document.createElement('canvas');
  temp.width = innerW + pad * 2;
  temp.height = innerH + pad * 2;
  const tCtx = temp.getContext('2d', { willReadFrequently: true });
  tCtx.imageSmoothingEnabled = true;
  tCtx.imageSmoothingQuality = 'high';
  tCtx.fillStyle = '#FFFFFF';
  tCtx.fillRect(0, 0, temp.width, temp.height);

  tCtx.save();
  tCtx.beginPath();
  tCtx.rect(pad, pad, innerW, innerH);
  tCtx.clip();
  tCtx.translate(pad, pad);
  tCtx.scale(scaleFactor, scaleFactor);
  if (st.isDetour && angleDeg > 15) {
    tCtx.translate(stripLen - 22, yOriginInStrip);
    tCtx.rotate(rad);
    tCtx.translate(-anchor.ax, -anchor.ay);
  } else {
    tCtx.translate(16, yOriginInStrip);
    tCtx.rotate(rad);
    tCtx.translate(-anchor.ax, -anchor.ay);
  }
  tCtx.drawImage(cleanSrc, 0, 0);
  tCtx.restore();

  stripColoredBadgesAndBinarize(tCtx, temp.width, temp.height, scaleFactor);
  isolateMainLabelInStrip(tCtx, temp.width, temp.height, pad, yOriginInStrip / (stripHalfThick * 2), !!st.isDetour, scaleFactor);
  return temp;
}

function drawAnnotatedPreviewCanvas(sourceCanvas, geom) {
  const c = document.createElement('canvas');
  c.width = sourceCanvas.width;
  c.height = sourceCanvas.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(sourceCanvas, 0, 0);

  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 3;
  (geom.bands || []).forEach(b => {
    ctx.strokeRect(b.xMin, b.yMin - 4, Math.max(10, b.xMax - b.xMin), b.thickness + 8);
  });

  (geom.stops || []).forEach((st, idx) => {
    const color = st.isDetour ? '#f59e0b' : (st.dotStyle === 'terminus' ? '#059669' : '#10b981');
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(st.x, st.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), st.x, st.y);
  });

  return c.toDataURL('image/jpeg', 0.88);
}

async function scanImageWithGeminiVision(dataUrl, apiKey) {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) throw new Error('Image invalide pour Gemini Vision.');
  const mimeType = match[1];
  const base64Data = match[2];

  const prompt = [
    'Analyse cette image d\'un plan de ligne de transport en commun (bus ou tramway).',
    'Extrais TOUS les arrêts dans leur ordre exact de parcours (si le plan est sur 2 lignes reliées à droite en serpentin : ligne du haut de gauche à droite, puis ligne du bas de droite à gauche).',
    'N\'extrais PAS les correspondances (ignore tous les petits numéros/badges de correspondances).',
    'Retourne UNIQUEMENT un JSON valide avec cette structure exacte :',
    '{',
    '  "validFrom": "date de début si visible sinon vide",',
    '  "validUntil": "date de fin si visible sinon vide",',
    '  "mode": "linear" | "circular" | "y_branch" | "partial",',
    '  "stops": [',
    '    {',
    '      "name": "Nom exact de l\'arrêt",',
    '      "dotStyle": "terminus" | "major" | "minor" | "ring" | "partial",',
    '      "direction": "both" | "forward" | "reverse",',
    '      "pmr": true,',
    '      "important": false,',
    '      "note": ""',
    '    }',
    '  ]',
    '}'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64Data } }
        ]
      }],
      generationConfig: { responseMimeType: 'application/json' }
    })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erreur API Gemini (${res.status}) : ${errText.slice(0, 140)}`);
  }
  const json = await res.json();
  const rawTxt = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawTxt.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned);
}

async function detectBestOcrAngle(worker, canvas, stops, avgStopSpacing, bands = []) {
  if (planScannerAngleMode !== 'auto') {
    const parsed = parseInt(planScannerAngleMode, 10);
    return Number.isNaN(parsed) ? 60 : parsed;
  }
  const sampleIndices = [
    Math.min(1, Math.max(0, stops.length - 1)),
    Math.floor(stops.length / 4),
    Math.floor(stops.length / 2),
    Math.floor((stops.length * 3) / 4),
    Math.max(0, stops.length - 2)
  ].filter((v, idx, arr) => v >= 0 && v < stops.length && arr.indexOf(v) === idx);
  const candidateAngles = [60, 52, 45, 0];
  let bestAngle = 60;
  let bestScore = -1;

  for (const ang of candidateAngles) {
    let score = 0;
    for (const sIdx of sampleIndices) {
      const crop = buildSingleStopOcrCanvas(canvas, stops[sIdx], ang, avgStopSpacing, bands);
      const res = await worker.recognize(crop);
      const txt = String(res?.data?.text || '').replace(/\s+/g, ' ').trim();
      const conf = Number(res?.data?.confidence || 0);
      const alphaLen = (txt.match(/[A-Za-zÀ-ÿ]/g) || []).length;
      if (alphaLen >= 3) score += conf + alphaLen * 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestAngle = ang;
    }
  }
  return bestAngle;
}

async function scanImagePlanFile(file, preferredLineColor) {
  setPlanScannerProgress('Lecture de l\'image et détection de tous les arrêts...', 12);
  const dataUrl = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = ev => resolve(ev.target.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = dataUrl;
  });

  const targetMinW = 2200;
  const scale = img.width < targetMinW ? Math.min(2.6, targetMinW / Math.max(1, img.width)) : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const geom = analyzeTrackGeometryFromCanvas(canvas, preferredLineColor);
  const annotatedDataUrl = drawAnnotatedPreviewCanvas(canvas, geom);
  const vocab = getKnownStopsVocabulary();

  const geminiKey = getSavedGeminiVisionKey();
  if (geminiKey) {
    try {
      setPlanScannerProgress('Analyse IA Vision en cours (Gemini)...', 55);
      const aiResult = await scanImageWithGeminiVision(dataUrl, geminiKey);
      if (aiResult && Array.isArray(aiResult.stops) && aiResult.stops.length > 0) {
        return {
          previewDataUrl: annotatedDataUrl,
          validFrom: String(aiResult.validFrom || '').trim(),
          validUntil: String(aiResult.validUntil || '').trim(),
          mode: ['linear', 'circular', 'y_branch', 'partial'].includes(aiResult.mode) ? aiResult.mode : 'linear',
          stops: aiResult.stops.map((st, idx) => ({
            name: fuzzyCorrectStopName(st.name || `Arrêt ${idx + 1}`, vocab),
            dotStyle: ['terminus', 'major', 'minor', 'ring', 'partial'].includes(st.dotStyle) ? st.dotStyle : 'minor',
            direction: ['both', 'forward', 'reverse'].includes(st.direction) ? st.direction : 'both',
            pmr: st.pmr !== false,
            important: !!st.important || st.dotStyle === 'terminus' || st.dotStyle === 'major',
            note: String(st.note || '').trim(),
            isDetour: st.direction === 'forward' || st.direction === 'reverse'
          }))
        };
      }
    } catch (aiErr) {
      console.warn('[PlanScanner] Gemini fallback vers OCR local:', aiErr);
    }
  }

  setPlanScannerProgress(`Chargement OCR (${geom.stops.length} points repérés)...`, 25);
  const worker = await ensureTesseractWorker();
  if (worker && typeof worker.setParameters === 'function') {
    try { await worker.setParameters({ tessedit_pageseg_mode: '6' }); } catch (e) {}
  }

  // 1. Lire les dates dans l'en-tête
  setPlanScannerProgress('Lecture des dates de validité...', 32);
  const headerCanvas = document.createElement('canvas');
  headerCanvas.width = canvas.width;
  headerCanvas.height = Math.max(60, Math.round(canvas.height * 0.24));
  headerCanvas.getContext('2d').drawImage(canvas, 0, 0, headerCanvas.width, headerCanvas.height, 0, 0, headerCanvas.width, headerCanvas.height);
  const headerRes = await worker.recognize(headerCanvas);
  const dates = extractValidityDatesFromText(headerRes?.data?.text || '');

  // 2. Décodage arrêt par arrêt (chaque étiquette redressée individuellement)
  const stopsOut = [];
  if (geom.stops.length >= 2) {
    const bandCount = Math.max(1, (geom.bands || []).length);
    const avgBandW = (geom.bands && geom.bands.length > 0)
      ? geom.bands.reduce((acc, b) => acc + Math.max(100, b.xMax - b.xMin), 0) / bandCount
      : canvas.width * 0.9;
    const avgStopsPerBand = Math.max(2, geom.stops.length / bandCount);
    const avgStopSpacing = Math.max(36, Math.round(avgBandW / avgStopsPerBand));

    setPlanScannerProgress('Détection de l\'angle du texte...', 38);
    const chosenAngle = await detectBestOcrAngle(worker, canvas, geom.stops, avgStopSpacing, geom.bands || []);

    for (let i = 0; i < geom.stops.length; i++) {
      const st = geom.stops[i];
      const pct = 40 + Math.round(((i + 1) / geom.stops.length) * 58);
      setPlanScannerProgress(`Lecture de l'arrêt ${i + 1} / ${geom.stops.length} (angle ${chosenAngle}°)...`, pct);

      const crop = buildSingleStopOcrCanvas(canvas, st, chosenAngle, avgStopSpacing, geom.bands || []);
      const ocrRes = await worker.recognize(crop);
      let rawLine = String(ocrRes?.data?.text || '').replace(/\r?\n+/g, ' ').trim();
      let cleaned = fuzzyCorrectStopName(rawLine, vocab);
      let alphaLen = (cleaned.match(/[A-Za-zÀ-ÿ]/g) || []).length;

      // Seconde passe haute précision si le texte est trop court / illisible
      if (alphaLen < 3) {
        if (worker && typeof worker.setParameters === 'function') {
          try { await worker.setParameters({ tessedit_pageseg_mode: '7' }); } catch (e) {}
        }
        const retryPsm7 = await worker.recognize(crop);
        const rawPsm7 = String(retryPsm7?.data?.text || '').replace(/\r?\n+/g, ' ').trim();
        const cleanedPsm7 = fuzzyCorrectStopName(rawPsm7, vocab);
        const alphaPsm7 = (cleanedPsm7.match(/[A-Za-zÀ-ÿ]/g) || []).length;
        if (alphaPsm7 > alphaLen) {
          cleaned = cleanedPsm7;
          alphaLen = alphaPsm7;
        }
        if (alphaLen < 3 && chosenAngle > 10) {
          const altCrop = buildSingleStopOcrCanvas(canvas, st, chosenAngle - 5, avgStopSpacing, geom.bands || []);
          const retryAlt = await worker.recognize(altCrop);
          const rawAlt = String(retryAlt?.data?.text || '').replace(/\r?\n+/g, ' ').trim();
          const cleanedAlt = fuzzyCorrectStopName(rawAlt, vocab);
          if ((cleanedAlt.match(/[A-Za-zÀ-ÿ]/g) || []).length > alphaLen) {
            cleaned = cleanedAlt;
          }
        }
        if (worker && typeof worker.setParameters === 'function') {
          try { await worker.setParameters({ tessedit_pageseg_mode: '6' }); } catch (e) {}
        }
      }

      stopsOut.push({
        ...st,
        name: cleaned || `Arrêt ${i + 1}`,
        important: st.dotStyle === 'major' || st.dotStyle === 'terminus',
        note: ''
      });
    }
  } else {
    setPlanScannerProgress('Lecture globale de l\'image...', 75);
    const fallbackRes = await worker.recognize(canvas);
    const rawLines = String(fallbackRes?.data?.text || '')
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(s => s.length >= 2 && !isCorrespondenceBadgeText(s) && !isLegendOrZoneHeader(s));

    rawLines.forEach((lineTxt, idx) => {
      const cleaned = fuzzyCorrectStopName(lineTxt, vocab);
      if (cleaned) {
        stopsOut.push({
          name: cleaned,
          dotStyle: (idx === 0 || idx === rawLines.length - 1) ? 'terminus' : 'minor',
          direction: 'both',
          pmr: true,
          important: idx === 0 || idx === rawLines.length - 1,
          note: ''
        });
      }
    });
  }

  return {
    previewDataUrl: annotatedDataUrl,
    validFrom: dates.validFrom,
    validUntil: dates.validUntil,
    mode: 'linear',
    stops: stopsOut
  };
}

/* =========================================================================
   EXTRACTION FICHIER TEXTE / JSON
   ========================================================================= */

async function scanTextOrJsonPlanFile(file) {
  const text = await file.text();
  const trimmed = text.trim();
  if (file.name.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const rawStops = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed.stops) ? parsed.stops : []);
    return {
      previewDataUrl: '',
      validFrom: parsed.validFrom || '',
      validUntil: parsed.validUntil || '',
      mode: (parsed.routeConfig && parsed.routeConfig.mode) || 'linear',
      stops: rawStops.map((s, idx) => {
        if (typeof s === 'string') {
          return {
            name: s.trim(),
            dotStyle: (idx === 0 || idx === rawStops.length - 1) ? 'terminus' : 'minor',
            direction: 'both',
            pmr: true,
            important: idx === 0 || idx === rawStops.length - 1,
            note: ''
          };
        }
        return {
          name: String(s.name || s.stop || `Arrêt ${idx + 1}`).trim(),
          dotStyle: s.dotStyle || ((idx === 0 || idx === rawStops.length - 1) ? 'terminus' : 'minor'),
          direction: s.direction || 'both',
          pmr: s.pmr !== false,
          important: !!s.important,
          note: String(s.note || '').trim()
        };
      })
    };
  }

  const lines = trimmed.split(/\r?\n|,|;|→/).map(s => s.trim()).filter(Boolean);
  return {
    previewDataUrl: '',
    validFrom: '',
    validUntil: '',
    mode: 'linear',
    stops: lines.map((name, idx) => ({
      name,
      dotStyle: (idx === 0 || idx === lines.length - 1) ? 'terminus' : 'minor',
      direction: 'both',
      pmr: true,
      important: idx === 0 || idx === lines.length - 1,
      note: ''
    }))
  };
}

/* =========================================================================
   ORCHESTRATION DU SCAN & APPLICATION À L'ÉDITEUR DE PLANS
   ========================================================================= */

async function processScannedPlanFile(file) {
  if (!file || planScannerBusy) return;
  planScannerBusy = true;
  planScannerOpen = true;
  planScannerResult = null;
  refreshPlanScannerPanel();
  setPlanScannerProgress(`Préparation de "${file.name}"...`, 8);

  try {
    const line = (typeof linesData !== 'undefined' && typeof selectedPlanLineId !== 'undefined')
      ? linesData.find(l => l.id === selectedPlanLineId)
      : null;
    const preferredColor = line ? (line.color || '') : '';
    const lower = String(file.name || '').toLowerCase();
    const mime = String(file.type || '').toLowerCase();

    let result;
    if (lower.endsWith('.pdf') || mime === 'application/pdf') {
      result = await scanPdfPlanFile(file, preferredColor);
    } else if (mime.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(lower)) {
      result = await scanImagePlanFile(file, preferredColor);
    } else {
      result = await scanTextOrJsonPlanFile(file);
    }

    planScannerResult = result;
    planScannerPreviewDataUrl = result.previewDataUrl || '';
    setPlanScannerProgress(`Scan terminé : ${result.stops.length} arrêt(s) détecté(s) !`, 100);
  } catch (err) {
    console.error('[PlanScanner] Erreur scan:', err);
    alert(`Erreur lors du scan du plan :\n${err.message || err}`);
    setPlanScannerProgress('Échec du scan.', 0);
  } finally {
    planScannerBusy = false;
    refreshPlanScannerPanel();
  }
}

function updateScannedStopField(idx, field, val) {
  if (!planScannerResult || !planScannerResult.stops || !planScannerResult.stops[idx]) return;
  planScannerResult.stops[idx][field] = val;
}

function moveScannedStop(idx, delta) {
  if (!planScannerResult || !planScannerResult.stops) return;
  const arr = planScannerResult.stops;
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  const tmp = arr[idx];
  arr[idx] = arr[target];
  arr[target] = tmp;
  refreshPlanScannerPanel();
}

function removeScannedStop(idx) {
  if (!planScannerResult || !planScannerResult.stops) return;
  planScannerResult.stops.splice(idx, 1);
  refreshPlanScannerPanel();
}

function reverseScannedStopsOrder() {
  if (!planScannerResult || !planScannerResult.stops) return;
  planScannerResult.stops.reverse();
  refreshPlanScannerPanel();
}

function applyScannedPlanToEditor(mode = 'replace') {
  if (!planScannerResult || !Array.isArray(planScannerResult.stops) || planScannerResult.stops.length === 0) {
    if (typeof showToast === 'function') showToast('Aucun arrêt scanné à appliquer.');
    return;
  }

  const scannedStops = planScannerResult.stops
    .map(s => ({ ...s, name: String(s.name || '').trim() }))
    .filter(s => s.name.length > 0);

  if (scannedStops.length === 0) return;

  if (mode === 'append') {
    scannedStops.forEach(s => {
      if (!currentEditingStops.includes(s.name)) {
        currentEditingStops.push(s.name);
      }
    });
  } else {
    currentEditingStops = scannedStops.map(s => s.name);
    if (planScannerIgnoreConns) {
      currentEditingConnections = {};
    }
    currentEditingAccessibility = [];
    currentEditingRouteConfig.importantStops = [];
    currentEditingRouteConfig.stopDotStyles = {};
    currentEditingRouteConfig.stopDirections = {};
    currentEditingRouteConfig.stopNotes = {};
    if (planScannerResult.mode) {
      currentEditingRouteConfig.mode = planScannerResult.mode;
    }
  }

  scannedStops.forEach(s => {
    if (s.pmr && !currentEditingAccessibility.includes(s.name)) {
      currentEditingAccessibility.push(s.name);
    } else if (!s.pmr) {
      currentEditingAccessibility = currentEditingAccessibility.filter(x => x !== s.name);
    }
    if (s.important && !currentEditingRouteConfig.importantStops.includes(s.name)) {
      currentEditingRouteConfig.importantStops.push(s.name);
    }
    if (s.dotStyle && s.dotStyle !== 'auto') {
      currentEditingRouteConfig.stopDotStyles[s.name] = s.dotStyle;
    }
    if (s.direction && s.direction !== 'both') {
      currentEditingRouteConfig.stopDirections[s.name] = s.direction;
    }
    if (s.note) {
      currentEditingRouteConfig.stopNotes[s.name] = s.note;
    }
  });

  if (planScannerResult.validFrom) {
    const vf = document.getElementById('pe-valid-from');
    if (vf) vf.value = planScannerResult.validFrom;
  }
  if (planScannerResult.validUntil) {
    const vu = document.getElementById('pe-valid-until');
    if (vu) vu.value = planScannerResult.validUntil;
  }

  planScannerOpen = false;
  if (typeof refreshPlanEditorUi === 'function') {
    refreshPlanEditorUi();
  }
  if (typeof renderAdminModalContent === 'function') {
    renderAdminModalContent();
  }
  if (typeof showToast === 'function') {
    showToast(`✅ ${scannedStops.length} arrêt(s) positionnés dans le plan (sans correspondances) !`);
  }
}

/* =========================================================================
   INTERFACE DU SCANNER DANS L'ÉDITEUR DE PLANS
   ========================================================================= */

function renderPlanScannerPanelHtml() {
  if (!planScannerOpen) return '';
  const savedKey = getSavedGeminiVisionKey();

  return `
    <div class="p-4 bg-gradient-to-br from-emerald-50/90 to-sky-50/80 dark:from-emerald-950/40 dark:to-slate-900 rounded-2xl border-2 border-emerald-400/70 dark:border-emerald-700 space-y-4 shadow-md">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h4 class="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <i data-lucide="scan-line" class="w-4 h-4 text-emerald-600"></i> Scanner un Plan (Photo, Image, PDF ou Fichier)
          </h4>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Détecte automatiquement la ligne, l'ordre des arrêts (y compris en 2 rangées serpentin), les terminus, sens uniques et PMR — <strong>sans ajouter les correspondances</strong>.
          </p>
        </div>
        <button type="button" onclick="togglePlanScannerPanel(false)" class="px-2.5 py-1 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 bg-white/80 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
          Fermer
        </button>
      </div>

      <!-- Options de scan -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div>
          <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Disposition du plan</label>
          <select onchange="planScannerLayoutMode = this.value;" class="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold outline-none">
            <option value="auto" ${planScannerLayoutMode === 'auto' ? 'selected' : ''}>Auto (détection serpentin / simple)</option>
            <option value="serpentine" ${planScannerLayoutMode === 'serpentine' ? 'selected' : ''}>2 lignes serpentin (Haut G→D, Bas D→G)</option>
            <option value="horizontal" ${planScannerLayoutMode === 'horizontal' ? 'selected' : ''}>1 ligne horizontale (G → D)</option>
          </select>
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Angle du texte des arrêts</label>
          <select onchange="planScannerAngleMode = this.value;" class="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold outline-none">
            <option value="auto" ${planScannerAngleMode === 'auto' ? 'selected' : ''}>Auto (détecte 60° / 52° / 45° / 0°)</option>
            <option value="60" ${planScannerAngleMode === '60' ? 'selected' : ''}>Incliné Twisto (60°)</option>
            <option value="52" ${planScannerAngleMode === '52' ? 'selected' : ''}>Incliné fort (52°)</option>
            <option value="45" ${planScannerAngleMode === '45' ? 'selected' : ''}>Incliné moyen (45°)</option>
            <option value="0" ${planScannerAngleMode === '0' ? 'selected' : ''}>Droit horizontal (0°)</option>
          </select>
        </div>
        <label class="flex items-center gap-2 p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer select-none mt-auto">
          <input type="checkbox" ${planScannerIgnoreConns ? 'checked' : ''} onchange="planScannerIgnoreConns = this.checked;" class="w-4 h-4 accent-emerald-600 rounded" />
          <span class="text-[11px] font-bold text-slate-700 dark:text-slate-200">Ne pas importer les correspondances</span>
        </label>
      </div>

      <!-- Zone de dépôt / photo / PDF -->
      <div
        ondragover="event.preventDefault(); this.classList.add('ring-2', 'ring-emerald-500');"
        ondragleave="this.classList.remove('ring-2', 'ring-emerald-500');"
        ondrop="handlePlanScannerDrop(event)"
        class="p-5 bg-white/90 dark:bg-slate-900/90 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-700 text-center space-y-3 transition"
      >
        <div class="flex flex-wrap items-center justify-center gap-2.5">
          <label class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 shadow-sm transition">
            <i data-lucide="upload" class="w-4 h-4"></i> Choisir un fichier / photo / PDF
            <input type="file" accept="image/*,.pdf,.json,.txt,.csv" class="hidden" onchange="handlePlanScannerFileInput(this)" />
          </label>
          <span class="text-xs text-slate-400 font-semibold">ou glissez le fichier ici, ou faites <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-[10px]">Ctrl+V</kbd> pour coller une capture !</span>
        </div>

        <details class="text-left pt-1">
          <summary class="text-[11px] font-bold text-sky-700 dark:text-sky-300 cursor-pointer select-none inline-flex items-center gap-1">
            ⚡ Option lecture IA haute précision sur photo (clé Gemini gratuite optionnelle)
          </summary>
          <div class="mt-2 p-2.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2">
            <input type="password" value="${escapeScannerAttr(savedKey)}" oninput="saveGeminiVisionKey(this.value)" placeholder="Coller une clé API Google AI Studio (laisser vide = OCR intégré gratuit)" class="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none font-mono" />
            <span class="text-[10px] text-slate-400">Stockée uniquement sur votre appareil.</span>
          </div>
        </details>
      </div>

      ${planScannerBusy || planScannerProgress ? `
        <div class="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
          <div class="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <span id="pe-scan-progress-msg">${escapeScannerAttr(planScannerProgress)}</span>
            <span id="pe-scan-progress-pct">${planScannerProgressPct}%</span>
          </div>
          <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div id="pe-scan-progress-bar" class="h-full bg-emerald-600 transition-all duration-300" style="width:${planScannerProgressPct}%"></div>
          </div>
        </div>
      ` : ''}

      ${planScannerResult ? `
        <div class="space-y-3 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/80">
          ${planScannerPreviewDataUrl ? `
            <div class="space-y-1">
              <div class="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <span>Repérage visuel des arrêts détectés (${planScannerResult.stops.length} points numérotés) :</span>
                <span class="text-emerald-600">Vert = tracé • Orange = sens unique / détour</span>
              </div>
              <div class="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white">
                <img src="${planScannerPreviewDataUrl}" alt="Aperçu du scan" class="w-full h-auto block" />
              </div>
            </div>
          ` : ''}

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div>
              <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Valable du :</label>
              <input type="text" value="${escapeScannerAttr(planScannerResult.validFrom || '')}" oninput="planScannerResult.validFrom = this.value" placeholder="ex: 31 août 2026" class="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
            </div>
            <div>
              <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Jusqu'au :</label>
              <input type="text" value="${escapeScannerAttr(planScannerResult.validUntil || '')}" oninput="planScannerResult.validUntil = this.value" placeholder="ex: 27 juin 2027" class="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg outline-none" />
            </div>
            <div class="flex items-end">
              <button type="button" onclick="reverseScannedStopsOrder()" class="w-full px-3 py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5">
                <i data-lucide="arrow-left-right" class="w-3.5 h-3.5"></i> Inverser l'ordre scanné
              </button>
            </div>
          </div>

          <div class="max-h-60 overflow-y-auto space-y-1.5 p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            ${planScannerResult.stops.map((st, idx) => `
              <div class="flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                <span class="w-5 text-center font-black text-[10px] text-emerald-600">${idx + 1}</span>
                <input type="text" value="${escapeScannerAttr(st.name)}" oninput="updateScannedStopField(${idx}, 'name', this.value)" class="flex-1 min-w-[140px] px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-bold outline-none" />
                <select onchange="updateScannedStopField(${idx}, 'dotStyle', this.value)" class="px-1.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-[10px] font-semibold">
                  <option value="minor" ${st.dotStyle === 'minor' ? 'selected' : ''}>○ Petit</option>
                  <option value="major" ${st.dotStyle === 'major' ? 'selected' : ''}>● Moyen</option>
                  <option value="terminus" ${st.dotStyle === 'terminus' ? 'selected' : ''}>⬤ Terminus</option>
                  <option value="ring" ${st.dotStyle === 'ring' ? 'selected' : ''}>◎ Cerclé</option>
                </select>
                <select onchange="updateScannedStopField(${idx}, 'direction', this.value)" class="px-1.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-[10px] font-semibold">
                  <option value="both" ${st.direction === 'both' ? 'selected' : ''}>⇄ 2 sens</option>
                  <option value="forward" ${st.direction === 'forward' ? 'selected' : ''}>→ Aller</option>
                  <option value="reverse" ${st.direction === 'reverse' ? 'selected' : ''}>← Retour</option>
                </select>
                <label class="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] font-bold cursor-pointer" title="Accessible PMR">
                  <input type="checkbox" ${st.pmr ? 'checked' : ''} onchange="updateScannedStopField(${idx}, 'pmr', this.checked)" class="accent-blue-600" /> ♿
                </label>
                <button type="button" onclick="moveScannedStop(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="px-1 text-slate-400 hover:text-slate-700 disabled:opacity-30">▲</button>
                <button type="button" onclick="moveScannedStop(${idx}, 1)" ${idx >= planScannerResult.stops.length - 1 ? 'disabled' : ''} class="px-1 text-slate-400 hover:text-slate-700 disabled:opacity-30">▼</button>
                <button type="button" onclick="removeScannedStop(${idx})" class="px-1 text-slate-400 hover:text-red-500">✕</button>
              </div>
            `).join('')}
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onclick="applyScannedPlanToEditor('append')" class="px-4 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold transition">
              + Ajouter à la fin du plan
            </button>
            <button type="button" onclick="applyScannedPlanToEditor('replace')" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition shadow-md shadow-emerald-600/20">
              <i data-lucide="check-circle-2" class="w-4 h-4"></i> Compléter / Remplacer le plan avec ce scan
            </button>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}
