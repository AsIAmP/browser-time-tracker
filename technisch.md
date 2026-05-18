# Technische Beschrijving — Browser Tijdregistratie Extensie

## Architectuur

De extensie is gebouwd als een **Chrome Manifest V3** extensie en bestaat uit een service worker (achtergrondproces) en een popup-interface. Alle data wordt rechtstreeks naar Google Sheets geschreven via de Sheets REST API. Er is geen tussenliggende server.

```
Chrome (tabs, alarms, identity, storage)
       │
       ├── background.js (service worker)
       │       ├── auth.js          OAuth2 token beheer
       │       ├── sheets.js        Sheets API lezen/schrijven
       │       ├── drive.js         Drive API metadata
       │       └── config.js        Configuratie
       │
       └── popup.html + popup.js
               └── config.js        Configuratie
```

---

## Bestanden

### manifest.json
MV3-manifest. Definieert permissions (`tabs`, `alarms`, `storage`, `identity`), host permissions voor de Google API-domeinen, de service worker, de popup en de OAuth2 client_id met scopes.

### config.js
Centrale configuratie. Bevat het Sheet ID, tabbladnamen, minimale registratieduur, alarminterval, uitsluitlijst voor domeinen en whitelist voor Drive API-aanroepen. Wordt geladen door zowel de service worker als de popup.

### auth.js
Beheert OAuth2-tokens via `chrome.identity.getAuthToken`. Biedt:
- `getToken(interactive)` — stil of interactief token ophalen
- `refreshToken()` — verwijdert verlopen token en haalt nieuw op
- `fetchWithAuth(url, options)` — wrapper rond `fetch` met automatische token-verversing bij HTTP 401
- `signIn()` / `signOut()` — voor expliciete login vanuit popup

Tokens worden niet zelf opgeslagen; Chrome beheert de token-cache intern via `chrome.identity`.

### sheets.js
Communiceert met de Google Sheets API v4. Biedt:
- `loadClientCodes()` — leest kolom A van de `cliënten`-tab, cachet 30 minuten
- `isValidClientCode(code)` — valideert een code tegen de cache
- `upsertEntry(entry)` — zoekt bestaande rij op `bron_id` (kolom L), updatet of voegt toe
- `updateClientCode(bronId, code)` — schrijft clientcode en `review_status = handmatig` terug
- `getPendingReviewEntries()` — haalt alle rijen op met `review_status = onbekend`

### drive.js
Communiceert met de Google Drive API v3. Alleen actief voor domeinen in `CONFIG.DRIVE_API_DOMAINS`. Biedt:
- `extractFileId(url)` — haalt Google Drive file-ID uit een URL via regex-patronen
- `getFileMetadata(fileId)` — haalt `name` en `parents[0]` op, dan de naam van de parent-map
- `getMetadataForUrl(url)` — combineert bovenstaande, met in-memory cache van 10 minuten

### background.js
Service worker. Kernlogica:

**Tab-tracking**
- `chrome.tabs.onActivated` — detecteert tabwissel
- `chrome.tabs.onUpdated` (status = complete) — detecteert URL-wijziging binnen dezelfde tab
- `chrome.tabs.onRemoved` — finaliseert entry bij sluiten van tab

**Alarm-timer**
- `chrome.alarms` met interval van 1 minuut (configureerbaar)
- Roept `saveCurrentEntry(false)` aan — upsert zonder eindtijd te finaliseren
- Gebruikt `chrome.alarms` in plaats van `setInterval` omdat MV3 service workers worden slaapgelegd

**Clientcode-extractie** (volgorde)
1. Laatste segment van het URL-pad, extensie gestript, achterste 5/4/3 tekens testen
2. Drive API: bestandsnaam ophalen, zelfde patroon
3. Drive API: mapnaam ophalen, zelfde patroon
4. Geen match → `clientcode = ""`, `review_status = onbekend`

**URL-sanitatie**
Query-parameters worden gestript voor niet-Google-domeinen. Voor Google Drive-domeinen worden ze bewaard omdat het file-ID soms in de query staat.

**Message handlers**
De service worker luistert op `chrome.runtime.onMessage` voor vier acties vanuit de popup:
- `signIn` — OAuth2 interactieve login
- `getClientCodes` — geeft gecachede clientcodelijst terug
- `getPendingEntries` — haalt onbekende entries op via Sheets API
- `updateClientCode` — schrijft handmatige toewijzing terug naar sheet

### popup.html + popup.js
Popup-interface met twee secties:
- **Actieve tab** — toont huidige URL, clientcode en lopende duur (telt per seconde)
- **Te beoordelen** — lijst van entries met `review_status = onbekend`, met dropdown voor clientcode-toewijzing

De popup communiceert uitsluitend via `chrome.runtime.sendMessage` met de service worker. Sheets en Drive worden niet rechtstreeks vanuit de popup aangesproken.

---

## Datamodel staging-tab

Tabbladnaam: configureerbaar (standaard `browser_activiteit`). Kolomstructuur identiek aan de `uren`-tab van de Taakplanner, met twee extra kolommen:

| Kolom | Veld | Type | Beschrijving |
|---|---|---|---|
| A | id | string | U-XXXXX (gegenereerd) |
| B | aangemaakt_op | ISO datetime | Tijdstip van aanmaak |
| C | clientcode | string | Cliëntcode of leeg |
| D | datum | yyyy-MM-dd | Datum van activiteit |
| E | starttijd | HH:mm | Starttijd |
| F | eindtijd | HH:mm | Eindtijd (bijgewerkt per minuut) |
| G | uur | decimaal | Duur in uren (bijv. 0.25) |
| H | uurtarief | — | Leeg, Taakplanner vult in |
| I | bedrag | — | Leeg, Taakplanner vult in |
| J | omschrijving | string | Bestandsnaam of paginatitel |
| K | type | string | Altijd `tijdverantwoording` |
| L | bron_id | string | `AW-{tabId}-{timestamp}` (uniek per tab-sessie) |
| M | declarabel | — | Leeg |
| N | status | string | Altijd `open` |
| O–R | MB-velden | — | Leeg |
| S | url | string | Gesaniteerde browser-URL |
| T | review_status | string | `ok` / `onbekend` / `handmatig` |

---

## Upsert-mechanisme

Elke tab-sessie krijgt bij aanvang een unieke `bron_id` (`AW-{tabId}-{timestamp}`). De alarm-timer roept elke minuut `upsertEntry` aan, die:
1. Kolom L (bron_id) van de staging-tab doorzoekt
2. Bij een match: de bestaande rij overschrijft (PUT)
3. Zonder match: een nieuwe rij toevoegt (append)

Hierdoor staat er altijd precies één rij per tab-sessie in de sheet, ook als de extensie meerdere minuten heeft ge-upsert voordat de tab werd gesloten.

---

## Beveiliging

- OAuth2-tokens worden beheerd door Chrome (`chrome.identity`), niet zelf opgeslagen
- Tokens worden nooit naar `chrome.storage.sync` geschreven (alleen `.local`)
- Query-parameters worden gestript van niet-Google-URLs vóór opslag
- Drive API wordt alleen aangeroepen voor domeinen in de whitelist
- Uitgesloten domeinen (banken, DigiD, login-pagina's) worden nooit geregistreerd
- De extensiemap bevat geen secrets — het OAuth Client ID is publiek per definitie

---

## Beperkingen

- Werkt alleen in Chrome (of Chromium-gebaseerde browsers)
- Service worker kan door Chrome worden slaapgelegd bij langdurige inactiviteit; de alarm-timer wekt hem opnieuw op, maar er kan een korte gap ontstaan
- Drive API-aanroepen zijn beperkt tot Google-domeinen; bestandsnamen van lokale bestanden of andere cloud-diensten worden niet opgezocht
- Clientcode-extractie werkt alleen als de bestandsnaam de code als suffix bevat (laatste 3–5 tekens)
