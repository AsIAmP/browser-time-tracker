// ============================================================
// export.js — CSV-export met crash-safe controle
// ============================================================

const Export = (() => {

  // ── CSV opbouwen ──────────────────────────────────────────

  const HEADERS = [
    "id", "aangemaakt_op", "clientcode", "datum", "starttijd", "eindtijd",
    "uur", "uurtarief", "bedrag", "omschrijving", "type", "bron_id",
    "declarabel", "status", "geregistreerd_mb_op", "gefactureerd_op",
    "factuurnummer", "moneybirdTimeEntryId", "url", "review_status", "opmerking"
  ];

  function escapeCsv(val) {
    if (val === null || val === undefined) return "";
    let str = String(val);
    // Blokkeer spreadsheet-formule-injectie (=, +, -, @, tab, CR)
    if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function entriesToCsv(entries) {
    const header = HEADERS.join(",");
    const rows = entries.map(e =>
      HEADERS.map(h => escapeCsv(e[h] ?? "")).join(",")
    );
    return [header, ...rows].join("\r\n");
  }

  // ── Bestandsnaam bepalen ──────────────────────────────────

  function baseFilename(dateStr) {
    return `activiteit_${dateStr}`;
  }

  function timestampedFilename(dateStr) {
    const now = new Date();
    const hhmm = now.toTimeString().slice(0, 5).replace(":", "");
    return `activiteit_${dateStr}_${hhmm}`;
  }

  // ── Crash-safe controle ───────────────────────────────────

  /**
   * Bepaal de te gebruiken bestandsnaam voor de export.
   *
   * Logica:
   * - Haal de vroegste entry-timestamp op uit de huidige storage
   * - Haal de vroegste entry-timestamp op van de laatste export (opgeslagen in meta)
   * - Als storage's vroegste entry NIEUWER is dan die van de laatste export:
   *     → storage is gereset na de vorige export (crash-scenario)
   *     → gebruik een timestamp-bestandsnaam zodat het vorige bestand bewaard blijft
   * - Anders: gebruik de standaard datumbestandsnaam (overschrijven is veilig)
   */
  async function resolveFilename(dateStr, entries) {
    const meta = await Storage.getMeta();
    const lastFirstEntry = meta.lastExportFirstEntryTime || null;

    if (!entries.length) return baseFilename(dateStr);

    // Vroegste aanmaaktijd in huidige storage voor deze dag (als ms voor klok-onafhankelijke vergelijking)
    const timestamps = entries
      .map(e => e.aangemaakt_op ? new Date(e.aangemaakt_op).getTime() : 0)
      .filter(Boolean);
    if (!timestamps.length) return baseFilename(dateStr);
    const currentFirstMs = Math.min(...timestamps);
    const lastFirstMs = lastFirstEntry ? new Date(lastFirstEntry).getTime() : 0;

    if (lastFirstMs && currentFirstMs > lastFirstMs) {
      // Storage is nieuwer dan de vorige export — crash gehad
      return timestampedFilename(dateStr);
    }

    return baseFilename(dateStr);
  }

  // ── Downloaden ────────────────────────────────────────────

  function download(csvContent, filename) {
    return new Promise((resolve, reject) => {
      const dataUrl = "data:text/csv;charset=utf-8," + encodeURIComponent(csvContent);
      chrome.downloads.download({
        url: dataUrl,
        filename: `${CONFIG.CSV_SUBFOLDER}/${filename}.csv`,
        saveAs: false,
        conflictAction: "overwrite"
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(downloadId);
        }
      });
    });
  }

  // ── Exporteer een dag ─────────────────────────────────────

  async function exportDate(dateStr, force = false) {
    const entries = await Storage.getForDate(dateStr);
    if (!entries.length && !force) return { skipped: true, reason: "geen entries" };

    const filename = await resolveFilename(dateStr, entries);
    const csv = entriesToCsv(entries);

    await download(csv, filename);

    // Sla vroegste entry-timestamp op voor volgende crash-check
    const firstTime = entries
      .map(e => e.aangemaakt_op || "")
      .filter(Boolean)
      .sort()[0];

    await Storage.setMeta({
      lastExportFirstEntryTime: firstTime || new Date().toISOString(),
      lastExportDate: dateStr,
      lastExportFilename: filename,
      lastExportAt: new Date().toISOString()
    });

    return { ok: true, filename, count: entries.length };
  }

  // ── Automatische dagelijkse export ───────────────────────

  /**
   * Controleer of de automatische export voor vandaag al is gedaan.
   * Zo niet, en het is na AUTO_EXPORT_HOUR: exporteer.
   */
  async function checkAutoExport() {
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10);
    const hour = today.getHours();

    if (hour < CONFIG.AUTO_EXPORT_HOUR) return;

    const meta = await Storage.getMeta();
    if (meta.lastExportDate === dateStr) return; // Al gedaan vandaag

    await exportDate(dateStr);
  }

  return { exportDate, checkAutoExport, entriesToCsv };
})();
