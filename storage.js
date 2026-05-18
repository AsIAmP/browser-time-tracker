// ============================================================
// storage.js — Beheer van entries en metadata in chrome.storage.local
// ============================================================

const Storage = (() => {
  const ENTRIES_KEY = "entries";
  const META_KEY = "meta";
  const CLIENTS_KEY = "clientCodes";

  // ── Entries ───────────────────────────────────────────────

  async function getAll() {
    return new Promise((resolve) => {
      chrome.storage.local.get(ENTRIES_KEY, (result) => {
        resolve(result[ENTRIES_KEY] || []);
      });
    });
  }

  async function getForDate(dateStr) {
    const all = await getAll();
    return all.filter(e => e.datum === dateStr);
  }

  async function upsert(entry) {
    const all = await getAll();
    const idx = all.findIndex(e => e.bron_id === entry.bron_id);
    if (idx >= 0) {
      all[idx] = { ...all[idx], ...entry };
    } else {
      all.push(entry);
    }
    return new Promise((resolve) => {
      chrome.storage.local.set({ [ENTRIES_KEY]: all }, resolve);
    });
  }

  async function updateClientCode(bronId, clientcode) {
    const all = await getAll();
    const idx = all.findIndex(e => e.bron_id === bronId);
    if (idx >= 0) {
      all[idx].clientcode = clientcode;
      all[idx].review_status = "handmatig";
      return new Promise((resolve) => {
        chrome.storage.local.set({ [ENTRIES_KEY]: all }, resolve);
      });
    }
  }

  async function updateOpmerking(bronId, opmerking) {
    const all = await getAll();
    const idx = all.findIndex(e => e.bron_id === bronId);
    if (idx >= 0) {
      all[idx].opmerking = opmerking;
      return new Promise((resolve) => {
        chrome.storage.local.set({ [ENTRIES_KEY]: all }, resolve);
      });
    }
  }

  async function getPendingReview() {
    const all = await getAll();
    return all.filter(e => e.review_status === "onbekend");
  }

  async function setReviewStatus(bronId, status) {
    const all = await getAll();
    const idx = all.findIndex(e => e.bron_id === bronId);
    if (idx >= 0) {
      all[idx].review_status = status;
      return new Promise((resolve) => {
        chrome.storage.local.set({ [ENTRIES_KEY]: all }, resolve);
      });
    }
  }

  async function getSkippedCount() {
    const all = await getAll();
    return all.filter(e => e.review_status === "uitgesteld").length;
  }

  async function restoreSkipped() {
    const all = await getAll();
    for (const entry of all) {
      if (entry.review_status === "uitgesteld") entry.review_status = "onbekend";
    }
    return new Promise((resolve) => {
      chrome.storage.local.set({ [ENTRIES_KEY]: all }, resolve);
    });
  }

  // Verwijder entries ouder dan STORAGE_RETENTION_DAYS
  async function pruneOld() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - CONFIG.STORAGE_RETENTION_DAYS);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    const all = await getAll();
    const pruned = all.filter(e => (e.datum || "") >= cutoffStr);
    return new Promise((resolve) => {
      chrome.storage.local.set({ [ENTRIES_KEY]: pruned }, resolve);
    });
  }

  // ── Meta (export-tracking) ────────────────────────────────

  async function getMeta() {
    return new Promise((resolve) => {
      chrome.storage.local.get(META_KEY, (result) => {
        resolve(result[META_KEY] || {});
      });
    });
  }

  async function setMeta(updates) {
    const meta = await getMeta();
    return new Promise((resolve) => {
      chrome.storage.local.set({ [META_KEY]: { ...meta, ...updates } }, resolve);
    });
  }

  // ── Clientcodes ───────────────────────────────────────────

  async function getClientCodes() {
    return new Promise((resolve) => {
      chrome.storage.local.get(CLIENTS_KEY, (result) => {
        resolve(result[CLIENTS_KEY] || []);
      });
    });
  }

  async function saveClientCodes(codes) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [CLIENTS_KEY]: codes }, resolve);
    });
  }

  async function addClientCode(code) {
    const codes = await getClientCodes();
    const normalized = code.trim().toUpperCase();
    if (!codes.includes(normalized)) {
      codes.push(normalized);
      codes.sort();
      await saveClientCodes(codes);
    }
  }

  async function removeClientCode(code) {
    const codes = await getClientCodes();
    const normalized = code.trim().toUpperCase();
    await saveClientCodes(codes.filter(c => c !== normalized));
  }

  // ── Titelmap ──────────────────────────────────────────────

  async function getTitleMapping() {
    return new Promise((resolve) => {
      chrome.storage.local.get("titleMapping", (result) => {
        resolve(result.titleMapping || {});
      });
    });
  }

  const TITLE_MAPPING_MAX = 200;

  async function saveTitleMapping(title, clientcode) {
    const mapping = await getTitleMapping();
    mapping[title] = clientcode;
    // Begrens de map: verwijder oudste entries als de limiet is bereikt
    const keys = Object.keys(mapping);
    if (keys.length > TITLE_MAPPING_MAX) {
      keys.slice(0, keys.length - TITLE_MAPPING_MAX).forEach(k => delete mapping[k]);
    }
    return new Promise((resolve) => {
      chrome.storage.local.set({ titleMapping: mapping }, resolve);
    });
  }

  return {
    getAll, getForDate, upsert, updateClientCode, updateOpmerking,
    getPendingReview, setReviewStatus, getSkippedCount, restoreSkipped, pruneOld,
    getMeta, setMeta,
    getClientCodes, saveClientCodes, addClientCode, removeClientCode,
    getTitleMapping, saveTitleMapping
  };
})();
