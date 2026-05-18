// ============================================================
// background.js — Service worker v2.15.0
// ============================================================

importScripts("config.js", "storage.js", "filters.js", "export.js");

// ── State ────────────────────────────────────────────────────

const EMPTY_TAB = {
  tabId: null, url: null, title: null,
  startTime: null, activeDurationMs: 0, activeStretchStart: null,
  bron_id: null, clientcode: null, omschrijving: null,
  review_status: null, isIdle: false, idleStartTime: null
};

let activeTab = { ...EMPTY_TAB };
let cachedFilters = [];
let cachedClientCodes = [];
let cachedWindowCodes = {}; // windowId → clientcode
let pendingTabId = null; // Tab is actief maar URL nog niet geladen

// ── Init-promise: alle handlers wachten hierop ───────────────
// Garandeert dat cachedFilters/cachedClientCodes geladen zijn
// voordat een event wordt verwerkt, ook als de SW slaapt en
// weer wakker wordt.

let initResolve;
const initPromise = new Promise(r => { initResolve = r; });

async function initialize() {
  try {
    cachedFilters = await Filters.getAll();
    cachedClientCodes = await Storage.getClientCodes();
    cachedWindowCodes = await new Promise(r =>
      chrome.storage.local.get("windowCodes", ({ windowCodes }) => r(windowCodes || {}))
    );
    await Storage.pruneOld();

    // Herstel activeTab uit storage (in-memory state verloren bij sleep)
    const stored = await new Promise(r =>
      chrome.storage.local.get("activeTab", ({ activeTab }) => r(activeTab))
    );
    if (stored && stored.url) {
      activeTab = stored;
      // Herstart de actieve stretch als we niet idle waren
      if (!activeTab.isIdle && activeTab.activeStretchStart) {
        // Stretch liep door tijdens sleep — laat hem doorlopen
      }
    } else {
      // Zoek actieve tab in alle normale browservensters (popup/devtools overslaan)
      try {
        const wins = await chrome.windows.getAll({ windowTypes: ["normal"] });
        for (const win of wins) {
          const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
          trLog(`initialize: checking win=${win.id} tab url="${tab?.url}"`);
          if (tab && tab.url && !Filters.isFilteredSync(tab.url, cachedFilters)) {
            await activateTab(tab.id, tab.url, tab.title);
            break;
          }
        }
      } catch (e) { console.error("initialize tab detect:", e); }
    }
  } catch (e) {
    console.error("Init fout:", e);
  } finally {
    initResolve(); // Altijd resolven zodat handlers niet blijven wachten
  }
}

// ── Hulpfuncties ─────────────────────────────────────────────

function formatTime(date) { return date.toTimeString().slice(0, 5); }
function formatDate(date) { return date.toISOString().slice(0, 10); }
function generateId() { return "U-" + crypto.randomUUID().slice(0, 8); }

function activeDurationHours() {
  let ms = activeTab.activeDurationMs || 0;
  if (!activeTab.isIdle && activeTab.activeStretchStart) {
    ms += Date.now() - activeTab.activeStretchStart;
  }
  return Math.round((ms / 3600000) * 100) / 100;
}

function sanitizeUrl(url) {
  try {
    const u = new URL(url);
    const isGoogle = ["docs.google.com", "drive.google.com", "sheets.google.com",
      "slides.google.com"].some(d => u.hostname.includes(d));
    return isGoogle ? u.origin + u.pathname + u.search : u.origin + u.pathname;
  } catch (e) { return url; }
}

// [suffix, afkorting] — afkorting wordt achter de titel gezet als " · XX"
const TITLE_SUFFIXES = [
  [" - Google Documenten", "GD"],
  [" - Google Docs",       "GD"],
  [" - Google Spreadsheets", "GS"],
  [" - Google Sheets",    "GS"],
  [" - Google Presentaties", "GP"],
  [" - Google Slides",    "GP"],
  [" - Google Drive",     "GDrive"],
  [" - Google Forms",     "GF"],
  [" - NotebookLM",       "NB"],
];

function cleanTitle(title) {
  if (!title) return "";
  for (const [suffix, abbr] of TITLE_SUFFIXES) {
    if (title.endsWith(suffix)) {
      const base = title.slice(0, -suffix.length).trim();
      return abbr ? `${base} · ${abbr}` : base;
    }
  }
  return title.trim();
}

// ── Workona-detectie ─────────────────────────────────────────

async function getWorkonaClientCode(windowId) {
  if (!cachedClientCodes.length) return null;
  try {
    const tabs = await chrome.tabs.query({ windowId });
    for (const tab of tabs) {
      if (!tab.url || !tab.url.includes("workona.com")) continue;
      try {
        // Zoek in URL én tabbladtitel (Workona-URLs bevatten een UUID, niet de workspace-naam)
        const full = (decodeURIComponent(tab.url) + " " + (tab.title || "")).toUpperCase();
        for (const len of [5, 4, 3]) {
          for (const code of cachedClientCodes) {
            if (code.length === len && full.includes(code)) return code;
          }
        }
      } catch (e) {}
    }
  } catch (e) {}
  return null;
}

// ── Clientcode-extractie ──────────────────────────────────────

function extractCodeFromName(name) {
  if (!name || !cachedClientCodes.length) return null;
  const base = name.replace(/\.[^/.]+$/, "").trim();
  for (const len of [5, 4, 3]) {
    if (base.length >= len) {
      // Einde: bestandsnamen zoals verslag_LAC.docx
      const fromEnd = base.slice(-len).toUpperCase();
      if (cachedClientCodes.includes(fromEnd)) return fromEnd;
      // Begin: tabbladtitels zoals "LAC BO/IC" of "HULA Behandelplan"
      const fromStart = base.slice(0, len).toUpperCase();
      if (cachedClientCodes.includes(fromStart)) return fromStart;
    }
  }
  return null;
}

async function determineClientCode(url, title) {
  const cleaned = cleanTitle(title);

  // 1. Geleerde titelmap
  try {
    const mapping = await Storage.getTitleMapping();
    if (cleaned && mapping[cleaned]) {
      return { clientcode: mapping[cleaned], omschrijving: cleaned };
    }
  } catch (e) {}

  // 2. URL-pad
  try {
    const seg = decodeURIComponent(
      new URL(url).pathname.split("/").filter(Boolean).pop() || ""
    );
    const code = extractCodeFromName(seg);
    if (code) return { clientcode: code, omschrijving: cleaned || seg };
  } catch (e) {}

  // 3. Paginatitel
  if (cleaned) {
    const code = extractCodeFromName(cleaned);
    if (code) return { clientcode: code, omschrijving: cleaned };
  }

  return { clientcode: null, omschrijving: cleaned || title || "" };
}

// ── Inactiviteit ──────────────────────────────────────────────

const IDLE_THRESHOLD_SECONDS = 300;

chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SECONDS);
chrome.idle.onStateChanged.addListener(async (state) => {
  await initPromise;
  if ((state === "idle" || state === "locked") && !activeTab.isIdle && activeTab.activeStretchStart) {
    activeTab.activeDurationMs += Date.now() - activeTab.activeStretchStart;
    activeTab.activeStretchStart = null;
    activeTab.isIdle = true;
    activeTab.idleStartTime = Date.now();
    chrome.storage.local.set({ activeTab });
  } else if (state === "active" && activeTab.isIdle) {
    activeTab.activeStretchStart = Date.now();
    activeTab.isIdle = false;
    activeTab.idleStartTime = null;
    chrome.storage.local.set({ activeTab });
  }
});

// ── Entry opslaan ─────────────────────────────────────────────

// Diagnostische logging — zichtbaar in SW-console (chrome://extensions → Inspecteren)
function trLog(...args) { console.log("[TR]", ...args); }

async function saveCurrentEntry() {
  if (!activeTab.startTime || !activeTab.url) return;
  const uur = activeDurationHours();
  if (uur * 3600 < CONFIG.MIN_DURATION_SECONDS) return;

  const startDate = new Date(activeTab.startTime);
  const endDate = new Date();
  // Bij daggrens: kap eindtijd op 23:59 zodat datum/tijden consistent blijven
  const crossesMidnight = formatDate(startDate) !== formatDate(endDate);
  const eindtijd = crossesMidnight ? "23:59" : formatTime(endDate);
  await Storage.upsert({
    id: generateId(),
    bron_id: activeTab.bron_id,
    aangemaakt_op: new Date().toISOString(),
    clientcode: activeTab.clientcode || "",
    datum: formatDate(startDate),
    starttijd: formatTime(startDate),
    eindtijd,
    uur,
    omschrijving: activeTab.omschrijving || "",
    type: "tijdverantwoording",
    status: "open",
    url: sanitizeUrl(activeTab.url),
    review_status: activeTab.review_status || "onbekend"
  });
}

// ── Tab activeren ─────────────────────────────────────────────

async function activateTab(tabId, url, title) {
  const filtered = !url || Filters.isFilteredSync(url, cachedFilters);
  trLog(`activateTab tabId=${tabId} url="${url}" filtered=${filtered}`);

  await saveCurrentEntry();

  if (filtered) {
    activeTab = { ...EMPTY_TAB };
    chrome.storage.local.set({ activeTab });
    return;
  }

  let { clientcode, omschrijving } = await determineClientCode(url, title);

  // Venster- en Workona-fallback als geen klantcode gevonden via URL/titel
  let workonaAssigned = false;
  let windowAssigned = false;
  if (!clientcode) {
    try {
      const tab = await chrome.tabs.get(tabId);
      const windowId = tab.windowId;

      // 1. Vensterkoppeling (handmatig ingesteld)
      const windowCode = cachedWindowCodes[windowId];
      if (windowCode) {
        clientcode = windowCode;
        windowAssigned = true;
        if (omschrijving) await Storage.saveTitleMapping(omschrijving, clientcode);
        trLog(`Venster klantcode: ${clientcode} voor "${omschrijving}"`);
      }

      // 2. Workona-fallback (alleen als code nog steeds onbekend; niet opslaan in titleMapping
      //    zodat Workona altijd dynamisch wordt gecheckt)
      if (!clientcode) {
        const workonaCode = await getWorkonaClientCode(windowId);
        if (workonaCode) {
          clientcode = workonaCode;
          workonaAssigned = true;
          trLog(`Workona klantcode: ${clientcode} voor "${omschrijving}"`);
        }
      }
    } catch (e) {}
  }

  let review_status = "onbekend";
  if (clientcode) {
    if (windowAssigned) review_status = "venster";
    else if (workonaAssigned) review_status = "workona";
    else review_status = "ok";
  }

  const now = Date.now();

  activeTab = {
    tabId, url, title,
    startTime: now,
    activeDurationMs: 0,
    activeStretchStart: now,
    bron_id: `AW-${tabId}-${now}`,
    clientcode, omschrijving,
    review_status,
    isIdle: false, idleStartTime: null
  };

  await new Promise(resolve => chrome.storage.local.set({ activeTab }, resolve));

  const overlayMsg = {
    action: "showTrackingOverlay",
    clientcode: activeTab.clientcode,
    omschrijving: activeTab.omschrijving,
    review_status: activeTab.review_status,
    workonaAssigned,
    windowAssigned
  };

  chrome.storage.local.get("overlayEnabled", ({ overlayEnabled }) => {
    if (overlayEnabled === false) return;
    chrome.tabs.sendMessage(tabId, overlayMsg, () => {
      if (chrome.runtime.lastError) {
        // Content script nog niet klaar (nieuwe tab) — retry na 1 seconde
        setTimeout(() => {
          chrome.tabs.sendMessage(tabId, overlayMsg, () => chrome.runtime.lastError);
        }, 1000);
      }
    });
  });

  if (review_status === "onbekend") {
    // Onbekende klant: open extensie popup ook (bovenop de overlay)
    chrome.action.openPopup().catch(() => chrome.runtime.lastError);
  }
}

// ── Chrome event listeners ────────────────────────────────────

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await initPromise;
  pendingTabId = null;
  try {
    const tab = await chrome.tabs.get(tabId);
    trLog(`onActivated tabId=${tabId} url="${tab.url}"`);
    if (!tab.url) {
      // Tab laadt nog — wacht op onUpdated
      await saveCurrentEntry();
      activeTab = { ...EMPTY_TAB };
      chrome.storage.local.set({ activeTab });
      pendingTabId = tabId;
      return;
    }
    await activateTab(tabId, tab.url, tab.title);
  } catch (e) { console.error("onActivated:", e); }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  await initPromise;
  if (changeInfo.status !== "complete") return;
  if (activeTab.tabId === tabId) {
    // Bestaande tab navigeert naar nieuwe URL, of SPA-titelwijziging
    if (!tab.url) return;
    if (tab.url === activeTab.url && tab.title === activeTab.title) return;
    if (tab.url === activeTab.url && tab.title !== activeTab.title) {
      // Zelfde URL, andere titel (SPA of hernoemd document) — update omschrijving in-place
      const cleaned = cleanTitle(tab.title);
      activeTab.title = tab.title;
      activeTab.omschrijving = cleaned || activeTab.omschrijving;
      chrome.storage.local.set({ activeTab });
      trLog(`Titelupdate: "${cleaned}"`);
      return;
    }
    await activateTab(tabId, tab.url, tab.title);
  } else if (pendingTabId === tabId) {
    // Tab die actief werd voordat URL geladen was
    trLog(`onUpdated pending tabId=${tabId} url="${tab.url}"`);
    pendingTabId = null;
    await activateTab(tabId, tab.url, tab.title);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  await initPromise;
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (!tab) return;
    if (tab.id === activeTab.tabId) {
      // Zelfde tab teruggekregen focus — timer loopt door, alleen overlay tonen
      chrome.storage.local.get("overlayEnabled", ({ overlayEnabled }) => {
        if (overlayEnabled === false) return;
        chrome.tabs.sendMessage(tab.id, {
          action: "showTrackingOverlay",
          clientcode: activeTab.clientcode,
          omschrijving: activeTab.omschrijving,
          review_status: activeTab.review_status
        }, () => chrome.runtime.lastError);
      });
    } else {
      await activateTab(tab.id, tab.url, tab.title);
    }
  } catch (e) {}
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await initPromise;
  if (activeTab.tabId !== tabId) return;
  await saveCurrentEntry();
  activeTab = { ...EMPTY_TAB };
  chrome.storage.local.set({ activeTab });
});

chrome.windows.onRemoved.addListener((windowId) => {
  delete cachedWindowCodes[windowId];
  chrome.storage.local.set({ windowCodes: cachedWindowCodes });
});

// ── Alarm ─────────────────────────────────────────────────────

chrome.alarms.create("heartbeat", { periodInMinutes: CONFIG.ALARM_INTERVAL_MINUTES });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  await initPromise;
  if (alarm.name !== "heartbeat") return;
  await saveCurrentEntry();
  await Export.checkAutoExport();
});

// ── Message handlers ──────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    await initPromise;
    try {
      switch (message.action) {
        case "getActiveTab": {
          // Lees uit storage (persistent) en combineer met in-memory state
          const stored = await new Promise(r =>
            chrome.storage.local.get("activeTab", ({ activeTab: s }) => r(s || {}))
          );
          sendResponse({ activeTab: (stored?.url ? stored : activeTab) });
          break;
        }

        case "getClientCodes":
          sendResponse({ codes: cachedClientCodes }); break;

        case "saveClientCodes":
          cachedClientCodes = message.codes;
          await Storage.saveClientCodes(message.codes);
          sendResponse({ ok: true }); break;

        case "getPendingEntries": {
          const pending = await Storage.getPendingReview();
          const mapping = await Storage.getTitleMapping();
          const stillPending = [];
          for (const entry of pending) {
            // Bekende titel automatisch toewijzen — maar nooit handmatig ingestelde entries overschrijven
            if (entry.omschrijving && mapping[entry.omschrijving] && entry.review_status !== "handmatig") {
              await Storage.updateClientCode(entry.bron_id, mapping[entry.omschrijving]);
            } else {
              stillPending.push(entry);
            }
          }
          sendResponse({ entries: stillPending });
          break;
        }

        case "skipEntry":
          await Storage.setReviewStatus(message.bronId, "uitgesteld");
          sendResponse({ ok: true }); break;

        case "getSkippedCount":
          sendResponse({ count: await Storage.getSkippedCount() }); break;

        case "restoreSkipped":
          await Storage.restoreSkipped();
          sendResponse({ ok: true }); break;

        case "updateClientCode":
          await Storage.updateClientCode(message.bronId, message.clientcode);
          // Sync in-memory activeTab zodat de volgende heartbeat-upsert de juiste code bewaart
          if (message.bronId === activeTab.bron_id) {
            activeTab.clientcode = message.clientcode;
            activeTab.review_status = "handmatig";
            chrome.storage.local.set({ activeTab });
          }
          if (activeTab.omschrijving && message.clientcode) {
            await Storage.saveTitleMapping(activeTab.omschrijving, message.clientcode);
          }
          sendResponse({ ok: true }); break;

        case "setClientCodeForActive":
          if (activeTab.bron_id) {
            activeTab.clientcode = message.clientcode;
            activeTab.review_status = "handmatig";
            chrome.storage.local.set({ activeTab });
            await Storage.updateClientCode(activeTab.bron_id, message.clientcode);
            if (activeTab.omschrijving) {
              await Storage.saveTitleMapping(activeTab.omschrijving, message.clientcode);
            }
          }
          sendResponse({ ok: true, omschrijving: activeTab.omschrijving, bron_id: activeTab.bron_id }); break;

        case "getWindowCode":
          sendResponse({ code: cachedWindowCodes[message.windowId] || null }); break;

        case "setWindowCode":
          if (message.windowId) {
            if (message.code) {
              cachedWindowCodes[message.windowId] = message.code;
            } else {
              delete cachedWindowCodes[message.windowId];
            }
            await chrome.storage.local.set({ windowCodes: cachedWindowCodes });
          }
          sendResponse({ ok: true }); break;

        case "getFilters":
          sendResponse({ filters: await Filters.getAll() }); break;

        case "addFilter":
          await Filters.add(message.pattern);
          cachedFilters = await Filters.getAll();
          sendResponse({ ok: true }); break;

        case "removeFilter":
          await Filters.remove(message.pattern);
          cachedFilters = await Filters.getAll();
          sendResponse({ ok: true }); break;

        case "exportToday":
          sendResponse(await Export.exportDate(new Date().toISOString().slice(0, 10), true)); break;

        case "exportDate":
          sendResponse(await Export.exportDate(message.date, true)); break;

        case "getMeta":
          sendResponse({ meta: await Storage.getMeta() }); break;

        case "setOpmerking": {
          const bronId = message.bronId || activeTab.bron_id;
          if (bronId) await Storage.updateOpmerking(bronId, message.opmerking);
          sendResponse({ ok: true }); break;
        }

        case "saveManualEntry": {
          const { clientcode, datum, starttijd, eindtijd, opmerking } = message;
          const start = new Date(`${datum}T${starttijd}`);
          const end = new Date(`${datum}T${eindtijd}`);
          const uur = Math.round((end - start) / 3600000 * 100) / 100;
          await Storage.upsert({
            id: generateId(),
            bron_id: "M-" + crypto.randomUUID().slice(0, 8),
            aangemaakt_op: new Date().toISOString(),
            clientcode,
            datum,
            starttijd,
            eindtijd,
            uur,
            omschrijving: opmerking || "handmatig",
            opmerking: opmerking || "handmatig",
            type: "tijdverantwoording",
            status: "open",
            url: "",
            review_status: "handmatig"
          });
          sendResponse({ ok: true });
          break;
        }

        case "openPopup":
          chrome.action.openPopup().catch(() => chrome.runtime.lastError);
          sendResponse({ ok: true }); break;

        case "learnMapping":
          if (message.omschrijving && message.clientcode) {
            await Storage.saveTitleMapping(message.omschrijving, message.clientcode);
            sendResponse({ ok: true });
          }
          break;

        default:
          sendResponse({ error: "Onbekende actie" });
      }
    } catch (e) {
      console.error("Message handler fout:", e);
      try { sendResponse({ error: e.message }); } catch (_) {}
    }
  })();
  return true;
});

// ── Contextmenu ───────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "add-opmerking",
    title: "Tijdregistratie: voeg opmerking toe",
    contexts: ["page", "selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "add-opmerking") return;
  chrome.tabs.sendMessage(tab.id, {
    action: "showOpmerkingOverlay",
    selectedText: info.selectionText || ""
  });
});

// ── Start ─────────────────────────────────────────────────────

initialize();
