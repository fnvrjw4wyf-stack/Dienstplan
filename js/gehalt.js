// Stunden- und Gehaltsberechnung. Reine Rechenlogik – alle Beträge kommen aus der importierten
// Tabelle bzw. den Einstellungen am Gerät. Ergebnisse sind Schätzungen zum Abgleich mit dem Bezugszettel.
import { groupValue, isGroupList } from "./tarif.js";

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const r2 = (x) => Math.round(x * 100 + 1e-6) / 100;
// Überstunden-Grundsatz wird in der Lohnverrechnung auf Cent abgeschnitten (2.690,70 / 173,2 = 15,535 → 15,53)
const cut2 = (x) => Math.floor(x * 100 + 1e-6) / 100;

// ---------- Feiertage Österreich ----------
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1, 12);
}
const hCache = {};
export function holidays(y) {
  if (hCache[y]) return hCache[y];
  const e = easter(y), add = (n) => { const d = new Date(e); d.setDate(d.getDate() + n); return iso(d); };
  const fixed = ["01-01", "01-06", "05-01", "08-15", "10-26", "11-01", "12-08", "12-25", "12-26"].map((md) => `${y}-${md}`);
  return (hCache[y] = new Set([...fixed, add(1), add(39), add(50), add(60)]));
}
export const isHoliday = (ds) => holidays(+ds.slice(0, 4)).has(ds);
export const isSunHol = (ds) => new Date(ds + "T12:00").getDay() === 0 || isHoliday(ds);

// ---------- Standard-Einstellungen ----------
// Dienstmodell: Beginn (Uhr), Dauer (h), Journalstunden (liegen immer im Fenster 22–06) und Art der übrigen Stunden
export const DEFAULT_HOURS = {
  PD: {
    T: { start: 6, dur: 12, journal: 0, rest: "plan" }, INTER: { start: 6, dur: 12, journal: 0, rest: "plan" },
    N: { start: 18, dur: 12, journal: 4, rest: "plan" }, TN: { start: 6, dur: 24, journal: 4, rest: "plan" },
    PLANQ: { start: 18, dur: 8, journal: 0, rest: "ud" },
  },
  MDL: {
    T: { start: 6, dur: 12, journal: 0, rest: "ud" }, INTER: { start: 6, dur: 12, journal: 0, rest: "ud" },
    N: { start: 18, dur: 12, journal: 4, rest: "ud" }, TN: { start: 6, dur: 24, journal: 4, rest: "ud" },
    PLANQ: { start: 18, dur: 8, journal: 0, rest: "ud" },
  },
};
export const DEFAULT_SALARY = () => ({
  dv: "beamter", schema: 0, group: "", stufe: "", daz: "",
  func: { table: -1, group: "", row: 0, level: 0 },
  journalCol: 0, zulagen: [], overrides: {},
  hours: JSON.parse(JSON.stringify(DEFAULT_HOURS)),
  weNight: { plan: true, journal: true, ud: true, holidays: false, nightFrom: 22, nightTo: 6 },
  nightShiftMinH: 4, journalWindow: [22, 6],
  rates: { day: 50, night: 100, sun8: 100, sunAfter: 200, divisor: 173.2, nightFrom: 22, nightTo: 6 },
  payDelay: 2, szMonths: [3, 6, 9, 12], szFactor: 0.5,
  sv: { kv: 4.85, pbBezug: 10.25, pbNG: 10.25, pbAll: true, wbf: 0, hbgl: 7410, capPB: true, vbRate: 18.12 },
  tax: { kidsU18: 0, kidsO18: 0, fbShare: 100, avab: 0, pendlerMonth: 0, pendlerEuroYear: 0, unionMode: "pct", union: 0, zukunft: 0, freibetragMonth: 0, otherMonth: 0 },
  taxParams: {
    year: 2027, brackets: [[13846, 0], [22491, 20], [37285, 30], [71960, 40], [107236, 48], [1000000, 50], [1e12, 55]],
    vab: 508, szFree: 620, szRate: 6, szFreigrenze: 2100, sfnMax: 400, udMaxH: 10, udMax: 120,
    fbU18: 166.68, fbO18: 58.34, avab1: 626, avab2: 847, avabMore: 280,
  },
});

// ---------- Werte aus der Tabelle ----------
export function schemaOf(tarif, sal) { return tarif?.schemas?.[sal.schema] || tarif?.schemas?.[0] || null; }
export function gehaltOf(tarif, sal) {
  const s = schemaOf(tarif, sal); if (!s) return 0;
  return s.rows.find((r) => r.label === String(sal.stufe))?.values[sal.group] || 0;
}
export function dazOf(tarif, sal) {
  const s = schemaOf(tarif, sal); if (!s || !sal.daz) return 0;
  return s.rows.find((r) => r.label === sal.daz)?.values[sal.group] || 0;
}
export function funcOf(tarif, sal) {
  const f = tarif?.functions?.[sal.func?.table]; if (!f) return 0;
  return f.groups[sal.func.group]?.[sal.func.row]?.[sal.func.level] || 0;
}
export function journalList(tarif) { return tarif?.lists?.find((l) => l.columns && l.entries.some((e) => e.values.length > 1)) || null; }
export function journalRate(tarif, sal, sunday, after6) {
  const l = journalList(tarif); if (!l) return 0;
  const e = l.entries.find((e) => /(so|ft)/i.test(e.label) === sunday && /ab\s*6/i.test(e.label) === after6);
  return e?.values[sal.journalCol] ?? 0;
}

/** Zulagen-Liste aus einer importierten Tabelle mit sinnvollen Voreinstellungen erzeugen */
export function defaultZulagen(tarif) {
  const groups = schemaOf(tarif, { schema: 0 })?.groups || [];
  const out = [];
  for (const l of tarif?.lists || []) {
    if (l === journalList(tarif)) continue;
    if (isGroupList(l, groups)) {
      const twelve = /12\s*x/i.test(l.title);
      out.push({ id: "g:" + l.title, list: l.title, label: l.title.replace(/§.*$/, "").trim(), group: true, type: "monthly", on: true, sz: !twelve, ud: !twelve, sfn: twelve, pb: true, stfrei: false });
      continue;
    }
    for (const e of l.entries) {
      if (e.values.length !== 1) continue;
      const L = e.label;
      let type = "monthly", on = false, sfn = false;
      if (/je\s*Ü/i.test(L)) { type = "perOvertimeHour"; on = true; sfn = true; }
      else if (/sonn/i.test(L)) { type = "perPlanHourSunHol"; on = true; sfn = true; }
      else if (/wochenend|nachtdienstzulage/i.test(L)) { type = "perHourWeekendNight"; on = true; sfn = true; }
      else if (/nachtdienstgeld/i.test(L)) { type = "perNightHour"; on = true; sfn = true; }
      else if (/zeitgutschrift/i.test(L)) { type = "perNightShift"; sfn = true; }
      else if (/referenzbetrag/i.test(L)) { type = "none"; }
      else if (/gefahr/i.test(L)) { sfn = true; }
      const travel = /rgv|reise/i.test(L);
      out.push({ id: "e:" + l.title + "|" + L, list: l.title, entry: L, label: L.replace(/\s*§.*$/, "").trim() || L, group: false, type, on, sz: false, ud: false, sfn, pb: !travel, stfrei: travel });
    }
  }
  return out;
}
export function zulageValue(tarif, sal, z) {
  if (sal.overrides?.[z.id] != null) return +sal.overrides[z.id];
  const l = tarif?.lists?.find((l) => l.title === z.list); if (!l) return 0;
  if (z.group) return groupValue(l, sal.group) || 0;
  return l.entries.find((e) => e.label === z.entry)?.values[0] || 0;
}
export const activeZ = (tarif, sal, type) => (sal.zulagen || []).filter((z) => z.on && z.type === type).map((z) => ({ ...z, value: zulageValue(tarif, sal, z) }));

// ---------- Fixbezüge ----------
export function fixed(tarif, sal) {
  const gehalt = gehaltOf(tarif, sal), daz = dazOf(tarif, sal), fz = funcOf(tarif, sal);
  const monthly = activeZ(tarif, sal, "monthly");
  const sumZ = monthly.reduce((a, z) => a + z.value, 0);
  const szBase = gehalt + daz + fz + monthly.filter((z) => z.sz).reduce((a, z) => a + z.value, 0);
  const udBase = gehalt + daz + fz + monthly.filter((z) => z.ud).reduce((a, z) => a + z.value, 0);
  // Pensionsbeitrag: Gehalt + alle monatlichen Zulagen außer jenen ohne PB (z. B. Reisegebühren)
  const pbBase = gehalt + daz + fz + monthly.filter((z) => z.pb !== false).reduce((a, z) => a + z.value, 0);
  return { gehalt, daz, fz, monthly, total: gehalt + daz + fz + sumZ, szBase, udBase, pbBase,
    kvBase: szBase,
    taxFreeMonthly: monthly.filter((z) => z.stfrei).reduce((a, z) => a + z.value, 0),
    sfnMonthly: monthly.filter((z) => z.sfn && !z.stfrei).reduce((a, z) => a + z.value, 0) };
}

// ---------- Stunden eines Dienstes (in Viertelstunden) ----------
const inWin = (h, a, b) => (a > b ? h >= a || h < b : h >= a && h < b);
function slicesFor(ds, startH, durH) {
  const out = [], base = new Date(ds + "T00:00");
  for (let q = 0; q < durH * 4; q++) {
    const t = new Date(base.getTime() + (startH * 60 + q * 15) * 60000);
    out.push({ t, ds: iso(t), h: t.getHours() + t.getMinutes() / 60, type: "plan" });
  }
  return out;
}
/** Bewertet Viertelstunden: liefert Stunden und Beträge */
function evaluate(sl, ctx) {
  const { sal, tarif, udRate } = ctx, R = sal.rates;
  const res = { plan: 0, journal: 0, ud50: 0, ud100: 0, sun100: 0, sun200: 0, sunPlan: 0, weNight: 0,
    money: { udGrund: 0, ud50: 0, ud100: 0, sun100: 0, sun200: 0, journal: 0, sunPlanZ: 0, weNightZ: 0, nightShiftZ: 0, udHourZ: 0, nightHourZ: 0 }, nightH: 0, nightPJ: 0 };
  // Stundensätze wie am Bezugszettel: auf Cent gerundet (z. B. 15,53 → 50 %: 23,30, 100 %: 31,06)
  const zs = (p) => r2(udRate * (1 + p / 100)) - udRate;
  const z50 = zs(R.day), z100 = zs(R.night), zS8 = zs(R.sun8), zSA = zs(R.sunAfter);
  const sunCount = {}; let jIdx = 0;
  const zNH = activeZ(tarif, sal, "perNightHour");
  const zSun = activeZ(tarif, sal, "perPlanHourSunHol"), zWE = activeZ(tarif, sal, "perHourWeekendNight"), zUD = activeZ(tarif, sal, "perOvertimeHour");
  const sumV = (a) => a.reduce((s, z) => s + z.value, 0);
  for (const s of sl) {
    const q = 0.25, sunhol = isSunHol(s.ds), night = inWin(s.h, R.nightFrom, R.nightTo);
    const dow = s.t.getDay(), weekend = dow === 0 || dow === 6 || (sal.weNight.holidays && isHoliday(s.ds));
    if (inWin(s.h, sal.weNight.nightFrom, sal.weNight.nightTo)) res.nightH += q;
    if (night && (s.type === "plan" || s.type === "journal")) { res.nightPJ += q; res.money.nightHourZ += q * sumV(zNH); }
    if ((weekend || inWin(s.h, sal.weNight.nightFrom, sal.weNight.nightTo)) && sal.weNight[s.type]) { res.weNight += q; res.money.weNightZ += q * sumV(zWE); }
    if (s.type === "plan") {
      res.plan += q;
      if (sunhol) { res.sunPlan += q; res.money.sunPlanZ += q * sumV(zSun); }
    } else if (s.type === "journal") {
      res.journal += q; jIdx++;
      res.money.journal += q * journalRate(tarif, sal, sunhol, jIdx > 24);
    } else if (s.type === "ud") {
      res.money.udGrund += q * udRate; res.money.udHourZ += q * sumV(zUD);
      if (sunhol) {
        sunCount[s.ds] = (sunCount[s.ds] || 0) + 1;
        if (sunCount[s.ds] <= 32) { res.sun100 += q; res.money.sun100 += q * zS8; }
        else { res.sun200 += q; res.money.sun200 += q * zSA; }
      } else if (night) { res.ud100 += q; res.money.ud100 += q * z100; }
      else { res.ud50 += q; res.money.ud50 += q * z50; }
    }
  }
  return res;
}
const total = (r) => Object.values(r.money).reduce((a, b) => a + b, 0);

/** Ein Dienst laut Modell; Journal wird in die für dich ungünstigste Lage im Fenster 22–06 gelegt */
export function shiftResult(ds, spec, ctx) {
  const sl = slicesFor(ds, spec.start, spec.dur);
  sl.forEach((s) => (s.type = spec.rest));
  if (!spec.journal) return evaluate(sl, ctx);
  const [a, b] = ctx.sal.journalWindow;
  const idx = sl.map((s, i) => (inWin(s.h, a, b) ? i : -1)).filter((i) => i >= 0);
  const need = spec.journal * 4;
  let best = null;
  for (let k = 0; k + need <= idx.length; k += 4) {
    const block = idx.slice(k, k + need);
    if (block[block.length - 1] - block[0] !== need - 1) continue; // zusammenhängend
    const cand = sl.map((s, i) => ({ ...s, type: block.includes(i) ? "journal" : spec.rest }));
    const r = evaluate(cand, ctx);
    if (!best || total(r) < total(best)) best = r;
  }
  return best || evaluate(sl, ctx);
}
/** Händischer Eintrag (Überstunden oder Journal) mit Uhrzeit von–bis */
export function manualResult(ds, m, ctx) {
  const [fh, fm] = m.from.split(":").map(Number), [th, tm] = m.to.split(":").map(Number);
  let dur = (th * 60 + tm) - (fh * 60 + fm); if (dur <= 0) dur += 1440;
  const sl = slicesFor(ds, fh + fm / 60, Math.round(dur / 15) / 4);
  sl.forEach((s) => (s.type = m.kind));
  return evaluate(sl, ctx);
}
function addRes(acc, r, f = 1) {
  for (const k of ["plan", "journal", "ud50", "ud100", "sun100", "sun200", "sunPlan", "weNight", "nightPJ"]) acc[k] += (r[k] || 0) * f;
  for (const k in r.money) acc.money[k] = (acc.money[k] || 0) + r.money[k] * f;
}
export const emptyAcc = () => ({ nightPJ: 0, plan: 0, journal: 0, ud50: 0, ud100: 0, sun100: 0, sun200: 0, sunPlan: 0, weNight: 0, urlaub: 0, krank: 0, nightShifts: 0, money: {} });

/**
 * Leistungsmonat: Stunden und variable Bezüge.
 * days: [{ ds, entries: [{code, overtime}], sick: bool, edit: {noMdl, manual:[]}}]
 */
export function workMonth(days, tarif, sal, SHIFTS) {
  const udRate = cut2(fixed(tarif, sal).udBase / sal.rates.divisor);
  const ctx = { tarif, sal, udRate };
  const acc = emptyAcc(); acc.udRate = udRate;
  const zNight = activeZ(tarif, sal, "perNightShift").reduce((a, z) => a + z.value, 0);
  const perDay = [];
  for (const d of days) {
    const dayAcc = emptyAcc();
    for (const e of d.entries) {
      if (e.code === "T8") { acc.urlaub += SHIFTS.T8.h || 8; continue; }
      if (e.overtime && d.edit?.noMdl) continue;
      const spec = sal.hours[e.overtime ? "MDL" : "PD"][e.code];
      if (!spec) continue;
      const r = shiftResult(d.ds, spec, ctx);
      if (d.sick) { if (!e.overtime) { acc.krank += r.plan + r.journal; } continue; }
      addRes(dayAcc, r);
      if (r.nightH >= sal.nightShiftMinH) { dayAcc.nightShifts++; dayAcc.money.nightShiftZ = (dayAcc.money.nightShiftZ || 0) + zNight; }
    }
    if (!d.sick) for (const m of d.edit?.manual || []) addRes(dayAcc, manualResult(d.ds, m, ctx));
    addRes(acc, dayAcc); acc.nightShifts += dayAcc.nightShifts;
    perDay.push({ ds: d.ds, ...dayAcc });
  }
  acc.perDay = perDay;
  const m = acc.money;
  acc.variable = Object.values(m).reduce((a, b) => a + b, 0);
  // Für Steuer: Zuschlagsanteile
  acc.zuschlag50 = m.ud50 || 0;
  acc.sfn = (m.ud100 || 0) + (m.sun100 || 0) + (m.sun200 || 0) + (m.sunPlanZ || 0)
    + ((sal.zulagen || []).some((z) => z.on && z.sfn && z.type === "perHourWeekendNight") ? (m.weNightZ || 0) : 0)
    + ((sal.zulagen || []).some((z) => z.on && z.sfn && z.type === "perNightShift") ? (m.nightShiftZ || 0) : 0)
    + ((sal.zulagen || []).some((z) => z.on && z.sfn && z.type === "perOvertimeHour") ? (m.udHourZ || 0) : 0)
    + ((sal.zulagen || []).some((z) => z.on && z.sfn && z.type === "perNightHour") ? (m.nightHourZ || 0) : 0);
  acc.anspruch = (m.udGrund || 0) + (m.ud50 || 0) + (m.ud100 || 0) + (m.sun100 || 0) + (m.sun200 || 0) + (m.journal || 0);
  return acc;
}

// ---------- Lohnsteuer ----------
export function tarifTax(income, brackets) {
  let tax = 0, prev = 0;
  for (const [limit, pct] of brackets) {
    if (income <= prev) break;
    tax += (Math.min(income, limit) - prev) * pct / 100; prev = limit;
  }
  return tax;
}

/**
 * Auszahlung eines Monats: Fixbezug des Monats + variable Bezüge aus dem Leistungsmonat (M − Verzögerung)
 * + Sonderzahlung im Quartal. work = Ergebnis von workMonth() für den Leistungsmonat (oder null).
 */
export function payslip(payMonth, work, tarif, sal, szYearCount = 4) {
  const F = fixed(tarif, sal), T = sal.taxParams, S = sal.sv, X = sal.tax;
  const variable = work ? work.variable : 0;
  const gross = F.total + variable;
  const sz = sal.szMonths.includes(payMonth) ? F.szBase * sal.szFactor : 0;
  // Sozialversicherung
  let sv;
  if (sal.dv === "vb") {
    sv = Math.min(gross, S.hbgl) * S.vbRate / 100;
  } else {
    // KV/SV/WFB vom Monatsbezug (Gehalt + ruhegenussfähige Zulagen), nicht von Nebengebühren
    const kv = Math.min(F.kvBase, S.hbgl) * S.kv / 100;
    let pb;
    if (S.pbAll !== false) {
      // ab Jahrgang 1976: Pensionsbeitrag von Monatsbezug, monatlichen Nebengebühren und allen variablen Bezügen
      const b = F.pbBase + variable;
      pb = (S.capPB ? Math.min(b, S.hbgl) : b) * S.pbBezug / 100;
    } else {
      // ältere Jahrgänge: Monatsbezug + anspruchsbegründende Nebengebühren mit eigenen Sätzen
      let b1 = F.szBase, b2 = work ? work.anspruch : 0;
      if (S.capPB) { const over = Math.max(0, b1 + b2 - S.hbgl); b2 = Math.max(0, b2 - over); }
      pb = b1 * S.pbBezug / 100 + b2 * S.pbNG / 100;
    }
    const wbf = Math.min(F.kvBase, S.hbgl) * S.wbf / 100;
    sv = kv + pb + wbf;
    var svParts = { kv, pb, wbf };
  }
  const svSZ = sz ? (sal.dv === "vb" ? sz * (S.vbRate - 1) / 100 : sz * (S.kv + S.pbBezug) / 100) : 0;
  // Steuerfreie Teile (§ 68 EStG)
  const free2 = work && work.ud50 > 0 ? Math.min(T.udMax, work.zuschlag50 * Math.min(1, T.udMaxH / work.ud50)) : 0;
  const free1 = Math.min(T.sfnMax, (work ? work.sfn : 0) + F.sfnMonthly);
  const union = X.unionMode === "pct" ? F.kvBase * X.union / 100 : +X.union;
  const zs = +X.zukunft || 0; // Zukunftssicherung § 3 Abs. 1 Z 15a (vom Netto, steuerfrei)
  const bmgl = Math.max(0, gross - F.taxFreeMonthly - sv - free1 - free2 - X.pendlerMonth - X.freibetragMonth - union - zs);
  const avab = X.avab >= 1 ? (X.avab === 1 ? T.avab1 : T.avab2 + (X.avab - 2) * T.avabMore) : 0;
  const fb = (X.kidsU18 * T.fbU18 + X.kidsO18 * T.fbO18) * X.fbShare / 100;
  const lstYear = tarifTax(bmgl * 12, T.brackets) - T.vab - avab - X.pendlerEuroYear;
  const lst = Math.max(0, lstYear / 12 - fb);
  // Sonderzahlung: 6 % nach Freibetrag, Freigrenze
  let lstSZ = 0;
  if (sz) {
    const base = sz - svSZ, yearBase = base * szYearCount;
    if (yearBase > T.szFreigrenze) lstSZ = Math.max(0, base - T.szFree / szYearCount) * T.szRate / 100;
  }
  const net = gross + sz - sv - svSZ - lst - lstSZ - union - zs - X.otherMonth;
  return { F, variable, gross: r2(gross), sz: r2(sz), sv: r2(sv), svParts, svSZ: r2(svSZ), free1: r2(free1), free2: r2(free2),
    union: r2(union), zs: r2(zs), bmgl: r2(bmgl), lst: r2(lst), lstSZ: r2(lstSZ), other: X.otherMonth, net: r2(net), brutto: r2(gross + sz) };
}

/** Abgleich-Rechner: Beträge für eingegebene Stunden */
export function calcManual(inp, tarif, sal) {
  const udRate = cut2(fixed(tarif, sal).udBase / sal.rates.divisor), R = sal.rates;
  const v = (k) => +inp[k] || 0;
  const hr = (p) => r2(udRate * (1 + p / 100));
  const lines = [
    ["Überstunden Mo–Sa 06–22 (Grund + 50 %)", v("ud50") * hr(R.day)],
    ["Überstunden Mo–Sa 22–06 (Grund + 100 %)", v("ud100") * hr(R.night)],
    ["Sonn-/Feiertag bis 8. Stunde (Grund + 100 %)", v("sun100") * hr(R.sun8)],
    ["Sonn-/Feiertag ab 9. Stunde (Grund + 200 %)", v("sun200") * hr(R.sunAfter)],
    ["Journal Werktag, 1.–6. Std.", v("jwt1") * journalRate(tarif, sal, false, false)],
    ["Journal Werktag, ab 6. Std.", v("jwt6") * journalRate(tarif, sal, false, true)],
    ["Journal Sonn-/Feiertag, 1.–6. Std.", v("jso1") * journalRate(tarif, sal, true, false)],
    ["Journal Sonn-/Feiertag, ab 6. Std.", v("jso6") * journalRate(tarif, sal, true, true)],
  ];
  for (const z of (sal.zulagen || []).filter((z) => z.on && z.type !== "monthly" && z.type !== "none")) {
    const n = v("z:" + z.id);
    if (n) lines.push([z.label + " (" + n + " ×)", n * zulageValue(tarif, sal, z)]);
  }
  return { udRate, lines: lines.map(([l, a]) => [l, r2(a)]), sum: r2(lines.reduce((a, l) => a + l[1], 0)) };
}
