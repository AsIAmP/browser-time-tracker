// ============================================================
// popup.js — Popup UI
// ============================================================

let durationInterval = null;
let currentWindowId = null;
let reviewSortMode = "time";
let reviewChecked = new Set();
let reviewCodes = {};
let reviewEntries = [];

// ── Init ──────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", async () => {
  setupTabs();

  await Promise.all([
    renderActiveTab(),
    renderWindowCode(),
    renderReviewList(),
    renderHandmatigList(),
    renderFilterList(),
    renderClientList(),
    renderExportMeta()
  ]);
  durationInterval = setInterval(updateDuration, 1000);
  setupEventListeners();
  setupManualBooking();
});

// ── Tabs ──────────────────────────────────────────────────────

function setupTabs() {
  document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
      document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById("panel-" + tab.dataset.tab).classList.add("active");
    });
  });
}

// ── Actieve tab ───────────────────────────────────────────────

async function renderActiveTab() {
  // Vraag activeTab op via SW-bericht (wacht op initPromise — lost race condition op).
  // Fallback op storage als SW niet reageert binnen 2 seconden.
  let activeTab, entries;
  try {
    const swResp = await Promise.race([
      msg("getActiveTab"),
      new Promise(r => setTimeout(() => r({}), 2000))
    ]);
    activeTab = swResp.activeTab;
  } catch (e) {}

  if (!activeTab?.url) {
    // Fallback: lees direct uit storage
    const stored = await new Promise(r => chrome.storage.local.get(["activeTab", "entries"], r));
    activeTab = stored.activeTab;
    entries = stored.entries;
  } else {
    const stored = await new Promise(r => chrome.storage.local.get("entries", r));
    entries = stored.entries;
  }

  if (!activeTab || !activeTab.url) {
    document.getElementById("active-title").textContent = "Geen actieve tab";
    document.getElementById("active-url").textContent = "";
    return;
  }

  document.getElementById("active-title").textContent = activeTab.omschrijving || activeTab.title || activeTab.url;
  document.getElementById("active-url").textContent = activeTab.url || "";

  // Laad bestaande opmerking
  const entry = (entries || []).find(e => e.bron_id === activeTab.bron_id);
  if (entry?.opmerking) {
    document.getElementById("active-opmerking").value = entry.opmerking;
  }

  const clientEl = document.getElementById("active-client");
  if (activeTab.clientcode) {
    clientEl.textContent = activeTab.clientcode;
    clientEl.className = "badge badge-green";
  } else {
    clientEl.textContent = "onbekend";
    clientEl.className = "badge badge-orange";
  }

  const idleEl = document.getElementById("active-idle");
  idleEl.style.display = activeTab.isIdle ? "inline-block" : "none";

  // Klikbare badge: dropdown met klantcodes
  clientEl.onclick = (e) => showClientDropdown(e, clientEl);
}

// ── Venster-koppeling ─────────────────────────────────────────

async function renderWindowCode() {
  const tabs = await new Promise(r => chrome.tabs.query({ active: true, currentWindow: true }, r));
  if (tabs[0]) currentWindowId = tabs[0].windowId;

  const el = document.getElementById("window-client");
  const hint = document.getElementById("window-hint");
  if (!currentWindowId || !el) return;

  const { code } = await msg("getWindowCode", { windowId: currentWindowId });

  if (code) {
    el.textContent = code;
    el.className = "badge badge-green";
    hint.textContent = "alle tabs in dit venster";
  } else {
    el.textContent = "—";
    el.className = "badge badge-gray";
    hint.textContent = "geen koppeling";
  }

  el.onclick = (e) => showWindowDropdown(e, el);
}

function positionDropdown(dropdown, rect) {
  if (window.innerHeight - rect.bottom < 220) {
    dropdown.style.bottom = (window.innerHeight - rect.top + 6) + "px";
  } else {
    dropdown.style.top = (rect.bottom + 6) + "px";
  }
}

function showWindowDropdown(e, anchor) {
  document.querySelectorAll(".client-dropdown").forEach(d => d.remove());

  chrome.storage.local.get("clientCodes", ({ clientCodes }) => {
    const codes = clientCodes || [];
    if (!codes.length) { toast("Voeg eerst klantcodes toe via het Klanten-tabblad."); return; }

    const dropdown = document.createElement("div");
    dropdown.className = "client-dropdown";
    const rect = anchor.getBoundingClientRect();
    positionDropdown(dropdown, rect);

    // Zoekveld
    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = "Zoeken…";
    Object.assign(search.style, {
      padding: "7px 10px", border: "none", borderBottom: "1px solid #e5e7eb",
      fontSize: "12px", outline: "none", flexShrink: "0",
    });
    dropdown.appendChild(search);

    const list = document.createElement("div");
    list.style.overflowY = "auto";
    dropdown.appendChild(list);

    async function selectWindowCode(code) {
      dropdown.remove();
      await msg("setWindowCode", { windowId: currentWindowId, code });
      await renderWindowCode();
      toast(code ? `Venster gekoppeld aan ${code}` : "Vensterkoppeling verwijderd.");
    }

    function renderItems(filter) {
      list.innerHTML = "";
      if (!filter) {
        const clearItem = document.createElement("div");
        clearItem.textContent = "— Geen koppeling —";
        clearItem.style.color = "#9ca3af";
        clearItem.tabIndex = 0;
        clearItem.addEventListener("click", () => selectWindowCode(null));
        clearItem.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") selectWindowCode(null);
          else if (ev.key === "ArrowDown") clearItem.nextElementSibling?.focus();
          else if (ev.key === "ArrowUp") search.focus();
          else if (ev.key === "Escape") dropdown.remove();
        });
        list.appendChild(clearItem);
      }
      const filtered = codes.filter(c => !filter || c.toUpperCase().includes(filter.toUpperCase()));
      filtered.forEach(code => {
        const item = document.createElement("div");
        item.textContent = code;
        item.tabIndex = 0;
        item.addEventListener("click", () => selectWindowCode(code));
        item.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") selectWindowCode(code);
          else if (ev.key === "ArrowDown") (item.nextElementSibling || list.firstElementChild)?.focus();
          else if (ev.key === "ArrowUp") (item.previousElementSibling || search).focus();
          else if (ev.key === "Escape") dropdown.remove();
        });
        list.appendChild(item);
      });
      if (filtered.length === 1) list.lastElementChild?.focus();
    }

    search.addEventListener("input", () => renderItems(search.value.trim()));
    search.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") list.firstElementChild?.focus();
      else if (ev.key === "Enter") { const first = list.firstElementChild; if (first) first.click(); }
      else if (ev.key === "Escape") dropdown.remove();
    });

    renderItems("");
    document.body.appendChild(dropdown);
    setTimeout(() => search.focus(), 0);

    setTimeout(() => {
      document.addEventListener("click", function close(ev) {
        if (!dropdown.contains(ev.target)) { dropdown.remove(); document.removeEventListener("click", close); }
      });
    }, 0);
  });
}

function showClientDropdown(e, anchor) {
  document.querySelectorAll(".client-dropdown").forEach(d => d.remove());

  chrome.storage.local.get("clientCodes", ({ clientCodes }) => {
    const codes = clientCodes || [];
    if (!codes.length) { toast("Voeg eerst klantcodes toe via het Klanten-tabblad."); return; }

    const dropdown = document.createElement("div");
    dropdown.className = "client-dropdown";
    const rect = anchor.getBoundingClientRect();
    positionDropdown(dropdown, rect);

    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = "Zoeken…";
    Object.assign(search.style, {
      padding: "7px 10px", border: "none", borderBottom: "1px solid #e5e7eb",
      fontSize: "12px", outline: "none", flexShrink: "0",
    });
    dropdown.appendChild(search);

    const list = document.createElement("div");
    list.style.overflowY = "auto";
    dropdown.appendChild(list);

    async function selectCode(code) {
      dropdown.remove();
      const result = await msg("setClientCodeForActive", { clientcode: code });
      anchor.textContent = code;
      anchor.className = "badge badge-green";
      if (result.bron_id) {
        const reviewItem = document.querySelector(`#review-list [data-bron="${result.bron_id}"]`)?.closest(".review-item");
        if (reviewItem) {
          reviewItem.remove();
          const remaining = document.querySelectorAll("#review-list .review-item").length;
          const badge = document.getElementById("review-badge");
          badge.textContent = remaining;
          if (!remaining) {
            document.getElementById("review-list").innerHTML = '<div class="empty-state">Niets te beoordelen</div>';
            badge.style.display = "none";
          }
        }
      }
      window.close();
    }

    function renderItems(filter) {
      list.innerHTML = "";
      const filtered = codes.filter(c => !filter || c.toUpperCase().includes(filter.toUpperCase()));
      filtered.forEach(code => {
        const item = document.createElement("div");
        item.textContent = code;
        item.tabIndex = 0;
        item.addEventListener("click", () => selectCode(code));
        item.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") selectCode(code);
          else if (ev.key === "ArrowDown") (item.nextElementSibling || list.firstElementChild)?.focus();
          else if (ev.key === "ArrowUp") (item.previousElementSibling || search).focus();
          else if (ev.key === "Escape") dropdown.remove();
        });
        list.appendChild(item);
      });
      if (filtered.length === 1) list.firstElementChild?.focus();
    }

    search.addEventListener("input", () => renderItems(search.value.trim()));
    search.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") list.firstElementChild?.focus();
      else if (ev.key === "Enter") { const first = list.firstElementChild; if (first) first.click(); }
      else if (ev.key === "Escape") dropdown.remove();
    });

    renderItems("");
    document.body.appendChild(dropdown);
    setTimeout(() => search.focus(), 0);

    setTimeout(() => {
      document.addEventListener("click", function close(ev) {
        if (!dropdown.contains(ev.target)) { dropdown.remove(); document.removeEventListener("click", close); }
      });
    }, 0);
  });
}

function updateDuration() {
  chrome.storage.local.get("activeTab", ({ activeTab }) => {
    if (!activeTab || !activeTab.startTime) {
      document.getElementById("active-duration").textContent = "0:00";
      return;
    }
    if (activeTab.isIdle) {
      let label = "gepauzeerd";
      if (activeTab.idleStartTime) {
        const idleMin = Math.floor((Date.now() - activeTab.idleStartTime) / 60000);
        if (idleMin >= 1) label = `gepauzeerd (${idleMin} min inactief)`;
      }
      document.getElementById("active-duration").textContent = label;
      return;
    }
    const ms = (activeTab.activeDurationMs || 0) + (Date.now() - (activeTab.activeStretchStart || Date.now()));
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    document.getElementById("active-duration").textContent =
      `${min}:${String(sec).padStart(2, "0")}`;
  });
}

// ── Review ────────────────────────────────────────────────────

function updateComboBar() {
  const bar = document.getElementById("combo-bar");
  if (!bar) return;
  const visibleChecked = [...reviewChecked].filter(id =>
    document.querySelector(`#review-list .review-check[data-bron="${id}"]`)
  );
  bar.style.display = visibleChecked.length >= 2 ? "block" : "none";
}

async function renderReviewList() {
  const [{ entries }, { count: skippedCount }] = await Promise.all([
    msg("getPendingEntries"),
    msg("getSkippedCount"),
  ]);

  reviewEntries = entries || [];

  const sorted = [...reviewEntries].sort((a, b) =>
    reviewSortMode === "title"
      ? (a.omschrijving || "").localeCompare(b.omschrijving || "")
      : (a.datum + a.starttijd).localeCompare(b.datum + b.starttijd)
  );

  const list = document.getElementById("review-list");
  const badge = document.getElementById("review-badge");

  if (!sorted.length) {
    list.innerHTML = '<div class="empty-state">Niets te beoordelen</div>';
    badge.style.display = "none";
    renderSkippedFooter(list, skippedCount || 0);
    updateComboBar();
    return;
  }

  badge.style.display = "inline";
  badge.textContent = sorted.length;

  const { codes } = await msg("getClientCodes");
  list.innerHTML = "";

  sorted.forEach(entry => {
    const item = document.createElement("div");
    item.className = "review-item";
    const urlShort = (entry.url || "").length > 55
      ? entry.url.slice(0, 52) + "…" : entry.url;
    const currentCode = reviewCodes[entry.bron_id] || "";

    item.innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:8px">
        <input type="checkbox" class="review-check" data-bron="${esc(entry.bron_id)}"
          style="margin-top:4px;flex-shrink:0;cursor:pointer" ${reviewChecked.has(entry.bron_id) ? "checked" : ""} />
        <div style="flex:1;min-width:0">
          <div class="item-title">${esc(entry.omschrijving || "Onbekend")}</div>
          <div class="item-meta">${esc(entry.datum)} · ${esc(entry.starttijd)}–${esc(entry.eindtijd)} · ${esc(entry.uur)} uur</div>
          <div class="item-url">${esc(urlShort)}</div>
          <div class="item-actions">
            <select data-bron="${esc(entry.bron_id)}">
              <option value="">— Kies klant —</option>
              ${(codes || []).map(c => `<option value="${esc(c)}"${c === currentCode ? " selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            <button class="btn-primary btn-save" data-bron="${esc(entry.bron_id)}">Opslaan</button>
            <button class="btn-secondary btn-skip" data-bron="${esc(entry.bron_id)}">Overslaan</button>
          </div>
          <div class="opmerking-row" style="margin-top:6px">
            <input type="text" class="review-opmerking" data-bron="${esc(entry.bron_id)}"
              placeholder="Opmerking (optioneel)…" value="${esc(entry.opmerking || "")}" />
          </div>
        </div>
      </div>
    `;
    list.appendChild(item);
  });

  list.querySelectorAll(".review-check").forEach(cb => {
    cb.addEventListener("change", () => {
      if (cb.checked) reviewChecked.add(cb.dataset.bron);
      else reviewChecked.delete(cb.dataset.bron);
      updateComboBar();
    });
  });

  list.querySelectorAll("select[data-bron]").forEach(sel => {
    sel.addEventListener("change", () => {
      if (sel.value) reviewCodes[sel.dataset.bron] = sel.value;
      else delete reviewCodes[sel.dataset.bron];
    });
  });

  list.querySelectorAll(".btn-save").forEach(btn => {
    btn.addEventListener("click", async () => {
      const bronId = btn.dataset.bron;
      const sel = list.querySelector(`select[data-bron="${bronId}"]`);
      if (!sel?.value) { toast("Kies eerst een klant."); return; }
      const opmerkingEl = list.querySelector(`.review-opmerking[data-bron="${bronId}"]`);
      const opmerking = opmerkingEl ? opmerkingEl.value.trim() : "";
      await msg("updateClientCode", { bronId, clientcode: sel.value });
      if (opmerking) await msg("setOpmerking", { opmerking, bronId });
      reviewChecked.delete(bronId);
      delete reviewCodes[bronId];
      await renderReviewList();
      toast("Opgeslagen.");
    });
  });

  list.querySelectorAll(".btn-skip").forEach(btn => {
    btn.addEventListener("click", async () => {
      const bronId = btn.dataset.bron;
      await msg("skipEntry", { bronId });
      reviewChecked.delete(bronId);
      delete reviewCodes[bronId];
      btn.closest(".review-item").remove();
      const remaining = list.querySelectorAll(".review-item").length;
      badge.textContent = remaining;
      if (!remaining) {
        list.innerHTML = '<div class="empty-state">Niets te beoordelen</div>';
        badge.style.display = "none";
      }
      const { count } = await msg("getSkippedCount");
      renderSkippedFooter(list, count || 0);
      updateComboBar();
    });
  });

  renderSkippedFooter(list, skippedCount || 0);
  updateComboBar();
}

function renderSkippedFooter(list, count) {
  const existing = document.getElementById("review-skipped-footer");
  if (existing) existing.remove();
  if (count <= 0) return;
  const footer = document.createElement("div");
  footer.id = "review-skipped-footer";
  footer.style.cssText = "text-align:center;padding:8px 0 2px;font-size:11px;color:#9ca3af";
  footer.innerHTML = `${count} overgeslagen · <a href="#" id="btn-restore-skipped" style="color:#6b7280;text-decoration:underline">Terugplaatsen</a>`;
  list.appendChild(footer);
  document.getElementById("btn-restore-skipped").addEventListener("click", async (e) => {
    e.preventDefault();
    await msg("restoreSkipped");
    await renderReviewList();
    toast("Overgeslagen entries teruggeplaatst.");
  });
}

// ── Filters ───────────────────────────────────────────────────

async function renderFilterList() {
  const { filters } = await msg("getFilters");
  const listEl = document.getElementById("filter-list");
  listEl.innerHTML = "";

  if (!filters || filters.length === 0) {
    listEl.innerHTML = '<div class="empty-state">Geen filters ingesteld</div>';
    return;
  }

  filters.forEach(pattern => {
    const item = document.createElement("div");
    item.className = "filter-item";
    item.innerHTML = `
      <span class="filter-pattern">${esc(pattern)}</span>
      <button class="btn-remove" data-pattern="${esc(pattern)}" title="Verwijderen">×</button>
    `;
    listEl.appendChild(item);
  });

  listEl.querySelectorAll(".btn-remove").forEach(btn => {
    btn.addEventListener("click", async () => {
      await msg("removeFilter", { pattern: btn.dataset.pattern });
      await renderFilterList();
      toast("Filter verwijderd.");
    });
  });
}

// ── Klanten ───────────────────────────────────────────────────

async function renderClientList() {
  // Lees direct uit storage — niet via background
  const { codes } = await new Promise(resolve =>
    chrome.storage.local.get("clientCodes", ({ clientCodes }) =>
      resolve({ codes: clientCodes || [] })
    )
  );
  const listEl = document.getElementById("client-list");
  listEl.innerHTML = "";

  if (!codes || codes.length === 0) {
    listEl.innerHTML = '<div class="empty-state" style="width:100%">Nog geen klantcodes</div>';
    return;
  }

  codes.forEach(code => {
    const chip = document.createElement("div");
    chip.className = "client-chip";
    chip.innerHTML = `
      ${esc(code)}
      <button class="btn-remove" data-code="${esc(code)}" title="Verwijderen">×</button>
    `;
    listEl.appendChild(chip);
  });

  listEl.querySelectorAll(".btn-remove").forEach(btn => {
    btn.addEventListener("click", async () => {
      const codes = await getClientCodesUpdated(btn.dataset.code, "remove");
      await msg("saveClientCodes", { codes });
      await renderClientList();
      refreshReviewSelects(codes);
    });
  });
}

async function getClientCodesUpdated(code, action) {
  const { codes } = await msg("getClientCodes");
  const normalized = code.trim().toUpperCase();
  if (action === "remove") return (codes || []).filter(c => c !== normalized);
  if (action === "add") {
    const updated = [...new Set([...(codes || []), normalized])].sort();
    return updated;
  }
  return codes || [];
}

// ── Export meta ───────────────────────────────────────────────

async function renderExportMeta() {
  const { meta } = await msg("getMeta");
  const el = document.getElementById("export-meta");
  if (!meta || !meta.lastExportAt) {
    el.textContent = "Nog niet geëxporteerd.";
    return;
  }
  const d = new Date(meta.lastExportAt);
  el.innerHTML = `
    Datum: <strong>${meta.lastExportDate || "—"}</strong><br>
    Bestand: <strong>${meta.lastExportFilename || "—"}.csv</strong><br>
    Tijdstip: <strong>${d.toLocaleString("nl-NL")}</strong><br>
    Locatie: Downloads/${CONFIG.CSV_SUBFOLDER}/
  `;

  // Zet de datum-input op vandaag
  document.getElementById("export-date").value = new Date().toISOString().slice(0, 10);
}

// ── Event listeners ───────────────────────────────────────────

function setupEventListeners() {
  // Extensiepagina openen om te herladen
  document.getElementById("btn-refresh").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://extensions" });
  });

  // Sortering review
  document.getElementById("sort-time").addEventListener("click", () => {
    reviewSortMode = "time";
    document.getElementById("sort-time").className = "btn-primary";
    document.getElementById("sort-title").className = "btn-secondary";
    renderReviewList();
  });
  document.getElementById("sort-title").addEventListener("click", () => {
    reviewSortMode = "title";
    document.getElementById("sort-time").className = "btn-secondary";
    document.getElementById("sort-title").className = "btn-primary";
    renderReviewList();
  });

  // Comboboeking
  document.getElementById("btn-combo").addEventListener("click", async () => {
    const checkedIds = [...reviewChecked].filter(id =>
      document.querySelector(`#review-list .review-check[data-bron="${id}"]`)
    );
    if (checkedIds.length < 2) { toast("Selecteer minimaal 2 entries."); return; }

    const checked = reviewEntries.filter(e => checkedIds.includes(e.bron_id));

    const dates = [...new Set(checked.map(e => e.datum))];
    if (dates.length > 1) { toast("Entries zijn van verschillende datums."); return; }

    const codesUsed = [...new Set(checkedIds.map(id => reviewCodes[id] || "").filter(Boolean))];
    if (codesUsed.length === 0) { toast("Vul bij minimaal 1 entry een klantcode in."); return; }
    if (codesUsed.length > 1) { toast("Klantcodes zijn niet gelijk — gebruik dezelfde code."); return; }
    const code = codesUsed[0];

    const starttijden = checked.map(e => e.starttijd).sort();
    const eindtijden = checked.map(e => e.eindtijd).sort();
    const starttijd = starttijden[0];
    const eindtijd = eindtijden[eindtijden.length - 1];

    for (const e of checked) {
      await msg("updateClientCode", { bronId: e.bron_id, clientcode: code });
    }
    await msg("saveManualEntry", { clientcode: code, datum: dates[0], starttijd, eindtijd, opmerking: "combo" });

    checkedIds.forEach(id => { reviewChecked.delete(id); delete reviewCodes[id]; });
    await renderReviewList();
    await renderHandmatigList();
    toast(`Comboboeking: ${code} ${starttijd}–${eindtijd}`);
  });

  // Toggle overlay
  const toggle = document.getElementById("toggle-overlay");
  chrome.storage.local.get("overlayEnabled", ({ overlayEnabled }) => {
    toggle.checked = overlayEnabled !== false; // standaard aan
  });
  toggle.addEventListener("change", () => {
    chrome.storage.local.set({ overlayEnabled: toggle.checked });
    toast(toggle.checked ? "Melding na tabwissel ingeschakeld." : "Melding uitgeschakeld.");
  });

  // Opmerking actieve tab opslaan
  document.getElementById("btn-save-opmerking").addEventListener("click", async () => {
    const opmerking = document.getElementById("active-opmerking").value.trim();
    await msg("setOpmerking", { opmerking });
    toast(opmerking ? "Opmerking opgeslagen." : "Opmerking gewist.");
  });

  document.getElementById("active-opmerking").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("btn-save-opmerking").click();
  });

  // Export vandaag (header knop)
  document.getElementById("btn-export-now").addEventListener("click", async () => {
    const result = await msg("exportToday");
    if (result?.ok) {
      toast(`Geëxporteerd: ${result.filename}.csv (${result.count} entries)`);
      await renderExportMeta();
    } else {
      toast(result?.reason || "Export mislukt.");
    }
  });

  // Export specifieke datum
  document.getElementById("btn-export-date").addEventListener("click", async () => {
    const date = document.getElementById("export-date").value;
    if (!date) { toast("Kies een datum."); return; }
    const result = await msg("exportDate", { date });
    if (result?.ok) {
      toast(`Geëxporteerd: ${result.filename}.csv (${result.count} entries)`);
      await renderExportMeta();
    } else {
      toast(result?.reason || "Export mislukt.");
    }
  });

  // Download documentatie
  document.getElementById("btn-download-docs").addEventListener("click", () => {
    chrome.downloads.download({
      url: chrome.runtime.getURL("CSV_FORMAAT.md"),
      filename: "CSV_FORMAAT.md",
      saveAs: false
    });
    toast("CSV_FORMAAT.md gedownload.");
  });

  // Filter toevoegen
  document.getElementById("btn-add-filter").addEventListener("click", async () => {
    const input = document.getElementById("filter-input");
    const pattern = input.value.trim();
    if (!pattern) return;
    await msg("addFilter", { pattern });
    input.value = "";
    await renderFilterList();
    toast(`Filter toegevoegd: ${pattern}`);
  });

  document.getElementById("filter-input").addEventListener("keydown", async (e) => {
    if (e.key === "Enter") document.getElementById("btn-add-filter").click();
  });

  // Klant toevoegen
  document.getElementById("btn-add-client").addEventListener("click", async () => {
    const input = document.getElementById("client-input");
    const code = input.value.trim().toUpperCase();
    if (!code) return;
    const codes = await getClientCodesUpdated(code, "add");
    await msg("saveClientCodes", { codes });
    input.value = "";
    await renderClientList();
    refreshReviewSelects(codes);
    toast(`Klantcode toegevoegd: ${code}`);
  });

  document.getElementById("client-input").addEventListener("keydown", async (e) => {
    if (e.key === "Enter") document.getElementById("btn-add-client").click();
  });
}

async function renderHandmatigList() {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  const { entries } = await new Promise(r => chrome.storage.local.get("entries", r));
  const relevant = (entries || [])
    .filter(e => (e.bron_id || "").startsWith("M-"))
    .filter(e => e.datum === today || e.datum === yesterday)
    .sort((a, b) => a.datum !== b.datum
      ? b.datum.localeCompare(a.datum)
      : a.starttijd.localeCompare(b.starttijd));

  const el = document.getElementById("handmatig-list");
  if (!relevant.length) {
    el.innerHTML = '<div class="empty-state">Geen handmatige boekingen</div>';
    return;
  }

  el.innerHTML = "";
  let lastDatum = null;
  relevant.forEach(e => {
    if (e.datum !== lastDatum) {
      const hdr = document.createElement("div");
      hdr.style.cssText = "font-size:10px;font-weight:600;color:#9ca3af;margin:6px 0 3px;text-transform:uppercase";
      hdr.textContent = e.datum === today ? "Vandaag" : "Gisteren";
      el.appendChild(hdr);
      lastDatum = e.datum;
    }
    const row = document.createElement("div");
    row.style.cssText = "display:flex;justify-content:space-between;align-items:baseline;padding:3px 0;border-bottom:1px solid #f3f4f6;font-size:12px";
    const label = document.createElement("span");
    label.style.cssText = "color:#374151;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:8px";
    label.title = e.omschrijving || e.opmerking || "";
    label.textContent = `${e.clientcode}  ${e.starttijd}–${e.eindtijd}`;
    if (e.opmerking && e.opmerking !== "handmatig") {
      label.textContent += `  · ${e.opmerking}`;
    }
    const uur = document.createElement("span");
    uur.style.cssText = "color:#6b7280;white-space:nowrap;font-size:11px";
    uur.textContent = `${e.uur}u`;
    row.appendChild(label);
    row.appendChild(uur);
    el.appendChild(row);
  });
}

const DAY_LABELS = ["zo", "ma", "di", "wo", "do", "vr", "za"];

function timeToMinutes(timeStr) {
  const [h, m] = (timeStr || "00:00").split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(total) {
  const clamped = Math.max(0, Math.min(23 * 60 + 54, total));
  const snapped = Math.round(clamped / 6) * 6;
  return `${String(Math.floor(snapped / 60)).padStart(2, "0")}:${String(snapped % 60).padStart(2, "0")}`;
}

function addWheelStep(input) {
  input.addEventListener("wheel", (e) => {
    e.preventDefault();
    input.value = minutesToTime(timeToMinutes(input.value) + (e.deltaY < 0 ? 6 : -6));
  }, { passive: false });
}

function showManualClientDropdown(anchor) {
  document.querySelectorAll(".client-dropdown").forEach(d => d.remove());

  chrome.storage.local.get("clientCodes", ({ clientCodes }) => {
    const codes = clientCodes || [];
    if (!codes.length) { toast("Voeg eerst klantcodes toe via het Klanten-tabblad."); return; }

    const dropdown = document.createElement("div");
    dropdown.className = "client-dropdown";
    const rect = anchor.getBoundingClientRect();
    positionDropdown(dropdown, rect);

    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = "Zoeken…";
    Object.assign(search.style, {
      padding: "7px 10px", border: "none", borderBottom: "1px solid #e5e7eb",
      fontSize: "12px", outline: "none", flexShrink: "0",
    });
    dropdown.appendChild(search);

    const list = document.createElement("div");
    list.style.overflowY = "auto";
    dropdown.appendChild(list);

    function selectCode(code) {
      anchor.textContent = code;
      anchor.style.color = "#1a1a1a";
      anchor.dataset.value = code;
      dropdown.remove();
    }

    function renderItems(filter) {
      list.innerHTML = "";
      const filtered = codes.filter(c => !filter || c.toUpperCase().includes(filter.toUpperCase()));
      filtered.forEach(code => {
        const item = document.createElement("div");
        item.textContent = code;
        item.tabIndex = 0;
        item.addEventListener("click", () => selectCode(code));
        item.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") selectCode(code);
          else if (ev.key === "ArrowDown") (item.nextElementSibling || list.firstElementChild)?.focus();
          else if (ev.key === "ArrowUp") (item.previousElementSibling || search).focus();
          else if (ev.key === "Escape") dropdown.remove();
        });
        list.appendChild(item);
      });
      if (filtered.length === 1) list.firstElementChild?.focus();
    }

    search.addEventListener("input", () => renderItems(search.value.trim()));
    search.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") list.firstElementChild?.focus();
      else if (ev.key === "Enter") list.firstElementChild?.click();
      else if (ev.key === "Escape") dropdown.remove();
    });

    renderItems("");
    document.body.appendChild(dropdown);
    setTimeout(() => search.focus(), 0);

    setTimeout(() => {
      document.addEventListener("click", function close(ev) {
        if (!dropdown.contains(ev.target) && ev.target !== anchor) {
          dropdown.remove();
          document.removeEventListener("click", close);
        }
      });
    }, 0);
  });
}

async function setupManualBooking() {
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById("manual-date").value = today;

  const now = new Date();
  const h = String(now.getHours()).padStart(2, "0");
  const rawMin = now.getMinutes();
  const roundedMin = String(Math.min(Math.round(rawMin / 15) * 15, 59)).padStart(2, "0");
  const timeNow = `${h}:${roundedMin}`;
  document.getElementById("manual-start").value = timeNow;
  document.getElementById("manual-end").value = timeNow;
  document.getElementById("manual-opmerking").value = "handmatig";

  const dateInput = document.getElementById("manual-date");
  const dayEl = document.getElementById("manual-day");
  function updateDay() {
    dayEl.textContent = dateInput.value
      ? DAY_LABELS[new Date(dateInput.value + "T00:00").getDay()]
      : "";
  }
  dateInput.addEventListener("change", updateDay);
  updateDay();

  addWheelStep(document.getElementById("manual-start"));
  addWheelStep(document.getElementById("manual-end"));

  const clientBtn = document.getElementById("manual-client-btn");
  clientBtn.addEventListener("click", () => showManualClientDropdown(clientBtn));

  document.getElementById("btn-manual-save").addEventListener("click", async () => {
    const clientcode = clientBtn.dataset.value || "";
    const datum = document.getElementById("manual-date").value;
    const starttijd = document.getElementById("manual-start").value;
    const eindtijd = document.getElementById("manual-end").value;
    const opmerking = document.getElementById("manual-opmerking").value.trim() || "handmatig";

    if (!clientcode) { toast("Kies een klant."); return; }
    if (!datum || !starttijd || !eindtijd) { toast("Vul datum en tijden in."); return; }
    if (eindtijd <= starttijd) { toast("Eindtijd moet na starttijd liggen."); return; }

    const result = await msg("saveManualEntry", { clientcode, datum, starttijd, eindtijd, opmerking });
    if (result?.ok) {
      document.getElementById("manual-start").value = eindtijd;
      document.getElementById("manual-end").value = eindtijd;
      document.getElementById("manual-opmerking").value = "";
      clientBtn.textContent = "— Klant —";
      clientBtn.style.color = "#9ca3af";
      clientBtn.dataset.value = "";
      await renderHandmatigList();
      toast(`Boeking opgeslagen: ${clientcode} ${starttijd}–${eindtijd}`);
    } else {
      toast("Opslaan mislukt.");
    }
  });
}

function refreshReviewSelects(codes) {
  document.querySelectorAll("#review-list select").forEach(sel => {
    const current = sel.value;
    sel.innerHTML = `<option value="">— Kies klant —</option>` +
      (codes || []).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    sel.value = current;
  });
}

// ── Helpers ───────────────────────────────────────────────────

function msg(action, extra = {}, timeoutMs = 5000) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; resolve({}); }
    }, timeoutMs);
    chrome.runtime.sendMessage({ action, ...extra }, (response) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(response || {});
      }
    });
  });
}

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer = null;
function toast(msg, duration = 3000) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = "none"; }, duration);
}
