/**
 * TC Normandie - Main Application Logic & UI Router
 */

let movementsData = [];
let newsData = [];
let galleryData = [];
let teamData = [];
let teamChatData = [];
let activeChatFilter = 'all';
let currentActiveTab = 'fleet';
let _movementsLoaded = false;
let _newsLoaded = false;
let _galleryLoaded = false;
let _teamChatLoaded = false;

function ensureTabDataLoaded(tabId) {
  if (tabId === 'movements' && !_movementsLoaded) {
    _movementsLoaded = true;
    loadMovements();
  } else if (tabId === 'news' && !_newsLoaded) {
    _newsLoaded = true;
    loadNews();
  } else if (tabId === 'gallery' && !_galleryLoaded) {
    _galleryLoaded = true;
    loadGallery();
  } else if (tabId === 'about' && !_teamChatLoaded) {
    _teamChatLoaded = true;
    loadTeamChat();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initNavigation();
  initGlobalSearch();
  initKeyboardShortcuts();
  loadTeam();
  // Chargement à la demande : ne pas bloquer l'accueil avec 7 Mo de galerie / news !
  ensureTabDataLoaded(currentActiveTab);
  if (typeof initSupabaseRealtimeCollab === 'function') {
    initSupabaseRealtimeCollab();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && typeof pollSupabaseNewerChanges === 'function') {
      pollSupabaseNewerChanges();
    }
  });
  setInterval(() => {
    const aboutTab = document.getElementById('tab-about');
    if (aboutTab && !aboutTab.classList.contains('hidden')) {
      loadTeamChat();
    }
  }, 20000);
  if (sessionStorage.getItem('histo14_admin_auth') === 'true' && typeof ensureAdminLoaded === 'function') {
    ensureAdminLoaded();
  }
  lucide.createIcons();
});

/* --- THEME (DARK / LIGHT MODE) --- */
function initTheme() {
  const isDark = localStorage.getItem('histo14_theme') === 'dark' || 
    (!localStorage.getItem('histo14_theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  
  if (isDark) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  updateThemeIcon();
}

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('histo14_theme', isDark ? 'dark' : 'light');
  updateThemeIcon();
}

function updateThemeIcon() {
  const isDark = document.documentElement.classList.contains('dark');
  const icon = document.getElementById('theme-toggle-icon');
  if (icon) {
    icon.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
    lucide.createIcons();
  }
}

/* --- NAVIGATION & TAB ROUTING --- */
const SEO_TAB_META = {
  fleet: {
    title: 'TC Normandie — État de Parc Bus & Tramways Twisto (Caen), Astuce, LiA, Nomad',
    desc: 'État de parc complet, fiches techniques, affectations, plans de lignes et photos des bus et tramways Twisto (Caen la mer), Astuce (Rouen), LiA (Le Havre) et Nomad Car.'
  },
  lines: {
    title: 'Lignes & Plans Thermomètres Twisto (Caen la mer) — TC Normandie',
    desc: 'Plans thermomètres interactifs, arrêts, accessibilité PMR et véhicules affectés sur les lignes Tramway T1-T3, Lianes 1-4, bus urbains et scolaires Twisto.'
  },
  'old-lines': {
    title: 'Anciennes Lignes & Archives Réseau Twisto — TC Normandie',
    desc: 'Patrimoine et archives des anciennes lignes de bus et tramway du réseau Twisto (Caen) avec leurs anciens tracés et plans.'
  },
  movements: {
    title: 'Mouvements, Livraisons & Réformes de Parc — TC Normandie',
    desc: 'Journal chronologique des arrivées de bus neufs, transferts inter-réseaux et réformes sur Twisto, Astuce Rouen, LiA Le Havre et Nomad Car.'
  },
  news: {
    title: 'Le MAG & Actualités Transports Normandie — TC Normandie',
    desc: 'Dossiers, nouveautés réseaux, projets tramway et actualités des transports en commun en Normandie.'
  },
  gallery: {
    title: 'Galerie Photo Bus & Tramways Normandie — TC Normandie',
    desc: 'Photothèque haute résolution des bus et tramways Twisto, Astuce, LiA et Nomad capturés par la communauté.'
  },
  about: {
    title: 'Équipe, Contact & Signalements — TC Normandie',
    desc: 'Présentation de l\'équipe TC Normandie et chat communautaire pour signaler un problème, proposer une info ou partager une photo.'
  }
};

function updateDocumentSeoMeta(title, desc, canonicalUrl) {
  if (title) {
    document.title = title;
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
  }
  if (desc) {
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);
  }
  if (canonicalUrl) {
    const canonicalEl = document.getElementById('canonical-link') || document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', canonicalUrl);
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute('content', canonicalUrl);
  }
}

function initNavigation() {
  const urlParams = new URLSearchParams(window.location.search);
  const querySearch = urlParams.get('q');
  if (querySearch) {
    const fleetSearch = document.getElementById('fleet-search');
    if (fleetSearch) fleetSearch.value = querySearch;
    if (typeof activeFilters !== 'undefined') activeFilters.search = querySearch;
  }
  const tabParam = urlParams.get('tab');
  const hash = window.location.hash.replace('#', '');
  const initialTab = tabParam || hash || 'fleet';
  if (['fleet', 'lines', 'old-lines', 'movements', 'news', 'gallery', 'about'].includes(initialTab)) {
    switchTab(initialTab, false);
  }
}

function updateHeroBannerForTab(tabId) {
  const banner = document.getElementById('hero-banner');
  const fleetContent = document.getElementById('hero-fleet-content');
  const sectionContent = document.getElementById('hero-section-content');
  if (!banner || !fleetContent || !sectionContent) return;

  if (!tabId || tabId === 'fleet') {
    fleetContent.classList.remove('hidden');
    sectionContent.classList.add('hidden');
    banner.classList.remove('py-6', 'sm:py-9');
    banner.classList.add('py-10', 'sm:py-14');
    return;
  }

  fleetContent.classList.add('hidden');
  sectionContent.classList.remove('hidden');
  banner.classList.remove('py-10', 'sm:py-14');
  banner.classList.add('py-6', 'sm:py-9');

  const esc = (s) => typeof escapeNewsHtml === 'function' ? escapeNewsHtml(s) : String(s || '');
  const fmtDateSafe = (d) => (typeof formatDate === 'function' && d) ? formatDate(d) : (d || '-');

  let badge = '';
  let titleHtml = '';
  let subtitle = '';
  let cards = [];

  if (tabId === 'lines') {
    const allLines = typeof linesData !== 'undefined' && Array.isArray(linesData) ? linesData : [];
    const lines = typeof isLineArchived === 'function' ? allLines.filter(l => !isLineArchived(l)) : allLines;
    const tramsCount = lines.filter(l => l.category === 'Tramway').length;
    const urbanCount = lines.filter(l => ['Liane', 'Urbaine', 'Express'].includes(l.category)).length;
    const otherCount = Math.max(0, lines.length - tramsCount - urbanCount);
    badge = 'Plans Officiels & Tracés Thermomètres';
    titleHtml = `Lignes &amp; Plans du Réseau <span class="text-emerald-400">Twisto</span>`;
    subtitle = 'Explorez les plans thermomètres interactifs, les correspondances, l\'accessibilité PMR et les véhicules engagés sur chaque ligne.';
    cards = [
      { icon: 'git-branch', color: 'text-white', iconColor: 'text-emerald-400', label: 'Lignes Actuelles', value: lines.length },
      { icon: 'tram-front', color: 'text-sky-400', iconColor: 'text-sky-400', label: 'Lignes Tramway', value: tramsCount },
      { icon: 'bus', color: 'text-emerald-400', iconColor: 'text-emerald-400', label: 'Lianes & Urbaines', value: urbanCount },
      { icon: 'map-pin', color: 'text-amber-400', iconColor: 'text-amber-400', label: 'Périurbaines, Scolaires & Flex', value: otherCount }
    ];
  } else if (tabId === 'old-lines') {
    const allLines = typeof linesData !== 'undefined' && Array.isArray(linesData) ? linesData : [];
    const oldLines = typeof isLineArchived === 'function' ? allLines.filter(l => isLineArchived(l)) : [];
    const oldTrams = oldLines.filter(l => l.category === 'Tramway').length;
    const oldBus = Math.max(0, oldLines.length - oldTrams);
    badge = 'Patrimoine & Archives des Lignes';
    titleHtml = `Anciennes Lignes <span class="text-amber-400">Plus Exploitées</span>`;
    subtitle = 'Consultez les anciennes lignes supprimées ou remplacées avec leurs anciens tracés, exploitants historiques et plans thermomètres.';
    cards = [
      { icon: 'archive', color: 'text-white', iconColor: 'text-amber-400', label: 'Lignes Archivées', value: oldLines.length },
      { icon: 'bus', color: 'text-emerald-400', iconColor: 'text-emerald-400', label: 'Anciennes Lignes Bus', value: oldBus },
      { icon: 'tram-front', color: 'text-sky-400', iconColor: 'text-sky-400', label: 'Anciennes Lignes Tram', value: oldTrams }
    ];
  } else if (tabId === 'movements') {
    const movs = Array.isArray(movementsData) ? movementsData : [];
    const arrivals = movs.filter(m => m.type && /arriv|mise en service|livraison/i.test(m.type)).length;
    const transfers = movs.filter(m => m.type && /transfert|mutation/i.test(m.type)).length;
    const reforms = movs.filter(m => m.type && /réform|reform|retrait/i.test(m.type)).length;
    badge = 'Journal Historique des Réseaux Normands';
    titleHtml = `Mouvements &amp; Mutations <span class="text-emerald-400">de Parc</span>`;
    subtitle = 'Suivez chronologiquement les arrivées de matériel neuf, les transferts inter-réseaux, les rénovations et les réformes.';
    cards = [
      { icon: 'repeat', color: 'text-white', iconColor: 'text-emerald-400', label: 'Mouvements Enregistrés', value: movs.length },
      { icon: 'plus-circle', color: 'text-emerald-400', iconColor: 'text-emerald-400', label: 'Arrivées / Livraisons', value: arrivals },
      { icon: 'arrow-left-right', color: 'text-sky-400', iconColor: 'text-sky-400', label: 'Transferts & Mutations', value: transfers },
      { icon: 'archive', color: 'text-red-400', iconColor: 'text-red-400', label: 'Réformes', value: reforms }
    ];
  } else if (tabId === 'news') {
    const articles = (Array.isArray(newsData) ? newsData : []).filter(n => !isChatInternalNewsRow(n));
    const featuredCount = articles.filter(a => getNewsArticleMeta(a).featured).length;
    const latestDate = articles[0] && articles[0].date ? fmtDateSafe(articles[0].date) : '-';
    badge = 'Rédaction & Dossiers TC Normandie';
    titleHtml = `Le MAG &amp; Actualités <span class="text-emerald-400">des Réseaux</span>`;
    subtitle = 'Dossiers spéciaux, projets d\'extension, bilans écologiques et nouveautés des transports en Normandie.';
    cards = [
      { icon: 'newspaper', color: 'text-white', iconColor: 'text-emerald-400', label: 'Articles Publiés', value: articles.length },
      { icon: 'star', color: 'text-amber-400', iconColor: 'text-amber-400', label: 'À la Une', value: featuredCount },
      { icon: 'calendar', color: 'text-sky-400', iconColor: 'text-sky-400', label: 'Dernière Publication', value: latestDate }
    ];
  } else if (tabId === 'gallery') {
    const photos = (Array.isArray(galleryData) ? galleryData : []).filter(raw => {
      const p = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;
      return !p || (p.status !== 'pending' && p.status !== 'rejected');
    });
    const authors = new Set(photos.map(p => String(p.author || '').trim()).filter(Boolean));
    const latestPhotoDate = photos[0] && photos[0].date ? fmtDateSafe(photos[0].date) : '-';
    badge = 'Photothèque Communautaire & Spotteurs';
    titleHtml = `Galerie Photos <span class="text-emerald-400">Normandie</span>`;
    subtitle = 'Clichés des bus, autocars et tramways capturés sur les réseaux Twisto, Astuce, LiA et Nomad par la communauté.';
    cards = [
      { icon: 'camera', color: 'text-white', iconColor: 'text-emerald-400', label: 'Photos en Galerie', value: photos.length },
      { icon: 'users', color: 'text-emerald-400', iconColor: 'text-emerald-400', label: 'Photographes', value: authors.size },
      { icon: 'calendar', color: 'text-sky-400', iconColor: 'text-sky-400', label: 'Dernier Cliché', value: latestPhotoDate }
    ];
  } else if (tabId === 'about') {
    const members = Array.isArray(teamData) ? teamData : [];
    const visibleMsgs = (Array.isArray(teamChatData) ? teamChatData : []).filter(isChatMsgVisibleInPublicChat).length;
    badge = 'Projet Bénévole & Communauté';
    titleHtml = `L'Équipe &amp; Chat <span class="text-emerald-400">en Ligne</span>`;
    subtitle = 'Présentation de l\'équipe TC Normandie et espace d\'échange pour signaler un problème, proposer une info ou partager une photo.';
    cards = [
      { icon: 'users', color: 'text-white', iconColor: 'text-emerald-400', label: 'Membres Actifs', value: members.length },
      { icon: 'message-square', color: 'text-emerald-400', iconColor: 'text-emerald-400', label: 'Messages Actifs', value: visibleMsgs },
      { icon: 'map', color: 'text-sky-400', iconColor: 'text-sky-400', label: 'Réseaux Couverts', value: 'Twisto • Astuce • LiA • Nomad' }
    ];
  }

  const gridColsCls = cards.length === 4
    ? 'grid-cols-2 sm:grid-cols-4'
    : 'grid-cols-2 sm:grid-cols-3';

  sectionContent.innerHTML = `
    <div class="max-w-3xl">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold mb-3 backdrop-blur-md">
        <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse-live"></span>
        ${esc(badge)}
      </div>
      <h1 class="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">${titleHtml}</h1>
      <p class="mt-2 text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">${esc(subtitle)}</p>
    </div>
    ${cards.length > 0 ? `
      <div class="grid ${gridColsCls} gap-3 sm:gap-4 mt-6 pt-6 border-t border-slate-800/80">
        ${cards.map((c, idx) => `
          <div class="${cards.length === 3 && idx === 2 ? 'col-span-2 sm:col-span-1 ' : ''}p-3.5 sm:p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 backdrop-blur-md">
            <div class="flex items-center gap-2 text-slate-400 text-xs font-semibold mb-1">
              <i data-lucide="${c.icon}" class="w-4 h-4 ${c.iconColor}"></i> ${esc(c.label)}
            </div>
            <div class="${typeof c.value === 'number' ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl'} font-black ${c.color} truncate">${esc(String(c.value))}</div>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

function refreshCurrentHeroBanner() {
  if (currentActiveTab && currentActiveTab !== 'fleet') {
    updateHeroBannerForTab(currentActiveTab);
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

function switchTab(tabId, updateHash = true) {
  currentActiveTab = tabId || 'fleet';
  // Hide all tab contents
  document.querySelectorAll('.tab-content').forEach(el => {
    el.classList.add('hidden');
  });

  // Remove active state on nav links
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.remove('text-emerald-500', 'border-emerald-500', 'bg-emerald-50', 'dark:bg-emerald-950/50', 'text-slate-900', 'dark:text-white', 'font-bold');
    link.classList.add('text-slate-600', 'dark:text-slate-400');
  });

  // Show active tab
  const target = document.getElementById(`tab-${tabId}`);
  if (target) {
    target.classList.remove('hidden');
  }

  // Set active state on current nav links (highlight Lignes when viewing Archives/old-lines)
  const navTabKey = tabId === 'old-lines' ? 'lines' : tabId;
  document.querySelectorAll(`.nav-link[data-tab="${navTabKey}"]`).forEach(link => {
    link.classList.remove('text-slate-600', 'dark:text-slate-400');
    link.classList.add('text-emerald-600', 'dark:text-emerald-400', 'font-bold');
  });

  const seoMeta = SEO_TAB_META[currentActiveTab] || SEO_TAB_META.fleet;
  updateDocumentSeoMeta(seoMeta.title, seoMeta.desc);

  updateHeroBannerForTab(currentActiveTab);
  ensureTabDataLoaded(currentActiveTab);

  if (updateHash) {
    window.location.hash = tabId;
  }

  // Scroll to top of content smoothly
  window.scrollTo({ top: 0, behavior: 'smooth' });
  lucide.createIcons();
}

/* --- GLOBAL UNIVERSAL SEARCH (CTRL+K) --- */
function initGlobalSearch() {
  const globalInput = document.getElementById('global-search-input');
  const resultsContainer = document.getElementById('global-search-results');
  
  if (!globalInput || !resultsContainer) return;

  globalInput.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) {
      resultsContainer.classList.add('hidden');
      return;
    }

    const matchesVehicles = (typeof fleetData !== 'undefined' ? fleetData : []).filter(v => 
      v.number.toLowerCase().includes(q) ||
      v.model.toLowerCase().includes(q) ||
      (v.registration && v.registration.toLowerCase().includes(q))
    ).slice(0, 5);

    const matchesLines = (typeof linesData !== 'undefined' ? linesData : []).filter(l =>
      l.number.toLowerCase().includes(q) ||
      l.name.toLowerCase().includes(q) ||
      l.terminusA.toLowerCase().includes(q) ||
      l.terminusB.toLowerCase().includes(q)
    ).slice(0, 3);

    if (matchesVehicles.length === 0 && matchesLines.length === 0) {
      resultsContainer.innerHTML = `
        <div class="p-4 text-center text-xs text-slate-400">
          Aucun résultat pour "${q}"
        </div>
      `;
      resultsContainer.classList.remove('hidden');
      return;
    }

    resultsContainer.innerHTML = `
      <div class="p-2 space-y-2 max-h-80 overflow-y-auto">
        ${matchesVehicles.length > 0 ? `
          <div class="text-[11px] font-bold text-slate-400 uppercase px-3 py-1">Véhicules (${matchesVehicles.length})</div>
          ${matchesVehicles.map(v => `
            <div onclick="selectSearchResult('vehicle', '${v.id}')" class="p-2.5 hover:bg-emerald-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer flex items-center justify-between transition">
              <div class="flex items-center gap-3">
                <span class="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center">
                  ${v.number}
                </span>
                <div>
                  <div class="font-bold text-xs text-slate-800 dark:text-slate-100">${v.model}</div>
                  <div class="text-[10px] text-slate-400">${v.registration || '-'} • ${v.status}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400"></i>
            </div>
          `).join('')}
        ` : ''}

        ${matchesLines.length > 0 ? `
          <div class="text-[11px] font-bold text-slate-400 uppercase px-3 py-1 mt-2">Lignes (${matchesLines.length})</div>
          ${matchesLines.map(l => `
            <div onclick="selectSearchResult('line', '${l.id}')" class="p-2.5 hover:bg-emerald-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer flex items-center justify-between transition">
              <div class="flex items-center gap-3">
                <span class="w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shadow-sm" style="background-color: ${l.color}; color: ${l.textColor};">
                  ${l.number}
                </span>
                <div>
                  <div class="font-bold text-xs text-slate-800 dark:text-slate-100">${l.name}</div>
                  <div class="text-[10px] text-slate-400 truncate">${l.terminusA} ↔ ${l.terminusB}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400"></i>
            </div>
          `).join('')}
        ` : ''}
      </div>
    `;

    resultsContainer.classList.remove('hidden');
    lucide.createIcons();
  });

  // Close search dropdown on click outside
  document.addEventListener('click', (e) => {
    if (!globalInput.contains(e.target) && !resultsContainer.contains(e.target)) {
      resultsContainer.classList.add('hidden');
    }
  });
}

function selectSearchResult(type, id) {
  const resultsContainer = document.getElementById('global-search-results');
  if (resultsContainer) resultsContainer.classList.add('hidden');

  if (type === 'vehicle') {
    switchTab('fleet', false);
    if (typeof openVehicleModal === 'function') {
      openVehicleModal(id);
    }
  } else if (type === 'line') {
    const targetLine = (typeof linesData !== 'undefined' && Array.isArray(linesData))
      ? linesData.find(l => l.id === id)
      : null;
    const targetTab = (targetLine && typeof isLineArchived === 'function' && isLineArchived(targetLine))
      ? 'old-lines'
      : 'lines';
    switchTab(targetTab, false);
    if (typeof openLineModal === 'function') {
      openLineModal(id);
    }
  }
}

function initKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Open global search with Ctrl+K or Cmd+K
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const input = document.getElementById('global-search-input');
      if (input) {
        input.focus();
        input.select();
      }
    }

    // Escape closes modals
    if (e.key === 'Escape') {
      const vLb = document.getElementById('vehicle-photo-lightbox');
      if (vLb && !vLb.classList.contains('hidden') && typeof closeVehiclePhotoLightbox === 'function') {
        closeVehiclePhotoLightbox();
        return;
      }
      if (typeof closeVehicleModal === 'function') closeVehicleModal();
      if (typeof closeLineModal === 'function') closeLineModal();
      if (typeof closeAdminModal === 'function') closeAdminModal();
      if (typeof closeLightbox === 'function') closeLightbox();
    }
  });
}

function cacheAppJsonSafe(key, data) {
  if (typeof safeCacheJsonToLocalStorage === 'function') {
    safeCacheJsonToLocalStorage(key, data);
  } else {
    try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) {}
  }
}

/* --- MOVEMENTS MODULE --- */
async function loadMovements() {
  try {
    // 1. Supabase en priorité
    if (typeof fetchMovementsFromSupabase === 'function') {
      try {
        const sbMovements = await fetchMovementsFromSupabase();
        if (sbMovements && Array.isArray(sbMovements) && sbMovements.length > 0) {
          movementsData = sbMovements;
          renderMovements();
          cacheAppJsonSafe('histo14_movements_data', movementsData);
          return;
        }
      } catch (err) {
        console.warn('[TC Normandie] Supabase mouvements indisponible, repli local:', err);
      }
    }

    const saved = localStorage.getItem('histo14_movements_data');
    if (saved) {
      movementsData = JSON.parse(saved);
      renderMovements();
      return;
    }

    const res = await fetch('data/movements.json');
    movementsData = await res.json();
    renderMovements();
    cacheAppJsonSafe('histo14_movements_data', movementsData);
  } catch (e) {
    console.error('Erreur chargement mouvements:', e);
  }
}

function renderMovements() {
  const container = document.getElementById('movements-container');
  if (!container) return;

  if (movementsData.length === 0) {
    container.innerHTML = `<div class="p-8 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">Aucun mouvement de parc enregistré pour le moment.</div>`;
    return;
  }

  container.innerHTML = movementsData.map(m => {
    let typeBadge = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
    let icon = 'plus-circle';
    if (m.type && m.type.includes('Réforme')) {
      typeBadge = 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
      icon = 'trash-2';
    } else if (m.type && (m.type.includes('Transfert') || m.type.includes('Mutation'))) {
      typeBadge = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300';
      icon = 'repeat';
    } else if (m.type && m.type.includes('Rénovation')) {
      typeBadge = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
      icon = 'wrench';
    }

    return `
      <div class="transit-card bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-700/80 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div class="flex items-start gap-4">
          <div class="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-800 dark:text-slate-200 font-black text-sm flex-shrink-0">
            N°${m.vehicleNumber}
          </div>
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="px-2.5 py-0.5 rounded-md text-xs font-bold ${typeBadge} flex items-center gap-1">
                <i data-lucide="${icon}" class="w-3 h-3"></i> ${m.type || 'Mouvement'}
              </span>
              <span class="text-xs font-semibold text-slate-400">${formatDate(m.date)}</span>
            </div>
            <h4 class="font-bold text-slate-900 dark:text-white text-base">${m.model}</h4>
            <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">${m.details}</p>
          </div>
        </div>

        <div class="flex items-center gap-2 text-xs font-semibold text-slate-500 bg-slate-50 dark:bg-slate-900/60 px-4 py-2.5 rounded-xl border border-slate-100 dark:border-slate-800 self-stretch sm:self-auto justify-between sm:justify-start">
          <span>${m.origin || 'Origine'}</span>
          <i data-lucide="arrow-right" class="w-4 h-4 text-emerald-500"></i>
          <span class="text-slate-900 dark:text-white">${m.destination || 'Destination'}</span>
        </div>
      </div>
    `;
  }).join('');
  if (typeof refreshCurrentHeroBanner === 'function') refreshCurrentHeroBanner();
  lucide.createIcons();
}

/* --- NEWS & LE MAG MODULE --- */
function isChatInternalNewsRow(n) {
  return !n ||
    n.category === '__team_chat__' ||
    n.category === '__admin_config__' ||
    String(n.id || '').startsWith('chatmsg-') ||
    String(n.id || '').startsWith('__admin_');
}

async function loadNews() {
  try {
    // 1. Supabase en priorité
    if (typeof fetchNewsFromSupabase === 'function') {
      try {
        const sbNews = await fetchNewsFromSupabase();
        if (sbNews && Array.isArray(sbNews) && sbNews.length > 0) {
          newsData = sbNews.filter(n => !isChatInternalNewsRow(n));
          renderNews();
          cacheAppJsonSafe('histo14_news_data', newsData);
          return;
        }
      } catch (err) {
        console.warn('[TC Normandie] Supabase actualités indisponible, repli local:', err);
      }
    }

    const saved = localStorage.getItem('histo14_news_data');
    if (saved) {
      newsData = JSON.parse(saved).filter(n => !isChatInternalNewsRow(n));
      renderNews();
      return;
    }

    const res = await fetch('data/news.json');
    newsData = (await res.json()).filter(n => !isChatInternalNewsRow(n));
    renderNews();
    cacheAppJsonSafe('histo14_news_data', newsData);
  } catch (e) {
    console.error('Erreur chargement actualités:', e);
  }
}

function getNewsArticleMeta(article) {
  if (!article) {
    return {
      color: '#059669',
      subtitle: '',
      tags: [],
      externalUrl: '',
      featured: false,
      extraImages: [],
      editedAt: null,
      editedBy: ''
    };
  }
  const parsed = typeof parseNewsMetaFromBadgeColor === 'function'
    ? parseNewsMetaFromBadgeColor(article.badgeColor)
    : {
      color: (article.badgeColor && !String(article.badgeColor).trim().startsWith('{')) ? article.badgeColor : '#059669',
      subtitle: '',
      tags: [],
      externalUrl: '',
      featured: false,
      extraImages: [],
      editedAt: null,
      editedBy: ''
    };
  return {
    color: article.color || parsed.color || '#059669',
    subtitle: article.subtitle !== undefined ? article.subtitle : parsed.subtitle,
    tags: Array.isArray(article.tags) ? article.tags : parsed.tags,
    externalUrl: article.externalUrl !== undefined ? article.externalUrl : parsed.externalUrl,
    featured: article.featured !== undefined ? !!article.featured : parsed.featured,
    extraImages: Array.isArray(article.extraImages) ? article.extraImages : parsed.extraImages,
    editedAt: article.editedAt || parsed.editedAt || null,
    editedBy: article.editedBy || parsed.editedBy || ''
  };
}

function escapeNewsHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatEditedStamp(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return String(isoStr).split('T')[0];
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function renderNews() {
  const container = document.getElementById('news-container');
  if (!container) return;
  const visibleNews = (newsData || [])
    .filter(n => !isChatInternalNewsRow(n))
    .slice()
    .sort((a, b) => {
      const fa = getNewsArticleMeta(a).featured ? 1 : 0;
      const fb = getNewsArticleMeta(b).featured ? 1 : 0;
      return fb - fa;
    });

  if (visibleNews.length === 0) {
    container.innerHTML = `<div class="col-span-full p-8 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">Aucun article dans Le MAG pour le moment.</div>`;
    return;
  }

  container.innerHTML = visibleNews.map(article => {
    const meta = getNewsArticleMeta(article);
    const editedLabel = meta.editedAt ? formatEditedStamp(meta.editedAt) : '';
    const extraCount = Array.isArray(meta.extraImages) ? meta.extraImages.length : 0;
    return `
      <article class="transit-card bg-white dark:bg-slate-800 rounded-3xl overflow-hidden border ${meta.featured ? 'border-amber-400/80 dark:border-amber-500/60 ring-2 ring-amber-400/20' : 'border-slate-200/80 dark:border-slate-700/80'} shadow-sm flex flex-col group">
        <div class="relative h-56 w-full overflow-hidden bg-slate-900">
          <img src="${article.image || 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1000&q=80'}" alt="${escapeNewsHtml(article.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" loading="lazy" />
          <div class="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent"></div>
          <div class="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 flex-wrap">
            <span class="px-3 py-1 backdrop-blur-md text-white font-bold text-xs rounded-lg shadow" style="background:${meta.color || '#059669'};">
              ${escapeNewsHtml(article.badge || 'Info')}
            </span>
            <div class="flex items-center gap-1.5">
              ${meta.featured ? `<span class="px-2.5 py-1 bg-amber-500 text-white font-extrabold text-[10px] rounded-lg shadow">★ À la une</span>` : ''}
              ${extraCount > 0 ? `<span class="px-2 py-1 bg-black/60 backdrop-blur-md text-white font-bold text-[10px] rounded-lg">+${extraCount} photo${extraCount > 1 ? 's' : ''}</span>` : ''}
            </div>
          </div>
          <div class="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <i data-lucide="calendar" class="w-3.5 h-3.5"></i> ${formatDate(article.date)}
            </span>
            ${editedLabel ? `
              <span class="px-2 py-0.5 rounded-md bg-amber-500/90 text-white text-[10px] font-bold flex items-center gap-1 shadow" title="Article modifié après publication${meta.editedBy ? ' par ' + escapeNewsHtml(meta.editedBy) : ''}">
                <i data-lucide="pencil" class="w-2.5 h-2.5"></i> Modifié le ${editedLabel}
              </span>
            ` : ''}
          </div>
        </div>
        <div class="p-6 flex-1 flex flex-col justify-between space-y-4">
          <div>
            <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">${escapeNewsHtml(article.category || 'Actualité')}</span>
            <h3 class="text-lg font-bold text-slate-900 dark:text-white mt-1 leading-snug group-hover:text-emerald-600 transition-colors">
              ${escapeNewsHtml(article.title)}
            </h3>
            ${meta.subtitle ? `<p class="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">${escapeNewsHtml(meta.subtitle)}</p>` : ''}
            <p class="text-xs text-slate-600 dark:text-slate-400 mt-2.5 leading-relaxed">
              ${escapeNewsHtml(article.summary)}
            </p>
            ${Array.isArray(meta.tags) && meta.tags.length > 0 ? `
              <div class="flex flex-wrap gap-1 mt-3">
                ${meta.tags.slice(0, 4).map(t => `<span class="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">#${escapeNewsHtml(t)}</span>`).join('')}
              </div>
            ` : ''}
          </div>
          <div class="pt-4 border-t border-slate-100 dark:border-slate-700/80 flex items-center justify-between text-xs text-slate-500">
            <span class="flex items-center gap-1">
              <i data-lucide="user" class="w-3.5 h-3.5"></i> Par ${escapeNewsHtml(article.author || 'Équipe')}
            </span>
            <button onclick="readArticleFull('${article.id}')" class="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 hover:underline">
              Lire l'article <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      </article>
    `;
  }).join('');
  if (typeof refreshCurrentHeroBanner === 'function') refreshCurrentHeroBanner();
  lucide.createIcons();
}

function readArticleFull(id) {
  const article = newsData.find(a => a.id === id);
  if (!article) return;

  const modal = document.getElementById('vehicle-modal');
  const modalContent = document.getElementById('vehicle-modal-content');
  if (!modal || !modalContent) return;

  const meta = getNewsArticleMeta(article);
  const editedLabel = meta.editedAt ? formatEditedStamp(meta.editedAt) : '';

  modalContent.innerHTML = `
    <div class="relative h-48 sm:h-64 w-full overflow-hidden bg-slate-950 rounded-t-2xl sm:rounded-t-3xl flex-shrink-0">
      <img src="${article.image || 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1000&q=80'}" alt="${escapeNewsHtml(article.title)}" class="w-full h-full object-cover" />
      <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent"></div>
      <button onclick="closeVehicleModal()" class="absolute top-3 right-3 sm:top-4 sm:right-4 w-9 h-9 rounded-full bg-black/50 text-white hover:bg-black/80 flex items-center justify-center transition">
        <i data-lucide="x" class="w-5 h-5"></i>
      </button>
      <div class="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 text-white">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 text-xs font-bold rounded-md uppercase tracking-wider" style="background:${meta.color || '#059669'};">${escapeNewsHtml(article.category || 'Actualité')}</span>
          ${meta.featured ? `<span class="px-2.5 py-1 bg-amber-500 text-xs font-extrabold rounded-md">★ À la une</span>` : ''}
          ${editedLabel ? `<span class="px-2.5 py-1 bg-amber-500/90 text-xs font-bold rounded-md">✏️ Modifié le ${editedLabel}${meta.editedBy ? ' par ' + escapeNewsHtml(meta.editedBy) : ''}</span>` : ''}
        </div>
        <h2 class="text-xl sm:text-3xl font-extrabold mt-2 leading-tight">${escapeNewsHtml(article.title)}</h2>
        ${meta.subtitle ? `<p class="text-xs sm:text-sm text-emerald-300 font-semibold mt-1">${escapeNewsHtml(meta.subtitle)}</p>` : ''}
        <p class="text-xs text-slate-300 mt-1">
          Publié le ${formatDate(article.date)} par ${escapeNewsHtml(article.author || 'Équipe')}${editedLabel ? ` • <strong>Modifié le ${editedLabel}</strong>` : ''}
        </p>
      </div>
    </div>
    <div class="vehicle-modal-body p-4 sm:p-8 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 rounded-b-2xl sm:rounded-b-3xl space-y-5 flex-1 min-h-0 overflow-y-auto">
      <p class="text-base font-semibold leading-relaxed text-slate-900 dark:text-white">${escapeNewsHtml(article.summary)}</p>
      <div class="text-sm leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line">${escapeNewsHtml(article.content || '')}</div>
      ${Array.isArray(meta.extraImages) && meta.extraImages.length > 0 ? `
        <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Photos complémentaires (${meta.extraImages.length})</h4>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            ${meta.extraImages.map(imgUrl => `
              <img src="${escapeNewsHtml(imgUrl)}" alt="Photo article" onclick="openLightbox('${escapeNewsHtml(imgUrl).replace(/'/g, "\\'")}', '${escapeNewsHtml(article.title).replace(/'/g, "\\'")}')" class="w-full h-32 object-cover rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-90 transition" onerror="this.style.display='none'" />
            `).join('')}
          </div>
        </div>
      ` : ''}
      ${Array.isArray(meta.tags) && meta.tags.length > 0 ? `
        <div class="flex flex-wrap gap-1.5 pt-2">
          ${meta.tags.map(t => `<span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold">#${escapeNewsHtml(t)}</span>`).join('')}
        </div>
      ` : ''}
      ${meta.externalUrl ? `
        <div class="pt-2">
          <a href="${escapeNewsHtml(meta.externalUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-bold border border-emerald-200 dark:border-emerald-800 transition">
            <i data-lucide="external-link" class="w-4 h-4"></i> Ouvrir le lien / la vidéo associée
          </a>
        </div>
      ` : ''}
      <div class="pt-5 border-t border-slate-100 dark:border-slate-800 flex justify-end">
        <button onclick="closeVehicleModal()" class="px-5 py-2 bg-slate-100 dark:bg-slate-800 font-bold text-xs rounded-xl hover:bg-slate-200 transition">
          Fermer
        </button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  lucide.createIcons();
}

/* --- GALLERY MODULE --- */
function getDefaultGallery() {
  return [
    {
      id: "photo-1",
      title: "Alstom Citadis 302 • Rame 1001",
      author: "Alexs_14",
      location: "Terminus Hérouville Saint-Clair",
      url: "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1200&q=85",
      date: "2026-01-15"
    },
    {
      id: "photo-2",
      title: "Iveco Urbanway 12 GNV • N°5220",
      author: "Alexis",
      location: "En circulation sur la Liane 1 (Chemin Vert)",
      url: "https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=1200&q=85",
      date: "2025-11-20"
    },
    {
      id: "photo-3",
      title: "Iveco Urbanway 18 GNV • N°7204",
      author: "Nolhanbj",
      location: "Gare SNCF de Caen",
      url: "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1200&q=85",
      date: "2025-09-08"
    },
    {
      id: "photo-4",
      title: "Mercedes Citaro C2 Hybrid • N°8258",
      author: "Alexis",
      location: "Ligne 11 Express à Carpiquet",
      url: "https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=1200&q=85",
      date: "2025-06-12"
    },
    {
      id: "photo-5",
      title: "Heuliez GX 337 GNV • N°802 Astuce",
      author: "Alexs_14",
      location: "Rouen Théâtre des Arts",
      url: "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1200&q=85",
      date: "2025-05-18"
    },
    {
      id: "photo-6",
      title: "Mercedes Citaro G C2 • N°002 LiA",
      author: "Alexis",
      location: "Le Havre Hôtel de Ville",
      url: "https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=1200&q=85",
      date: "2025-04-02"
    }
  ];
}

/* --- INDEXEDDB GALLERY CACHE (supports base64 photos without 5MB localStorage limit) --- */
const _TCN_IDB_NAME = 'tc_normandie_cache_v1';
const _TCN_IDB_STORE = 'kv';

function _openTcnCacheDb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(_TCN_IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(_TCN_IDB_STORE)) {
          db.createObjectStore(_TCN_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function readGalleryFromIndexedDb() {
  const db = await _openTcnCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(_TCN_IDB_STORE, 'readonly');
      const req = tx.objectStore(_TCN_IDB_STORE).get('gallery_data');
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : null);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function saveGalleryToIndexedDb(items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const db = await _openTcnCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(_TCN_IDB_STORE, 'readwrite');
      tx.objectStore(_TCN_IDB_STORE).put(items, 'gallery_data');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) {
      resolve(false);
    }
  });
}

function renderGallerySkeleton() {
  const container = document.getElementById('gallery-container');
  if (!container) return;
  container.innerHTML = Array.from({ length: 6 }).map(() => `
    <div class="rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 aspect-video animate-pulse relative">
      <div class="absolute bottom-4 left-4 right-4 space-y-2">
        <div class="h-3 w-1/2 bg-slate-300 dark:bg-slate-700 rounded-full"></div>
        <div class="h-2.5 w-3/4 bg-slate-300/80 dark:bg-slate-700/80 rounded-full"></div>
      </div>
    </div>
  `).join('');
}

async function loadGallery() {
  try {
    // 1. Affichage ultra-rapide depuis IndexedDB (conserve les vraies photos base64 !)
    let renderedFromCache = false;
    const idbCached = await readGalleryFromIndexedDb();
    if (idbCached && idbCached.length > 0) {
      galleryData = idbCached.map(p => typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(p) : p);
      renderGallery({ skipAdminRefresh: true });
      renderedFromCache = true;
    } else {
      // Fallback localStorage si dispo avec vraies URLs
      const saved = localStorage.getItem('histo14_gallery_data');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const hydrated = parsed
              .map(p => typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(p) : p)
              .filter(p => p && p.url);
            if (hydrated.length > 0) {
              galleryData = hydrated;
              renderGallery({ skipAdminRefresh: true });
              renderedFromCache = true;
            }
          }
        } catch (e) {
          console.warn("Erreur lecture galerie:", e);
        }
      }
    }

    if (!renderedFromCache) {
      renderGallerySkeleton();
    }

    // 2. Chargement progressif depuis Supabase (12 premières photos tout de suite, puis le reste par lots)
    if (typeof fetchGalleryRangeFromSupabase === 'function') {
      try {
        const FIRST_BATCH = 12;
        const BATCH_SIZE = 15;
        const firstChunk = await fetchGalleryRangeFromSupabase(0, FIRST_BATCH);
        if (Array.isArray(firstChunk) && firstChunk.length > 0) {
          const mergedMap = new Map();
          firstChunk.forEach(p => { if (p && p.id) mergedMap.set(p.id, p); });
          if (!renderedFromCache) {
            galleryData = Array.from(mergedMap.values());
            renderGallery({ skipAdminRefresh: true });
          }

          // Charger le reste par lots si le premier lot est plein
          if (firstChunk.length === FIRST_BATCH) {
            let offset = FIRST_BATCH;
            let keepGoing = true;
            while (keepGoing) {
              const chunk = await fetchGalleryRangeFromSupabase(offset, BATCH_SIZE);
              if (!Array.isArray(chunk) || chunk.length === 0) break;
              chunk.forEach(p => { if (p && p.id) mergedMap.set(p.id, p); });
              if (!renderedFromCache) {
                galleryData = Array.from(mergedMap.values());
                renderGallery({ skipAdminRefresh: true });
              }
              offset += chunk.length;
              if (chunk.length < BATCH_SIZE) keepGoing = false;
            }
          }

          const finalGallery = Array.from(mergedMap.values());
          galleryData = finalGallery;
          renderGallery();
          saveGalleryToIndexedDb(finalGallery);
          cacheAppJsonSafe('histo14_gallery_data', finalGallery);
          return;
        }
      } catch (err) {
        console.warn('[TC Normandie] Supabase galerie progressif indisponible, repli:', err);
      }
    }

    // Fallback complet si fetchGalleryRange indisponible
    if (typeof fetchGalleryFromSupabase === 'function') {
      try {
        const sbGallery = await fetchGalleryFromSupabase();
        if (sbGallery && Array.isArray(sbGallery) && sbGallery.length > 0) {
          galleryData = sbGallery;
          renderGallery();
          saveGalleryToIndexedDb(sbGallery);
          cacheAppJsonSafe('histo14_gallery_data', galleryData);
          return;
        }
      } catch (err) {
        console.warn('[TC Normandie] Supabase galerie indisponible, repli local:', err);
      }
    }

    if (!renderedFromCache) {
      galleryData = getDefaultGallery();
      cacheAppJsonSafe('histo14_gallery_data', galleryData);
      renderGallery();
    } else if (typeof updateAdminUI === 'function') {
      updateAdminUI();
    }
  } catch (e) {
    console.error('Erreur chargement galerie:', e);
  }
}

function openGalleryPhotoLightbox(photoId) {
  const raw = (galleryData || []).find(p => p && p.id === photoId);
  if (!raw) return;
  const photo = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;
  const loc = photo.displayLocation || photo.location || '';
  const cap = `${photo.title || ''}${loc ? ` — ${loc}` : ''}${photo.author ? ` • Photo : ${photo.author}` : ''}`;
  openLightbox(photo.url, cap, {
    title: photo.title || '',
    location: loc,
    author: photo.author || '',
    line: photo.line || '',
    network: photo.network || '',
    lineBg: photo.lineBg || '',
    lineText: photo.lineText || '#FFFFFF',
    info: photo.info || '',
    date: photo.date || ''
  });
}

function clearGallerySearch() {
  const input = document.getElementById('gallery-search-input');
  if (input) {
    input.value = '';
    input.focus();
  }
  renderGallery({ skipAdminRefresh: true });
}

function renderGallery(options) {
  const container = document.getElementById('gallery-container');
  if (!container) return;
  const skipAdminRefresh = !!(options && options.skipAdminRefresh);

  if (!skipAdminRefresh) {
    if (typeof updateAdminUI === 'function') {
      updateAdminUI();
    }
    if (typeof checkPendingPhotoProposalsNotification === 'function') {
      checkPendingPhotoProposalsNotification();
    }
  }

  const allPublished = (Array.isArray(galleryData) ? galleryData : []).filter(raw => {
    const p = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;
    return !p || (p.status !== 'pending' && p.status !== 'rejected');
  });

  const searchInput = document.getElementById('gallery-search-input');
  const clearBtn = document.getElementById('gallery-search-clear');
  const countEl = document.getElementById('gallery-search-count');
  const rawQuery = searchInput ? String(searchInput.value || '').trim() : '';
  const query = rawQuery.toLowerCase();
  const normalizedNumQuery = query.replace(/^n[°o\s.]*/i, '').trim();

  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !rawQuery);
  }

  const filteredPhotos = !query ? allPublished : allPublished.filter(raw => {
    const p = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw;
    if (!p) return false;
    const vehNum = String(p.vehicleNumber || '').toLowerCase();
    const title = String(p.title || '').toLowerCase();
    const line = String(p.line || '').toLowerCase();
    const network = String(p.network || '').toLowerCase();
    const author = String(p.author || '').toLowerCase();
    const loc = String(p.displayLocation || p.location || '').toLowerCase();
    const info = String(p.info || '').toLowerCase();
    const haystack = `${vehNum} ${title} ${line} ${network} ${author} ${loc} ${info}`;
    return haystack.includes(query) || (normalizedNumQuery && (vehNum.includes(normalizedNumQuery) || title.includes(normalizedNumQuery)));
  });

  // Regrouper automatiquement les photos du même jour par numéro de bus (ex: tous les 5257 ensemble)
  const extractPhotoBusKey = (p) => {
    if (!p) return '';
    if (p.vehicleNumber) return String(p.vehicleNumber).trim();
    const m = String(p.title || '').match(/N°\s*([A-Za-z0-9-]+)/i);
    return m ? m[1].trim() : String(p.title || '').trim();
  };
  const publishedPhotos = [...filteredPhotos].sort((aRaw, bRaw) => {
    const a = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(aRaw) : aRaw;
    const b = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(bRaw) : bRaw;
    const dateA = String((a && a.date) || '').slice(0, 10);
    const dateB = String((b && b.date) || '').slice(0, 10);
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    const busA = extractPhotoBusKey(a);
    const busB = extractPhotoBusKey(b);
    if (busA !== busB) return busB.localeCompare(busA, 'fr', { numeric: true, sensitivity: 'base' });
    return String((b && b.updated_at) || (b && b.id) || '').localeCompare(String((a && a.updated_at) || (a && a.id) || ''));
  });

  if (countEl) {
    if (query) {
      countEl.textContent = `${publishedPhotos.length} résultat${publishedPhotos.length > 1 ? 's' : ''} sur ${allPublished.length}`;
    } else {
      countEl.textContent = allPublished.length > 0 ? `${allPublished.length} photo${allPublished.length > 1 ? 's' : ''}` : '';
    }
  }

  if (allPublished.length === 0) {
    container.innerHTML = `<div class="col-span-full p-8 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">Aucune photo dans la galerie.</div>`;
    return;
  }

  const esc = (s) => typeof escapeNewsHtml === 'function' ? escapeNewsHtml(s) : String(s || '');

  if (publishedPhotos.length === 0) {
    container.innerHTML = `
      <div class="col-span-full p-10 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div class="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
          <i data-lucide="search-x" class="w-6 h-6"></i>
        </div>
        <p class="text-sm font-bold text-slate-700 dark:text-slate-200">Aucune photo trouvée pour « ${esc(rawQuery)} »</p>
        <p class="text-xs text-slate-400">Essayez un autre numéro de bus (ex : 5257, 6203), une ligne, un modèle ou un nom de photographe.</p>
        <button type="button" onclick="clearGallerySearch()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer">
          Réinitialiser la recherche
        </button>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  container.innerHTML = publishedPhotos.map(rawPhoto => {
    const photo = typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(rawPhoto) : rawPhoto;
    const loc = photo.displayLocation || photo.location || '';
    const showLine = !!photo.showLineInGallery;
    const lineBadge = (showLine && photo.line && typeof resolvePhotoLineBadgeHtml === 'function')
      ? resolvePhotoLineBadgeHtml(photo.line, photo.network || '', photo.lineBg || '', photo.lineText || '#FFFFFF')
      : '';
    const safeId = String(photo.id || '').replace(/'/g, "\\'");
    return `
    <div class="group relative rounded-2xl overflow-hidden bg-slate-900 aspect-video cursor-pointer shadow-md" onclick="openGalleryPhotoLightbox('${safeId}')">
      <img src="${esc(photo.url)}" alt="${esc(photo.title)}" class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" loading="lazy" decoding="async" onerror="this.src='https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80'" />
      ${(lineBadge || (showLine && photo.network)) ? `
        <div class="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 z-10">
          ${lineBadge}
          ${showLine && photo.network ? `<span class="px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-white text-[10px] font-bold border border-white/20">${esc(photo.network)}</span>` : ''}
        </div>
      ` : ''}
      ${photo.date ? `<span class="absolute top-3 right-3 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-white text-[10px] font-semibold border border-white/15 z-10">${formatDate(photo.date)}</span>` : ''}
      <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent flex flex-col justify-end p-4 pb-8 text-white">
        <span class="text-xs font-bold text-emerald-400 leading-snug drop-shadow">${esc(photo.title)}</span>
        <p class="text-[11px] opacity-85 mt-0.5 truncate">${loc ? esc(loc) + ' • ' : ''}Photo : ${esc(photo.author || 'Inconnu')}</p>
        ${photo.info ? `<p class="text-[10px] text-white/75 mt-0.5 line-clamp-1">${esc(photo.info)}</p>` : ''}
      </div>
      ${photo.author ? `<span class="photo-copyright-watermark pointer-events-none select-none">&copy; ${esc(photo.author)}</span>` : ''}
    </div>
  `;
  }).join('');
  if (typeof refreshCurrentHeroBanner === 'function') refreshCurrentHeroBanner();
  lucide.createIcons();
}

/* --- TEAM & USERS DYNAMIC SYNC MODULE --- */
async function loadTeam() {
  if (typeof getPublicTeamMembers === 'function') {
    teamData = await getPublicTeamMembers();
  } else if (typeof getAdminAccounts === 'function') {
    const raw = await getAdminAccounts();
    teamData = Array.isArray(raw) ? raw.map(m => ({ displayName: m.displayName, role: m.role, bio: m.bio })) : [];
  } else {
    teamData = [];
  }
  renderTeam();
}

function renderTeam() {
  const container = document.getElementById('team-container');
  const countEl = document.getElementById('team-members-count');
  if (!container) return;

  if (!teamData || teamData.length === 0) {
    teamData = [
      { displayName: 'Nolhanbj', role: 'Super Administrateur & Développeur Web', bio: 'Conception intégrale du portail TC Normandie, architecture technique et intégration.' },
      { displayName: 'Alexs_14', role: 'Gestionnaire Flotte & Infos Réseau', bio: 'Relevés d\'état de parc, actualités des livraisons et prises de vue terrain.' },
      { displayName: 'Alexis', role: 'Photographe Spotteur & Veille', bio: 'Photothèque haute définition et suivi des affectations de bus en Normandie.' }
    ];
  }

  if (countEl) {
    countEl.textContent = `${teamData.length} membre${teamData.length > 1 ? 's' : ''} actif${teamData.length > 1 ? 's' : ''}`;
  }

  const colors = [
    'from-emerald-600 to-teal-500',
    'from-blue-600 to-cyan-500',
    'from-sky-600 to-indigo-500',
    'from-amber-600 to-orange-500',
    'from-purple-600 to-pink-500'
  ];

  const esc = (s) => typeof escapeNewsHtml === 'function' ? escapeNewsHtml(s) : String(s || '');

  container.innerHTML = teamData.map((member, idx) => {
    const colorGradient = colors[idx % colors.length];
    const displayName = member.displayName || 'Membre Équipe';
    const initial = displayName.charAt(0).toUpperCase();
    const bio = member.bio || `Membre de l'équipe d'administration et de gestion du site TC Normandie.`;

    return `
      <div class="p-5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700/80 text-center space-y-2.5 transition hover:shadow-md">
        <div class="w-14 h-14 rounded-2xl bg-gradient-to-tr ${colorGradient} text-white font-black text-xl flex items-center justify-center mx-auto shadow-md">
          ${esc(initial)}
        </div>
        <div>
          <h4 class="font-bold text-slate-900 dark:text-white text-base">${esc(displayName)}</h4>
          <span class="inline-block px-2.5 py-0.5 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold rounded-lg mt-1 border border-emerald-300/30">
            ${esc(member.role || 'Membre Équipe')}
          </span>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">${esc(bio)}</p>
      </div>
    `;
  }).join('');

  if (typeof refreshCurrentHeroBanner === 'function') refreshCurrentHeroBanner();
  lucide.createIcons();
}

/* --- LIGHTBOX PHOTO VIEWER --- */
function findVehicleForLightboxPhoto(src, options = {}) {
  if (typeof fleetData === 'undefined' || !Array.isArray(fleetData) || fleetData.length === 0) return null;
  if (options.vehicleId) {
    const byId = fleetData.find(v => v && (v.id === options.vehicleId || v.number === options.vehicleId));
    if (byId) return byId;
  }
  const cleanSrc = String(src || '').trim();
  if (cleanSrc && typeof getVehicleGalleryItems === 'function') {
    const byPhoto = fleetData.find(v => {
      if (!v) return false;
      if (v.photo && v.photo.trim() === cleanSrc) return true;
      const items = getVehicleGalleryItems(v);
      return Array.isArray(items) && items.some(it => it && String(it.url || '').trim() === cleanSrc);
    });
    if (byPhoto) return byPhoto;
  }
  const searchText = `${options.title || ''} ${options.caption || ''}`;
  const numMatch = searchText.match(/(?:N°|No|Rame)\s*([A-Za-z0-9-]+)/i);
  if (numMatch) {
    const numTarget = numMatch[1].trim().toLowerCase();
    const netHint = String(options.network || '').trim().toLowerCase();
    const candidates = fleetData.filter(v => v && String(v.number || '').trim().toLowerCase() === numTarget);
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1 && netHint) {
      return candidates.find(v => String(v.network || '').toLowerCase().includes(netHint)) || candidates[0];
    }
  }
  return null;
}

function inferLineFromLightboxText(text) {
  const s = String(text || '');
  const explicit = s.match(/\b(?:Liane|Ligne)\s+([0-9]+[A-Za-z]*)\b/i);
  if (explicit) return explicit[1].toUpperCase();
  const tram = s.match(/\b(T[1-3])\b/);
  if (tram) return tram[1].toUpperCase();
  return '';
}

function openLightbox(src, caption, options = {}) {
  const lightbox = document.getElementById('lightbox-modal');
  const img = document.getElementById('lightbox-image');
  const cap = document.getElementById('lightbox-caption');
  const wm = document.getElementById('lightbox-watermark');
  const metaEl = document.getElementById('lightbox-meta');
  const actionEl = document.getElementById('lightbox-action');
  const detailsEl = document.getElementById('lightbox-details');
  const infoEl = document.getElementById('lightbox-info');
  if (!lightbox || !img) return;

  const esc = (s) => typeof escapeNewsHtml === 'function' ? escapeNewsHtml(s) : String(s || '');

  img.src = src;
  const displayTitle = (options && options.title) ? String(options.title).trim() : '';
  if (cap) cap.textContent = displayTitle || caption || '';

  let author = options && options.author ? String(options.author).trim() : '';
  if (!author && caption) {
    const m = String(caption).match(/(?:Photo\s*(?:par|:)\s*|©\s*)([^•|\n]+)$/i);
    if (m) author = m[1].trim();
  }
  if (wm) {
    if (author) {
      wm.innerHTML = `&copy; ${esc(author)}`;
      wm.classList.remove('hidden');
    } else {
      wm.innerHTML = '';
      wm.classList.add('hidden');
    }
  }

  const matchedVehicle = findVehicleForLightboxPhoto(src, { ...options, caption });
  const networkVal = (options && options.network ? String(options.network).trim() : '') || (matchedVehicle && matchedVehicle.network ? String(matchedVehicle.network).trim() : '');
  const lineVal = (options && options.line ? String(options.line).trim() : '') || inferLineFromLightboxText(`${options.title || ''} ${options.location || ''} ${options.info || ''} ${caption || ''}`);
  const firstLineToken = lineVal ? lineVal.split(/[,/]+/)[0].trim() : '';
  const matchedLine = (firstLineToken && typeof findMatchingLineObj === 'function')
    ? findMatchingLineObj(firstLineToken, networkVal)
    : null;

  if (metaEl) {
    const parts = [];
    if (networkVal) {
      parts.push(`<span class="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px] font-bold border border-white/10">${esc(networkVal)}</span>`);
    }
    if (lineVal && typeof resolvePhotoLineBadgeHtml === 'function') {
      const badge = resolvePhotoLineBadgeHtml(lineVal, networkVal, options.lineBg || '', options.lineText || '#FFFFFF');
      if (matchedLine) {
        const safeLineId = String(matchedLine.id || '').replace(/'/g, "\\'");
        parts.push(`<button type="button" onclick="closeLightbox(); if(typeof switchTab==='function') switchTab('lines', false); if(typeof openLineModal==='function') openLineModal('${safeLineId}');" class="inline-flex items-center gap-1.5 text-[11px] font-bold text-white hover:opacity-85 transition cursor-pointer" title="Voir le plan de la ligne">${badge}<i data-lucide="external-link" class="w-3 h-3 text-slate-400"></i></button>`);
      } else {
        parts.push(`<span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-white">${badge}</span>`);
      }
    }
    metaEl.innerHTML = parts.join('');
    metaEl.classList.toggle('hidden', parts.length === 0);
  }

  if (actionEl) {
    if (matchedVehicle) {
      const safeVehId = String(matchedVehicle.id || matchedVehicle.number || '').replace(/'/g, "\\'");
      actionEl.innerHTML = `
        <button type="button" onclick="closeLightbox(); if(typeof switchTab==='function') switchTab('fleet', false); if(typeof openVehicleModal==='function') openVehicleModal('${safeVehId}');" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-lg shadow-emerald-600/25 transition cursor-pointer whitespace-nowrap" title="Ouvrir la fiche du véhicule">
          <i data-lucide="bus" class="w-3.5 h-3.5"></i>
          <span>Voir la fiche N°${esc(matchedVehicle.number)}</span>
          <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
        </button>
      `;
      actionEl.classList.remove('hidden');
    } else {
      actionEl.innerHTML = '';
      actionEl.classList.add('hidden');
    }
  }

  if (detailsEl) {
    const detailItems = [];
    const locVal = options && options.location ? String(options.location).trim() : '';
    const locDuplicatesLine = locVal && lineVal && locVal.toLowerCase().includes(lineVal.toLowerCase()) && (!networkVal || locVal.toLowerCase().includes(networkVal.toLowerCase()));
    if (locVal && !locDuplicatesLine) {
      detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="map-pin" class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0"></i><span>${esc(locVal)}</span></span>`);
    }
    if (options && options.date) {
      detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="calendar" class="w-3.5 h-3.5 text-slate-400 flex-shrink-0"></i><span>${formatDate(options.date)}</span></span>`);
    }
    if (author) {
      detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="camera" class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0"></i><span>${esc(author)}</span></span>`);
    }
    if (matchedVehicle && matchedVehicle.livery) {
      detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="palette" class="w-3.5 h-3.5 text-amber-300 flex-shrink-0"></i><span>${esc(matchedVehicle.livery)}</span></span>`);
    }
    if (matchedVehicle && matchedVehicle.operator) {
      detailItems.push(`<span class="inline-flex items-center gap-1.5"><i data-lucide="building-2" class="w-3.5 h-3.5 text-sky-300 flex-shrink-0"></i><span>${esc(matchedVehicle.operator)}</span></span>`);
    }
    detailsEl.innerHTML = detailItems.join('');
    detailsEl.classList.toggle('hidden', detailItems.length === 0);
  }

  if (infoEl) {
    const infoTxt = options && options.info ? String(options.info).trim() : '';
    if (infoTxt) {
      const looksLikePlace = infoTxt.length <= 50 && !/[.!?;\n]/.test(infoTxt) && !/lieu/i.test(infoTxt);
      if (looksLikePlace) {
        infoEl.innerHTML = `<span class="inline-flex items-center gap-1.5"><i data-lucide="map-pin" class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0"></i><span><strong class="text-white font-bold">Lieu de prise de la photo :</strong> ${esc(infoTxt)}</span></span>`;
      } else {
        infoEl.textContent = infoTxt;
      }
      infoEl.classList.remove('hidden');
    } else {
      infoEl.innerHTML = '';
      infoEl.classList.add('hidden');
    }
  }

  lightbox.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [lightbox] });
}

function closeLightbox() {
  const lightbox = document.getElementById('lightbox-modal');
  if (lightbox) lightbox.classList.add('hidden');
  document.body.classList.remove('overflow-hidden');
}

/* --- SHORTCUT HELPERS FOR ADMIN --- */
/* --- COMMUNITY PHOTO PROPOSAL MODAL --- */
function getMyPhotoProposalIds() {
  try {
    const raw = localStorage.getItem('histo14_my_photo_proposals');
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function saveMyPhotoProposalId(id) {
  if (!id) return;
  try {
    const ids = getMyPhotoProposalIds().filter(x => x !== id);
    ids.unshift(id);
    localStorage.setItem('histo14_my_photo_proposals', JSON.stringify(ids.slice(0, 30)));
  } catch (e) {}
}

function renderMyPhotoProposals() {
  const section = document.getElementById('my-photo-proposals-section');
  const listEl = document.getElementById('my-photo-proposals-list');
  if (!section || !listEl) return;

  const myIds = getMyPhotoProposalIds();
  if (myIds.length === 0) {
    section.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }

  const allPhotos = (Array.isArray(galleryData) ? galleryData : []).map(raw =>
    typeof hydrateGalleryPhoto === 'function' ? hydrateGalleryPhoto(raw) : raw
  );
  const mine = myIds.map(id => allPhotos.find(p => p && p.id === id)).filter(Boolean);

  if (mine.length === 0) {
    section.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }

  const esc = (s) => typeof escapeNewsHtml === 'function' ? escapeNewsHtml(s) : String(s || '');
  listEl.innerHTML = mine.map(p => {
    const isPending = p.status === 'pending';
    const isRejected = p.status === 'rejected';
    const badgeHtml = isPending
      ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold">En attente</span>`
      : isRejected
        ? `<span class="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 text-[10px] font-extrabold">Refusée</span>`
        : `<span class="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">Validée</span>`;
    const matchedVeh = (!isPending && !isRejected && p.vehicleNumber && typeof fleetData !== 'undefined' && Array.isArray(fleetData))
      ? fleetData.find(v => v && String(v.number || '').trim().toLowerCase() === String(p.vehicleNumber).trim().toLowerCase())
      : null;
    const safeVehId = matchedVeh ? String(matchedVeh.id || matchedVeh.number || '').replace(/'/g, "\\'") : '';
    return `
      <div class="flex items-start gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
        <div class="w-20 aspect-video rounded-lg overflow-hidden bg-slate-900 flex-shrink-0">
          <img src="${esc(p.url)}" alt="${esc(p.title)}" class="w-full h-full object-cover" />
        </div>
        <div class="flex-1 min-w-0 text-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-slate-900 dark:text-white truncate">${esc(p.title || (p.vehicleNumber ? 'Véhicule N°' + p.vehicleNumber : 'Proposition'))}</span>
            ${badgeHtml}
          </div>
          ${p.date ? `<p class="text-[10px] text-slate-400 mt-0.5">${formatDate(p.date)}</p>` : ''}
          ${isRejected && p.rejectReason ? `<p class="text-[11px] text-red-600 dark:text-red-300 font-semibold mt-1">Motif : ${esc(p.rejectReason)}</p>` : ''}
          ${matchedVeh ? `<button type="button" onclick="closePhotoProposalModal(); if(typeof switchTab==='function') switchTab('fleet', false); if(typeof openVehicleModal==='function') openVehicleModal('${safeVehId}');" class="mt-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1">Voir la fiche N°${esc(matchedVeh.number)} →</button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  section.classList.remove('hidden');
}

function openPhotoProposalModal() {
  const modal = document.getElementById('photo-proposal-modal');
  if (!modal) return;
  const dateInput = document.getElementById('prop-photo-date');
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }
  renderMyPhotoProposals();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closePhotoProposalModal() {
  const modal = document.getElementById('photo-proposal-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function previewPhotoProposal(url) {
  const wrap = document.getElementById('prop-photo-preview');
  if (!wrap) return;
  const img = wrap.querySelector('img');
  const clean = String(url || '').trim();
  if (clean && img) {
    img.src = clean;
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }
}

async function handleProposalPhotoFile(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  try {
    let finalDataUrl = '';
    if (typeof compressImageFileToDataUrl === 'function') {
      finalDataUrl = await compressImageFileToDataUrl(file, 1400, 0.84);
    } else {
      finalDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    const urlInput = document.getElementById('prop-photo-url');
    if (typeof uploadImageDataUrlToStorageOrKeep === 'function') {
      finalDataUrl = await uploadImageDataUrlToStorageOrKeep(finalDataUrl, 'proposals');
    }
    if (urlInput) urlInput.value = finalDataUrl;
    previewPhotoProposal(finalDataUrl);
    if (typeof showToast === 'function') showToast('Photo prête à être proposée !');
  } catch (err) {
    console.error('[Proposal] Erreur import photo:', err);
    if (typeof showToast === 'function') showToast('Impossible de lire cette image.', 'alert-triangle');
  }
}

async function handleSubmitPhotoProposal(e) {
  e.preventDefault();
  const btn = document.getElementById('prop-photo-submit-btn');
  const url = (document.getElementById('prop-photo-url')?.value || '').trim();
  const vehicleNumber = (document.getElementById('prop-photo-vehicle')?.value || '').trim();
  const date = (document.getElementById('prop-photo-date')?.value || '').trim();
  const author = (document.getElementById('prop-photo-author')?.value || '').trim();
  const network = (document.getElementById('prop-photo-network')?.value || '').trim();
  const line = (document.getElementById('prop-photo-line')?.value || '').trim();
  const loc = (document.getElementById('prop-photo-loc')?.value || '').trim();
  const info = (document.getElementById('prop-photo-info')?.value || '').trim();

  if (!url) {
    if (typeof showToast === 'function') showToast('Merci d\'importer une photo ou d\'indiquer un lien.', 'alert-triangle');
    return;
  }
  if (!vehicleNumber || !author) {
    if (typeof showToast === 'function') showToast('Le numéro de véhicule et l\'auteur sont obligatoires.', 'alert-triangle');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = 'Envoi en cours...';
  }

  try {
    const matchedVeh = (typeof fleetData !== 'undefined' && Array.isArray(fleetData))
      ? fleetData.find(v => v && String(v.number || '').trim().toLowerCase() === vehicleNumber.toLowerCase())
      : null;
    const autoTitle = matchedVeh
      ? `${matchedVeh.model || matchedVeh.brand || 'Véhicule'} • N°${matchedVeh.number}`
      : `Véhicule N°${vehicleNumber}`;
    const autoNetwork = network || (matchedVeh && matchedVeh.network) || '';

    const packedLocation = typeof serializeGalleryLocationMeta === 'function'
      ? serializeGalleryLocationMeta({
          location: loc,
          network: autoNetwork,
          line,
          info,
          showLineInGallery: false,
          status: 'pending',
          vehicleNumber,
          submittedAt: new Date().toISOString()
        })
      : loc;

    const proposalObj = {
      id: `prop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: autoTitle,
      author,
      location: packedLocation,
      displayLocation: loc,
      network: autoNetwork,
      line,
      lineBg: '',
      lineText: '#FFFFFF',
      info,
      showLineInGallery: false,
      status: 'pending',
      vehicleNumber,
      submittedAt: new Date().toISOString(),
      date: date || new Date().toISOString().split('T')[0],
      url,
      updated_at: new Date().toISOString()
    };

    if (!Array.isArray(galleryData)) galleryData = [];
    galleryData.unshift(proposalObj);
    saveMyPhotoProposalId(proposalObj.id);
    if (typeof cacheAppJsonSafe === 'function') cacheAppJsonSafe('histo14_gallery_data', galleryData);
    if (typeof saveGalleryToSupabase === 'function') {
      await saveGalleryToSupabase(proposalObj);
    }

    document.getElementById('photo-proposal-form')?.reset();
    previewPhotoProposal('');
    closePhotoProposalModal();
    if (typeof showToast === 'function') {
      showToast('Merci ! Votre proposition a été envoyée et sera validée par l\'équipe.', 'check-circle-2');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="send" class="w-3.5 h-3.5"></i> Envoyer ma proposition';
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }
  }
}

let _adminScriptLoadPromise = null;

function ensureAdminLoaded() {
  if (typeof openAdminModal === 'function') return Promise.resolve(true);
  if (_adminScriptLoadPromise) return _adminScriptLoadPromise;

  const btn = document.getElementById('admin-auth-btn');
  const prevHtml = btn ? btn.innerHTML : '';
  if (btn && sessionStorage.getItem('histo14_admin_auth') !== 'true') {
    btn.disabled = true;
    btn.style.opacity = '0.7';
  }

  _adminScriptLoadPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'assets/js/admin.js?v=20261230d';
    s.async = true;
    s.onload = () => {
      if (btn) {
        btn.disabled = false;
        btn.style.opacity = '';
      }
      if (typeof checkPendingPhotoProposalsNotification === 'function') {
        checkPendingPhotoProposalsNotification();
      }
      resolve(true);
    };
    s.onerror = () => {
      _adminScriptLoadPromise = null;
      if (btn) {
        btn.disabled = false;
        btn.style.opacity = '';
        btn.innerHTML = prevHtml;
      }
      if (typeof showToast === 'function') {
        showToast('Impossible de charger le module admin.', 'alert-triangle');
      }
      resolve(false);
    };
    document.body.appendChild(s);
  });
  return _adminScriptLoadPromise;
}

async function openAdminModalLazy() {
  const ok = await ensureAdminLoaded();
  if (ok && typeof openAdminModal === 'function') {
    openAdminModal();
  }
}

async function openAdminModalPhoto() {
  const ok = await ensureAdminLoaded();
  if (ok && typeof openAdminModal === 'function') {
    openAdminModal();
    if (typeof switchAdminTab === 'function') {
      switchAdminTab('photo');
    }
  }
}

async function openAdminModalNews() {
  const ok = await ensureAdminLoaded();
  if (ok && typeof openAdminModal === 'function') {
    openAdminModal();
    if (typeof switchAdminTab === 'function') {
      switchAdminTab('news');
    }
  }
}

/* --- TOAST NOTIFICATIONS --- */
let _appToastTimer = null;

function showToast(message, iconName = null) {
  let toast = document.getElementById('app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.className = 'fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 sm:max-w-md px-4 sm:px-5 py-3 bg-slate-900/95 text-white dark:bg-emerald-600 text-xs sm:text-sm font-semibold rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-2.5 transform translate-y-24 opacity-0 transition-all duration-300 border border-white/10 pointer-events-none';
    document.body.appendChild(toast);
  }

  let raw = String(message || '').trim();
  let resolvedIcon = iconName;
  let iconColor = 'text-emerald-400 dark:text-white';
  if (/^🔄\s*/.test(raw)) {
    raw = raw.replace(/^🔄\s*/, '');
    if (!resolvedIcon) resolvedIcon = 'refresh-cw';
  } else if (/^✅\s*/.test(raw)) {
    raw = raw.replace(/^✅\s*/, '');
    if (!resolvedIcon) resolvedIcon = 'check';
  } else if (/^⚠️\s*/.test(raw)) {
    raw = raw.replace(/^⚠️\s*/, '');
    if (!resolvedIcon) resolvedIcon = 'alert-triangle';
    iconColor = 'text-amber-400 dark:text-amber-200';
  } else if (/^❌\s*/.test(raw)) {
    raw = raw.replace(/^❌\s*/, '');
    if (!resolvedIcon) resolvedIcon = 'x-circle';
    iconColor = 'text-red-400 dark:text-red-200';
  }
  if (!resolvedIcon) resolvedIcon = 'check';

  toast.innerHTML = `<i data-lucide="${resolvedIcon}" class="w-4 h-4 flex-shrink-0 ${iconColor}"></i> <span class="leading-snug">${raw}</span>`;
  if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [toast] });

  toast.classList.remove('translate-y-24', 'opacity-0');
  if (_appToastTimer) clearTimeout(_appToastTimer);
  _appToastTimer = setTimeout(() => {
    toast.classList.add('translate-y-24', 'opacity-0');
  }, 3500);
}

/* --- ONLINE TEAM & COMMUNITY CHAT MODULE --- */
const TEAM_CHAT_STORAGE_KEY = 'histo14_team_chat_v1';
const CHAT_AUTO_HIDE_MS = 3 * 24 * 60 * 60 * 1000; // 3 jours

function escapeChatHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatChatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function getChatMsgResolvedAt(msg) {
  if (!msg || msg.status !== 'Traité') return null;
  return msg.resolvedAt || msg.createdAt || null;
}

function isChatMsgExpired3Days(msg) {
  if (!msg || msg.status !== 'Traité') return false;
  const refIso = getChatMsgResolvedAt(msg);
  if (!refIso) return false;
  const t = new Date(refIso).getTime();
  if (isNaN(t)) return false;
  return (Date.now() - t) >= CHAT_AUTO_HIDE_MS;
}

function isChatMsgVisibleInPublicChat(msg) {
  if (!msg) return false;
  if (msg.archived) return false;
  if (isChatMsgExpired3Days(msg)) return false;
  return true;
}

function formatChatRemainingBeforeHide(msg) {
  if (!msg || msg.status !== 'Traité') return '';
  const refIso = getChatMsgResolvedAt(msg);
  if (!refIso) return '';
  const t = new Date(refIso).getTime();
  if (isNaN(t)) return '';
  const rem = CHAT_AUTO_HIDE_MS - (Date.now() - t);
  if (rem <= 0) return 'Expiré (> 3j)';
  const totalHours = Math.ceil(rem / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) return `masqué dans ${days}j${hours > 0 ? ' ' + hours + 'h' : ''}`;
  return `masqué dans ${hours}h`;
}

function refreshChatAdminViewIfOpen() {
  if (typeof activeAdminTab !== 'undefined' && activeAdminTab === 'chat' && typeof renderAdminModalContent === 'function') {
    const modal = document.getElementById('admin-modal');
    if (modal && !modal.classList.contains('hidden')) {
      renderAdminModalContent();
    }
  }
}

async function loadTeamChat(showFeedback = false) {
  try {
    if (typeof fetchTeamChatFromSupabase === 'function') {
      const sbMsgs = await fetchTeamChatFromSupabase();
      if (Array.isArray(sbMsgs)) {
        teamChatData = sbMsgs;
        renderTeamChat();
        refreshChatAdminViewIfOpen();
        cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
        if (showFeedback) showToast('Chat actualisé !');
        return;
      }
    }
  } catch (e) {
    console.warn('[TC Normandie] Supabase chat indisponible:', e);
  }
  try {
    const saved = localStorage.getItem(TEAM_CHAT_STORAGE_KEY);
    teamChatData = saved ? JSON.parse(saved) : [];
  } catch (e) {
    teamChatData = [];
  }
  renderTeamChat();
  refreshChatAdminViewIfOpen();
  if (showFeedback) showToast('Chat actualisé.');
}

function setTeamChatFilter(category, btnEl) {
  activeChatFilter = category;
  document.querySelectorAll('.chat-filter-btn').forEach(b => {
    b.classList.remove('bg-emerald-600', 'text-white');
    b.classList.add('bg-white', 'dark:bg-slate-900', 'text-slate-600', 'dark:text-slate-300');
  });
  if (btnEl) {
    btnEl.classList.add('bg-emerald-600', 'text-white');
    btnEl.classList.remove('bg-white', 'dark:bg-slate-900', 'text-slate-600', 'dark:text-slate-300');
  }
  renderTeamChat();
}

function renderTeamChat() {
  const container = document.getElementById('team-chat-messages');
  if (!container) return;

  const authorInput = document.getElementById('chat-author');
  if (authorInput && !authorInput.value && typeof isAdminAuthenticated === 'function' && isAdminAuthenticated()) {
    authorInput.value = typeof getAdminUsername === 'function' ? getAdminUsername() : '';
  }

  const list = (teamChatData || []).filter(m =>
    isChatMsgVisibleInPublicChat(m) &&
    (activeChatFilter === 'all' || m.category === activeChatFilter)
  );
  if (list.length === 0) {
    container.innerHTML = `<div class="p-6 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700">Aucun message actif dans cette catégorie pour le moment. Soyez le premier à écrire !</div>`;
    return;
  }

  const isStaff = typeof isAdminAuthenticated === 'function' && isAdminAuthenticated();
  const canPublishPhotos = typeof hasAdminPermission === 'function' && (hasAdminPermission('photo') || hasAdminPermission('vehicle'));

  const catStyle = {
    'Problème site': 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800',
    'Suggestion': 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    'Info véhicule': 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    'Demande photo': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
  };

  container.innerHTML = list.map(m => {
    const badgeCls = catStyle[m.category] || catStyle['Suggestion'];
    const isDone = m.status === 'Traité';
    const remTxt = isDone ? formatChatRemainingBeforeHide(m) : '';
    const safeId = escapeChatHtml(m.id);
    const safeRef = escapeChatHtml(m.vehicleRef || '');
    return `
      <div class="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2 shadow-sm">
        <div class="flex items-start justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="w-7 h-7 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center">
              ${escapeChatHtml((m.author || 'V').charAt(0).toUpperCase())}
            </span>
            <span class="font-bold text-xs text-slate-900 dark:text-white">${escapeChatHtml(m.author)}</span>
            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeCls}">${escapeChatHtml(m.category)}</span>
            ${safeRef ? `
              <button type="button" onclick="openVehicleFromChat('${safeRef.replace(/'/g, "\\'")}')" class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition">
                🚌 ${safeRef}
              </button>
            ` : ''}
          </div>
          <div class="flex items-center gap-1.5">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isDone ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}" ${remTxt ? `title="Effacement automatique du chat public au bout de 3 jours (${remTxt})"` : ''}>
              ${isDone ? `✓ Traité${remTxt ? ` · ${remTxt}` : ''}` : 'Nouveau'}
            </span>
            <span class="text-[10px] text-slate-400 font-mono">${formatChatDateTime(m.createdAt)}</span>
          </div>
        </div>

        <p class="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">${escapeChatHtml(m.message)}</p>

        ${m.photoUrl ? `
          <div class="flex items-center gap-3 pt-1">
            <img src="${escapeChatHtml(m.photoUrl)}" alt="Photo partagée" onclick="openLightbox('${escapeChatHtml(m.photoUrl).replace(/'/g, "\\'")}', '${escapeChatHtml((m.author || '') + ' — ' + (m.vehicleRef || m.category || '')).replace(/'/g, "\\'")}')" class="w-28 h-20 object-cover rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-90 transition" onerror="this.style.display='none'" />
          </div>
        ` : ''}

        ${isStaff ? `
          <div class="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
            ${canPublishPhotos && m.photoUrl && m.vehicleRef ? `
              <button type="button" onclick="publishChatPhotoToVehicle('${safeId}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition">
                Publier sur véhicule / galerie
              </button>
            ` : ''}
            <button type="button" onclick="toggleTeamChatStatus('${safeId}')" class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 text-slate-700 dark:text-slate-200 font-bold transition">
              ${isDone ? 'Rouvrir' : 'Marquer traité ✓'}
            </button>
            <button type="button" onclick="deleteTeamChatMsg('${safeId}')" class="px-2 py-1 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 font-bold transition">
              Supprimer
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  if (typeof refreshCurrentHeroBanner === 'function') refreshCurrentHeroBanner();
  lucide.createIcons();
}

async function handleChatPhotoUpload(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  try {
    if (typeof compressImageFileToDataUrl === 'function') {
      const dataUrl = await compressImageFileToDataUrl(file, 1000, 0.78);
      const urlInput = document.getElementById('chat-photo-url');
      if (urlInput) urlInput.value = dataUrl;
      showToast('Photo prête à être envoyée dans le chat !');
    }
  } catch (err) {
    alert('Impossible de lire cette image.');
  }
}

async function handleSendTeamChat(e) {
  e.preventDefault();
  const author = document.getElementById('chat-author')?.value.trim();
  const category = document.getElementById('chat-category')?.value || 'Suggestion';
  const vehicleRef = document.getElementById('chat-vehicle')?.value.trim() || '';
  const photoUrl = document.getElementById('chat-photo-url')?.value.trim() || '';
  const message = document.getElementById('chat-message')?.value.trim();

  if (!author || !message) return;

  const msgObj = {
    id: `chatmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author,
    category,
    vehicleRef,
    message,
    photoUrl,
    status: 'Nouveau',
    resolvedAt: null,
    archived: false,
    archivedAt: null,
    createdAt: new Date().toISOString()
  };

  teamChatData.unshift(msgObj);
  cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
  renderTeamChat();
  refreshChatAdminViewIfOpen();

  const msgEl = document.getElementById('chat-message');
  const vehEl = document.getElementById('chat-vehicle');
  const photoEl = document.getElementById('chat-photo-url');
  if (msgEl) msgEl.value = '';
  if (vehEl) vehEl.value = '';
  if (photoEl) photoEl.value = '';

  if (typeof saveTeamChatMessageToSupabase === 'function') {
    await saveTeamChatMessageToSupabase(msgObj);
  }
  showToast('Message envoyé dans le chat en ligne !');
}

async function toggleTeamChatStatus(id) {
  if (typeof isAdminAuthenticated !== 'function' || !isAdminAuthenticated()) return;
  const msg = teamChatData.find(m => m.id === id);
  if (!msg) return;
  if (msg.status === 'Traité') {
    msg.status = 'Nouveau';
    msg.resolvedAt = null;
  } else {
    msg.status = 'Traité';
    msg.resolvedAt = new Date().toISOString();
  }
  cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
  renderTeamChat();
  refreshChatAdminViewIfOpen();
  if (typeof saveTeamChatMessageToSupabase === 'function') {
    await saveTeamChatMessageToSupabase(msg);
  }
  showToast(msg.status === 'Traité' ? 'Message marqué traité (masqué du public après 3 jours).' : 'Message rouvert.');
}

async function deleteTeamChatMsg(id) {
  if (typeof isAdminAuthenticated !== 'function' || !isAdminAuthenticated()) return;
  if (!confirm("Effacer ce message du chat public ? (Il restera consultable par l'équipe dans Espace Admin > Chat & Archives)")) return;
  const msg = teamChatData.find(m => m.id === id);
  if (!msg) return;
  msg.archived = true;
  msg.archivedAt = new Date().toISOString();
  cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
  renderTeamChat();
  refreshChatAdminViewIfOpen();
  if (typeof saveTeamChatMessageToSupabase === 'function') {
    await saveTeamChatMessageToSupabase(msg);
  }
  showToast("Message effacé du chat public (conservé dans les archives Admin).");
}

async function restoreTeamChatMsg(id) {
  if (typeof isAdminAuthenticated !== 'function' || !isAdminAuthenticated()) return;
  const msg = teamChatData.find(m => m.id === id);
  if (!msg) return;
  msg.archived = false;
  msg.archivedAt = null;
  if (isChatMsgExpired3Days(msg)) {
    msg.status = 'Nouveau';
    msg.resolvedAt = null;
  }
  cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
  renderTeamChat();
  refreshChatAdminViewIfOpen();
  if (typeof saveTeamChatMessageToSupabase === 'function') {
    await saveTeamChatMessageToSupabase(msg);
  }
  showToast('Message restauré dans le chat public.');
}

async function purgeTeamChatMsg(id) {
  if (typeof isAdminAuthenticated !== 'function' || !isAdminAuthenticated()) return;
  if (!confirm("Supprimer DÉFINITIVEMENT ce message même des archives du personnel ? Cette action est irréversible.")) return;
  teamChatData = teamChatData.filter(m => m.id !== id);
  cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
  renderTeamChat();
  refreshChatAdminViewIfOpen();
  if (typeof deleteTeamChatMessageFromSupabase === 'function') {
    await deleteTeamChatMessageFromSupabase(id);
  }
  showToast('Message supprimé définitivement.');
}

function openVehicleFromChat(ref) {
  if (typeof fleetData === 'undefined' || !Array.isArray(fleetData)) return;
  const clean = String(ref || '').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
  const match = fleetData.find(v => String(v.number || '').toLowerCase() === clean || String(v.id || '').toLowerCase() === clean);
  if (match && typeof openVehicleModal === 'function') {
    switchTab('fleet', false);
    openVehicleModal(match.id);
  }
}

async function publishChatPhotoToVehicle(msgId) {
  if (typeof hasAdminPermission !== 'function' || (!hasAdminPermission('photo') && !hasAdminPermission('vehicle'))) {
    showToast('Droits insuffisants.');
    return;
  }
  const msg = teamChatData.find(m => m.id === msgId);
  if (!msg || !msg.photoUrl) return;
  const cleanNum = String(msg.vehicleRef || '').replace(/[^0-9a-zA-Z_-]/g, '').toLowerCase();
  const vehicle = (typeof fleetData !== 'undefined' ? fleetData : []).find(v =>
    String(v.number || '').toLowerCase() === cleanNum || String(v.id || '').toLowerCase() === cleanNum
  );
  if (!vehicle) {
    showToast(`Véhicule "${msg.vehicleRef}" introuvable dans le parc.`);
    return;
  }

  const today = new Date().toISOString().split('T')[0];
  if (!vehicle.photo || String(vehicle.photo).includes('no-photo-bus-tram.jpg')) {
    vehicle.photo = msg.photoUrl;
    vehicle.photoAuthor = msg.author || 'Contributeur';
  } else {
    if (!Array.isArray(vehicle.history)) vehicle.history = [];
    vehicle.history.push({
      type: 'photo_gallery',
      date: today,
      url: msg.photoUrl,
      author: msg.author || 'Contributeur',
      line: '',
      event: `Photo ajoutée via chat (${msg.author || 'Contributeur'})`
    });
  }
  const editIso = new Date().toISOString();
  vehicle.updated_at = editIso;
  if (!Array.isArray(vehicle.history)) vehicle.history = [];
  vehicle.history = vehicle.history.filter(h => h.type !== 'last_modified');
  vehicle.history.push({ type: 'last_modified', at: editIso });

  cacheAppJsonSafe('histo14_fleet_data', fleetData);
  if (typeof saveVehicleToSupabase === 'function') saveVehicleToSupabase(vehicle);
  if (typeof syncVehiclePhotosToGallery === 'function') {
    syncVehiclePhotosToGallery(vehicle, { line: '', date: today }, [{ url: msg.photoUrl, author: msg.author, line: '', date: today }]);
  }
  msg.status = 'Traité';
  msg.resolvedAt = new Date().toISOString();
  cacheAppJsonSafe(TEAM_CHAT_STORAGE_KEY, teamChatData);
  if (typeof saveTeamChatMessageToSupabase === 'function') await saveTeamChatMessageToSupabase(msg);
  renderTeamChat();
  refreshChatAdminViewIfOpen();
  if (typeof renderFleet === 'function') renderFleet();
  showToast(`Photo publiée sur le véhicule n°${vehicle.number} et dans la Galerie !`);
}

