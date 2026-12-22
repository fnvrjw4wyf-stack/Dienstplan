// Import einer Gehaltstabelle aus einem PDF (z. B. eine veröffentlichte Gehaltstabelle).
// Liest nur die Struktur aus den Textpositionen; alle Bezeichnungen stammen aus dem PDF selbst.

const MONEY_RE = /^-?\d{1,3}(?:\.\d{3})*,\d{1,2}$/;
const DASH_RE = /^[-–—]$/;
const GROUP_RE = /^[A-Z]{1,2} ?\d[a-z]?$/;          // z. B. "A1", "B 2a"
const ROWLBL_RE = /^(\d{1,2}|daz)$/i;
const PCT_RE = /^\d{1,3} ?%$/;

export const money = (s) => (MONEY_RE.test(s) ? parseFloat(s.replace(/\./g, "").replace(",", ".")) : null);
const cx = (i) => i.x + i.w / 2;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

function rowsOf(items, tol = 2.2) {
  const rows = [];
  for (const it of [...items].sort((a, b) => a.y - b.y)) {
    const r = rows.find((r) => Math.abs(r.y - it.y) <= tol);
    if (r) r.items.push(it); else rows.push({ y: it.y, items: [it] });
  }
  rows.forEach((r) => r.items.sort((a, b) => a.x - b.x));
  return rows.sort((a, b) => a.y - b.y);
}
// Längste Folge benachbarter Elemente einer Zeile, die alle dem Muster entsprechen
function runOf(row, test) {
  let best = [], cur = [];
  for (const i of row.items) { if (test(i)) { cur.push(i); if (cur.length > best.length) best = [...cur]; } else cur = []; }
  return best;
}
const nearest = (centers, x) => { let b = -1, d = Infinity; centers.forEach((c, k) => { const e = Math.abs(c - x); if (e < d) { d = e; b = k; } }); return [b, d]; };

/** Sucht eine Titelzeile (mit "§") oberhalb einer Tabelle im passenden x-Bereich */
function titleAbove(items, y, x0, x1) {
  const cand = items.filter((i) => i.y < y && i.y > y - 60 && /§/.test(i.s) && cx(i) > x0 - 20 && cx(i) < x1 + 20);
  cand.sort((a, b) => b.y - a.y);
  return cand[0]?.s || "";
}

/** Stufentabellen: Kopfzeile mit Gruppen (A1, B2a …), Zeilen 1..n und daz */
function findSchemas(items, rows) {
  const out = [];
  for (const row of rows) {
    const heads = runOf(row, (i) => GROUP_RE.test(i.s));
    if (heads.length < 3) continue;
    const centers = heads.map(cx);
    const colW = median(centers.slice(1).map((c, k) => c - centers[k]));
    const x0 = centers[0] - colW, x1 = centers[centers.length - 1] + colW * 0.7;
    const labels = items.filter((i) => ROWLBL_RE.test(i.s) && i.y > row.y && cx(i) < centers[0] - colW * 0.5 && cx(i) > centers[0] - colW * 2.5);
    const data = [];
    for (const lb of labels.sort((a, b) => a.y - b.y)) {
      const vals = items.filter((i) => Math.abs(i.y - lb.y) < 2.5 && cx(i) > x0 && cx(i) < x1 && (MONEY_RE.test(i.s) || DASH_RE.test(i.s)));
      if (!vals.length) continue;
      const values = {};
      for (const v of vals) { const [k, d] = nearest(centers, cx(v)); if (d < colW * 0.6) values[heads[k].s] = money(v.s); }
      data.push({ label: lb.s, values });
    }
    if (data.filter((d) => /^\d+$/.test(d.label)).length >= 5) {
      out.push({ title: titleAbove(items, row.y, x0, x1), groups: heads.map((h) => h.s), rows: data, _x: [x0 - colW * 1.5, x1 + 10] });
    }
  }
  return out;
}

/** Funktionszulagen: Kopfzeile 1..4 (Funktionsstufen), Zeilen 1..n je Gruppe */
function findFunctionTables(items, rows) {
  const out = [];
  for (const row of rows) {
    const heads = runOf(row, (i) => /^\d$/.test(i.s));
    if (heads.length < 3) continue;
    const nums = heads.map((h) => +h.s);
    if (!nums.every((n, k) => n === k + 1)) continue;
    const centers = heads.map(cx);
    const colW = median(centers.slice(1).map((c, k) => c - centers[k]));
    const x0 = centers[0] - colW * 0.7, x1 = centers[centers.length - 1] + colW * 0.7;
    // Unterzeile der Stufen (z. B. Dienstalter-Bereiche)
    const sub = items.filter((i) => i.y > row.y && i.y < row.y + 14 && cx(i) > x0 && cx(i) < x1 && !MONEY_RE.test(i.s));
    const levels = heads.map((h, k) => [h.s, ...sub.filter((i) => nearest(centers, cx(i))[0] === k).map((i) => i.s)].join(" "));
    const lblItems = items.filter((i) => /^\d{1,2}$/.test(i.s) && i.y > row.y + 5 && cx(i) < x0 && cx(i) > x0 - colW * 1.6);
    const data = [];
    for (const lb of lblItems.sort((a, b) => a.y - b.y)) {
      const vals = items.filter((i) => Math.abs(i.y - lb.y) < 2.5 && cx(i) > x0 && cx(i) < x1 && MONEY_RE.test(i.s));
      if (vals.length < 2) continue;
      const v = heads.map(() => null);
      for (const it of vals) { const [k, d] = nearest(centers, cx(it)); if (d < colW * 0.6) v[k] = money(it.s); }
      data.push({ y: lb.y, n: +lb.s, values: v });
    }
    if (data.length < 3) continue;
    // In Blöcke teilen (Nummerierung beginnt neu) und Gruppenbezeichnungen links zuordnen
    const blocks = [];
    for (const d of data) { if (!blocks.length || d.n <= blocks[blocks.length - 1].at(-1).n) blocks.push([]); blocks[blocks.length - 1].push(d); }
    const lblX = Math.min(...lblItems.map(cx));
    const gl = items.filter((i) => GROUP_RE.test(i.s) && cx(i) < lblX - 5 && cx(i) > lblX - 80 && i.y > row.y).sort((a, b) => a.y - b.y);
    const groups = {};
    blocks.forEach((b, k) => {
      const y0 = b[0].y, y1 = b.at(-1).y;
      const g = gl.find((i) => i.y >= y0 - 3 && i.y <= y1 + 3) || gl[k];
      groups[(g?.s || `Gruppe ${k + 1}`).replace(/\s+/g, "")] = b.map((d) => d.values);
    });
    out.push({ title: titleAbove(items, row.y, x0 - 60, x1), levels, groups, _x: [lblX - 80, x1 + 20] });
  }
  return out;
}

/** Listen rechts: Titel (mit §, oder allein in der Zeile) + Einträge "Text … Betrag(e)" */
function findLists(items, rows, usedY) {
  const right = items.filter((i) => !usedY(i));
  const rr = rowsOf(right);
  const titles = [];
  const entries = [];
  for (const row of rr) {
    const its = row.items.filter((i) => i.s !== "€" && i.s !== "+");
    if (!its.length) continue;
    const hasNum = its.some((i) => MONEY_RE.test(i.s));
    if (!hasNum) {
      for (const i of its) if (/§/.test(i.s) || its.length === 1 && /[a-zäöü]{4,}/i.test(i.s) && !/^ab \d/.test(i.s)) titles.push(i);
      continue;
    }
    // Zeile in Segmente "Text… Zahl(en)" teilen
    let seg = { text: [], vals: [], x: null };
    const flush = () => { if (seg.vals.length && seg.text.length) entries.push({ y: row.y, x: seg.x, label: seg.text.join(" "), values: seg.vals, valX: seg.valX }); seg = { text: [], vals: [], x: null, valX: [] }; };
    seg.valX = [];
    for (const i of its) {
      if (MONEY_RE.test(i.s)) { seg.vals.push(money(i.s)); seg.valX.push(cx(i)); }
      else { if (seg.vals.length) flush(); if (seg.x === null) seg.x = i.x; seg.text.push(i.s); }
    }
    flush();
  }
  // Einträge dem nächsten Titel darüber (gleiche Spalte) zuordnen
  const lists = [];
  for (const e of entries) {
    const ex1 = Math.max(e.x + 10, ...e.valX);
    const t = titles.filter((t) => t.y < e.y && t.x < ex1 && t.x + t.w > e.x).sort((a, b) => b.y - a.y)[0];
    if (!t) continue;
    let l = lists.find((l) => l.t === t);
    if (!l) { l = { t, title: t.s, entries: [] }; lists.push(l); }
    l.entries.push(e);
  }
  // Spaltenköpfe für mehrspaltige Listen (z. B. Journal-Sätze)
  for (const l of lists) {
    const multi = l.entries.filter((e) => e.values.length > 1);
    if (!multi.length) continue;
    const centers = multi[0].valX;
    const y0 = l.t.y, y1 = Math.min(...multi.map((e) => e.y));
    const hdr = items.filter((i) => i.y > y0 + 3 && i.y < y1 - 2 && i.s !== "€" && !MONEY_RE.test(i.s) && !/^ab \d/.test(i.s))
      .filter((i) => nearest(centers, cx(i))[1] < 30);
    l.columns = centers.map((c, k) => hdr.filter((i) => nearest(centers, cx(i))[0] === k).sort((a, b) => a.y - b.y || a.x - b.x).map((i) => i.s).join(" "));
  }
  return lists.map((l) => ({ title: l.title, columns: l.columns, entries: l.entries.map((e) => ({ label: e.label, values: e.values })) }));
}

/** pages: wie bei extractPages(). Liefert die erkannte Gehaltstabelle. */
export function parseTarif(pages) {
  const result = { schemas: [], functions: [], lists: [], validFrom: null };
  const all = [];
  for (const page of pages) {
    const items = page.items.map((i) => ({ ...i, s: (i.s || "").trim() })).filter((i) => i.s);
    all.push(...items);
    const rows = rowsOf(items);
    const schemas = findSchemas(items, rows);
    const functions = findFunctionTables(items, rows);
    // Bereiche der erkannten Tabellen ausschließen
    const tableXs = [...schemas, ...functions].map((t) => t._x);
    const inTable = (i) => tableXs.some(([a, b]) => cx(i) > a && cx(i) < b);
    result.schemas.push(...schemas);
    result.functions.push(...functions);
    if (schemas.length) result.lists.push(...findLists(items, rows, inTable));
  }
  const vf = all.map((i) => i.s.match(/ab (\d{2})\.(\d{2})\.(\d{4})/)).find(Boolean);
  if (vf) result.validFrom = `${vf[3]}-${vf[2]}-${vf[1]}`;
  for (const t of [...result.schemas, ...result.functions]) delete t._x;
  return result;
}

/** Wählt aus einer Liste mit Gruppen-Zeilen (z. B. "B1/B2") den Wert für eine Gruppe */
export function groupValue(list, group) {
  const g = String(group).replace(/\s+/g, "").toLowerCase();
  for (const e of list.entries) {
    const parts = e.label.replace(/\s+/g, "").toLowerCase().split("/");
    if (parts.includes(g)) return e.values[0];
  }
  return null;
}
export const isGroupList = (list, groups) => list.entries.length >= 2 &&
  list.entries.every((e) => e.values.length === 1 && e.label.replace(/\s+/g, "").split("/").every((p) => groups.some((g) => g.replace(/\s+/g, "") === p)));
