# Installatiegids — Browser Tijdregistratie Extensie

## Vereisten

- Google Chrome (of Chromium-gebaseerde browser)
- Google-account dat ook gebruikt wordt voor de Taakplanner spreadsheet
- Toegang tot Google Cloud Console (eenmalig)
- De `browser-time-tracker` map met de extensiebestanden

---

## Stap 1 — Google Cloud project instellen

1. Ga naar [console.cloud.google.com](https://console.cloud.google.com)
2. Maak een nieuw project aan of selecteer een bestaand project
3. Ga naar **API's en services → Bibliotheek**
4. Activeer de volgende twee API's:
   - **Google Sheets API**
   - **Google Drive API**

---

## Stap 2 — OAuth2 Client ID aanmaken

1. Ga naar **API's en services → Inloggegevens**
2. Klik op **Inloggegevens maken → OAuth-client-ID**
3. Kies als toepassingstype: **Chrome-extensie**
4. Vul een naam in, bijv. `Tijdregistratie extensie`
5. Laat het veld **Extensie-ID** voorlopig leeg (zie stap 4)
6. Klik op **Maken** en kopieer het gegenereerde **Client-ID**
   - Formaat: `xxxxxxxxxxxx-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.apps.googleusercontent.com`

---

## Stap 3 — config.js invullen

Open het bestand `config.js` in de extensiemap en vul in:

```js
SHEET_ID: "jouw-spreadsheet-id-hier",
```

Het spreadsheet-ID staat in de URL van je Google Sheet:
`https://docs.google.com/spreadsheets/d/**SHEET_ID**/edit`

Controleer ook:
- `STAGING_TAB`: naam van het tabblad in de sheet (standaard `browser_activiteit`)
- `EXCLUDED_DOMAINS`: voeg eventueel extra domeinen toe die nooit geregistreerd mogen worden

---

## Stap 4 — Extensie laden in Chrome

1. Ga naar `chrome://extensions`
2. Zet **Ontwikkelaarsmodus** aan (rechtsboven)
3. Klik op **Uitgepakte extensie laden**
4. Selecteer de map `browser-time-tracker`
5. De extensie verschijnt nu in de lijst — noteer het **Extensie-ID**
   - Formaat: `abcdefghijklmnopabcdefghijklmnop`

---

## Stap 5 — Extensie-ID koppelen aan OAuth2

1. Ga terug naar Google Cloud Console → **Inloggegevens**
2. Klik op het OAuth-client-ID dat je in stap 2 aanmaakte
3. Vul bij **Extensie-ID** het ID in dat je in stap 4 hebt genoteerd
4. Klik op **Opslaan**

---

## Stap 6 — Client ID invullen in manifest.json

Open `manifest.json` en vervang de placeholder:

```json
"client_id": "JOUW_GOOGLE_CLIENT_ID.apps.googleusercontent.com"
```

door het Client-ID uit stap 2.

Herlaad daarna de extensie in Chrome:
- Ga naar `chrome://extensions`
- Klik op het vernieuwicoon bij de extensie

---

## Stap 7 — Staging-tabblad aanmaken in Google Sheets

1. Open de Taakplanner spreadsheet (of een aparte sheet)
2. Voeg een nieuw tabblad toe met de naam `browser_activiteit`
   (of de naam die je in `config.js` hebt ingesteld)
3. Voeg op rij 1 de volgende kolomkoppen in (A t/m T):

| A | B | C | D | E | F | G | H | I | J | K | L | M | N | O | P | Q | R | S | T |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| id | aangemaakt_op | clientcode | datum | starttijd | eindtijd | uur | uurtarief | bedrag | omschrijving | type | bron_id | declarabel | status | geregistreerd_mb_op | gefactureerd_op | factuurnummer | moneybirdTimeEntryId | url | review_status |

---

## Stap 8 — Iconen toevoegen

Maak een map `icons` aan in de extensiemap en voeg drie PNG-bestanden toe:
- `icon16.png` (16×16 pixels)
- `icon48.png` (48×48 pixels)
- `icon128.png` (128×128 pixels)

Een eenvoudig gekleurde vierkant volstaat. Je kunt gratis iconen genereren via [favicon.io](https://favicon.io) of een vergelijkbare tool.

---

## Stap 9 — Inloggen

1. Klik op het extensie-icoon in de Chrome-werkbalk
2. Klik op **Inloggen met Google**
3. Kies het Google-account dat toegang heeft tot de spreadsheet
4. Geef de gevraagde rechten:
   - Toegang tot Google Spreadsheets
   - Toegang tot Google Drive metadata

De extensie is nu actief en begint met registreren.

---

## Problemen oplossen

**Extensie laadt niet**
Controleer of alle bestanden aanwezig zijn in de map, inclusief de `icons`-map.

**Inloggen mislukt**
Controleer of het Client-ID in `manifest.json` overeenkomt met het OAuth-client-ID in Google Cloud Console, en of het Extensie-ID correct is ingevuld.

**Geen entries in de sheet**
Controleer `SHEET_ID` in `config.js` en of het tabblad `browser_activiteit` bestaat met de juiste naam.

**API-fout 403**
De Google Sheets API of Drive API is niet geactiveerd in het Cloud project. Zie stap 1.
