# Functionele Beschrijving — Browser Tijdregistratie Extensie

## Doel

De extensie registreert automatisch hoeveel tijd je in de browser besteedt aan bestanden en pagina's die aan een specifieke klant toebehoren. De geregistreerde tijd wordt weggeschreven naar een Google Sheet, van waaruit de Taakplanner de uren verder verwerkt richting facturering.

Het doel is dat je aan het einde van de dag zo min mogelijk handmatig hoeft in te vullen: de extensie heeft het werkelijke browsergebruik al vastgelegd, inclusief de klant waarvoor je aan het werk was.

---

## Hoe het werkt

### Automatisch registreren

Zodra je van tabblad wisselt, slaat de extensie de tijd op die je op het vorige tabblad hebt doorgebracht. Dat gebeurt op de achtergrond, zonder dat je er iets voor hoeft te doen. Elke minuut wordt de lopende activiteit ook tussendoor bijgewerkt, zodat er altijd een recente stand in de sheet staat — ook als je lang op één pagina blijft.

Activiteiten korter dan 30 seconden worden niet geregistreerd.

### Klant bepalen

De extensie probeert automatisch te bepalen voor welke klant de activiteit is. Daarvoor kijkt het naar de naam van het bestand of de map:

- Is de bestandsnaam `verslag_OCA.docx`? Dan herkent de extensie `OCA` als klantcode (laatste letters vóór de extensie).
- Staat het bestand in een Google Drive-map met de naam `projectmap_MEDI`? Dan wordt `MEDI` herkend.
- De herkende code wordt altijd gevalideerd tegen de lijst van bekende klanten uit de Taakplanner.

Wordt er geen klant herkend, dan wordt de activiteit toch weggeschreven — maar zonder klantcode, zodat je die later zelf kunt toewijzen.

### Privacygevoelige pagina's

Bepaalde websites worden nooit geregistreerd, ongeacht hoe lang je er op blijft. Denk aan bankieren, DigiD en inlogpagina's. Deze uitsluitlijst is configureerbaar.

---

## De popup

Klik op het extensie-icoon in de werkbalk om de popup te openen. Die toont twee dingen:

**Actieve tab**
Welke pagina je nu open hebt, welke klant er herkend is (of "onbekend"), en hoe lang je er al op zit. De timer loopt live door.

**Te beoordelen**
Een lijst van activiteiten waarbij de extensie geen klant heeft kunnen bepalen. Per activiteit zie je:
- De bestandsnaam of paginatitel
- Datum, begin- en eindtijd, aantal uur
- De URL
- Een dropdown om de juiste klant te selecteren

Klik op **Opslaan** om de klant toe te wijzen. De entry wordt direct bijgewerkt in de sheet met de status `handmatig`. Klik op **Overslaan** om de entry voorlopig te laten staan voor later.

---

## De staging-sheet

Alle activiteit wordt weggeschreven naar een apart tabblad in Google Sheets (standaard `browser_activiteit`). Dit tabblad heeft dezelfde structuur als de `uren`-tab van de Taakplanner, zodat de app de entries zonder conversie kan verwerken.

Elke rij heeft een `review_status`:
- `ok` — klantcode automatisch herkend
- `onbekend` — geen klant gevonden, handmatige beoordeling nodig
- `handmatig` — klant toegewezen via de popup-dialoog

De Taakplanner verwerkt de entries vanuit dit tabblad verder: uurtarief invullen, declarabel bepalen, klaarzetten voor Moneybird.

### Dagelijkse consolidatie

Het staging-tabblad bevat de ruwe activiteit op tabbladniveau, inclusief korte activiteiten. Vóór verwerking is het zinvol om activiteiten per dag te consolideren: meerdere korte sessies op hetzelfde bestand samenvoegen tot één entry per klant per dag. Deze consolidatiestap wordt uitgevoerd door de Taakplanner, niet door de extensie zelf.

---

## Wat de extensie niet doet

- Activiteit buiten de browser registreren (Word, e-mail, WhatsApp) — daarvoor is een apart programma als ActivityWatch nodig op een Windows-computer
- Automatisch uren doorboeken naar Moneybird — dat doet de Taakplanner
- Inloggegevens of wachtwoorden vastleggen — uitsluitlijst en URL-sanitatie voorkomen dit
- Data versturen naar externe servers — alles gaat rechtstreeks van de browser naar jouw eigen Google Sheet
