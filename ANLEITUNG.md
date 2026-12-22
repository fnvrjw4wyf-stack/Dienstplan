# Dienstplan-App – Anleitung

Offline-Web-App fürs iPhone. Sie liest das Dienstplan-PDF direkt am Gerät aus und zeigt deine Dienste als Monatskalender. Tippst du auf einen Tag, siehst du, wer mit dir im Dienst ist.

## Datenschutz

- Das PDF wird **nur am iPhone** verarbeitet. Es gibt keinen Server und keine Übertragung.
- Eine Sicherheitsrichtlinie in `index.html` (Content-Security-Policy) blockiert zusätzlich Datenanfragen der Seite an fremde Server. Sie schützt aber **nicht**, wenn jemand den Code selbst verändert, zum Beispiel nach Übernahme deines GitHub-Kontos (siehe Sicherheitsregeln).
- Gespeichert werden nur erkannte Dienste und Namen, im App-Speicher des iPhones. Das PDF selbst wird nicht aufbewahrt.
- Beim Hosten (siehe unten) liegt im Internet **nur der Programmcode**, keine Dienstplandaten.

## 1. App einmalig ins Internet stellen (nur der Code)

Das iPhone muss die App-Dateien einmal über eine https-Adresse laden. Danach läuft sie offline.

**GitHub Pages (kostenlos)**
1. Auf github.com ein Konto anlegen, dann **New repository** wählen, z. B. mit dem Namen `dienstplan` (Public).
2. **Add file → Upload files** wählen und den **Inhalt** dieses Ordners hineinziehen (index.html, sw.js, Ordner css, js, lib, icons …). Mit **Commit** bestätigen.
3. Unter **Settings → Pages** bei Source „Deploy from a branch“ wählen, dann Branch `main` und `/ (root)`, und speichern.
4. Nach etwa einer Minute ist die App erreichbar unter `https://DEINNAME.github.io/dienstplan/`.

## 2. Am iPhone installieren

1. Die Adresse in **Safari** öffnen.
2. **Teilen → Zum Home-Bildschirm** wählen.
3. Die App einmal vom Home-Bildschirm starten, solange Internet da ist. Ab dann funktioniert sie auch im Flugmodus.

## 3. Dienstplan importieren

1. Das PDF in der **Dateien-App** speichern (z. B. aus Mail: PDF öffnen, dann „Teilen → In Dateien sichern“).
2. In der App auf **＋** tippen und das PDF wählen.
3. Monat prüfen, deinen Namen bei **Ich bin** auswählen und auf **Übernehmen** tippen.

Zum Ausprobieren gibt es `Muster-Dienstplan.pdf` (liegt **neben** dem App-Ordner, nicht darin). Schick es dir z. B. per Mail und speichere es in der Dateien-App.

## Sicherheitsregeln (wichtig)

1. **GitHub-Konto absichern:** starkes, eigenes Passwort und Zwei-Faktor-Anmeldung (Authenticator-App oder Passkey, nicht SMS). Unter Settings → Emails „Keep my email addresses private“ einschalten. Keine weiteren Webseiten-Projekte im selben Konto.
2. **Konto nie umbenennen oder löschen**, solange die App mit Daten im Einsatz ist. Ein freigewordener Name kann von Fremden registriert werden. Vorher in der App „Alle Daten löschen“ und die App vom Home-Bildschirm entfernen.
3. **Nie einen echten Dienstplan in den App-Ordner legen** – auch nicht zum Testen. Alles in diesem Ordner landet öffentlich auf GitHub, und GitHub merkt sich auch gelöschte Dateien. Falls es doch passiert: das ganze Repository löschen, nicht nur die Datei.
4. **Echtes PDF am iPhone unter „Auf meinem iPhone“ speichern** (nicht iCloud Drive) und nach dem Import löschen, auch aus „Downloads“.
5. iPhone mit Code/Face ID und kurzer automatischer Sperre schützen. Optional: Einstellungen → [dein Name] → iCloud → **Erweiterter Datenschutz** einschalten, dann sind iCloud-Backups Ende-zu-Ende-verschlüsselt.
6. PC-Backups des iPhones (Apple-Geräte-App/iTunes) nur **verschlüsselt** anlegen.

## Eigene Termine

Termine trägst du über **＋ → Eigener Termin** ein, oder du tippst auf einen Tag und dann auf **„Termin hinzufügen“**.
- Ein Termin kann ganztägig sein oder eine Uhrzeit haben, und er kann über mehrere Tage gehen.
- Termine lassen sich wöchentlich, monatlich oder jährlich wiederholen.
- Du kannst eine Farbe und eine Notiz vergeben.
- Zum Bearbeiten oder Löschen tippst du auf den Termin in der Tagesansicht.

Termine werden nur am iPhone gespeichert. Ein neu importierter Dienstplan verändert sie nicht.

## Sortierung und Stand (nur am iPhone)

Unter ⚙︎ → **Sortierung und Stand** legst du fest:
- in welcher **Reihenfolge der Dienstgrade** die Personen in der Tagesansicht aufgelistet werden, mit Beistrich getrennt, höchster zuerst. Darunter zeigt die App, welche Dienstgrade sie im Plan gefunden hat.
- bei welchen **Kennzeichen im Plan** eine Person **nicht in den Stand** von Tag- oder Nachtdienst zählt. Diese Personen erscheinen dann unter „Sonstiges“.

Beide Angaben werden nur am iPhone gespeichert und stehen bewusst nicht im Programmcode.

## Krank melden

Tippe in der Tagesansicht auf eine Person und dann auf **„Als krank markieren“**. Die Person steht an diesem Tag nicht mehr im Stand, sondern mit „Krank“ unter „Sonstiges“. Erneut antippen und **„Wieder in den Stand stellen“** holt sie zurück. Das gilt nur für den jeweiligen Tag und wird nur am iPhone gespeichert.

## Lieblingskollegen

Tippe in der Tagesansicht auf eine Person und vergib einen Stern in **Gold, Silber oder Bronze** (beliebig viele je Farbe). Der Stern erscheint neben dem Namen. Im Kalender zeigen kleine Sterne an, an welchen Tagen Lieblingskollegen mit dir im Dienst sind. Unter ⚙︎ → **Lieblingskollegen** siehst du alle und kannst Sterne entfernen.

## Stunden & Gehalt (€-Knopf oben links)

1. **Gehaltstabelle importieren:** Über ＋ → **Gehaltstabelle (PDF) importieren** liest du die Tabelle ein (z. B. eine veröffentlichte Gehaltstabelle). Danach lässt sie sich unter **Gehaltstabelle** bearbeiten.
2. **Gehalt einstellen:** Dort legst du fest:
   - Dienstverhältnis, Verwendungsgruppe, Gehaltsstufe, Dienstalterszulage und Funktionszulage
   - welche Journal-Spalte für dich gilt
   - welche Zulagen du bekommst und wie sie zählen
   - das Stundenmodell
   - Zuschläge, Sozialversicherung und Steuerangaben
3. **Übersicht:**
   - **Auszahlung des Monats:** Brutto, Abzüge und Netto
   - **Geleistete Stunden:** Plan, Journal und Überstunden (50 % / 100 % / Sonn-/Feiertag 100 % / 200 %)
   - **Variable Bezüge:** Sie werden zwei Monate später ausbezahlt.
   - In März, Juni, September und Dezember kommt die halbe Sonderzahlung dazu.
4. **Abgleich-Rechner:** Stunden vom Bezugszettel eingeben und den Betrag vergleichen.
5. **Stunden bearbeiten:** In der Tagesansicht kannst du Überstunden aus dem Plan entfernen und Überstunden oder Journal mit Uhrzeit von–bis hinzufügen.
6. **Selbst krank:** Bist du an einem Tag krank gemeldet (in der Tagesansicht auf dich tippen), entfallen für diesen Dienst Journal, Überstunden und alle dienstbezogenen Zulagen.

**Standard-Stundenmodell (änderbar):**

| Dienst | Aufteilung |
|---|---|
| T, INTER | 12 Plan |
| N | 8 Plan + 4 Journal |
| TN | 20 Plan + 4 Journal |
| PlanQ | 8 ÜD |
| Überstunden-T | 12 ÜD |
| Überstunden-N | 8 ÜD + 4 Journal |

Die Journalstunden liegen immer zwischen 22 und 6 Uhr. Gerechnet wird die für dich finanziell ungünstigere Lage.

Die Berechnung ist eine Schätzung zum Abgleich mit dem Bezugszettel.

## Erkannte Kürzel

| Kürzel | Bedeutung | Zeit |
|---|---|---|
| T | Tagdienst | 06–18 |
| ODE / ODE A / ODE/EE (allein) | Tagdienst mit Anmerkung | 06–18 |
| N | Nachtdienst | 18–06 |
| TN | 24-Stunden-Dienst | 06–06 |
| INTER | Inter | 06–18 |
| PlanQ | Planquadrat | 18–02 |
| – | Wunschfrei erfüllt | – |
| T8 | Urlaub/NZG 8 h | – |
| U/NZG (Anm.-Zeile) | Urlaub/NZG, frei | – |
| Kürzel in der MDL-Zeile | Überstunden (rot umrandet, mit „+“) | – |

**Dienst mit Zahl** (z. B. T619, N197): wird als normaler Tag- bzw. Nachtdienst geführt, die Zahl steht als Anmerkung darunter. Ausnahme: T8 bleibt Urlaub/NZG 8 h.

**Springer** wird immer als Anmerkung angezeigt, egal in welcher Zeile des Personen-Blocks es steht.

**Mehrseitige Pläne:** Geht der Block einer Person auf der nächsten Seite weiter, wird alles bis zum nächsten Namen dieser Person zugeordnet.

**Anmerkungen zum Dienst** (z. B. ODE/EE, SWG 1/2, SEM, Springer, STG): Sie werden unter dem Dienst angezeigt, egal ob sie in der Anm.-Zeile stehen oder mit in der Dienstzelle (z. B. „T ODE/EE“, „N STG“). Steht eine Anmerkung an einem freien Tag, erscheint sie allein.

Unbekannte Kürzel in der PD-Zeile werden grau mit ihrem Originaltext angezeigt.

## Neue Version einspielen

1. Die geänderten Dateien auf GitHub hochladen.
2. In `sw.js` die Versionsnummer bei `CACHE` erhöhen.
3. Die App am iPhone zweimal neu starten, solange Internet da ist.

## Aufbau

- `js/parser.js`: erkennt Tabelle, Namen und Kürzel (die eigentliche Logik)
- `js/app.js`: Kalender, Tagesansicht, Import, Einstellungen
- `sw.js`: Offline-Speicher der App-Dateien
- `lib/`: pdf.js von Mozilla (Apache-2.0-Lizenz), lokal eingebunden
