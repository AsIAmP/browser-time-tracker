// ============================================================
// filters.js — URL-filterbeheer
// Een filter is een string die vergeleken wordt met de volledige URL
// (hoofdletterongevoelig). Matcht op deelstring én domeinnaam.
// ============================================================

const Filters = (() => {
  const FILTERS_KEY = "urlFilters";

  // ── Opslag ────────────────────────────────────────────────

  async function getAll() {
    return new Promise((resolve) => {
      chrome.storage.local.get(FILTERS_KEY, (result) => {
        resolve(result[FILTERS_KEY] || getDefaults());
      });
    });
  }

  async function save(filters) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [FILTERS_KEY]: filters }, resolve);
    });
  }

  async function add(pattern) {
    const filters = await getAll();
    const normalized = pattern.trim().toLowerCase();
    if (normalized && !filters.includes(normalized)) {
      filters.push(normalized);
      filters.sort();
      await save(filters);
    }
  }

  async function remove(pattern) {
    const filters = await getAll();
    const normalized = pattern.trim().toLowerCase();
    await save(filters.filter(f => f !== normalized));
  }

  // ── Controleren ───────────────────────────────────────────

  /**
   * Geeft true terug als de URL gefilterd moet worden (niet registreren).
   * Checkt:
   *   1. Hardcoded uitsluitingen (chrome://, about:, etc.)
   *   2. Alle beheerde filterpatronen als deelstring van de volledige URL
   */
  async function isFiltered(url) {
    if (!url) return true;

    // Hardcoded uitsluitingen
    for (const excl of CONFIG.DEFAULT_EXCLUDED_DOMAINS) {
      if (url.startsWith(excl) || url.includes(excl)) return true;
    }

    // Beheerde filterlijst
    const filters = await getAll();
    const urlLower = url.toLowerCase();
    for (const pattern of filters) {
      if (urlLower.includes(pattern)) return true;
    }

    return false;
  }

  // Synchrone versie voor gebruik in service worker met voorgeladen filters
  function isFilteredSync(url, filters) {
    if (!url) return true;
    for (const excl of CONFIG.DEFAULT_EXCLUDED_DOMAINS) {
      if (url.startsWith(excl) || url.includes(excl)) return true;
    }
    const urlLower = url.toLowerCase();
    for (const pattern of filters) {
      if (urlLower.includes(pattern)) return true;
    }
    return false;
  }

  // ── Standaardfilters ──────────────────────────────────────

  function getDefaults() {
    return [
      "mijn.ing.nl",
      "mijn.rabobank.nl",
      "mijn.abnamro.nl",
      "digid.nl",
      "mijnoverheid.nl",
      "belastingdienst.nl",
      "zorgverzekeringslijn.nl"
    ];
  }

  return { getAll, add, remove, isFiltered, isFilteredSync, getDefaults };
})();
