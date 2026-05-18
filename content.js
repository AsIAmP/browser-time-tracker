// ============================================================
// content.js — Floating overlay voor opmerkingen invoeren
// Wordt geïnjecteerd in elke pagina. Toont een overlay wanneer
// de gebruiker via het rechtsklikmenu een opmerking wil toevoegen.
// ============================================================

let overlayTimeout = null;

chrome.runtime.onMessage.addListener((message) => {
  if (message.action === "showOpmerkingOverlay") {
    showOverlay(message.selectedText || "");
  }
  if (message.action === "showTrackingOverlay") {
    showTrackingOverlay(message);
  }
});

// ── Tracking-overlay (5 sec na tabwissel) ─────────────────────

function showTrackingOverlay({ clientcode, omschrijving, review_status, workonaAssigned, windowAssigned }) {
  // Verwijder bestaande overlay
  const existing = document.getElementById("tr-tracking-overlay");
  if (existing) existing.remove();
  if (overlayTimeout) clearTimeout(overlayTimeout);

  const isUnknown = !clientcode || review_status === "onbekend";

  const el = document.createElement("div");
  el.id = "tr-tracking-overlay";
  Object.assign(el.style, {
    position: "fixed",
    top: "20px",
    right: "20px",
    background: isUnknown ? "#fffbeb" : "#eff6ff",
    border: `1px solid ${isUnknown ? "#fcd34d" : "#93c5fd"}`,
    borderRadius: "10px",
    padding: "10px 14px",
    zIndex: "2147483646",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    fontSize: "12px",
    maxWidth: "260px",
    boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
    display: "flex",
    flexDirection: "column",
    gap: "3px",
    animation: "tr-fadein 0.2s ease"
  });

  const style = document.createElement("style");
  style.textContent = `
    @keyframes tr-fadein { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @keyframes tr-fadeout { from { opacity: 1; } to { opacity: 0; } }
  `;
  document.head.appendChild(style);

  const topRow = document.createElement("div");
  Object.assign(topRow.style, { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" });

  const icon = document.createElement("span");
  icon.textContent = "⏱ Tijdregistratie";
  Object.assign(icon.style, { fontWeight: "600", color: isUnknown ? "#92400e" : "#1e40af", fontSize: "11px" });

  const close = document.createElement("span");
  close.textContent = "×";
  Object.assign(close.style, { cursor: "pointer", color: "#9ca3af", fontSize: "14px", lineHeight: "1" });
  close.onclick = () => el.remove();

  topRow.appendChild(icon);
  topRow.appendChild(close);

  const clientRow = document.createElement("div");
  Object.assign(clientRow.style, { fontWeight: "700", fontSize: "13px", color: isUnknown ? "#b45309" : "#1d4ed8" });
  clientRow.textContent = clientcode || "Klant onbekend";

  const titleRow = document.createElement("div");
  Object.assign(titleRow.style, { color: "#6b7280", fontSize: "11px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" });
  titleRow.textContent = omschrijving || "";
  titleRow.title = omschrijving || "";

  el.appendChild(topRow);
  el.appendChild(clientRow);
  if (omschrijving) el.appendChild(titleRow);

  if ((workonaAssigned || windowAssigned) && clientcode) {
    const noteRow = document.createElement("div");
    Object.assign(noteRow.style, { color: "#6b7280", fontSize: "10px", fontStyle: "italic", marginTop: "1px" });
    noteRow.textContent = windowAssigned
      ? `Klantcode ${clientcode} toegewezen o.b.v. venster`
      : `Klantcode ${clientcode} toegewezen o.b.v. Workona`;
    el.appendChild(noteRow);
  }

  el.style.cursor = "pointer";
  el.addEventListener("click", (e) => {
    if (e.target === close) return;
    chrome.runtime.sendMessage({ action: "openPopup" }, () => chrome.runtime.lastError);
  });

  document.body.appendChild(el);

  function fadeOut() {
    if (!document.body.contains(el)) return;
    el.style.animation = "tr-fadeout 0.4s ease forwards";
    setTimeout(() => el.remove(), 400);
  }

  // Verdwijnt na 5 sec, tenzij muis erop staat — dan pas weg bij mouseleave
  overlayTimeout = setTimeout(() => {
    if (!el.matches(":hover")) fadeOut();
  }, 5000);

  el.addEventListener("mouseleave", () => {
    if (!overlayTimeout) fadeOut();
  });

  el.addEventListener("mouseenter", () => {
    clearTimeout(overlayTimeout);
    overlayTimeout = null;
  });
}

function showOverlay(prefill) {
  // Verwijder eventueel bestaande overlay
  const existing = document.getElementById("tr-opmerking-overlay");
  if (existing) existing.remove();

  // Overlay backdrop
  const backdrop = document.createElement("div");
  backdrop.id = "tr-opmerking-overlay";
  Object.assign(backdrop.style, {
    position: "fixed",
    top: "0", left: "0", right: "0", bottom: "0",
    background: "rgba(0,0,0,0.35)",
    zIndex: "2147483647",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
  });

  // Dialoogvenster
  const dialog = document.createElement("div");
  Object.assign(dialog.style, {
    background: "white",
    borderRadius: "10px",
    padding: "20px",
    width: "360px",
    boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
    display: "flex",
    flexDirection: "column",
    gap: "12px"
  });

  // Titel
  const title = document.createElement("div");
  title.textContent = "Opmerking toevoegen";
  Object.assign(title.style, {
    fontSize: "14px",
    fontWeight: "600",
    color: "#111827"
  });

  // Subtitel (huidige pagina)
  const sub = document.createElement("div");
  sub.textContent = "Wordt toegevoegd aan de lopende tijdregistratie";
  Object.assign(sub.style, {
    fontSize: "11px",
    color: "#6b7280"
  });

  // Tekstinvoer
  const textarea = document.createElement("textarea");
  textarea.value = prefill;
  textarea.placeholder = "Typ hier je opmerking…";
  textarea.rows = 3;
  Object.assign(textarea.style, {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid #d1d5db",
    borderRadius: "6px",
    fontSize: "13px",
    resize: "vertical",
    fontFamily: "inherit",
    outline: "none",
    boxSizing: "border-box"
  });

  // Knoppen
  const btnRow = document.createElement("div");
  Object.assign(btnRow.style, {
    display: "flex",
    justifyContent: "flex-end",
    gap: "8px"
  });

  const btnCancel = document.createElement("button");
  btnCancel.textContent = "Annuleren";
  styleBtn(btnCancel, false);

  const btnSave = document.createElement("button");
  btnSave.textContent = "Opslaan";
  styleBtn(btnSave, true);

  btnRow.appendChild(btnCancel);
  btnRow.appendChild(btnSave);

  dialog.appendChild(title);
  dialog.appendChild(sub);
  dialog.appendChild(textarea);
  dialog.appendChild(btnRow);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  // Focus op textarea
  setTimeout(() => textarea.focus(), 50);

  // Acties
  function close() { backdrop.remove(); }

  function save() {
    const opmerking = textarea.value.trim();
    chrome.runtime.sendMessage({ action: "setOpmerking", opmerking }, () => chrome.runtime.lastError);
    close();

    // Korte bevestiging
    showToast(opmerking ? "Opmerking opgeslagen." : "Opmerking gewist.");
  }

  btnCancel.addEventListener("click", close);
  btnSave.addEventListener("click", save);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });

  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
    if (e.key === "Escape") close();
  });
}

function styleBtn(btn, primary) {
  Object.assign(btn.style, {
    padding: "6px 16px",
    borderRadius: "5px",
    border: "none",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: "500",
    background: primary ? "#2563eb" : "#f3f4f6",
    color: primary ? "white" : "#374151"
  });
}

function showToast(text) {
  const toast = document.createElement("div");
  toast.textContent = text;
  Object.assign(toast.style, {
    position: "fixed",
    bottom: "24px",
    right: "24px",
    background: "#1f2937",
    color: "white",
    padding: "8px 16px",
    borderRadius: "6px",
    fontSize: "13px",
    zIndex: "2147483646",
    boxShadow: "0 4px 12px rgba(0,0,0,0.2)"
  });
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

// Leer-brug vanuit Taakplanner Pro web app
window.addEventListener('taakplanner-learn', (e) => {
  const { omschrijving, clientcode } = e.detail || {};
  if (omschrijving && clientcode) {
    chrome.runtime.sendMessage(
      { action: 'learnMapping', omschrijving, clientcode },
      () => chrome.runtime.lastError // silence errors als SW slaapt
    );
  }
});
