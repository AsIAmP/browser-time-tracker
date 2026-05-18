// ============================================================
// config.js — Taakplanner Tijdregistratie
// ============================================================

const CONFIG = {
  // Submap binnen Downloads waar CSV-bestanden worden opgeslagen
  CSV_SUBFOLDER: "tijdregistratie",

  // Minimale duur (in seconden) om een entry te registreren
  MIN_DURATION_SECONDS: 30,

  // Interval waarmee de alarm-timer loopt (in minuten)
  ALARM_INTERVAL_MINUTES: 1,

  // Automatische export: uur van de dag (0–23), bijv. 23 = 23:00
  AUTO_EXPORT_HOUR: 23,

  // Hoeveel dagen entries bewaard blijven in chrome.storage.local
  STORAGE_RETENTION_DAYS: 60,

  // Standaard uitgesloten domeinen (aanvullend op de beheerde filterlijst)
  DEFAULT_EXCLUDED_DOMAINS: [
    "accounts.google.com",
    "login.microsoftonline.com",
    "login.live.com",
    "chrome://",
    "chrome-extension://",
    "about:"
  ]
};
