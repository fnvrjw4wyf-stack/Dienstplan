// Dienstplan-Parser: liest die Tabellenstruktur aus den Textpositionen eines PDFs.
// Läuft komplett lokal; bekommt nur Textstücke mit Koordinaten (y wächst nach unten).

// Wochentag, optional mit Tageszahl: "Fr.", "Fr. 1.", "Fr 1"
const WEEKDAY_RE = /^(Mo|Di|Mi|Do|Fr|Sa|So)\.?(?:\s*(\d{1,2})\.?)?$/;
const DAYNUM_RE = /^(\d{1,2})\.?$/;
const WD_INDEX = { So: 0, Mo: 1, Di: 2, Mi: 3, Do: 4, Fr: 5, Sa: 6 };
const COL3_LABELS = new Set(["JD", "WE Std.", "DA", "Freie Tage", "geplant"]);
const ROW_LABELS = { "PD": "pd", "MDL": "mdl", "Anm.": "anm", "Anm": "anm", "FreiVerm": "x", "FreiVerm.": "x" };

const MONTHS = {
  "jänner": 1, "januar": 1, "jan": 1, "feber": 2, "februar": 2, "feb": 2, "märz": 3, "maerz": 3, "mär": 3,
  "april": 4, "apr": 4, "mai": 5, "juni": 6, "jun": 6, "juli": 7, "jul": 7, "august": 8, "aug": 8,
  "september": 9, "sep": 9, "sept": 9, "oktober": 10, "okt": 10, "november": 11, "nov": 11, "dezember": 12, "dez": 12,
};

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const cx = (it) => it.x + it.w / 2;

function groupRows(items) {
  const tol = Math.max(2, median(items.map((i) => i.h || 6)) * 0.6);
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const rows = [];
  for (const it of sorted) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(r.y - it.y) <= tol) { r.items.push(it); }
    else rows.push({ y: it.y, items: [it] });
  }
  // Excel verkleinert lange Einträge ("an Zellgröße anpassen"); senkrecht zentriert liegen sie dann etwas
  // höher oder tiefer. Zeilen, die viel enger beieinander liegen als der übliche Zeilenabstand, zusammenführen.
  const gaps = rows.slice(1).map((r, k) => r.y - rows[k].y).filter((g) => g > tol);
  const pitch = median(gaps);
  if (pitch > 0) {
    const merged = [];
    for (const r of rows) {
      const last = merged[merged.length - 1];
      if (last && r.y - last.y0 < pitch * 0.45) { last.items.push(...r.items); }
      else merged.push({ y: r.y, y0: r.y, items: [...r.items] });
    }
    // Zeilen-y = häufigster Wert (die normal große Schrift)
    merged.forEach((m) => { const c = {}; m.items.forEach((i) => { const k = Math.round(i.y); c[k] = (c[k] || 0) + 1; }); m.y = +Object.keys(c).sort((a, b) => c[b] - c[a])[0]; });
    rows.length = 0; rows.push(...merged);
  }
  rows.forEach((r) => r.items.sort((a, b) => a.x - b.x));
  return rows;
}

// Textstücke einer Zelle zusammensetzen (pdf.js liefert manchmal Einzelteile)
function joinItems(items) {
  let out = "", prevEnd = null;
  for (const it of items) {
    if (prevEnd !== null && it.x - prevEnd > 1.2 && !out.endsWith(" ")) out += " ";
    out += it.s; prevEnd = it.x + it.w;
  }
  return out.replace(/\s+/g, " ").trim();
}

// pdf.js fasst nebeneinanderliegende Texte manchmal zu einem Stück zusammen ("Fr. 15. Sa. 16.").
// Solche Stücke wieder aufteilen; die Position wird anteilig nach Zeichen geschätzt.
function splitPiece(it, parts) {
  const L = it.s.length || 1;
  return parts.map(({ text, index }) => ({ ...it, s: text, x: it.x + it.w * index / L, w: it.w * text.length / L }));
}
function splitWeekdays(it) {
  const ms = [...it.s.matchAll(/(Mo|Di|Mi|Do|Fr|Sa|So)\.?(?:\s*\d{1,2}\.?)?/g)];
  if (ms.length < 2 || ms.map((m) => m[0]).join("").replace(/\s/g, "") !== it.s.replace(/\s/g, "")) return [it];
  return splitPiece(it, ms.map((m) => ({ text: m[0].trim(), index: m.index })));
}
function splitWide(it, colW) {
  if (it.w < colW * 1.5 || !/\s/.test(it.s)) return [it];
  const parts = [...it.s.matchAll(/\S+/g)].map((m) => ({ text: m[0], index: m.index }));
  return splitPiece(it, parts);
}

/**
 * pages: [{ items: [{s, x, y, w, h}] }]
 * Ergebnis: { people: [{name, rank, cols: {colIndex: {pd, mdl, anm}}}], weekdays: [0..6 je Spalte], monthGuess }
 */
// Texte in den linken Info-Spalten, die sicher kein Name sind
const LEFT_LABELS = new Set(["pd erbracht", "mdl", "nd", "rest pd", "24er", "ja", "nein", "jd", "we std.", "da", "freie tage",
  "geplant", "freie we", "pd", "anm.", "anm", "ueb", "uEB".toLowerCase()]);
const nameLike = (s) => /^[\p{L}][\p{L}\-' .]+$/u.test(s) && !LEFT_LABELS.has(s.toLowerCase()) && !ROW_LABELS[s];

// Spaltenmitten der linken Info-Spalten aus den beschrifteten Zeilen (PD/MDL/Anm. ...) einer Seite
function infoColumns(rows, calLeft) {
  const xs = [];
  for (const r of rows) {
    const left = r.items.filter((i) => cx(i) < calLeft);
    if (!left.length || !ROW_LABELS[left[left.length - 1].s]) continue;
    left.forEach((i) => xs.push(cx(i)));
  }
  xs.sort((a, b) => a - b);
  const groups = [];
  for (const x of xs) {
    const g = groups[groups.length - 1];
    if (g && x - g[g.length - 1] < 12) g.push(x); else groups.push([x]);
  }
  // nur Spalten, die in mehreren Zeilen vorkommen
  const centers = groups.filter((g) => g.length >= 3).map((g) => g.reduce((a, b) => a + b, 0) / g.length);
  return centers.length >= 3 ? centers : null;
}

export function parsePages(pages) {
  const people = [];
  let weekdays = null, dayNums = null, col3Start = null;
  const allText = [];
  let current = null;   // zuletzt erkannte Person (für Fortsetzungen auf der nächsten Seite)
  let block = null;     // { head: {cols, left}, rows: [] } – Kopfzeile bis zur nächsten Kopfzeile

  let infoCols = null;
  const splitLeft = (left) => {
    if (infoCols) {
      // Spalte 1+2 = Nachname/Vorname, Spalte 3 = Dienstgrad, rechts davon Zusatzinfo (z. B. "uEB")
      const idx = (i) => { let b = 0, bd = Infinity; infoCols.forEach((c, k) => { const d = Math.abs(c - cx(i)); if (d < bd) { bd = d; b = k; } }); return b; };
      return [left.filter((i) => idx(i) <= 1), left.filter((i) => idx(i) >= 2)];
    }
    if (col3Start !== null) return [left.filter((i) => cx(i) < col3Start), left.filter((i) => cx(i) >= col3Start)];
    return [left.slice(0, 2), left.slice(2)];
  };
  function flush() {
    if (!block) return;
    const { head, rows } = block;
    let person = null;
    if (head) {
      const [nameItems, rest] = splitLeft(head.left);
      let name = nameItems.map((i) => i.s).join(" ").replace(/\s+/g, " ").trim();
      let rank = rest.slice(0, 1).map((i) => i.s).join(" "), info = joinItems(rest.slice(1));
      if (!name) {
        // Name steht nicht in der Kopfzeile (z. B. verbundene Zelle über mehrere Zeilen): im Block suchen
        for (const r of rows) {
          const [n] = splitLeft(r.items.filter((i) => cx(i) < head.cols.left));
          const cand = n.filter((i) => nameLike(i.s));
          if (cand.length) { name = cand.map((i) => i.s).join(" ").replace(/\s+/g, " ").trim(); break; }
        }
      }
      if (name) { person = { name, rank, info, cols: {} }; people.push(person); current = person; }
    }
    if (!person) person = current;            // Fortsetzung der vorigen Person (z. B. neue Seite)
    if (!person || !block.cols) { block = null; return; }
    const cols = block.cols;
    for (const row of rows) {
      const left = row.items.filter((i) => cx(i) < cols.left);
      const label = left.length ? left[left.length - 1].s : "";
      // Fortsetzung am Seitenanfang: nur beschriftete Zeilen (Seitenkopf wie "Stände", "Datum" ignorieren)
      if (!head && !ROW_LABELS[label]) continue;
      // PD/MDL/Anm. getrennt; alle anderen Zeilen des Blocks als Zusatztext "x" (z. B. für "Springer")
      const kind = ROW_LABELS[label] || "x";
      const byCol = {};
      for (const it of row.items.flatMap((i) => (cx(i) >= cols.left ? splitWide(i, cols.colW) : [i]))) {
        if (cx(it) < cols.left) continue;
        let best = 0, bd = Infinity;
        cols.centers.forEach((c, k) => { const d = Math.abs(c - cx(it)); if (d < bd) { bd = d; best = k; } });
        (byCol[best] ||= []).push(it);
      }
      for (const [k, its] of Object.entries(byCol)) {
        const txt = joinItems(its);
        if (!txt) continue;
        const cell = (person.cols[k] ||= {});
        cell[kind] = kind === "x" && cell.x ? cell.x + " " + txt : (kind !== "x" && cell[kind] ? cell[kind] + " " + txt : txt);
      }
    }
    block = null;
  }

  let lastCols = null;
  for (const page of pages) {
    const items = page.items.map((i) => ({ ...i, s: (i.s || "").trim() })).filter((i) => i.s).flatMap(splitWeekdays);
    items.forEach((i) => allText.push(i.s));
    const rows = groupRows(items);
    // x-Beginn der 3. Info-Spalte (Dienstgrad / JD / WE Std. ...) -> trennt Name vom Rest
    const col3 = items.filter((i) => COL3_LABELS.has(i.s)).map((i) => i.x);
    if (col3.length) col3Start = Math.min(...col3) - 2;
    // Linke Info-Spalten aus dem Raster bestimmen (robuster als feste Beschriftungen)
    const firstHead = rows.find((r) => r.items.filter((i) => WEEKDAY_RE.test(i.s)).length >= 7);
    if (firstHead) {
      const d = firstHead.items.filter((i) => WEEKDAY_RE.test(i.s)).map(cx);
      const ic = infoColumns(rows, d[0] - (d[1] - d[0]) / 2);
      if (ic) infoCols = ic;
    }
    // Neue Seite: alles bis zur ersten Kopfzeile gehört (falls beschriftet) zur vorigen Person
    flush();

    for (const row of rows) {
      let dayItems = row.items.filter((i) => WEEKDAY_RE.test(i.s));
      if (dayItems.length >= 7) {
        // Tageszahl als eigenes Textstück direkt rechts vom Wochentag? Dann beide zu einer Spalte zusammenfassen
        const nums = [];
        dayItems = dayItems.map((d) => {
          const m = d.s.match(WEEKDAY_RE);
          if (m[2]) { nums.push(+m[2]); return d; }
          const n = row.items.find((i) => DAYNUM_RE.test(i.s) && i.x >= d.x + d.w - 1 && i.x <= d.x + d.w + 15);
          if (n) { nums.push(+n.s.replace(".", "")); return { ...d, w: n.x + n.w - d.x, s: m[1] }; }
          nums.push(null); return d;
        });
        const centers = dayItems.map(cx);
        const colW = median(centers.slice(1).map((c, k) => c - centers[k]));
        const cols = { centers, colW, left: centers[0] - colW / 2 };
        if (!weekdays) {
          weekdays = dayItems.map((i) => WD_INDEX[i.s.match(WEEKDAY_RE)[1]]);
          if (nums.filter((n) => n != null).length >= 7) dayNums = nums;
        }
        flush();
        block = { head: { cols, left: row.items.filter((i) => cx(i) < cols.left) }, cols, rows: [] };
        lastCols = cols;
        continue;
      }
      if (!block) { if (!lastCols) continue; block = { head: null, cols: lastCols, rows: [] }; }
      block.rows.push(row);
    }
  }
  flush();
  return { people, weekdays: weekdays || [], dayNums, monthGuess: guessMonth(allText.join(" ")) };
}

export function guessMonth(text) {
  const t = text.toLowerCase();
  const m = t.match(/(jänner|januar|feber|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s*(20\d\d)/);
  if (m) return { year: +m[2], month: MONTHS[m[1]] };
  const n = t.match(/\b(0?[1-9]|1[0-2])\s*[./-]\s*(20\d\d)\b/);
  if (n) return { year: +n[2], month: +n[1] };
  return null;
}

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Ordnet die Spalten echten Daten zu. Der 1. des Monats ist die erste Spalte mit passendem Wochentag. */
export function columnDates(weekdays, year, month, dayNums = null) {
  const first = new Date(year, month - 1, 1, 12);
  // Stehen Tageszahlen in der Kopfzeile, ist die Spalte mit "1" der Monatserste
  let idx = dayNums ? dayNums.slice(0, 8).indexOf(1) : -1;
  if (idx < 0) idx = weekdays.slice(0, 7).indexOf(first.getDay());
  if (idx < 0) idx = 0;
  const dates = weekdays.map((_, k) => { const d = new Date(first); d.setDate(1 + k - idx); return d; });
  const mismatches = dates.filter((d, k) => d.getDay() !== weekdays[k] || (dayNums?.[k] != null && d.getDate() !== dayNums[k])).length;
  return { dates: dates.map(iso), mismatches };
}

export function buildPlan(parsed, year, month, fileName = "") {
  const { dates, mismatches } = columnDates(parsed.weekdays, year, month, parsed.dayNums);
  const people = parsed.people.map((p) => {
    const days = {};
    for (const [k, v] of Object.entries(p.cols)) if (dates[k]) days[dates[k]] = v;
    return { name: p.name, rank: p.rank, info: p.info || "", days };
  });
  return {
    key: `${year}-${String(month).padStart(2, "0")}`, year, month, fileName,
    importedAt: new Date().toISOString(), from: dates[0], to: dates[dates.length - 1], mismatches, people,
  };
}

// ---- Dienstkürzel ----
export const SHIFTS = {
  T:     { label: "Tagdienst", short: "T", from: "06:00", to: "18:00", h: 12, cls: "t", day: true },
  N:     { label: "Nachtdienst", short: "N", from: "18:00", to: "06:00", h: 12, cls: "n", night: true },
  TN:    { label: "24-Stunden-Dienst", short: "TN", from: "06:00", to: "06:00", h: 24, cls: "tn", day: true, night: true },
  INTER: { label: "Inter", short: "INTER", from: "06:00", to: "18:00", h: 12, cls: "inter", day: true },
  PLANQ: { label: "Planquadrat", short: "PlanQ", from: "18:00", to: "02:00", h: 8, cls: "planq", night: true },
  WF:    { label: "Wunschfrei erfüllt", short: "–", cls: "wf", off: true },
  T8:    { label: "Urlaub / NZG (8 h)", short: "U8", h: 8, cls: "u", off: true, credit: true },
  U:     { label: "Urlaub / NZG", short: "U", cls: "u", off: true },
};

// Zusätze, die angezeigt werden, egal in welcher Zeile des Personen-Blocks sie stehen
export const IMPORTANT_NOTES = ["Springer"];
const NOTE_RE = { Springer: /\bspring(er)?\b/i };

const BASE = { T: "T", N: "N", TN: "TN", INTER: "INTER", PLANQ: "PLANQ", T8: "T8" };

/** Kürzel aus dem Plan -> {code, notes[], raw}. Zusätze wie "ODE/EE", "SWG 1/2", "SEM" landen in notes. */
export function normalize(raw) {
  if (!raw) return null;
  const s = raw.trim().replace(/\s+/g, " "), u = s.toUpperCase();
  if (u.replace(/\s/g, "") === "PLANQ") return { code: "PLANQ", notes: [], raw: s };
  if (/^[-–—]$/.test(u)) return { code: "WF", notes: [], raw: s };
  if (u === "U/NZG" || u === "U" || u === "NZG") return { code: "U", notes: [], raw: s };
  if (BASE[u]) return { code: BASE[u], notes: [], raw: s };
  // Grunddienst mit Zahl, z. B. "T619", "N197", "T 619", "T–619", "T.619", "T619a", "N197/1 SEM"
  // -> normaler Dienst, Zahl (samt Zusatz) als Anmerkung. Ausnahme: T8 = Urlaub/NZG 8 h
  const z = s.match(/^(TN|T|N|INTER|PLANQ)[^0-9A-Za-zÄÖÜäöüß]*(\d[^\s,;]*)[\s,;:]*(.*)$/i);
  if (z && !(z[1].toUpperCase() === "T" && z[2] === "8")) {
    return { code: BASE[z[1].toUpperCase()], notes: [z[2], z[3].trim()].filter(Boolean), raw: s };
  }
  // Grunddienst + Zusatz in einer Zelle, z. B. "T ODE/EE", "N SWG 1/2", "T, SEM"
  const m = s.match(/^(TN|T8|T|N|INTER|PlanQ)\b[\s,;:/-]*(.+)$/i);
  if (m && BASE[m[1].toUpperCase()]) return { code: BASE[m[1].toUpperCase()], notes: [m[2].trim()], raw: s };
  // ODE allein (z. B. "ODE A", "ODE/EE") gilt als Tagdienst mit Zusatz
  if (u.startsWith("ODE")) return { code: "T", notes: [s], raw: s };
  if (u.startsWith("INTER")) return { code: "INTER", notes: u === "INTER" ? [] : [s], raw: s };
  return { code: null, notes: [], raw: s };
}

/** Alle Einträge einer Person an einem Tag. Anmerkungen aus der Anm.-Zeile hängen am Dienst. */
export function entriesFor(day) {
  const out = [];
  if (!day) return { entries: out, note: null };
  const pd = normalize(day.pd), mdl = normalize(day.mdl), anm = normalize(day.anm);
  if (pd) out.push({ ...pd, overtime: false });
  if (mdl) out.push({ ...mdl, overtime: true });
  if (anm && anm.code === "U" && !out.some((e) => e.code === "U" || e.code === "T8")) out.push({ ...anm, overtime: false });
  let note = anm && anm.code !== "U" ? anm.raw : null;
  // Wichtige Zusätze, die auch in anderen Zeilen des Blocks stehen können
  const extra = IMPORTANT_NOTES.filter((w) => NOTE_RE[w].test(day.x || "") && !NOTE_RE[w].test([day.pd, day.mdl, day.anm].join(" ")));
  if (extra.length) note = [note, ...extra].filter(Boolean).join(" · ");
  if (note) {
    // An den (ersten) echten Dienst des Tages hängen; sonst bleibt es eine Tagesanmerkung
    const target = out.find((e) => SHIFTS[e.code] && !SHIFTS[e.code].off) || out.find((e) => !e.code);
    if (target) { target.notes = [...target.notes, note]; note = null; }
  }
  return { entries: out, note };
}

/** Text-Items einer PDF-Datei mit pdf.js auslesen (Koordinaten in Leserichtung, y nach unten) */
export async function extractPages(pdfjsLib, data, opts = {}) {
  const task = pdfjsLib.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, ...opts });
  const doc = await task.promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.filter((i) => "str" in i).map((i) => {
      const t = pdfjsLib.Util.transform(vp.transform, i.transform);
      const h = Math.hypot(t[2], t[3]) || i.height || 6;
      return { s: i.str, x: t[4], y: t[5], w: i.width, h };
    });
    pages.push({ items });
  }
  await task.destroy();
  return pages;
}
