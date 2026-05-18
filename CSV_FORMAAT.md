# CSV-exportformaat — Taakplanner Tijdregistratie

## Bestand

| Eigenschap | Waarde |
|---|---|
| Locatie | `Downloads/tijdregistratie/` |
| Naam (normaal) | `activiteit_YYYY-MM-DD.csv` |
| Naam (na crash) | `activiteit_YYYY-MM-DD_HHMM.csv` |
| Encoding | UTF-8 |
| Scheidingsteken | `,` (komma) |
| Regeleindes | `\r\n` (CRLF) |
| Aanhalingstekens | Alleen bij velden met komma, aanhalingsteken of newline (RFC 4180) |
| Formule-injectie | Waarden die beginnen met `=` `+` `-` `@` TAB of CR krijgen een voorloopquote `'` |

Het bestand wordt dagelijks overschreven (zelfde naam). Bij een crash — herkenbaar doordat de vroegste entry in storage nieuwer is dan de vorige export — wordt een tijdstempel aan de naam toegevoegd zodat het vorige bestand bewaard blijft.

---

## Kolommen (volgorde is vast)

| # | Kolomnaam | Type | Verplicht | Omschrijving |
|---|---|---|---|---|
| 1 | `id` | string | ja | Unieke entry-ID. Format: `U-` + 8 hex tekens. Voorbeeld: `U-a3f8c2d1` |
| 2 | `aangemaakt_op` | ISO 8601 | ja | Tijdstip waarop de entry is aangemaakt. Voorbeeld: `2026-05-06T09:23:39.548Z` |
| 3 | `clientcode` | string | ja* | Klantcode, 3–6 hoofdletters. Leeg als onbekend. Voorbeeld: `MESEN` |
| 4 | `datum` | YYYY-MM-DD | ja | Datum van de activiteit. Voorbeeld: `2026-05-06` |
| 5 | `starttijd` | HH:MM | ja | Starttijd. Voorbeeld: `09:00` |
| 6 | `eindtijd` | HH:MM | ja | Eindtijd. Bij daggrens geknipt op `23:59`. Voorbeeld: `10:30` |
| 7 | `uur` | decimaal | ja | Duur in uren, afgerond op 2 decimalen. Voorbeeld: `1.5` |
| 8 | `uurtarief` | decimaal | nee | Uurtarief in euro. Ingevuld vanuit Taakplanner Pro. |
| 9 | `bedrag` | decimaal | nee | Bedrag in euro (`uur × uurtarief`). Ingevuld vanuit Taakplanner Pro. |
| 10 | `omschrijving` | string | ja | Paginatitel (opgeschoond). Google-app-suffixen zijn vervangen door afkortingen (bijv. `· GD` voor Google Docs). |
| 11 | `type` | string | ja | Altijd `tijdverantwoording`. |
| 12 | `bron_id` | string | ja | Unieke bronidentificatie. Twee formats: `AW-{tabId}-{timestamp_ms}` (automatisch) of `M-{8 hex tekens}` (handmatig ingevoerd). Blijft stabiel bij updates van dezelfde entry (upsert-sleutel). |
| 13 | `declarabel` | string | nee | Declarabel bij klant. Ingevuld vanuit Taakplanner Pro. |
| 14 | `status` | string | ja | Altijd `open` bij export. |
| 15 | `geregistreerd_mb_op` | ISO 8601 | nee | Tijdstip waarop entry is aangemeld bij Moneybird. |
| 16 | `gefactureerd_op` | YYYY-MM-DD | nee | Factuurdatum. Ingevuld vanuit Taakplanner Pro. |
| 17 | `factuurnummer` | string | nee | Factuurnummer. Ingevuld vanuit Taakplanner Pro. |
| 18 | `moneybirdTimeEntryId` | string | nee | ID van de bijbehorende time-entry in Moneybird. |
| 19 | `url` | string | ja | Gesaniteerde URL van de bronpagina. Query-string alleen bewaard voor Google Docs/Sheets/Slides/Drive. Leeg bij handmatige entries. |
| 20 | `review_status` | string | ja | Hoe de klantcode is bepaald. Zie waarden hieronder. |
| 21 | `opmerking` | string | nee | Vrije opmerking. `handmatig` of `combo` bij handmatige boekingen. |

---

## Waarden `review_status`

| Waarde | Betekenis |
|---|---|
| `ok` | Klantcode bepaald via URL-pad of paginatitel |
| `handmatig` | Klantcode handmatig ingesteld via de extensie |
| `venster` | Klantcode overgenomen van vensterkoppeling |
| `workona` | Klantcode afgeleid van Workona-workspace |
| `onbekend` | Klantcode niet bepaald (entry staat nog in review) |
| `uitgesteld` | Review uitgesteld door gebruiker |

---

## Upsert-gedrag

De extensie schrijft entries elke minuut weg via een **upsert op `bron_id`**. Een bestaande entry wordt overschreven als de `bron_id` overeenkomt, anders toegevoegd. De CSV bevat dus altijd de laatste stand van elke entry voor de betreffende dag.

Bij import: gebruik `bron_id` als idempotency-sleutel, niet `id`.
