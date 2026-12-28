/**
 * TC Normandie — Lines Module v3.1
 * Grille de sélection style Naotc (Cartes compactes par réseau Tramway / Bus)
 * + Plan thermomètre NAOTC horizontal dépliable & dans le modal
 */

let linesData = [];
let activeLineCategory = "all";
let currentLineDirection = {}; // { lineId: "forward"|"reverse" }
let lineOrientationUserOverride = false;
function isMobileLineViewport() {
  return typeof window !== "undefined" && window.innerWidth < 768;
}
function getDefaultLineOrientation() {
  return isMobileLineViewport() ? "vertical" : "horizontal";
}
let lineOrientation = getDefaultLineOrientation(); // Vertical par défaut sur smartphone uniquement, horizontal sur PC/tablette
let expandedLineId = null; // ID de la ligne dont le plan thermomètre est affiché en direct
const LINES_ORDER_STORAGE_KEY = "histo14_lines_order_v1";
const LINES_DISPLAY_CONFIG_KEY = "histo14_lines_display_config_v1";

function getDefaultLinesDisplayConfig() {
  return {
    sectionTitle: "Lignes du Réseau Twisto",
    editionBadge: "Édition 2025/2026",
    sectionSubtitle: "Plans officiels, tracés thermomètres, arrêts et fiches des lignes Tramway, Lianes, Urbaines, Express, Navettes et Twistoflex (twisto.fr).",
    viewLayout: "grid", // "grid" | "grid2" | "compact"
    groupByMode: true,
    showCounts: false,
    filters: [
      { id: "all", category: "all", label: "Toutes", visible: true },
      { id: "Tramway", category: "Tramway", label: "🚊 Tram T1-T3", visible: true },
      { id: "Liane", category: "Liane", label: "🚍 Lianes 1-4", visible: true },
      { id: "Urbaine", category: "Urbaine", label: "🚌 Urbaines & Express", visible: true },
      { id: "Périurbaine", category: "Périurbaine", label: "🌾 Périurbaines (30-37)", visible: true },
      { id: "Scolaire", category: "Scolaire", label: "🎓 Scolaires (100-138)", visible: true },
      { id: "Flex", category: "Flex", label: "🚐 Navettes & Flex", visible: true }
    ]
  };
}

function getLinesDisplayConfig() {
  const def = getDefaultLinesDisplayConfig();
  try {
    const raw = localStorage.getItem(LINES_DISPLAY_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        const filters = Array.isArray(parsed.filters) && parsed.filters.length > 0
          ? parsed.filters.map((f, idx) => ({
              id: String(f.id || f.category || `cat-${idx}`).trim(),
              category: String(f.category || f.id || "all").trim(),
              label: String(f.label || f.category || "Filtre").trim(),
              visible: f.visible !== false
            }))
          : def.filters;
        return {
          ...def,
          ...parsed,
          filters
        };
      }
    }
  } catch (e) {}
  return def;
}

function saveLinesDisplayConfig(cfg, syncCloud = true) {
  const clean = {
    ...getDefaultLinesDisplayConfig(),
    ...(cfg || {})
  };
  if (!Array.isArray(clean.filters) || clean.filters.length === 0) {
    clean.filters = getDefaultLinesDisplayConfig().filters;
  }
  if (typeof safeCacheJsonToLocalStorage === 'function') {
    safeCacheJsonToLocalStorage(LINES_DISPLAY_CONFIG_KEY, clean);
  } else {
    try { localStorage.setItem(LINES_DISPLAY_CONFIG_KEY, JSON.stringify(clean)); } catch (e) {}
  }
  applyLinesDisplayConfig(clean);
  renderLines();
  if (syncCloud && typeof saveLinesDisplayConfigToSupabase === "function") {
    saveLinesDisplayConfigToSupabase(clean);
  }
}

function isLineArchived(line) {
  if (!line || typeof line !== "object") return false;
  if (line.archived === true) return true;
  const st = String(line.status || "").trim().toLowerCase();
  if (["ancienne", "archivée", "archivee", "supprimée", "supprimee", "inactive"].includes(st)) return true;
  if (String(line.category || "").trim().toLowerCase() === "ancienne") return true;
  const kc = (line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === "object")
    ? line.keyConnections
    : null;
  return !!(kc && kc.archived === true);
}

function getLineArchiveMeta(line) {
  const kc = (line && line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === "object")
    ? line.keyConnections
    : {};
  return {
    archived: isLineArchived(line),
    retiredPeriod: String((line && line.retiredPeriod) || kc.retiredPeriod || "").trim(),
    retiredNote: String((line && line.retiredNote) || kc.retiredNote || "").trim(),
    replacedByLineId: String((line && line.replacedByLineId) || kc.replacedByLineId || "").trim(),
    notReplaced: !!(line && line.notReplaced === true) || kc.notReplaced === true
  };
}

function getLineTerminusC(line) {
  if (!line) return "";
  const kc = (line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === "object")
    ? line.keyConnections
    : {};
  return String(line.terminusC || kc.terminusC || "").trim();
}

function resolveReplacementLine(line) {
  const meta = getLineArchiveMeta(line);
  if (meta.notReplaced) {
    return { type: "none", note: meta.retiredNote };
  }
  const all = (typeof linesData !== "undefined" && Array.isArray(linesData)) ? linesData : [];
  if (meta.replacedByLineId) {
    const found = all.find(l => l && String(l.id) === meta.replacedByLineId);
    if (found) return { type: "line", line: found, note: meta.retiredNote };
  }
  const rawNote = meta.retiredNote;
  if (rawNote) {
    const norm = rawNote.trim().toLowerCase();
    // Si la note indique explicitement qu'elle n'est pas remplacée
    if (/^(non\s+remplac[ée]e?|aucune?|sans\s+remplacement|supprim[ée]e?\s+sans\s+remplacement)$/i.test(norm)) {
      return { type: "none", note: "" };
    }
    // Recherche exacte par numéro ou ID (ex: "12", "L12", "T1")
    let matched = all.find(l => l && l.id !== line.id && (
      String(l.number || "").trim().toLowerCase() === norm ||
      String(l.id || "").trim().toLowerCase() === norm
    ));
    if (!matched) {
      // Recherche via motif "remplacée par (la) (ligne) X"
      const m = rawNote.match(/(?:remplac[ée]e?\s+par\s+(?:la\s+|le\s+)?(?:ligne\s+|liane\s+)?|→\s*|->\s*)([A-Za-z0-9]+)/i);
      if (m && m[1]) {
        const token = m[1].trim().toLowerCase();
        matched = all.find(l => l && l.id !== line.id && (
          String(l.number || "").trim().toLowerCase() === token ||
          String(l.id || "").trim().toLowerCase() === token
        ));
      }
    }
    if (matched) {
      const cleanNote = rawNote.trim().toLowerCase() === String(matched.number || "").trim().toLowerCase() ? "" : rawNote;
      return { type: "line", line: matched, note: cleanNote };
    }
    return { type: "text", text: rawNote };
  }
  return { type: "unknown" };
}

function doesLineMatchCategoryFilter(line, category) {
  const cat = String(category || "all").trim();
  if (!cat || cat.toLowerCase() === "all") return true;
  if (cat === "Tramway") return line.category === "Tramway";
  if (cat === "Liane") return line.category === "Liane";
  if (cat === "Urbaine") return line.category === "Urbaine" || line.category === "Express";
  if (cat === "Périurbaine" || cat === "Periodique") return line.category === "Périurbaine" || line.category === "Periodique";
  if (cat === "Scolaire") return line.category === "Scolaire" || line.category === "Complémentaire";
  if (cat === "Flex") return ["Flex", "Navette", "Transport à la demande", "Nocturne"].includes(line.category);
  const tokens = cat.split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  const lineCat = String(line.category || "").toLowerCase();
  const lineNum = String(line.number || "").toLowerCase();
  return tokens.some(t => lineCat === t || lineNum === t);
}

function escapeLineHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyLinesDisplayConfig(cfg = null) {
  const c = cfg || getLinesDisplayConfig();
  const titleEl = document.getElementById("lines-section-title");
  const badgeEl = document.getElementById("lines-edition-badge");
  const subEl = document.getElementById("lines-section-subtitle");
  if (titleEl && c.sectionTitle) titleEl.textContent = c.sectionTitle;
  if (badgeEl) {
    if (c.editionBadge) {
      badgeEl.textContent = c.editionBadge;
      badgeEl.classList.remove("hidden");
    } else {
      badgeEl.classList.add("hidden");
    }
  }
  if (subEl && c.sectionSubtitle !== undefined) subEl.textContent = c.sectionSubtitle;

  const editBtn = document.getElementById("lines-edit-display-btn");
  if (editBtn) {
    const canEdit = typeof isAdminAuthenticated === "function" && isAdminAuthenticated() &&
      (typeof hasAdminPermission === "function" ? (hasAdminPermission("appearance") || hasAdminPermission("site") || hasAdminPermission("line")) : true);
    editBtn.classList.toggle("hidden", !canEdit);
  }
  renderLinesFilterBar(c);
}

function renderLinesFilterBar(cfg = null) {
  const bar = document.getElementById("lines-category-filters");
  if (!bar) return;
  const c = cfg || getLinesDisplayConfig();
  const visibleFilters = (c.filters || []).filter(f => f && f.visible !== false);
  if (visibleFilters.length === 0) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  if (!visibleFilters.some(f => f.category === activeLineCategory)) {
    activeLineCategory = visibleFilters[0].category;
  }
  bar.innerHTML = visibleFilters.map(f => {
    const isActive = activeLineCategory === f.category;
    const safeCat = String(f.category || "all").replace(/'/g, "\\'");
    const count = c.showCounts && Array.isArray(linesData)
      ? linesData.filter(l => !isLineArchived(l) && doesLineMatchCategoryFilter(l, f.category)).length
      : null;
    return `<button onclick="filterLinesByCategory('${safeCat}', this)" class="line-category-btn ${isActive ? "active" : ""} px-3 py-1.5 rounded-xl font-bold transition">${escapeLineHtml(f.label)}${count !== null ? ` <span class="opacity-75 text-[10px]">(${count})</span>` : ""}</button>`;
  }).join("");
}

function getCustomLinesOrder() {
  try {
    const raw = localStorage.getItem(LINES_ORDER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function saveCustomLinesOrder(orderIds) {
  if (typeof safeCacheJsonToLocalStorage === 'function') {
    safeCacheJsonToLocalStorage(LINES_ORDER_STORAGE_KEY, orderIds);
  } else {
    try { localStorage.setItem(LINES_ORDER_STORAGE_KEY, JSON.stringify(orderIds)); } catch (e) {}
  }
}

function getNaturalLineSortRank(line) {
  const num = String(line.number || line.id || "").trim().toUpperCase();
  // 1. Tramways T1, T2, T3...
  const tramMatch = num.match(/^T(\d+)$/);
  if (tramMatch) return { group: 0, n: parseInt(tramMatch[1], 10), suffix: "" };
  // 2. Numeric bus lines (1, 2, ..., 10, 10EX, 11, ...)
  const busMatch = num.match(/^(\d+)(.*)$/);
  if (busMatch) return { group: 1, n: parseInt(busMatch[1], 10), suffix: busMatch[2] || "" };
  // 3. Other lines (FLEX, Navettes, etc.)
  return { group: 2, n: 9999, suffix: num };
}

function sortLinesByOrder(lines) {
  if (!Array.isArray(lines)) return [];
  const customOrder = getCustomLinesOrder();
  const orderMap = new Map();
  customOrder.forEach((id, idx) => orderMap.set(String(id), idx));

  return [...lines].sort((a, b) => {
    const idxA = orderMap.has(String(a.id)) ? orderMap.get(String(a.id)) : (orderMap.has(String(a.number)) ? orderMap.get(String(a.number)) : -1);
    const idxB = orderMap.has(String(b.id)) ? orderMap.get(String(b.id)) : (orderMap.has(String(b.number)) ? orderMap.get(String(b.number)) : -1);

    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;

    const rA = getNaturalLineSortRank(a);
    const rB = getNaturalLineSortRank(b);
    if (rA.group !== rB.group) return rA.group - rB.group;
    if (rA.n !== rB.n) return rA.n - rB.n;
    return rA.suffix.localeCompare(rB.suffix, "fr");
  });
}

const LINE_COLORS = {
  "T1": { bg: "#13a538", text: "#fff" },
  "T2": { bg: "#E73331", text: "#fff" },
  "T3": { bg: "#009ADF", text: "#fff" },
  "1": { bg: "#D8005B", text: "#fff" },
  "Liane 1": { bg: "#D8005B", text: "#fff" },
  "2": { bg: "#0075B8", text: "#fff" },
  "Liane 2": { bg: "#0075B8", text: "#fff" },
  "3": { bg: "#C4CE0D", text: "#000" },
  "Liane 3": { bg: "#C4CE0D", text: "#000" },
  "4": { bg: "#DC5F9F", text: "#fff" },
  "Liane 4": { bg: "#DC5F9F", text: "#fff" },
  "5": { bg: "#642681", text: "#fff" },
  "6": { bg: "#FFDD00", text: "#000" },
  "6A": { bg: "#FFDD00", text: "#000" },
  "6B": { bg: "#FFDD00", text: "#000" },
  "7": { bg: "#8D5E2A", text: "#fff" },
  "8": { bg: "#00804B", text: "#fff" },
  "9": { bg: "#85BCE7", text: "#000" },
  "10": { bg: "#B0358B", text: "#fff" },
  "10EX": { bg: "#F29FC4", text: "#000" },
  "11": { bg: "#EA5B0C", text: "#fff" },
  "11EX": { bg: "#F39869", text: "#000" },
  "12": { bg: "#009D99", text: "#fff" },
  "12EX": { bg: "#0D47A1", text: "#fff" },
  "14": { bg: "#689F38", text: "#fff" },
  "20": { bg: "#F59C00", text: "#000" },
  "21": { bg: "#1F3C90", text: "#fff" },
  "22": { bg: "#F3A4B9", text: "#000" },
  "23": { bg: "#E94861", text: "#fff" },
  "30": { bg: "#D285B1", text: "#000" },
  "31": { bg: "#969328", text: "#fff" },
  "32": { bg: "#83C491", text: "#000" },
  "SNCF": { bg: "#E2001A", text: "#fff" },
};

function getLineBadgeStyle(ref) {
  const refStr = String(ref || '').trim();
  const refLow = refStr.toLowerCase();
  if (typeof linesData !== 'undefined' && Array.isArray(linesData)) {
    const matched = linesData.find(l => l && (
      String(l.number || '').trim().toLowerCase() === refLow ||
      String(l.id || '').trim().toLowerCase() === refLow ||
      String(l.name || '').trim().toLowerCase() === refLow
    ));
    if (matched && matched.color) {
      return { bg: matched.color, text: matched.textColor || '#FFFFFF' };
    }
  }
  const key = Object.keys(LINE_COLORS).find(k =>
    k.toLowerCase() === refLow ||
    refLow.includes(k.toLowerCase())
  );
  if (key) return LINE_COLORS[key];
  let hash = 0;
  for (let i = 0; i < refStr.length; i++) hash = refStr.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return { bg: `hsl(${hue},60%,38%)`, text: "#fff" };
}

function getLineWeekendFrequency(line) {
  if (!line || typeof line !== 'object') return '';
  const direct = line.weekendFrequency || line.frequencyWeekend || '';
  if (direct && String(direct).trim()) return String(direct).trim();
  const kc = (line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === 'object')
    ? line.keyConnections
    : null;
  return kc && kc.weekendFrequency ? String(kc.weekendFrequency).trim() : '';
}

function getLineTerminusOrder(line) {
  if (!line) return "A-B-C";
  const kc = (line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === "object")
    ? line.keyConnections
    : {};
  const ord = String(line.terminusOrder || kc.terminusOrder || "").trim();
  if (["A-B-C", "A-C-B", "C-A-B"].includes(ord)) return ord;
  return "A-B-C";
}

function getLineCardTitle(line) {
  const customTitles = {
    "T1": "HÉROUVILLE Saint-Clair - IFS Jean Vilar",
    "T2": "CAEN Campus 2 - CAEN Presqu'île",
    "T3": "CAEN Château Quatrans - FLEURY Hauts de l'Orne",
    "1": "CAEN Chemin Vert - MONDEVILLE Centre Commercial",
    "2": "CAEN Mémorial - CAEN P+R Pompidou",
    "3": "CARPIQUET Aéroport - IFS Jean Vilar",
    "4": "HÉROUVILLE Centre Commercial - IFS Jean Vilar",
    "5": "HÉROUVILLE Sphère / BIÉVILLE Stade - CAEN Place de la Mare",
    "6": "6A / 6B HÉROUVILLE Saint-Clair",
    "6A": "6A HÉROUVILLE Saint-Clair",
    "6B": "6B HÉROUVILLE Saint-Clair",
    "7": "BIÉVILLE ZA au Village / CAMBES Le Parc - CAEN Place de la Mare",
    "8": "CAEN CHU - CAEN Poincaré",
    "9": "COLOMBELLES Mairie - CAEN Théâtre",
    "10": "BLAINVILLE Parc - CAEN Bellivet",
    "10EX": "BLAINVILLE Parc - CAEN Bellivet",
    "11": "BRETTEVILLE L'Orgueilleuse - CAEN Gare SNCF",
    "11EX": "BRETTEVILLE L'Orgueilleuse - CAEN Gare SNCF",
    "12": "LION-SUR-MER Plage - CAEN Gare SNCF",
    "12EX": "LION-SUR-MER Plage - CAEN Gare SNCF",
    "14": "HÉROUVILLE Saint-Clair - COLOMBELLES Lazzaro",
    "20": "MONDEVILLE Charlotte Corday - CAEN Théâtre",
    "21": "MONDEVILLE Centre Commercial - CAEN Théâtre",
    "22": "CARPIQUET Rue des Écoles - CAEN Théâtre",
    "23": "IFS Jean Vilar - CAEN Théâtre",
    "30": "SAINT-GERMAIN Place des Canadiens - CAEN Théâtre",
    "31": "TROARN Mairie - CAEN Gare SNCF",
    "32": "OUISTREHAM Riva Centre - CAEN Gare SNCF",
  };
  if (line.terminusA && line.terminusB) {
    const a = line.terminusA.toUpperCase();
    const b = line.terminusB.toUpperCase();
    const termC = getLineTerminusC(line);
    if (termC) {
      const c = termC.toUpperCase();
      const order = getLineTerminusOrder(line);
      if (order === "C-A-B") return `${c} / ${a} - ${b}`;
      if (order === "A-C-B") return `${a} / ${c} - ${b}`;
      return `${a} - ${b} / ${c}`;
    }
    return `${a} - ${b}`;
  }
  if (customTitles[line.number] || customTitles[line.id]) {
    return customTitles[line.number] || customTitles[line.id];
  }
  return line.name ? line.name.toUpperCase() : `LIGNE ${line.number}`;
}

async function initLines() {
  try {
    let loadedFromSupabase = false;

    // Tentative de chargement depuis Supabase
    if (typeof fetchLinesFromSupabase === 'function') {
      try {
        const sbLines = await fetchLinesFromSupabase();
        if (sbLines && Array.isArray(sbLines) && sbLines.length > 0) {
          linesData = sbLines;
          loadedFromSupabase = true;
          console.info(`[TC Normandie] ${sbLines.length} lignes chargées depuis Supabase.`);
          if (typeof safeCacheJsonToLocalStorage === 'function') {
            safeCacheJsonToLocalStorage("histo14_lines_data_v3", linesData);
          } else {
            try { localStorage.setItem("histo14_lines_data_v3", JSON.stringify(linesData)); } catch (e) {}
          }
        }
      } catch (sbErr) {
        console.warn('[TC Normandie] Supabase lignes indisponible, repli local:', sbErr);
      }
    }

    if (!loadedFromSupabase) {
      const localLines = localStorage.getItem("histo14_lines_data_v3");
      if (localLines) { try { linesData = JSON.parse(localLines); } catch(e) {} }
      if (!linesData || linesData.length < 5 || !linesData.some(l => l.connections)) {
        const res = await fetch("data/lines.json?t=" + Date.now());
        linesData = await res.json();
        if (typeof safeCacheJsonToLocalStorage === 'function') {
          safeCacheJsonToLocalStorage("histo14_lines_data_v3", linesData);
        } else {
          try { localStorage.setItem("histo14_lines_data_v3", JSON.stringify(linesData)); } catch (e) {}
        }
      }
    }
    linesData = sortLinesByOrder(linesData);
    if (typeof fetchLinesDisplayConfigFromSupabase === "function") {
      try {
        const sbDisplayCfg = await fetchLinesDisplayConfigFromSupabase();
        if (sbDisplayCfg) {
          if (typeof safeCacheJsonToLocalStorage === 'function') {
            safeCacheJsonToLocalStorage(LINES_DISPLAY_CONFIG_KEY, sbDisplayCfg);
          } else {
            try { localStorage.setItem(LINES_DISPLAY_CONFIG_KEY, JSON.stringify(sbDisplayCfg)); } catch (e) {}
          }
        }
      } catch (e) {}
    }
    applyLinesDisplayConfig();
    renderLines();
  } catch (err) { console.error("Erreur lignes:", err); }
}

function filterLinesByCategory(category, btnEl) {
  activeLineCategory = category;
  document.querySelectorAll(".line-category-btn").forEach(b => b.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  renderLines();
}

function renderLines() {
  const container = document.getElementById("lines-container");
  const oldCountEl = document.getElementById("lines-old-count");
  const oldCount = Array.isArray(linesData) ? linesData.filter(l => isLineArchived(l)).length : 0;
  if (oldCountEl) oldCountEl.textContent = String(oldCount);

  if (container) {
    const displayCfg = getLinesDisplayConfig();
    applyLinesDisplayConfig(displayCfg);
    linesData = sortLinesByOrder(linesData);

    const activeLines = linesData.filter(l => !isLineArchived(l));
    const filtered = activeLines.filter(line => doesLineMatchCategoryFilter(line, activeLineCategory));

    container.className = "space-y-10";

    if (filtered.length === 0) {
      container.innerHTML = `<div class="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800"><p class="text-lg font-bold text-slate-500">Aucune ligne active dans cette catégorie.</p></div>`;
    } else {
      const gridVariantCls = displayCfg.viewLayout === "compact"
        ? "naotc-grid naotc-grid-compact"
        : (displayCfg.viewLayout === "grid2" ? "naotc-grid naotc-grid-2" : "naotc-grid");

      const expandLine6Variants = (list) => {
        const out = [];
        list.forEach(l => {
          if (l.id === "6" || l.number === "6") {
            out.push({
              ...l,
              id: l.id,
              number: "6A",
              customTitle: "6A HÉROUVILLE Saint-Clair",
              color: l.color || "#FFDD00",
              textColor: l.textColor || "#000000"
            });
            out.push({
              ...l,
              id: l.id,
              number: "6B",
              customTitle: "6B HÉROUVILLE Saint-Clair",
              color: l.color || "#FFDD00",
              textColor: l.textColor || "#000000"
            });
          } else {
            out.push(l);
          }
        });
        return out;
      };

      let html = "";

      if (!displayCfg.groupByMode) {
        const allExpanded = expandLine6Variants(filtered);
        html += `
          <section>
            <div class="${gridVariantCls}">
              ${allExpanded.map(l => renderNaotcSelectorCard(l)).join("")}
            </div>
          </section>
        `;
      } else {
        const tramLines = filtered.filter(l => l.category === "Tramway");
        const busLines = filtered.filter(l => l.category !== "Tramway");

        if (tramLines.length > 0) {
          html += `
            <section>
              <h3 class="naotc-section-title">Lignes du réseau Tramway</h3>
              <div class="${gridVariantCls}">
                ${tramLines.map(l => renderNaotcSelectorCard(l)).join("")}
              </div>
            </section>
          `;
        }

        if (busLines.length > 0) {
          const busListToRender = expandLine6Variants(busLines);
          html += `
            <section>
              <h3 class="naotc-section-title">Lignes du réseau Bus</h3>
              <div class="${gridVariantCls}">
                ${busListToRender.map(l => renderNaotcSelectorCard(l)).join("")}
              </div>
            </section>
          `;
        }
      }

      container.innerHTML = html;
    }
  }

  renderOldLines();
  if (typeof refreshCurrentHeroBanner === 'function') refreshCurrentHeroBanner();
  lucide.createIcons();
}

function renderOldLines() {
  const container = document.getElementById("old-lines-container");
  if (!container) return;

  const query = (document.getElementById("old-lines-search")?.value || "").trim().toLowerCase();
  const archivedLines = (Array.isArray(linesData) ? linesData : []).filter(l => isLineArchived(l));
  const filtered = archivedLines.filter(l => {
    if (!query) return true;
    const meta = getLineArchiveMeta(l);
    return String(l.number || "").toLowerCase().includes(query) ||
      String(l.name || "").toLowerCase().includes(query) ||
      String(l.terminusA || "").toLowerCase().includes(query) ||
      String(l.terminusB || "").toLowerCase().includes(query) ||
      getLineTerminusC(l).toLowerCase().includes(query) ||
      String(l.category || "").toLowerCase().includes(query) ||
      meta.retiredPeriod.toLowerCase().includes(query) ||
      meta.retiredNote.toLowerCase().includes(query);
  });

  if (archivedLines.length === 0) {
    container.innerHTML = `
      <div class="text-center py-16 px-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div class="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center mx-auto">
          <i data-lucide="archive" class="w-6 h-6"></i>
        </div>
        <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Aucune ancienne ligne archivée pour le moment</h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Pour archiver une ligne qui n'est plus exploitée (ou en créer une), rendez-vous dans <strong>Espace Admin → Lignes &amp; Plans</strong> et sélectionnez le statut <strong>Ancienne ligne (Plus exploitée)</strong>.
        </p>
      </div>
    `;
    if (typeof lucide !== "undefined") lucide.createIcons({ nodes: [container] });
    return;
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="text-center py-12 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800"><p class="text-sm font-bold text-slate-500">Aucune ancienne ligne ne correspond à "${escapeLineHtml(query)}".</p></div>`;
    return;
  }

  const displayCfg = getLinesDisplayConfig();
  const gridVariantCls = displayCfg.viewLayout === "compact"
    ? "naotc-grid naotc-grid-compact"
    : (displayCfg.viewLayout === "grid2" ? "naotc-grid naotc-grid-2" : "naotc-grid");

  container.innerHTML = `
    <section>
      <div class="${gridVariantCls}">
        ${filtered.map(l => renderOldLineSelectorCard(l)).join("")}
      </div>
    </section>
  `;
  if (typeof lucide !== "undefined") lucide.createIcons({ nodes: [container] });
}

function renderOldLineSelectorCard(line) {
  const title = line.customTitle || getLineCardTitle(line);
  const meta = getLineArchiveMeta(line);
  const rep = resolveReplacementLine(line);
  let replacementBadge = '';
  if (rep.type === 'line') {
    const r = rep.line;
    replacementBadge = `
      <button type="button" onclick="event.stopPropagation(); openLineModal('${r.id}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition" title="Ouvrir la ligne ${escapeLineHtml(r.number)}">
        <span class="text-slate-400">Remplacée par</span>
        <span class="px-1.5 py-0.5 rounded font-black text-[10px]" style="background:${r.color || '#00875A'};color:${r.textColor || '#FFFFFF'};">${escapeLineHtml(r.number)}</span>
        <i data-lucide="external-link" class="w-3 h-3 text-emerald-600"></i>
      </button>
    `;
  } else if (rep.type === 'none') {
    replacementBadge = `
      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 dark:text-slate-400">
        <i data-lucide="ban" class="w-3 h-3"></i> Non remplacée
      </span>
    `;
  }
  return `
    <div class="naotc-select-card group border-amber-200/80 dark:border-amber-900/60" onclick="openLineModal('${line.id}')" title="Consulter l'archive de l'ancienne ligne ${escapeLineHtml(line.number)}">
      <div class="flex items-start gap-3.5 mb-3">
        <span class="naotc-badge-square opacity-90" style="background:${line.color || '#64748B'};color:${line.textColor || '#FFFFFF'};">
          ${escapeLineHtml(line.number)}
        </span>
        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-1.5 mb-1">
            <span class="px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 text-[10px] font-extrabold">Ancienne ligne</span>
            ${meta.retiredPeriod ? `<span class="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold">${escapeLineHtml(meta.retiredPeriod)}</span>` : ''}
          </div>
          <h4 class="naotc-card-title break-words" title="${escapeLineHtml(title)}">
            ${escapeLineHtml(title)}
          </h4>
        </div>
      </div>
      ${rep.type === 'text' ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">${escapeLineHtml(rep.text)}</p>` : (rep.note ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">${escapeLineHtml(rep.note)}</p>` : '')}
      <div class="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80">
        <button type="button" onclick="event.stopPropagation(); openLineModal('${line.id}')" class="naotc-btn-discover">
          <span>Consulter l'archive</span>
          <i data-lucide="arrow-right" class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"></i>
        </button>
        ${replacementBadge}
      </div>
    </div>
  `;
}

/**
 * Carte sélecteur Naotc (Conforme à 100% à la capture d'écran 2)
 */
function renderNaotcSelectorCard(line) {
  const title = line.customTitle || getLineCardTitle(line);

  return `
    <div class="naotc-select-card group" onclick="openLineModal('${line.id}')" title="Cliquer pour voir le plan et les détails de la ligne ${line.number}">
      <div class="flex items-start gap-3.5 mb-4">
        <span class="naotc-badge-square" style="background:${line.color};color:${line.textColor || '#FFFFFF'};">
          ${line.number}
        </span>
        <div class="flex-1 min-w-0">
          <h4 class="naotc-card-title break-words" title="${title}">
            ${title}
          </h4>
        </div>
      </div>

      <div class="pt-3 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80">
        <button type="button" onclick="event.stopPropagation(); openLineModal('${line.id}')" class="naotc-btn-discover">
          <span>Découvrir cette ligne</span>
          <i data-lucide="arrow-right" class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"></i>
        </button>
      </div>
    </div>
  `;
}

/**
 * Carte thermomètre horizontale officielle NAOTC
 */
function renderNaotcCard(line, showHeader = true) {
  const dir = currentLineDirection[line.id] || "forward";
  const planDate = line.planDate || "1er Septembre 2025 (Édition 2025/2026)";
  const validFrom  = line.validFrom  || "";
  const validUntil = line.validUntil || "";
  const hasValidity = validFrom && validUntil;
  const rc = getLineRouteConfig(line);
  const rawStops = line.stops && line.stops.length > 0 ? [...line.stops] : [line.terminusA, line.terminusB];
  let stops = filterStopsByDirection(rawStops, rc, dir);
  const hasPmr = line.accessibility && line.accessibility.length > 0;

  const termC = getLineTerminusC(line);
  const startLabel = stops[0];
  const endLabel = rc.mode === 'y_branch' && (rc.yBranchStops1.length || rc.yBranchStops2.length)
    ? `${rc.yBranchStops1[rc.yBranchStops1.length - 1] || ''} / ${rc.yBranchStops2[rc.yBranchStops2.length - 1] || ''}`.replace(/^\s*\/\s*|\s*\/\s*$/g, '')
    : (termC && dir === 'forward' ? `${stops[stops.length - 1]} / ${termC}` : stops[stops.length - 1]);

  return `
<div class="naotc-line-card" id="naotc-${line.id}">
  ${showHeader ? `
    <div class="naotc-header">
      <div class="naotc-badge-square" style="background:${line.color};color:${line.textColor || '#FFFFFF'};">${line.number}</div>
      <div class="naotc-direction">
        <div>
          <div class="naotc-terminus-city">${getCityPrefix(startLabel)}</div>
          <div class="naotc-terminus-name">${cleanCityPrefix(startLabel)}</div>
        </div>
        <div class="naotc-arrow">&#8594;</div>
        <div>
          <div class="naotc-terminus-city">${getCityPrefix(endLabel)}</div>
          <div class="naotc-terminus-name">${cleanCityPrefix(endLabel)}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 ml-auto flex-shrink-0 flex-wrap">
        <button onclick="toggleNaotcDir('${line.id}')" class="px-2.5 py-1.5 text-[10px] font-bold rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-emerald-50 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition flex items-center gap-1">
          <i data-lucide="arrow-left-right" class="w-3 h-3"></i> Inverser
        </button>
        <button onclick="openLineModal('${line.id}')" class="px-2.5 py-1.5 text-[10px] font-bold rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-emerald-50 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition flex items-center gap-1 shadow-sm">
          <i data-lucide="info" class="w-3 h-3"></i> Fiche
        </button>
        <button onclick="openPlanEditorForLine('${line.id}')" class="px-2.5 py-1.5 text-[10px] font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition flex items-center gap-1 shadow-sm" title="Modifier le plan dans l'outil d'édition">
          <i data-lucide="pen-tool" class="w-3 h-3"></i> Éditer le Plan
        </button>
        ${hasPmr ? `<div class="naotc-pmr-legend"><span class="text-blue-500 font-bold">●</span> Arrêt accessible aux PMR <span class="text-xs">♿</span></div>` : ""}
      </div>
    </div>
  ` : `
    <div class="flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
      <div class="text-xs font-bold text-slate-600 dark:text-slate-300">
        Sens : <strong class="text-emerald-600">${cleanCityPrefix(startLabel)} &#8594; ${cleanCityPrefix(endLabel)}</strong>
      </div>
      <div class="flex items-center gap-2">
        <button onclick="toggleNaotcDir('${line.id}')" class="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 flex items-center gap-1">
          <i data-lucide="arrow-left-right" class="w-3 h-3"></i> Inverser le sens
        </button>
        <button onclick="openPlanEditorForLine('${line.id}')" class="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-emerald-600 text-white flex items-center gap-1">
          <i data-lucide="pen-tool" class="w-3 h-3"></i> Éditer
        </button>
      </div>
    </div>
  `}

  <div class="naotc-validity">${hasValidity ? "Horaires valables du lundi " + validFrom + " jusqu'au dimanche " + validUntil + "*" : "Plan réseau : " + planDate}</div>
  ${renderPlanModeBanner(rc, line)}
  <div class="naotc-plan-scroll">${renderNaotcPlan(line, stops)}</div>
</div>`;
}


function parseLineRollingStock(raw) {
  if (!raw) return [];
  const unwrap = (val) => {
    if (Array.isArray(val)) return val.flatMap(unwrap);
    const str = String(val || '').trim();
    if (!str) return [];
    if (str.startsWith('[')) {
      try {
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) return parsed.flatMap(unwrap);
      } catch (e) {}
    }
    return str.split(',').map(s => s.trim()).filter(Boolean);
  };
  const seen = new Set();
  return unwrap(raw).filter(item => {
    const clean = String(item || '').trim();
    if (!clean || seen.has(clean)) return false;
    seen.add(clean);
    return true;
  });
}

function getLineRouteConfig(line) {
  const raw = (line && line.routeConfig && typeof line.routeConfig === 'object')
    ? line.routeConfig
    : ((line && line.keyConnections && !Array.isArray(line.keyConnections) && line.keyConnections.routeConfig)
      ? line.keyConnections.routeConfig
      : {});
  const termC = getLineTerminusC(line);
  return {
    mode: ['linear', 'circular', 'y_branch', 'partial'].includes(raw.mode) ? raw.mode : 'linear',
    circularLabel: raw.circularLabel || 'Parcours circulaire — Retour au point de départ',
    circularLoopStart: raw.circularLoopStart || '',
    circularReverse: !!raw.circularReverse,
    yBranchLabel1: raw.yBranchLabel1 || '1 course sur 2',
    yBranchLabel2: raw.yBranchLabel2 || '1 course sur 2',
    yBranchStops1: Array.isArray(raw.yBranchStops1) ? raw.yBranchStops1 : [],
    yBranchStops2: Array.isArray(raw.yBranchStops2) ? raw.yBranchStops2 : [],
    yForkSide: raw.yForkSide === 'left' ? 'left' : 'right',
    partialStop: raw.partialStop || termC || '',
    partialSide: raw.partialSide === 'start' ? 'start' : 'end',
    partialLabel: raw.partialLabel || '1/2 • Terminus partiel',
    importantStops: Array.isArray(raw.importantStops) ? raw.importantStops : [],
    stopNotes: (raw.stopNotes && typeof raw.stopNotes === 'object') ? raw.stopNotes : {},
    stopDotStyles: (raw.stopDotStyles && typeof raw.stopDotStyles === 'object') ? raw.stopDotStyles : {},
    stopDirections: (raw.stopDirections && typeof raw.stopDirections === 'object') ? raw.stopDirections : {}
  };
}

function normalizeStopNameForMatch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s\-–—_]+/g, ' ')
    .trim()
    .toLowerCase();
}

function findPartialStopIndex(stops, line, rc) {
  if (!Array.isArray(stops) || stops.length < 3) return -1;
  const candidate = (rc && rc.partialStop) || getLineTerminusC(line);
  if (candidate) {
    const exactIdx = stops.indexOf(candidate);
    if (exactIdx > 0 && exactIdx < stops.length - 1) return exactIdx;
    const normTarget = normalizeStopNameForMatch(candidate);
    if (normTarget) {
      const fuzzyIdx = stops.findIndex((s, i) => i > 0 && i < stops.length - 1 && normalizeStopNameForMatch(s) === normTarget);
      if (fuzzyIdx !== -1) return fuzzyIdx;
      const containsIdx = stops.findIndex((s, i) => {
        if (i <= 0 || i >= stops.length - 1) return false;
        const ns = normalizeStopNameForMatch(s);
        return ns && (ns.includes(normTarget) || normTarget.includes(ns));
      });
      if (containsIdx !== -1) return containsIdx;
    }
  }
  if (rc && rc.stopDotStyles && typeof rc.stopDotStyles === 'object') {
    const styledIdx = stops.findIndex((s, i) => i > 0 && i < stops.length - 1 && rc.stopDotStyles[s] === 'partial');
    if (styledIdx !== -1) return styledIdx;
  }
  return -1;
}

function getStopDirection(stop, routeConfig) {
  const d = routeConfig && routeConfig.stopDirections && routeConfig.stopDirections[stop];
  return (d === 'forward' || d === 'reverse') ? d : 'both';
}

function filterStopsByDirection(stops, routeConfig, dir = 'forward', shouldReverse = true) {
  const list = Array.isArray(stops) ? stops : [];
  const targetDir = dir === 'reverse' ? 'reverse' : 'forward';
  const filtered = list.filter(s => {
    const d = getStopDirection(s, routeConfig);
    return d === 'both' || d === targetDir;
  });
  const effective = filtered.length > 0 ? filtered : [...list];
  if (shouldReverse && targetDir === 'reverse' && (!routeConfig || routeConfig.mode !== 'y_branch')) {
    return [...effective].reverse();
  }
  return effective;
}

function resolvePlanStopAppearance(stop, line, options = {}) {
  const {
    isStart = false,
    isEnd = false,
    isPartialTerminus = false,
    routeConfig = null,
    axisReversed = false,
    isVertical = false
  } = options;
  const connections = line.connections || {};
  const accessibility = line.accessibility || [];
  const customDot = (routeConfig && routeConfig.stopDotStyles && routeConfig.stopDotStyles[stop]) || 'auto';
  const stopDir = getStopDirection(stop, routeConfig);
  const visualDir = axisReversed
    ? (stopDir === 'reverse' ? 'forward' : (stopDir === 'forward' ? 'reverse' : 'both'))
    : stopDir;

  let isMajor;
  if (customDot === 'minor') {
    isMajor = false;
  } else if (['major', 'terminus', 'ring', 'partial'].includes(customDot)) {
    isMajor = true;
  } else {
    isMajor = isPlanStopMajor(stop, isStart, isEnd, routeConfig);
  }

  let dotModifier = 'dot-minor';
  if (customDot !== 'auto') {
    dotModifier = customDot === 'partial' ? 'dot-partial-major'
      : (['minor', 'major', 'terminus', 'ring'].includes(customDot) ? `dot-${customDot}` : 'dot-minor');
  } else if (isPartialTerminus) {
    dotModifier = 'dot-partial-major';
  } else if (isStart || isEnd) {
    dotModifier = 'dot-terminus';
  } else if (isMajor) {
    dotModifier = 'dot-major';
  }

  const baseColor = (isEnd && customDot === 'auto') ? '#ef4444'
    : (line.color || '#00875A');

  let dotStyle = '';
  if (dotModifier === 'dot-ring') {
    dotStyle = `border-color:${baseColor};`;
  } else if (dotModifier !== 'dot-minor') {
    dotStyle = `background:${baseColor};`;
  }

  let labelModifier = '';
  if (isStart || isEnd || isPartialTerminus || customDot === 'terminus') {
    labelModifier = 'label-terminus';
  } else if (isMajor) {
    labelModifier = 'label-major';
  }

  const conns = connections[stop] || [];
  const badgesHtml = conns.map(c => {
    const s = getLineBadgeStyle(c);
    return `<span class="naotc-conn-badge" style="background:${s.bg};color:${s.text};">${c}</span>`;
  }).join('');

  const isPmr = accessibility.includes(stop);
  const stopNote = (routeConfig && routeConfig.stopNotes && routeConfig.stopNotes[stop]) || (isPartialTerminus ? '1/2 Terminus partiel' : '');
  const dirArrow = isVertical
    ? (visualDir === 'reverse' ? '▲' : '▼')
    : (visualDir === 'reverse' ? '←' : '→');
  const oneWayLabel = stopDir === 'forward'
    ? `${dirArrow} Sens Aller seul.`
    : (stopDir === 'reverse' ? `${dirArrow} Sens Retour seul.` : '');

  return {
    dotModifier,
    dotStyle,
    labelModifier,
    badgesHtml,
    isPmr,
    stopNote,
    oneWayLabel,
    visualDir
  };
}

function isPlanStopMajor(stop, isStart, isEnd, routeConfig) {
  if (isStart || isEnd) return true;
  if (routeConfig && Array.isArray(routeConfig.importantStops) && routeConfig.importantStops.includes(stop)) {
    return true;
  }
  if (routeConfig && routeConfig.mode === 'partial' && routeConfig.partialStop === stop) {
    return true;
  }
  return stop.includes("Gare") || stop.includes("Theatre") || stop.includes("Universite")
    || stop.includes("Mairie") || stop.includes("Centre") || stop.includes("Ifs")
    || stop.includes("Campus") || stop.includes("CHU") || stop.includes("Hopital")
    || stop.includes("Herouville") || stop.includes("Mondeville") || stop.includes("Carpiquet")
    || stop.includes("Poincare") || stop.includes("Place de la Mare")
    || stop.includes("Presqu") || stop.includes("Aeroport")
    || stop.includes("Théâtre") || stop.includes("Université")
    || stop.includes("Hérouville") || stop.includes("Aéroport")
    || stop.includes("Hôpital") || stop.includes("Place Saint-Martin")
    || stop.includes("Mémorial") || stop.includes("Pompidou");
}

function renderOneWayArchSvg(stopDir, lineColor, prevSame = false, nextSame = false) {
  if (stopDir !== 'forward' && stopDir !== 'reverse') return '';
  let d;
  if (!prevSame && !nextSame) {
    d = 'M 10 0 L 22 0 Q 30 0 30 8 L 30 20 Q 30 28 38 28 L 102 28 Q 110 28 110 20 L 110 8 Q 110 0 118 0 L 130 0';
  } else if (!prevSame && nextSame) {
    d = 'M 10 0 L 22 0 Q 30 0 30 8 L 30 20 Q 30 28 38 28 L 118 28';
  } else if (prevSame && nextSame) {
    d = 'M 22 28 L 118 28';
  } else {
    d = 'M 22 28 L 102 28 Q 110 28 110 20 L 110 8 Q 110 0 118 0 L 130 0';
  }
  const arrowChar = stopDir === 'forward' ? '→' : '←';
  return `
    <svg class="plan-oneway-arch-svg" viewBox="0 0 140 42" aria-hidden="true">
      <path d="${d}" fill="none" stroke="${lineColor}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    <span class="plan-oneway-dir-arrow" style="color:${lineColor};" aria-hidden="true">${arrowChar}</span>
  `;
}

function renderOneWayVerticalArchSvg(stopDir, lineColor, prevSame = false, nextSame = false) {
  if (stopDir !== 'forward' && stopDir !== 'reverse') return '';
  let d;
  if (!prevSame && !nextSame) {
    d = 'M 19 0 L 19 8 Q 19 16 27 16 L 33 16 Q 41 16 41 24 L 41 40 Q 41 48 33 48 L 27 48 Q 19 48 19 56 L 19 64';
  } else if (!prevSame && nextSame) {
    d = 'M 19 0 L 19 8 Q 19 16 27 16 L 33 16 Q 41 16 41 24 L 41 64';
  } else if (prevSame && nextSame) {
    d = 'M 41 0 L 41 64';
  } else {
    d = 'M 41 0 L 41 40 Q 41 48 33 48 L 27 48 Q 19 48 19 56 L 19 64';
  }
  const arrowChar = stopDir === 'forward' ? '▼' : '▲';
  return `
    <svg class="plan-voneway-arch-svg" viewBox="0 0 48 64" preserveAspectRatio="none" aria-hidden="true">
      <path d="${d}" fill="none" stroke="${lineColor}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
    </svg>
    <span class="plan-voneway-dir-arrow" style="color:${lineColor};" aria-hidden="true">${arrowChar}</span>
  `;
}

function renderPlanStopNodeHtml(stop, line, options = {}) {
  const {
    dotModifier,
    dotStyle,
    labelModifier,
    badgesHtml,
    isPmr,
    stopNote,
    oneWayLabel,
    visualDir
  } = resolvePlanStopAppearance(stop, line, options);

  const stopDir = getStopDirection(stop, options.routeConfig);
  const isOneWay = (stopDir === 'forward' || stopDir === 'reverse') && !options.isStart && !options.isEnd;
  const labelClass = labelModifier ? `naotc-stop-label ${labelModifier}` : 'naotc-stop-label';
  const stopClass = isOneWay ? `naotc-stop is-oneway is-oneway-${stopDir}` : 'naotc-stop';
  const archSvg = isOneWay
    ? renderOneWayArchSvg(visualDir, line.color || '#00875A', !!options.prevSameOneWay, !!options.nextSameOneWay)
    : '';

  const noteStyle = `background:${line.color || '#00875A'};color:${line.textColor || '#FFFFFF'};border-color:${line.color || '#00875A'};`;
  return `
    <div class="${stopClass}" title="${stop}${oneWayLabel ? ` (${oneWayLabel})` : ''}">
      ${archSvg}
      <div class="naotc-connections">
        ${badgesHtml}
        ${stopNote ? `<span class="plan-stop-note-badge" style="${noteStyle}">${stopNote}</span>` : ""}
        ${oneWayLabel ? `<span class="plan-stop-oneway-badge">${oneWayLabel}</span>` : ""}
      </div>
      <div class="naotc-dot-container">
        <div class="naotc-dot ${dotModifier}" style="${dotStyle}"></div>
        ${isPmr ? `<span class="naotc-stop-pmr-badge" title="Accessible PMR">♿</span>` : ""}
      </div>
      <div class="${labelClass}">${stop}</div>
    </div>
  `;
}

function renderPlanStopVerticalHtml(stop, line, options = {}) {
  const {
    dotModifier,
    dotStyle,
    labelModifier,
    badgesHtml,
    isPmr,
    stopNote,
    oneWayLabel,
    visualDir
  } = resolvePlanStopAppearance(stop, line, { ...options, isVertical: true });

  const stopDir = getStopDirection(stop, options.routeConfig);
  const isOneWay = (stopDir === 'forward' || stopDir === 'reverse') && !options.isStart && !options.isEnd;
  const lineColor = line.color || '#00875A';

  let vstopClass = "naotc-vstop";
  if (labelModifier === 'label-terminus') vstopClass += " is-terminus";
  else if (labelModifier === 'label-major') vstopClass += " is-major";
  if (isOneWay) vstopClass += ` is-oneway is-oneway-${stopDir}`;

  const vArchSvg = isOneWay
    ? renderOneWayVerticalArchSvg(visualDir, lineColor, !!options.prevSameOneWay, !!options.nextSameOneWay)
    : '';

  const noteStyle = `background:${lineColor};color:${line.textColor || '#FFFFFF'};border-color:${lineColor};`;
  return `
    <div class="${vstopClass}" title="${stop}${oneWayLabel ? ` (${oneWayLabel})` : ''}">
      <div class="naotc-vstop-dot-col">
        ${vArchSvg}
        <div class="naotc-vstop-dot ${dotModifier}" style="${dotStyle}"></div>
      </div>
      <div class="naotc-vstop-content">
        <span class="naotc-vstop-name">
          ${stop}
          ${isPmr ? `<span title="Accessible PMR" style="font-size:11px;">♿</span>` : ""}
          ${stopNote ? `<span class="plan-stop-note-badge" style="${noteStyle}">${stopNote}</span>` : ""}
          ${oneWayLabel ? `<span class="plan-stop-oneway-badge">${oneWayLabel}</span>` : ""}
        </span>
        ${badgesHtml ? `<div class="naotc-vstop-connections">${badgesHtml}</div>` : ""}
      </div>
    </div>
  `;
}

function renderPlanModeBanner(routeConfig, line = null) {
  if (!routeConfig || routeConfig.mode === 'linear') return '';
  const pillStyle = (line && line.color)
    ? `style="background:${line.color};color:${line.textColor || '#FFFFFF'};border-color:${line.color};"`
    : '';
  if (routeConfig.mode === 'circular') {
    return `<div class="plan-mode-banner"><span class="plan-mode-pill" ${pillStyle}>↺ Parcours Circulaire</span><span>${routeConfig.circularLabel}</span></div>`;
  }
  if (routeConfig.mode === 'y_branch') {
    const isForkLeft = routeConfig.yForkSide === 'left';
    const b1End = (isForkLeft ? routeConfig.yBranchStops1[0] : routeConfig.yBranchStops1[routeConfig.yBranchStops1.length - 1]) || 'Branche 1';
    const b2End = (isForkLeft ? routeConfig.yBranchStops2[0] : routeConfig.yBranchStops2[routeConfig.yBranchStops2.length - 1]) || 'Branche 2';
    return `<div class="plan-mode-banner"><span class="plan-mode-pill" ${pillStyle}>⑂ Parcours en Y</span><span>Terminus alternés : <strong>${b1End}</strong> (${routeConfig.yBranchLabel1}) / <strong>${b2End}</strong> (${routeConfig.yBranchLabel2})</span></div>`;
  }
  if (routeConfig.mode === 'partial' && routeConfig.partialStop) {
    return `<div class="plan-mode-banner"><span class="plan-mode-pill" ${pillStyle}>★ Arrêt important / Desserte partielle</span><span>${routeConfig.partialStop} — ${routeConfig.partialLabel}</span></div>`;
  }
  return '';
}

function renderLoopStopNodeHtml(stop, line, options = {}) {
  const { isTerminus = false, position = 'top', routeConfig = null, axisReversed = false } = options;
  const {
    dotModifier,
    dotStyle,
    labelModifier,
    badgesHtml,
    isPmr,
    stopNote,
    oneWayLabel
  } = resolvePlanStopAppearance(stop, line, { isStart: isTerminus, isEnd: false, routeConfig, axisReversed });

  const labelMod = labelModifier ? ` ${labelModifier}` : '';
  const connsBlock = (badgesHtml || stopNote || oneWayLabel)
    ? `<div class="${position === 'top' ? 'plan-loop-conns-inside-top' : 'plan-loop-conns-inside-bottom'}">${badgesHtml}${stopNote ? `<span class="plan-stop-note-badge">${stopNote}</span>` : ''}${oneWayLabel ? `<span class="plan-stop-oneway-badge">${oneWayLabel}</span>` : ''}</div>`
    : '';

  if (position === 'top') {
    return `
      <div class="plan-loop-stop" title="${stop}${oneWayLabel ? ` (${oneWayLabel})` : ''}">
        <div class="plan-loop-label-up${labelMod}">${stop}${isPmr ? ' ♿' : ''}</div>
        <div class="naotc-dot-container">
          <div class="naotc-dot ${dotModifier}" style="${dotStyle}"></div>
        </div>
        ${connsBlock}
      </div>
    `;
  }

  return `
    <div class="plan-loop-stop" title="${stop}${oneWayLabel ? ` (${oneWayLabel})` : ''}">
      ${connsBlock}
      <div class="naotc-dot-container">
        <div class="naotc-dot ${dotModifier}" style="${dotStyle}"></div>
      </div>
      <div class="plan-loop-label-down${labelMod}">${stop}${isPmr ? ' ♿' : ''}</div>
    </div>
  `;
}

function renderCircularLoopHorizontal(line, stops, rc, axisReversed = false) {
  const list = stops && stops.length > 0 ? [...stops] : [line.terminusA, line.terminusB];
  const jIdx = (rc.circularLoopStart && list.includes(rc.circularLoopStart)) ? list.indexOf(rc.circularLoopStart) : 0;
  const hasTrunk = jIdx > 0 && jIdx < list.length - 1;
  const trunkStops = hasTrunk ? list.slice(0, jIdx + 1) : [];
  let loopStops = hasTrunk ? list.slice(jIdx + 1) : [...list];
  if (!hasTrunk && loopStops.length > 2 && loopStops[0].trim().toLowerCase() === loopStops[loopStops.length - 1].trim().toLowerCase()) {
    loopStops.pop();
  }

  const mid = Math.ceil(loopStops.length / 2);
  const topStops = loopStops.slice(0, mid);
  const bottomStops = loopStops.slice(mid);

  const isRev = !!rc.circularReverse;
  const topArrow = isRev ? '◀' : '▶';
  const bottomArrow = isRev ? '▶' : '◀';

  const topHtml = topStops.map((s, i) =>
    renderLoopStopNodeHtml(s, line, {
      isTerminus: !hasTrunk && i === 0,
      position: 'top',
      routeConfig: rc,
      axisReversed
    })
  ).join('');

  const bottomHtml = bottomStops.map(s =>
    renderLoopStopNodeHtml(s, line, {
      isTerminus: false,
      position: 'bottom',
      routeConfig: rc,
      axisReversed
    })
  ).join('');

  const loopBoxHtml = `
    <div class="plan-loop-box">
      <div class="plan-loop-stadium-rail" style="border-color: ${line.color};">
        <span class="plan-loop-arrow-chip" style="background:${line.color}; top: -14.5px; left: 50%; transform: translateX(-50%);">${topArrow}</span>
        ${bottomStops.length > 0 ? `<span class="plan-loop-arrow-chip" style="background:${line.color}; bottom: -14.5px; left: 50%; transform: translateX(-50%);">${bottomArrow}</span>` : ''}
      </div>
      <div class="plan-loop-row is-top">${topHtml}</div>
      <div class="plan-loop-center-info">
        <span class="plan-loop-dir-badge" style="color:${line.color};">
          ↺ ${rc.circularLabel || 'Parcours circulaire'}
        </span>
      </div>
      <div class="plan-loop-row is-bottom">${bottomHtml}</div>
    </div>
  `;

  if (!hasTrunk) return loopBoxHtml;

  const trunkHtml = trunkStops.map((s, i) =>
    renderPlanStopNodeHtml(s, line, {
      isStart: i === 0,
      isEnd: false,
      isPartialTerminus: i === trunkStops.length - 1,
      routeConfig: rc,
      axisReversed
    })
  ).join('');

  return `
    <div class="plan-loop-outer">
      <div class="naotc-stops-row" style="padding-right: 0;">
        <div class="naotc-line-bar" style="background:${line.color}; right: -36px;"></div>
        ${trunkHtml}
      </div>
      ${loopBoxHtml}
    </div>
  `;
}

function renderNaotcPlan(line, stops) {
  const rc = getLineRouteConfig(line);
  const planDir = (line && line._previewDir) || currentLineDirection[line.id] || "forward";
  const axisReversed = (planDir === 'reverse') && rc.mode !== 'y_branch';

  // TWISTO-STYLE CIRCULAR LOOP HORIZONTAL RENDERING
  if (rc.mode === 'circular') {
    return renderCircularLoopHorizontal(line, stops, rc, axisReversed);
  }

  // Y-BRANCH HORIZONTAL RENDERING
  if (rc.mode === 'y_branch' && (rc.yBranchStops1.length > 0 || rc.yBranchStops2.length > 0)) {
    const dir = planDir;
    const isForkLeft = rc.yForkSide === 'left';
    const trunkStops = stops && stops.length > 0 ? stops : [line.terminusA];
    const b1Stops = filterStopsByDirection(rc.yBranchStops1, rc, dir, false);
    const b2Stops = filterStopsByDirection(rc.yBranchStops2, rc, dir, false);

    const trunkHtml = trunkStops.map((stop, idx) =>
      renderPlanStopNodeHtml(stop, line, {
        isStart: isForkLeft ? false : (idx === 0),
        isEnd: isForkLeft ? (idx === trunkStops.length - 1) : false,
        routeConfig: rc
      })
    ).join("");

    const renderBranchRow = (branchStops, label) => `
      <div class="plan-y-branch-track">
        <div class="plan-y-branch-label" style="background:${line.color};color:${line.textColor || '#fff'};">
          ⑂ ${label || 'Branche'}
        </div>
        <div class="plan-y-branch-stops">
          <div class="naotc-line-bar" style="background:${line.color};"></div>
          ${branchStops.length > 0
            ? branchStops.map((s, i) => renderPlanStopNodeHtml(s, line, {
                isStart: isForkLeft ? (i === 0) : false,
                isEnd: isForkLeft ? false : (i === branchStops.length - 1),
                routeConfig: rc
              })).join("")
            : `<span class="text-xs text-slate-400 italic px-4">Aucun arrêt sur cette branche</span>`}
        </div>
      </div>
    `;

    const trunkSectionHtml = `
      <div class="naotc-stops-row" style="${isForkLeft ? 'padding-left: 0;' : 'padding-right: 0;'}">
        <div class="naotc-line-bar" style="background:${line.color}; ${isForkLeft ? 'left: 0; right: calc(60px + 48px);' : 'left: 48px; right: 0;'}"></div>
        ${trunkHtml}
      </div>
    `;

    const forkSvgHtml = isForkLeft
      ? `
        <svg class="plan-y-fork-svg" viewBox="0 0 68 516" aria-hidden="true">
          <path d="M 72 253 L 66 253 C 32 253, 36 118, 2 118 L -4 118" fill="none" stroke="${line.color}" stroke-width="7" stroke-linecap="butt" stroke-linejoin="round" />
          <path d="M 72 253 L 66 253 C 32 253, 36 388, 2 388 L -4 388" fill="none" stroke="${line.color}" stroke-width="7" stroke-linecap="butt" stroke-linejoin="round" />
        </svg>
      `
      : `
        <svg class="plan-y-fork-svg" viewBox="0 0 68 516" aria-hidden="true">
          <path d="M -4 253 L 2 253 C 36 253, 32 118, 66 118 L 72 118" fill="none" stroke="${line.color}" stroke-width="7" stroke-linecap="butt" stroke-linejoin="round" />
          <path d="M -4 253 L 2 253 C 36 253, 32 388, 66 388 L 72 388" fill="none" stroke="${line.color}" stroke-width="7" stroke-linecap="butt" stroke-linejoin="round" />
        </svg>
      `;

    const branchesSectionHtml = `
      <div class="plan-y-branches-col">
        ${renderBranchRow(b1Stops, rc.yBranchLabel1)}
        ${renderBranchRow(b2Stops, rc.yBranchLabel2)}
      </div>
    `;

    return `
      <div class="plan-y-horizontal ${isForkLeft ? 'is-fork-left' : 'is-fork-right'}">
        ${isForkLeft ? `${branchesSectionHtml}${forkSvgHtml}${trunkSectionHtml}` : `${trunkSectionHtml}${forkSvgHtml}${branchesSectionHtml}`}
      </div>
    `;
  }

  // STANDARD / CIRCULAR / PARTIAL HORIZONTAL RENDERING
  const partialIdx = (rc.mode === 'partial' || getLineTerminusC(line) || (rc.stopDotStyles && Object.values(rc.stopDotStyles).includes('partial')))
    ? findPartialStopIndex(stops, line, rc)
    : -1;
  const hasValidPartial = partialIdx > 0 && partialIdx < stops.length - 1;
  const rawPartialSide = rc.partialSide === 'start' ? 'start' : 'end';
  const effectivePartialSide = hasValidPartial
    ? (axisReversed ? (rawPartialSide === 'start' ? 'end' : 'start') : rawPartialSide)
    : 'end';

  const stopsHtml = stops.map((stop, idx) => {
    const isStart = idx === 0;
    const isEnd = idx === stops.length - 1;
    const isPartialTerminus = hasValidPartial && idx === partialIdx;
    const curDir = getStopDirection(stop, rc);
    const prevDir = idx > 1 ? getStopDirection(stops[idx - 1], rc) : 'both';
    const nextDir = idx < stops.length - 2 ? getStopDirection(stops[idx + 1], rc) : 'both';
    return renderPlanStopNodeHtml(stop, line, {
      isStart,
      isEnd,
      isPartialTerminus,
      routeConfig: rc,
      axisReversed,
      prevSameOneWay: curDir !== 'both' && prevDir === curDir,
      nextSameOneWay: curDir !== 'both' && nextDir === curDir
    });
  }).join("");

  const rowHtml = `
    <div class="naotc-stops-row">
      <div class="naotc-line-bar" style="background:${line.color};"></div>
      ${stopsHtml}
    </div>
  `;

  return rowHtml;
}

/**
 * Plan thermomètre VERTICAL (arrêts de haut en bas, noms lisibles à droite)
 */
function renderNaotcPlanVertical(line, stops) {
  const rc = getLineRouteConfig(line);
  const planDir = (line && line._previewDir) || currentLineDirection[line.id] || "forward";
  const axisReversed = (planDir === 'reverse') && rc.mode !== 'y_branch';

  if (rc.mode === 'circular') {
    const list = stops && stops.length > 0 ? [...stops] : [line.terminusA, line.terminusB];
    const jIdx = (rc.circularLoopStart && list.includes(rc.circularLoopStart)) ? list.indexOf(rc.circularLoopStart) : 0;
    const hasTrunk = jIdx > 0 && jIdx < list.length - 1;
    const trunkStops = hasTrunk ? list.slice(0, jIdx + 1) : [];
    let loopStops = hasTrunk ? list.slice(jIdx + 1) : [...list];
    if (!hasTrunk && loopStops.length > 2 && loopStops[0].trim().toLowerCase() === loopStops[loopStops.length - 1].trim().toLowerCase()) {
      loopStops.pop();
    }

    const isRev = !!rc.circularReverse;
    const stopTrackArrow = isRev ? '▲' : '▼';
    const returnRailArrow = isRev ? '▼' : '▲';

    return `
      <div class="space-y-4">
        ${hasTrunk ? `
          <div class="naotc-stops-vertical plan-vloop-trunk">
            <div class="naotc-vertical-line-bar" style="background:${line.color};"></div>
            ${trunkStops.map((s, i) => renderPlanStopVerticalHtml(s, line, { isStart: i === 0, isEnd: false, isPartialTerminus: i === trunkStops.length - 1, routeConfig: rc, axisReversed })).join('')}
          </div>
        ` : ''}
        <div class="plan-vloop-container">
          <div class="plan-vloop-return-rail" style="border-color: ${line.color};">
            <span class="plan-vloop-return-arrow" style="background:${line.color};" aria-hidden="true">${returnRailArrow}</span>
          </div>
          <div class="naotc-stops-vertical plan-vloop-stops">
            <div class="naotc-vertical-line-bar" style="background:${line.color};"></div>
            <div class="plan-vloop-dir-header">
              <span class="plan-vloop-dir-chip" style="background:${line.color};">${stopTrackArrow}</span>
              <span class="text-[10px] font-extrabold uppercase tracking-wider" style="color:${line.color};">Sens de parcours de la boucle</span>
            </div>
            ${loopStops.map((s, i) => {
              const curDir = getStopDirection(s, rc);
              const prevDir = i > 0 ? getStopDirection(loopStops[i - 1], rc) : 'both';
              const nextDir = i < loopStops.length - 1 ? getStopDirection(loopStops[i + 1], rc) : 'both';
              return renderPlanStopVerticalHtml(s, line, {
                isStart: !hasTrunk && i === 0,
                isEnd: false,
                routeConfig: rc,
                axisReversed,
                prevSameOneWay: curDir !== 'both' && prevDir === curDir,
                nextSameOneWay: curDir !== 'both' && nextDir === curDir
              });
            }).join('')}
          </div>
        </div>
        <div class="px-4 py-2 rounded-xl border-2 border-dashed text-xs font-bold flex items-center justify-center gap-2 text-center" style="border-color:${line.color}; color:${line.color};">
          <span>↺</span> <span>${rc.circularLabel}</span>
        </div>
      </div>
    `;
  }
  const partialIdx = (rc.mode === 'partial' || getLineTerminusC(line) || (rc.stopDotStyles && Object.values(rc.stopDotStyles).includes('partial')))
    ? findPartialStopIndex(stops, line, rc)
    : -1;

  const stopsHtml = stops.map((stop, idx) => {
    const isStart = idx === 0;
    const isEnd = rc.mode === 'y_branch' ? false : (idx === stops.length - 1);
    const isPartialTerminus = partialIdx !== -1 && idx === partialIdx;
    const curDir = getStopDirection(stop, rc);
    const prevDir = idx > 1 ? getStopDirection(stops[idx - 1], rc) : 'both';
    const nextDir = idx < stops.length - 2 ? getStopDirection(stops[idx + 1], rc) : 'both';
    return renderPlanStopVerticalHtml(stop, line, {
      isStart,
      isEnd,
      isPartialTerminus,
      routeConfig: rc,
      axisReversed,
      prevSameOneWay: curDir !== 'both' && prevDir === curDir,
      nextSameOneWay: curDir !== 'both' && nextDir === curDir
    });
  }).join("");

  if (rc.mode === 'y_branch' && (rc.yBranchStops1.length > 0 || rc.yBranchStops2.length > 0)) {
    const dir = currentLineDirection[line.id] || "forward";
    const isForkLeft = rc.yForkSide === 'left';
    const b1Stops = filterStopsByDirection(rc.yBranchStops1, rc, dir, false);
    const b2Stops = filterStopsByDirection(rc.yBranchStops2, rc, dir, false);
    const trunkVStopsHtml = stops.map((stop, idx) => {
      const curDir = getStopDirection(stop, rc);
      const prevDir = idx > 1 ? getStopDirection(stops[idx - 1], rc) : 'both';
      const nextDir = idx < stops.length - 2 ? getStopDirection(stops[idx + 1], rc) : 'both';
      return renderPlanStopVerticalHtml(stop, line, {
        isStart: isForkLeft ? false : (idx === 0),
        isEnd: isForkLeft ? (idx === stops.length - 1) : false,
        routeConfig: rc,
        axisReversed,
        prevSameOneWay: curDir !== 'both' && prevDir === curDir,
        nextSameOneWay: curDir !== 'both' && nextDir === curDir
      });
    }).join("");
    const renderVBranch = (branchStops, label) => `
      <div class="plan-y-vertical-branch">
        <div class="plan-y-branch-label" style="background:${line.color};color:${line.textColor || '#fff'};">⑂ ${label || 'Branche'}</div>
        <div class="naotc-stops-vertical">
          <div class="naotc-vertical-line-bar" style="background:${line.color};"></div>
          ${branchStops.length > 0
            ? branchStops.map((s, i) => renderPlanStopVerticalHtml(s, line, {
                isStart: isForkLeft ? (i === 0) : false,
                isEnd: isForkLeft ? false : (i === branchStops.length - 1),
                routeConfig: rc
              })).join("")
            : `<span class="text-xs text-slate-400 italic">Aucun arrêt</span>`}
        </div>
      </div>
    `;

    const branchesVHtml = `
      <div class="plan-y-vertical-split">
        ${renderVBranch(b1Stops, rc.yBranchLabel1)}
        ${renderVBranch(b2Stops, rc.yBranchLabel2)}
      </div>
    `;
    const forkVHtml = `
      <div class="plan-y-vertical-fork-wrap" aria-hidden="true">
        <div class="plan-y-vertical-fork-stem" style="background:${line.color};"></div>
        <svg class="plan-y-vertical-fork-svg" viewBox="0 0 100 54" preserveAspectRatio="none">
          ${isForkLeft
            ? `<path d="M 100 -2 L 100 4 C 100 32, 0 22, 0 54" fill="none" stroke="${line.color}" stroke-width="6" vector-effect="non-scaling-stroke" />`
            : `<path d="M 0 0 C 0 32, 100 22, 100 50 L 100 56" fill="none" stroke="${line.color}" stroke-width="6" vector-effect="non-scaling-stroke" />`}
        </svg>
      </div>
    `;
    const trunkVHtml = `
      <div class="naotc-stops-vertical plan-y-vertical-trunk">
        <div class="naotc-vertical-line-bar" style="background:${line.color};"></div>
        ${trunkVStopsHtml}
      </div>
    `;

    return `
      <div class="plan-y-vertical-wrap ${isForkLeft ? 'is-fork-left' : 'is-fork-right'}">
        ${isForkLeft ? `${branchesVHtml}${forkVHtml}${trunkVHtml}` : `${trunkVHtml}${forkVHtml}${branchesVHtml}`}
      </div>
    `;
  }

  return `
    <div class="space-y-3">
      <div class="naotc-stops-vertical">
        <div class="naotc-vertical-line-bar" style="background:${line.color};"></div>
        ${stopsHtml}
      </div>
      ${rc.mode === 'circular' ? `
        <div class="px-4 py-2 rounded-xl border-2 border-dashed text-xs font-bold flex items-center justify-center gap-2" style="border-color:${line.color}; color:${line.color};">
          <span>↺</span> <span>${rc.circularLabel}</span>
        </div>
      ` : ''}
      ${rc.mode === 'partial' && rc.partialStop ? `
        <div class="px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <span>★</span> <span>${rc.partialStop} : ${rc.partialLabel}</span>
        </div>
      ` : ''}
    </div>
  `;
}

function cleanCityPrefix(str) {
  if (!str) return "";
  return str.replace(/^(CAEN|HÉROUVILLE|IFS|MONDEVILLE|COLOMBELLES|BRETTEVILLE)\s+/i, "");
}

function getCityPrefix(str) {
  if (!str) return "";
  const match = str.match(/^(CAEN|HÉROUVILLE|IFS|MONDEVILLE|COLOMBELLES|BRETTEVILLE)/i);
  return match ? match[0].toUpperCase() : "CAEN";
}

function toggleNaotcDir(lineId) {
  const cur = currentLineDirection[lineId] || "forward";
  currentLineDirection[lineId] = cur === "forward" ? "reverse" : "forward";
  const line = linesData.find(l => l.id === lineId);
  if (!line) return;
  const el = document.getElementById("naotc-" + lineId);
  if (!el) return;
  const tmp = document.createElement("div");
  tmp.innerHTML = renderNaotcCard(line, true);
  el.replaceWith(tmp.firstElementChild);
  lucide.createIcons();
}

function openLineModal(lineId) {
  const line = linesData.find(l => l.id === lineId);
  if (!line) return;
  const modal = document.getElementById("line-modal");
  const mc = document.getElementById("line-modal-content");
  if (!modal || !mc) return;
  if (!lineOrientationUserOverride) {
    lineOrientation = getDefaultLineOrientation();
  }
  renderLineModalBody(line);
  modal.classList.remove("hidden");
  document.body.classList.add("overflow-hidden");
  lucide.createIcons();
}

function toggleLineDirection(lineId) {
  const cur = currentLineDirection[lineId] || "forward";
  currentLineDirection[lineId] = cur === "forward" ? "reverse" : "forward";
  const line = linesData.find(l => l.id === lineId);
  if (line) { renderLineModalBody(line); lucide.createIcons(); }
}

function renderLineModalBody(line) {
  const mc = document.getElementById("line-modal-content");
  if (!mc) return;
  const isTram = line.category === "Tramway";
  const planDate = line.planDate || "1er Septembre 2025";
  const rc = getLineRouteConfig(line);
  const dir = currentLineDirection[line.id] || "forward";
  const rawStops = line.stops && line.stops.length > 0 ? [...line.stops] : [line.terminusA, line.terminusB];
  let stops = filterStopsByDirection(rawStops, rc, dir);

  const totalStopsCount = rc.mode === 'y_branch'
    ? stops.length + rc.yBranchStops1.length + rc.yBranchStops2.length
    : stops.length;
  const endLabel = rc.mode === 'y_branch' && (rc.yBranchStops1.length || rc.yBranchStops2.length)
    ? `${rc.yBranchStops1[rc.yBranchStops1.length - 1] || ''} / ${rc.yBranchStops2[rc.yBranchStops2.length - 1] || ''}`.replace(/^\s*\/\s*|\s*\/\s*$/g, '')
    : stops[stops.length - 1];

  const archiveMeta = getLineArchiveMeta(line);

  const assigned = (typeof fleetData !== "undefined" ? fleetData : []).filter(v => {
    if (!v || !Array.isArray(v.lines)) return false;
    // Sur une ligne actuelle, ne garder que les véhicules actifs avec une affectation actuelle (pas ancienne)
    if (!archiveMeta.archived && typeof isVehicleActiveStatus === 'function' && !isVehicleActiveStatus(v.status)) {
      return false;
    }
    const metaItems = typeof getVehicleLineAssignmentsMeta === 'function' ? getVehicleLineAssignmentsMeta(v) : [];
    return v.lines.some((l, lIdx) => {
      const meta = metaItems[lIdx];
      const isPast = (typeof isPastLineAssignment === 'function' && isPastLineAssignment(l))
        || (meta && meta.status === 'past');
      if (!archiveMeta.archived && isPast) return false;
      const raw = (typeof formatLineAssignmentLabel === 'function' ? formatLineAssignmentLabel(l) : String(l || '')).trim();
      const base = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
      const tokens = base.split(/[,/]+/).map(t => t.trim().toLowerCase()).filter(Boolean);
      const idLow = String(line.id || '').toLowerCase();
      const numLow = String(line.number || '').toLowerCase();
      return tokens.some(t =>
        t === idLow ||
        t === numLow ||
        t === ('ligne ' + numLow) ||
        t === ('liane ' + numLow)
      );
    });
  });

  const icon = isTram ? "tram-front" : "bus";
  const isVertical = lineOrientation === "vertical";
  const planHtml = isVertical ? renderNaotcPlanVertical(line, stops) : renderNaotcPlan(line, stops);

  const replacementInfo = archiveMeta.archived ? resolveReplacementLine(line) : { type: 'unknown' };
  const replacementBannerHtml = (() => {
    if (replacementInfo.type === 'line') {
      const r = replacementInfo.line;
      return `
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="openLineModal('${r.id}')" class="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-extrabold transition shadow-sm" title="Ouvrir la ligne ${escapeLineHtml(r.number)}">
            <span class="text-white/80 font-semibold">Remplacée par</span>
            <span class="px-2 py-0.5 rounded-md font-black text-xs shadow-sm" style="background:${r.color || '#00875A'};color:${r.textColor || '#FFFFFF'};">${escapeLineHtml(r.number)}</span>
            <span class="hidden sm:inline opacity-90">${escapeLineHtml(r.name || '')}</span>
            <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
          </button>
          ${replacementInfo.note ? `<span class="text-white/85 text-[11px]">${escapeLineHtml(replacementInfo.note)}</span>` : ''}
        </div>
      `;
    }
    if (replacementInfo.type === 'none') {
      return `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/25 border border-white/20 text-white/90 text-xs font-bold">
          <i data-lucide="ban" class="w-3.5 h-3.5 text-amber-200"></i> Non remplacée
        </span>
      `;
    }
    if (replacementInfo.type === 'text') {
      return `<span class="text-white/90">${escapeLineHtml(replacementInfo.text)}</span>`;
    }
    return '';
  })();
  mc.innerHTML = `
  <div class="p-4 sm:p-8 rounded-t-2xl sm:rounded-t-3xl text-white relative overflow-hidden flex-shrink-0" style="background:linear-gradient(135deg,${line.color} 0%,#0F172A 100%);">
    <div class="flex items-center justify-between absolute top-3.5 right-3.5 sm:top-4 sm:right-4 gap-2 z-10">
      <button onclick="toggleLinePlanFullscreen()" title="Plein écran" class="w-9 h-9 rounded-full bg-black/40 text-white hover:bg-black/60 flex items-center justify-center transition" id="btn-fullscreen-line">
        <i data-lucide="maximize-2" class="w-4 h-4"></i>
      </button>
      <button onclick="closeLineModal()" class="w-9 h-9 rounded-full bg-black/40 text-white hover:bg-black/60 flex items-center justify-center transition">
        <i data-lucide="x" class="w-5 h-5"></i>
      </button>
    </div>
    <div class="flex items-center gap-3 sm:gap-4 mb-4 pr-20 sm:pr-24">
      <span class="px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-2xl font-black text-xl sm:text-2xl shadow-xl flex items-center gap-2 border border-white/20 flex-shrink-0" style="background:${line.color};color:${line.textColor || '#FFFFFF'};"><i data-lucide="${icon}" class="w-5 h-5 sm:w-6 sm:h-6"></i> ${line.number}</span>
      <div class="min-w-0 flex-1">
        <span class="text-[11px] sm:text-xs font-bold text-white/80 uppercase tracking-widest block truncate">${line.category} &bull; Twisto Caen la mer${archiveMeta.archived ? ' &bull; Ancienne ligne' : ''}</span>
        <h2 class="text-xl sm:text-3xl font-extrabold leading-tight break-words">${line.name}</h2>
      </div>
    </div>
    ${archiveMeta.archived ? `
      <div class="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-300/40 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
        <span class="font-extrabold flex items-center gap-1.5"><i data-lucide="archive" class="w-4 h-4 text-amber-300"></i> Ancienne ligne — Plus exploitée${archiveMeta.retiredPeriod ? ` (${escapeLineHtml(archiveMeta.retiredPeriod)})` : ''}</span>
        ${replacementBannerHtml}
      </div>
    ` : ''}
    <div class="flex flex-wrap gap-2 mt-4 pt-4 border-t border-white/20">
      <button type="button" onclick="closeLineModal(); openPlanEditorForLine('${line.id}')" class="px-3 py-1 bg-white/20 hover:bg-white/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition text-white border border-white/30"><i data-lucide="pen-tool" class="w-3.5 h-3.5"></i> Éditer le Plan</button>
    </div>
    ${(() => {
      const weekendFreq = getLineWeekendFrequency(line);
      return `
        <div class="grid ${weekendFreq ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 mt-4 pt-4 border-t border-white/15 text-center text-xs sm:text-sm">
          <div class="min-w-0"><span class="text-[11px] sm:text-xs text-white/70 block">Arrêts</span><span class="font-bold break-words">${totalStopsCount}</span></div>
          <div class="min-w-0"><span class="text-[11px] sm:text-xs text-white/70 block">${weekendFreq ? 'Fréq. Semaine' : 'Fréquence'}</span><span class="font-bold break-words">${line.frequency || '-'}</span></div>
          ${weekendFreq ? `<div class="min-w-0"><span class="text-[11px] sm:text-xs text-white/70 block">Fréq. Week-end</span><span class="font-bold break-words">${weekendFreq}</span></div>` : ''}
          <div class="min-w-0"><span class="text-[11px] sm:text-xs text-white/70 block">Catégorie</span><span class="font-bold break-words">${line.category}</span></div>
        </div>
      `;
    })()}
  </div>
  <div class="p-3.5 sm:p-8 space-y-5 sm:space-y-6 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-b-2xl sm:rounded-b-3xl line-modal-body-scroll flex-1 min-h-0 overflow-y-auto">
    <div class="min-w-0">
      <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2"><i data-lucide="route" class="w-4 h-4 text-emerald-600"></i> Plan de Ligne Officiel</h3>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
            <i data-lucide="calendar" class="w-3 h-3"></i> ${line.validFrom && line.validUntil ? `${line.validFrom} – ${line.validUntil}` : planDate}
          </span>
        </div>
        <div class="flex items-center gap-2 flex-wrap max-w-full">
          ${rc.mode !== 'y_branch' ? `
            <button onclick="toggleLineDirection('${line.id}')" class="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition max-w-full text-left">
              <i data-lucide="arrow-left-right" class="w-3.5 h-3.5 flex-shrink-0"></i> <span class="truncate">${stops[0]} &#8594; ${endLabel}</span>
            </button>
          ` : `
            <span class="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold max-w-full truncate">
              ⑂ ${stops[0]} &#8594; ${endLabel}
            </span>
          `}
          <button onclick="toggleLineOrientation('${line.id}')" class="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition flex-shrink-0" title="Basculer vertical / horizontal">
            <i data-lucide="${isVertical ? 'align-justify' : 'align-center'}" class="w-3.5 h-3.5"></i> ${isVertical ? 'Horizontal' : 'Vertical'}
          </button>
        </div>
      </div>
      <div class="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-inner overflow-hidden min-w-0 max-w-full">
        ${renderPlanModeBanner(rc)}
        ${isVertical
          ? `<div class="naotc-plan-vertical-container">${planHtml}</div>`
          : `<div class="naotc-plan-scroll">${planHtml}</div>`
        }
      </div>

      ${(() => {
        const opMeta = (line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === 'object') ? line.keyConnections : {};
        const oldPlans = Array.isArray(opMeta.oldPlans) ? opMeta.oldPlans : [];
        const oldPanelId = `line-old-plans-${String(line.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
        return `
          <div class="mt-3">
            <button type="button" onclick="const el = document.getElementById('${oldPanelId}'); if(el){ el.classList.toggle('hidden'); }" class="w-full px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between transition">
              <span class="flex items-center gap-2">
                <i data-lucide="archive" class="w-4 h-4 text-amber-600"></i>
                Anciens plans de la ligne (${oldPlans.length})
              </span>
              <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400"></i>
            </button>
            <div id="${oldPanelId}" class="hidden mt-3 space-y-4">
              ${oldPlans.length > 0 ? oldPlans.map((op, i) => {
                const oldStops = Array.isArray(op.stops) && op.stops.length > 0
                  ? op.stops
                  : (typeof op.stops === 'string' ? op.stops.split(/,|\n/).map(s => s.trim()).filter(Boolean) : []);
                return `
                  <div class="p-4 rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <i data-lucide="history" class="w-3.5 h-3.5 text-amber-600"></i>
                        Ancien plan #${i + 1}
                      </span>
                      <div class="flex flex-wrap items-center gap-1.5">
                        ${op.date ? `<span class="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">📅 ${op.date}</span>` : ''}
                        ${op.operator ? `<span class="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">🏢 ${op.operator}</span>` : ''}
                      </div>
                    </div>
                    ${op.info ? `<p class="text-xs text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-700/70">${op.info}</p>` : ''}
                    ${oldStops.length > 0 ? `
                      <div class="bg-white dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <div class="naotc-plan-scroll">${renderNaotcPlan({ ...line, connections: {}, accessibility: [], routeConfig: null, _previewDir: 'forward' }, oldStops)}</div>
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('') : `<p class="text-xs text-slate-400 italic px-2">Aucun ancien plan archivé pour cette ligne. Ajoutez-en depuis « Éditer le Plan » dans l'Espace Admin.</p>`}
            </div>
          </div>
        `;
      })()}
    </div>
    <div>
      <h3 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-2 flex items-center gap-2"><i data-lucide="map-pin" class="w-4 h-4 text-emerald-600"></i> Tracé &amp; Quartiers</h3>
      <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-800 leading-relaxed">${line.description || "Non renseigné."}</p>
    </div>
    <div>
      <div class="flex items-center justify-between gap-2 mb-3">
        <h3 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2"><i data-lucide="bus" class="w-4 h-4 text-emerald-600"></i> Matériel Engagé</h3>
        ${(typeof isAdminAuthenticated === 'function' && isAdminAuthenticated() && (typeof hasAdminPermission !== 'function' || hasAdminPermission('line'))) ? `
          <button type="button" onclick="toggleLineRollingStockQuickEditor('${String(line.id).replace(/'/g, "\\'")}')" class="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[11px] font-bold flex items-center gap-1 transition">
            <i data-lucide="pencil" class="w-3 h-3"></i> Choisir
          </button>
        ` : ''}
      </div>
      <div id="line-stock-display-${String(line.id).replace(/[^a-zA-Z0-9_-]/g, '')}" class="flex flex-wrap gap-2">${(() => {
        const stockList = parseLineRollingStock(line.rollingStock);
        return (stockList.length > 0 ? stockList : ["Non renseigné"]).map(m => `<span class="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 ${m === 'Non renseigné' ? 'text-slate-400 italic' : ''}"><i data-lucide="${m === 'Non renseigné' ? 'minus' : 'check'}" class="w-3.5 h-3.5 ${m === 'Non renseigné' ? 'text-slate-400' : 'text-emerald-500'}"></i> ${m}</span>`).join("");
      })()}</div>
      <div id="line-stock-editor-${String(line.id).replace(/[^a-zA-Z0-9_-]/g, '')}" class="hidden mt-3 p-3.5 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 space-y-2.5"></div>
    </div>
    ${(() => {
      const opMeta = (line.keyConnections && !Array.isArray(line.keyConnections) && typeof line.keyConnections === 'object')
        ? line.keyConnections
        : {};
      const currentOp = line.operator || opMeta.currentOperator || 'RD Caen la Mer';
      const rawCurrentSince = line.operatorSince || opMeta.currentSince || '';
      const isLineRetired = !!archiveMeta.archived;
      const currentPeriodText = isLineRetired
        ? (rawCurrentSince || archiveMeta.retiredPeriod || '')
        : (rawCurrentSince ? `Depuis ${rawCurrentSince}` : '');
      const pastOps = Array.isArray(opMeta.pastOperators) ? opMeta.pastOperators : [];
      const pastPanelId = `line-past-ops-${String(line.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      const opCardCls = isLineRetired
        ? 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900/70'
        : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70';
      const opTextCls = isLineRetired
        ? 'text-red-900 dark:text-red-200'
        : 'text-emerald-900 dark:text-emerald-200';
      const opIconCls = isLineRetired
        ? 'text-red-600 dark:text-red-400'
        : 'text-emerald-600 dark:text-emerald-400';
      const opBadgeCls = isLineRetired
        ? 'bg-red-100/80 dark:bg-red-900/50 text-red-700 dark:text-red-300'
        : 'bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300';
      return `
        <div class="space-y-3">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <h3 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <i data-lucide="building-2" class="w-4 h-4 ${isLineRetired ? 'text-red-600' : 'text-emerald-600'}"></i> ${isLineRetired ? 'Dernier exploitant de la ligne' : 'Exploitant de la ligne'}
            </h3>
            ${pastOps.length > 0 ? `
              <button type="button" onclick="const el = document.getElementById('${pastPanelId}'); if(el) el.classList.toggle('hidden');" class="px-3 py-1 rounded-xl text-xs font-bold bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 transition flex items-center gap-1.5">
                <i data-lucide="history" class="w-3.5 h-3.5"></i> Voir les anciens exploitants (${pastOps.length})
              </button>
            ` : ''}
          </div>
          <div class="p-3.5 rounded-2xl border ${opCardCls} flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div class="flex items-center gap-2 font-bold text-sm ${opTextCls}">
              <i data-lucide="${isLineRetired ? 'history' : 'check-circle-2'}" class="w-4 h-4 ${opIconCls} flex-shrink-0"></i>
              <span>${currentOp}</span>
            </div>
            ${currentPeriodText ? `<span class="px-2.5 py-1 rounded-lg text-xs font-bold ${opBadgeCls}">${currentPeriodText}</span>` : ''}
          </div>
          ${pastOps.length > 0 ? `
            <div id="${pastPanelId}" class="hidden space-y-2 pt-1">
              <span class="text-xs font-bold text-red-600 dark:text-red-400 block">Anciens exploitants de la ligne :</span>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                ${pastOps.map(op => `
                  <div class="p-3 rounded-xl border bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900/70 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 font-bold text-xs text-red-900 dark:text-red-200">
                      <i data-lucide="history" class="w-3.5 h-3.5 text-red-600 flex-shrink-0"></i>
                      <span>${op.operator || 'Ancien exploitant'}</span>
                    </div>
                    ${op.period ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-100/80 dark:bg-red-900/50 text-red-700 dark:text-red-300">${op.period}</span>` : ''}
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `;
    })()}
    ${line.history ? `<div><h3 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-2 flex items-center gap-2"><i data-lucide="calendar" class="w-4 h-4 text-emerald-600"></i> Historique</h3><p class="text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-800">${line.history}</p></div>` : ""}
    <div>
      <h3 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3 flex items-center gap-2"><i data-lucide="list" class="w-4 h-4 text-emerald-600"></i> Véhicules référencés (${assigned.length})</h3>
      ${assigned.length > 0 ? (() => {
        const groups = {};
        assigned.forEach(v => {
          const groupKey = String(v.model || v.type || 'Autre modèle').trim();
          if (!groups[groupKey]) groups[groupKey] = [];
          groups[groupKey].push(v);
        });
        const sortedGroupKeys = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base', numeric: true }));
        const sortByFleetNum = (a, b) => {
          const na = parseInt(String(a.number || '').replace(/\D+/g, ''), 10);
          const nb = parseInt(String(b.number || '').replace(/\D+/g, ''), 10);
          if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
          return String(a.number || '').localeCompare(String(b.number || ''), 'fr', { numeric: true });
        };
        return `<div class="space-y-2.5">${sortedGroupKeys.map((key, gIdx) => {
          const list = groups[key].slice().sort(sortByFleetNum);
          const escKey = key.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const safeLineId = String(line.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
          const panelId = `line-veh-group-${safeLineId}-${gIdx}`;
          const chevId = `line-veh-chev-${safeLineId}-${gIdx}`;
          return `
            <div class="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
              <button type="button" onclick="const p=document.getElementById('${panelId}');const c=document.getElementById('${chevId}');if(p){const hidden=p.classList.toggle('hidden');if(c)c.style.transform=hidden?'rotate(0deg)':'rotate(180deg)';}" class="w-full flex items-center justify-between px-3.5 py-2.5 bg-slate-100/90 dark:bg-slate-800/80 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 transition text-left">
                <span class="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2 min-w-0">
                  <i data-lucide="bus" class="w-3.5 h-3.5 text-emerald-600 flex-shrink-0"></i>
                  <span class="truncate">${escKey}</span>
                </span>
                <span class="flex items-center gap-2 flex-shrink-0">
                  <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 border border-slate-200 dark:border-slate-700">${list.length}</span>
                  <i id="${chevId}" data-lucide="chevron-down" class="w-4 h-4 text-slate-500 transition-transform duration-200"></i>
                </span>
              </button>
              <div id="${panelId}" class="hidden p-2.5 border-t border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-3 gap-2">${list.map(v => `<div onclick="closeLineModal();openVehicleModal('${v.id}')" class="p-2.5 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer transition flex items-center justify-between group min-w-0"><div class="min-w-0"><span class="font-bold text-xs text-slate-900 dark:text-white block group-hover:text-emerald-600">N&#176; ${v.number}</span><span class="text-[10px] text-slate-400 truncate block">${v.model || v.type || ''}</span></div><i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 flex-shrink-0"></i></div>`).join("")}</div>
            </div>
          `;
        }).join("")}</div>`;
      })() : `<p class="text-xs text-slate-400 italic">Aucun véhicule indexé pour cette ligne.</p>`}
    </div>
  </div>`;
}

function toggleLineOrientation(lineId) {
  lineOrientationUserOverride = true;
  lineOrientation = lineOrientation === "vertical" ? "horizontal" : "vertical";
  const line = linesData.find(l => l.id === lineId);
  if (line) { renderLineModalBody(line); lucide.createIcons(); }
}

function toggleLinePlanFullscreen() {
  const mc = document.getElementById("line-modal-content");
  const btn = document.getElementById("btn-fullscreen-line");
  const modal = document.getElementById("line-modal");
  if (!mc) return;
  const isFs = mc.classList.toggle("line-modal-fullscreen");
  if (btn) {
    btn.innerHTML = isFs
      ? `<i data-lucide="minimize-2" class="w-4 h-4"></i>`
      : `<i data-lucide="maximize-2" class="w-4 h-4"></i>`;
    lucide.createIcons({ nodes: [btn] });
  }
  if (modal) {
    modal.classList.toggle("items-start", isFs || isMobileLineViewport());
    modal.classList.toggle("sm:items-center", !isFs);
    modal.classList.toggle("p-0", isFs);
    modal.classList.toggle("sm:p-0", isFs);
    modal.classList.toggle("p-2", !isFs);
    modal.classList.toggle("sm:p-6", !isFs);
  }
}

function closeLineModal() {
  const modal = document.getElementById("line-modal");
  const mc = document.getElementById("line-modal-content");
  if (mc) mc.classList.remove("line-modal-fullscreen");
  if (modal) {
    modal.classList.add("hidden");
    modal.classList.remove("p-0", "sm:p-0");
    modal.classList.add("items-start", "sm:items-center", "p-2", "sm:p-6");
  }
  lineOrientationUserOverride = false;
  document.body.classList.remove("overflow-hidden");
}

async function resetLinesToOfficialTwisto() {
  try {
    const res = await fetch("data/lines.json?t=" + Date.now());
    linesData = await res.json();
    if (typeof safeCacheJsonToLocalStorage === 'function') {
      safeCacheJsonToLocalStorage("histo14_lines_data_v3", linesData);
    } else {
      try { localStorage.setItem("histo14_lines_data_v3", JSON.stringify(linesData)); } catch (e) {}
    }
    renderLines();
    if (typeof showToast === "function") showToast("Réseau Twisto synchronisé (" + linesData.length + " lignes) !");
  } catch (err) { console.error("Erreur sync Twisto:", err); }
}

function openPlanEditorForLine(lineId) {
  if (typeof openAdminModal === 'function') {
    if (!isAdminAuthenticated()) {
      _pendingAdminContext = { tab: 'plan_editor', planLineId: lineId };
      openAdminModal();
      return;
    }
    if (typeof hasAdminPermission === 'function' && !hasAdminPermission('plan_editor')) {
      if (typeof showToast === 'function') showToast("Accès refusé : votre rôle ne permet pas d'éditer les plans de ligne.");
      return;
    }
    selectedPlanLineId = lineId;
    if (typeof _planEditorLoadedLineId !== 'undefined') _planEditorLoadedLineId = null;
    activeAdminTab = 'plan_editor';
    openAdminModal();
  }
}

let _quickStockSelection = [];
let _quickStockLineId = null;

function _getQuickStockOptions() {
  if (typeof getAvailableRollingStockOptions === 'function') {
    const base = getAvailableRollingStockOptions();
    const out = [...base];
    _quickStockSelection.forEach(item => {
      if (item && !out.includes(item)) out.push(item);
    });
    return out;
  }
  const out = [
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
  if (typeof fleetData !== 'undefined' && Array.isArray(fleetData)) {
    fleetData.forEach(v => {
      const m = v && v.model ? String(v.model).trim() : '';
      if (m && !out.includes(m)) out.push(m);
    });
  }
  _quickStockSelection.forEach(item => {
    if (item && !out.includes(item)) out.push(item);
  });
  return out;
}

function _renderQuickStockEditorInner(safeId) {
  const options = _getQuickStockOptions();
  const chipsHtml = options.map((opt, idx) => {
    const active = _quickStockSelection.includes(opt);
    const esc = String(opt).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<button type="button" onclick="toggleQuickStockOption(${idx}, '${safeId}')" class="px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${active ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'}">${active ? '✓ ' : '+ '}${esc}</button>`;
  }).join('');

  return `
    <p class="text-[11px] font-bold text-slate-600 dark:text-slate-300">Sélectionnez le matériel engagé sur cette ligne :</p>
    <div class="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">${chipsHtml}</div>
    <div class="flex gap-2">
      <input type="text" id="quick-stock-custom-${safeId}" placeholder="Ajouter un autre modèle / série..." class="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl outline-none" onkeydown="if(event.key==='Enter'){event.preventDefault();addQuickCustomStock('${safeId}');}" />
      <button type="button" onclick="addQuickCustomStock('${safeId}')" class="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition">+ Ajouter</button>
    </div>
    <div class="flex items-center justify-end gap-2 pt-1 border-t border-slate-200 dark:border-slate-700">
      <button type="button" onclick="document.getElementById('line-stock-editor-${safeId}')?.classList.add('hidden')" class="px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white">Annuler</button>
      <button type="button" onclick="saveQuickLineRollingStock('${safeId}')" class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition">Enregistrer</button>
    </div>
  `;
}

function toggleLineRollingStockQuickEditor(lineId) {
  const safeId = String(lineId).replace(/[^a-zA-Z0-9_-]/g, '');
  const editor = document.getElementById(`line-stock-editor-${safeId}`);
  if (!editor) return;
  if (!editor.classList.contains('hidden') && _quickStockLineId === lineId) {
    editor.classList.add('hidden');
    return;
  }
  const line = (linesData || []).find(l => l.id === lineId || l.number === lineId);
  if (!line) return;
  _quickStockLineId = line.id;
  _quickStockSelection = parseLineRollingStock(line.rollingStock);
  editor.innerHTML = _renderQuickStockEditorInner(safeId);
  editor.classList.remove('hidden');
}

function toggleQuickStockOption(idx, safeId) {
  const options = _getQuickStockOptions();
  const item = options[idx];
  if (!item) return;
  const pos = _quickStockSelection.indexOf(item);
  if (pos >= 0) _quickStockSelection.splice(pos, 1);
  else _quickStockSelection.push(item);
  const editor = document.getElementById(`line-stock-editor-${safeId}`);
  if (editor) editor.innerHTML = _renderQuickStockEditorInner(safeId);
}

function addQuickCustomStock(safeId) {
  const input = document.getElementById(`quick-stock-custom-${safeId}`);
  if (!input) return;
  const val = input.value.trim();
  if (!val) return;
  if (!_quickStockSelection.includes(val)) _quickStockSelection.push(val);
  const editor = document.getElementById(`line-stock-editor-${safeId}`);
  if (editor) editor.innerHTML = _renderQuickStockEditorInner(safeId);
}

async function saveQuickLineRollingStock(safeId) {
  if (!_quickStockLineId) return;
  const line = (linesData || []).find(l => l.id === _quickStockLineId);
  if (!line) return;
  line.rollingStock = [..._quickStockSelection];
  line.updated_at = new Date().toISOString();
  if (typeof safeCacheJsonToLocalStorage === 'function') {
    safeCacheJsonToLocalStorage('histo14_lines_data_v3', linesData);
  }
  if (typeof saveLineToSupabase === 'function') {
    await saveLineToSupabase(line);
  }
  const display = document.getElementById(`line-stock-display-${safeId}`);
  if (display) {
    const list = line.rollingStock.length > 0 ? line.rollingStock : ['Non renseigné'];
    display.innerHTML = list.map(m => `<span class="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 ${m === 'Non renseigné' ? 'text-slate-400 italic' : ''}"><i data-lucide="${m === 'Non renseigné' ? 'minus' : 'check'}" class="w-3.5 h-3.5 ${m === 'Non renseigné' ? 'text-slate-400' : 'text-emerald-500'}"></i> ${m}</span>`).join('');
    if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [display] });
  }
  document.getElementById(`line-stock-editor-${safeId}`)?.classList.add('hidden');
  if (typeof renderLines === 'function') renderLines();
  if (typeof showToast === 'function') showToast(`Matériel engagé de la ligne ${line.number} mis à jour !`);
}

window.addEventListener("DOMContentLoaded", initLines);
