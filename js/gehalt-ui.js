// Oberfläche für Stunden & Gehalt. Alle Daten bleiben im Speicher dieses Geräts.
import * as G from "./gehalt.js";
import { parseTarif } from "./tarif.js";

export function setupGehalt(ctx) {
  const { $, esc, store, openSheet, toast, MONTH_NAMES, entriesFor, SHIFTS } = ctx;
  let tarif = store.get("tarif", null);
  let sal = { ...G.DEFAULT_SALARY(), ...store.get("salary", {}) };
  // fehlende Unterobjekte aus den Standardwerten ergänzen (nach Updates)
  const D = G.DEFAULT_SALARY();
  for (const k of ["sv", "tax", "taxParams", "rates", "weNight", "func"]) sal[k] = { ...D[k], ...(sal[k] || {}) };
  sal.hours = { PD: { ...D.hours.PD, ...(sal.hours?.PD || {}) }, MDL: { ...D.hours.MDL, ...(sal.hours?.MDL || {}) } };
  if (sal.sv.kv === 4.1 && sal.sv.wbf === 0.5) { sal.sv.kv = 4.85; sal.sv.wbf = 0; }
  for (const z of sal.zulagen || []) { if (z.pb === undefined) z.pb = !/rgv|reise/i.test(z.label); if (z.stfrei === undefined) z.stfrei = /rgv|reise/i.test(z.label); }
  let edits = store.get("hourEdits", {});
  let gView = null; // { y, m } Leistungsmonat
  const saveSal = () => store.set("salary", sal);
  const saveEdits = () => store.set("hourEdits", edits);
  const eur = (x) => (x || 0).toLocaleString("de-AT", { style: "currency", currency: "EUR" });
  const hrs = (x) => (Math.round((x || 0) * 100) / 100).toLocaleString("de-AT") + " h";
  const ym = (y, m) => `${y}-${String(m).padStart(2, "0")}`;
  const shift = (y, m, d) => { const t = new Date(y, m - 1 + d, 1); return { y: t.getFullYear(), m: t.getMonth() + 1 }; };
  const ready = () => tarif && sal.group && sal.stufe;

  // ---------- Leistungsmonat berechnen ----------
  function daysOf(y, m) {
    const n = new Date(y, m, 0).getDate(), out = [];
    for (let d = 1; d <= n; d++) {
      const ds = `${ym(y, m)}-${String(d).padStart(2, "0")}`;
      const plan = ctx.planForDate(ds);
      out.push({ ds, entries: entriesFor(ctx.personDay(plan, ctx.me(), ds)).entries, sick: ctx.isSick(ds, ctx.me()), edit: edits[ds] });
    }
    return out;
  }
  const hasPlan = (y, m) => daysOf(y, m).some((d) => ctx.planForDate(d.ds));
  function work(y, m) { return ready() ? G.workMonth(daysOf(y, m), tarif, sal, SHIFTS) : null; }

  // ---------- Kurzübersicht im Kalender ----------
  function summaryHtml(y, m) {
    if (!hasPlan(y, m)) return "";
    const w = G.workMonth(daysOf(y, m), tarif || { lists: [] }, sal, SHIFTS);
    const ud = w.ud50 + w.ud100 + w.sun100 + w.sun200;
    return `<div class="stats">
      <div class="stat"><b>${Math.round(w.plan * 10) / 10}</b><span>Plan-Std.</span></div>
      <div class="stat"><b>${Math.round(w.journal * 10) / 10}</b><span>Journal-Std.</span></div>
      <div class="stat"><b>${Math.round(ud * 10) / 10}</b><span>ÜD-Std.</span></div>
    </div>
    <button class="btn" data-g="open" data-y="${y}" data-m="${m}">Stunden &amp; Gehalt</button>`;
  }

  // ---------- Hauptansicht ----------
  function openSalary(y, m) {
    gView = { y, m };
    let html = `<div class="sheet-head"><h2>Stunden &amp; Gehalt</h2><button class="close" data-close>✕</button></div>
      <div class="month-switch"><button class="icon-btn" data-g="mon" data-d="-1">‹</button><b>${MONTH_NAMES[m - 1]} ${y}</b><button class="icon-btn" data-g="mon" data-d="1">›</button></div>`;
    if (!tarif) {
      html += `<div class="warn">Noch keine Gehaltstabelle importiert. Über <b>＋ → Gehaltstabelle (PDF) importieren</b> einlesen.</div>`;
    } else if (!ready()) {
      html += `<div class="warn">Bitte zuerst unter <b>Gehalt einstellen</b> Verwendungsgruppe und Gehaltsstufe wählen.</div>`;
    }
    // Stunden
    const w = G.workMonth(daysOf(y, m), tarif || { lists: [] }, sal, SHIFTS);
    const planned = hasPlan(y, m);
    let hoursHtml = !planned ? `<h3>Geleistete Stunden · ${MONTH_NAMES[m - 1]}</h3><div class="list"><div class="row"><div class="grow muted">Für ${MONTH_NAMES[m - 1]} ist kein Dienstplan importiert.</div></div></div>` : `<h3>Geleistete Stunden · ${MONTH_NAMES[m - 1]}</h3><div class="list">
      ${row("Planstunden", hrs(w.plan))}
      ${row("Journalstunden", hrs(w.journal))}
      ${row("Überstunden Mo–Sa 06–22 (50 %)", hrs(w.ud50))}
      ${row("Überstunden Mo–Sa 22–06 (100 %)", hrs(w.ud100))}
      ${row("Überstunden Sonn-/Feiertag bis 8. Std. (100 %)", hrs(w.sun100))}
      ${row("Überstunden Sonn-/Feiertag ab 9. Std. (200 %)", hrs(w.sun200))}
      ${row("<b>Überstunden gesamt</b>", "<b>" + hrs(w.ud50 + w.ud100 + w.sun100 + w.sun200) + "</b>")}
      ${w.urlaub ? row("Urlaub/NZG (Gutschrift)", hrs(w.urlaub)) : ""}
      ${w.krank ? row("Krank (Plan/Journal entfallen)", hrs(w.krank)) : ""}
      ${row("Nachtdienste", String(w.nightShifts))}
    </div>`;
    let varHtml = "", payHtml = "";
    if (ready()) {
      const pay = shift(y, m, sal.payDelay);
      const M = w.money;
      if (planned) varHtml = `<h3>Variable Bezüge · ${MONTH_NAMES[m - 1]} → ausbezahlt ${MONTH_NAMES[pay.m - 1]} ${pay.y}</h3><div class="list">
        ${row("Überstunden-Grundvergütung", eur(M.udGrund), `${hrs(w.ud50 + w.ud100 + w.sun100 + w.sun200)} × ${eur(w.udRate)}`)}
        ${row("Zuschlag 50 %", eur(M.ud50))}${row("Zuschlag 100 % (Nacht)", eur(M.ud100))}
        ${row("Sonn-/Feiertagszuschlag 100 %", eur(M.sun100))}${row("Sonn-/Feiertagszuschlag 200 %", eur(M.sun200))}
        ${row("Journaldienst", eur(M.journal))}
        ${zrow("perPlanHourSunHol", M.sunPlanZ, w.sunPlan)}${zrow("perHourWeekendNight", M.weNightZ, w.weNight)}
        ${zrow("perNightShift", M.nightShiftZ, w.nightShifts, true)}${zrow("perNightHour", M.nightHourZ, w.nightPJ)}${zrow("perOvertimeHour", M.udHourZ, w.ud50 + w.ud100 + w.sun100 + w.sun200)}
        ${row("<b>Summe variabel</b>", "<b>" + eur(w.variable) + "</b>")}
      </div>`;
      // Auszahlung dieses Monats
      const src = shift(y, m, -sal.payDelay);
      const wSrc = hasPlan(src.y, src.m) ? work(src.y, src.m) : null;
      const P = G.payslip(m, wSrc, tarif, sal);
      payHtml = `<h3>Auszahlung ${MONTH_NAMES[m - 1]} ${y}</h3><div class="list">
        ${row("Gehalt (Stufe " + esc(sal.stufe) + ")", eur(P.F.gehalt))}
        ${P.F.daz ? row("Dienstalterszulage", eur(P.F.daz)) : ""}${P.F.fz ? row("Funktionszulage", eur(P.F.fz)) : ""}
        ${P.F.monthly.map((z) => row(esc(z.label), eur(z.value))).join("")}
        ${row(`Variable Bezüge aus ${MONTH_NAMES[src.m - 1]}`, eur(P.variable), wSrc ? "" : "kein Plan für diesen Monat")}
        ${P.sz ? row("Sonderzahlung (Urlaubs-/Weihnachtsgeld)", eur(P.sz)) : ""}
        ${row("<b>Brutto</b>", "<b>" + eur(P.brutto) + "</b>")}
        ${P.svParts ? row("KV/SV/WFB", "− " + eur(P.svParts.kv)) + row("Pensionsbeitrag", "− " + eur(P.svParts.pb)) + (P.svParts.wbf ? row("Wohnbauförderung", "− " + eur(P.svParts.wbf)) : "") : row("Sozialversicherung", "− " + eur(P.sv))}
        ${P.svSZ ? row("Sozialversicherung Sonderzahlung", "− " + eur(P.svSZ)) : ""}
        ${row("Lohnsteuer", "− " + eur(P.lst), `Bemessungsgrundlage ${eur(P.bmgl)} · steuerfrei ${eur(P.free1 + P.free2)}`)}
        ${P.lstSZ ? row("Lohnsteuer Sonderzahlung (6 %)", "− " + eur(P.lstSZ)) : ""}
        ${P.union ? row("Gewerkschaftsbeitrag", "− " + eur(P.union)) : ""}
        ${P.zs ? row("Zukunftssicherung", "− " + eur(P.zs)) : ""}
        ${P.other ? row("Sonstige Abzüge", "− " + eur(P.other)) : ""}
        ${row("<b>Netto</b>", "<b>" + eur(P.net) + "</b>")}
      </div>
      <p class="info">Schätzung zum Abgleich mit dem Bezugszettel – Aufrollungen, Nachzahlungen und Sonderfälle sind nicht enthalten. Steuerwerte ${sal.taxParams.year}.</p>`;
    }
    html += payHtml + hoursHtml + varHtml;
    html += `<div class="btnrow"><button class="btn" data-g="settings">Gehalt einstellen</button><button class="btn" data-g="table">Gehaltstabelle</button></div>
      <button class="btn" data-g="calc">Abgleich-Rechner</button>`;
    openSheet(html);
  }
  const row = (k, v, sub) => `<div class="field"><span>${k}${sub ? `<small class="sub block">${esc(sub)}</small>` : ""}</span><span class="val">${v}</span></div>`;
  function zrow(type, amount, count, perShift) {
    const z = G.activeZ(tarif, sal, type); if (!z.length) return "";
    return row(esc(z.map((x) => x.label).join(", ")), eur(amount), perShift ? `${count} × ${eur(z.reduce((a, x) => a + x.value, 0))}` : `${hrs(count)} × ${eur(z.reduce((a, x) => a + x.value, 0))}`);
  }

  // ---------- Einstellungen ----------
  const TYPES = { monthly: "monatlich fix", perPlanHourSunHol: "je Planstunde an Sonn-/Feiertag", perHourWeekendNight: "je Stunde Wochenende/Nacht",
    perNightShift: "je Nachtdienst", perNightHour: "je Nachtstunde 22–06 (Plan + Journal)", perOvertimeHour: "je Überstunde", none: "nicht verwenden" };
  const CODES = [["T", "T (Tagdienst)"], ["INTER", "INTER"], ["N", "N (Nachtdienst)"], ["TN", "TN (24 h)"], ["PLANQ", "PlanQ"]];
  const num = (id, v, step = "0.01") => `<input type="number" inputmode="decimal" step="${step}" data-s="${id}" value="${v ?? ""}">`;
  const chk = (id, v) => `<input type="checkbox" class="switch sm" data-s="${id}" ${v ? "checked" : ""}>`;
  const sel = (id, v, opts) => `<select data-s="${id}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;

  function openSettings() {
    const sch = G.schemaOf(tarif, sal);
    const groups = sch?.groups || [], stufen = (sch?.rows || []).filter((r) => /^\d+$/.test(r.label) && r.values[sal.group] != null);
    const fts = tarif?.functions || [], ft = fts[sal.func.table];
    const jl = G.journalList(tarif);
    let html = `<div class="sheet-head"><h2>Gehalt einstellen</h2><button class="close" data-close>✕</button></div>
      <p class="info">Alles wird nur auf diesem iPhone gespeichert.</p>
      <h3>Dienstverhältnis</h3><div class="list form">
        <div class="field"><span>Art</span>${sel("dv", sal.dv, [["beamter", "Beamter/Beamtin"], ["vb", "Vertragsbedienstete/r"]])}</div>
        <div class="field"><span>Gehaltstabelle</span>${sel("schema", sal.schema, (tarif?.schemas || []).map((s, i) => [i, s.title || "Tabelle " + (i + 1)]))}</div>
        <div class="field"><span>Verwendungsgruppe</span>${sel("group", sal.group, [["", "–"], ...groups.map((g) => [g, g])])}</div>
        <div class="field"><span>Gehaltsstufe</span>${sel("stufe", sal.stufe, [["", "–"], ...stufen.map((r) => [r.label, `${r.label} (${eur(r.values[sal.group])})`])])}</div>
        <div class="field"><span>Dienstalterszulage</span>${sel("daz", sal.daz, [["", "keine"], ...(sch?.rows || []).filter((r) => !/^\d+$/.test(r.label)).map((r) => [r.label, `${r.label} (${eur(r.values[sal.group] || 0)})`])])}</div>
      </div>
      <h3>Funktionszulage</h3><div class="list form">
        <div class="field"><span>Tabelle</span>${sel("func.table", sal.func.table, [[-1, "keine"], ...fts.map((f, i) => [i, f.title || "Tabelle " + (i + 1)])])}</div>
        ${ft ? `<div class="field"><span>Gruppe</span>${sel("func.group", sal.func.group, [["", "–"], ...Object.keys(ft.groups).map((g) => [g, g])])}</div>
        <div class="field"><span>Funktionsgruppe</span>${sel("func.row", sal.func.row, (ft.groups[sal.func.group] || []).map((_, i) => [i, String(i + 1)]))}</div>
        <div class="field"><span>Funktionsstufe</span>${sel("func.level", sal.func.level, ft.levels.map((l, i) => [i, l]))}</div>` : ""}
      </div>
      <h3>Journaldienst</h3><div class="list form">
        <div class="field"><span>Spalte</span>${sel("journalCol", sal.journalCol, (jl?.columns || []).map((c, i) => [i, c || "Spalte " + (i + 1)]))}</div>
      </div>
      <h3>Zulagen</h3>
      <p class="info">Haken = wird berechnet. „SZ“ = zählt für Sonderzahlung, „ÜD“ = zählt für den Überstunden-Stundensatz, „frei“ = steuerfrei nach § 68 Abs. 1 EStG (bis ${eur(sal.taxParams.sfnMax)}/Monat), „PB“ = Pensionsbeitrag wird abgezogen, „steuerfrei ganz“ = z. B. Reisegebühren. Betrag leer = Wert aus der Tabelle.</p>
      <div class="list">${(sal.zulagen || []).map((z, i) => `<div class="zrow">
        <div class="ztop">${chk(`z.${i}.on`, z.on)}<b>${esc(z.label)}</b><span class="zval">${eur(G.zulageValue(tarif, sal, z))}</span></div>
        <div class="zopts">${sel(`z.${i}.type`, z.type, Object.entries(TYPES))}
          <label>SZ ${chk(`z.${i}.sz`, z.sz)}</label><label>ÜD ${chk(`z.${i}.ud`, z.ud)}</label><label>frei ${chk(`z.${i}.sfn`, z.sfn)}</label><label>PB ${chk(`z.${i}.pb`, z.pb !== false)}</label><label>steuerfrei ganz ${chk(`z.${i}.stfrei`, z.stfrei)}</label>
          <label>Betrag <input type="number" step="0.01" data-s="o.${esc(z.id)}" value="${sal.overrides?.[z.id] ?? ""}" placeholder="Tabelle"></label></div>
      </div>`).join("") || `<div class="row"><div class="grow muted">Erst eine Gehaltstabelle importieren.</div></div>`}</div>
      <h3>Stundenmodell</h3>
      <p class="info">Beginn (Uhr), Dauer, Journalstunden (liegen im Fenster ${sal.journalWindow[0]}–${sal.journalWindow[1]} Uhr; gerechnet wird die für dich ungünstigere Lage) und Art der übrigen Stunden.</p>
      ${["PD", "MDL"].map((rw) => `<div class="list form"><div class="field"><b>${rw === "PD" ? "Plandienst (PD)" : "Überstunden-Zeile (MDL)"}</b></div>
        ${CODES.map(([c, l]) => { const h = sal.hours[rw][c]; return `<div class="hrow"><span>${l}</span>
          <label>ab ${num(`h.${rw}.${c}.start`, h.start, "1")}</label><label>Std. ${num(`h.${rw}.${c}.dur`, h.dur, "1")}</label>
          <label>Journal ${num(`h.${rw}.${c}.journal`, h.journal, "1")}</label>${sel(`h.${rw}.${c}.rest`, h.rest, [["plan", "Plan"], ["ud", "ÜD"]])}</div>`; }).join("")}</div>`).join("")}
      <h3>Wochenend-/Nachtdienstzulage</h3><div class="list form">
        <div class="field"><span>für Planstunden</span>${chk("we.plan", sal.weNight.plan)}</div>
        <div class="field"><span>für Journalstunden</span>${chk("we.journal", sal.weNight.journal)}</div>
        <div class="field"><span>für Überstunden</span>${chk("we.ud", sal.weNight.ud)}</div>
        <div class="field"><span>Feiertage wie Wochenende</span>${chk("we.holidays", sal.weNight.holidays)}</div>
        <div class="field"><span>Nacht von–bis (Uhr)</span><span>${num("we.nightFrom", sal.weNight.nightFrom, "1")} – ${num("we.nightTo", sal.weNight.nightTo, "1")}</span></div>
        <div class="field"><span>Nachtdienst ab Std. in der Nacht</span>${num("nightShiftMinH", sal.nightShiftMinH, "1")}</div>
      </div>
      <h3>Überstunden-Zuschläge</h3><div class="list form">
        <div class="field"><span>Mo–Sa tagsüber %</span>${num("r.day", sal.rates.day, "1")}</div>
        <div class="field"><span>Mo–Sa Nacht %</span>${num("r.night", sal.rates.night, "1")}</div>
        <div class="field"><span>Sonn-/Feiertag bis 8. Std. %</span>${num("r.sun8", sal.rates.sun8, "1")}</div>
        <div class="field"><span>Sonn-/Feiertag ab 9. Std. %</span>${num("r.sunAfter", sal.rates.sunAfter, "1")}</div>
        <div class="field"><span>Teiler Stundensatz</span>${num("r.divisor", sal.rates.divisor, "0.1")}</div>
        <div class="field"><span>Auszahlung nach Monaten</span>${num("payDelay", sal.payDelay, "1")}</div>
      </div>
      <h3>Sozialversicherung</h3><div class="list form">
        ${sal.dv === "vb" ? `<div class="field"><span>SV-Satz gesamt %</span>${num("sv.vbRate", sal.sv.vbRate)}</div>` : `
        <div class="field"><span>KV/SV/WFB % (vom Gehalt + SZ-Zulagen)</span>${num("sv.kv", sal.sv.kv)}</div>
        <div class="field"><span>Pensionsbeitrag %</span>${num("sv.pbBezug", sal.sv.pbBezug)}</div>
        <div class="field"><span>Pensionsbeitrag von allen Bezügen (ab Jg. 1976)</span>${chk("sv.pbAll", sal.sv.pbAll !== false)}</div>
        ${sal.sv.pbAll === false ? `<div class="field"><span>Pensionsbeitrag Nebengebühren %</span>${num("sv.pbNG", sal.sv.pbNG)}</div>` : ""}
        <div class="field"><span>Wohnbauförderung % (falls getrennt)</span>${num("sv.wbf", sal.sv.wbf)}</div>`}
        <div class="field"><span>Höchstbeitragsgrundlage €</span>${num("sv.hbgl", sal.sv.hbgl)}</div>
      </div>
      <h3>Steuer – persönlich</h3><div class="list form">
        <div class="field"><span>Kinder unter 18 (Familienbonus)</span>${num("t.kidsU18", sal.tax.kidsU18, "1")}</div>
        <div class="field"><span>Kinder ab 18 (Familienbonus)</span>${num("t.kidsO18", sal.tax.kidsO18, "1")}</div>
        <div class="field"><span>Familienbonus Anteil</span>${sel("t.fbShare", sal.tax.fbShare, [[100, "100 %"], [50, "50 %"]])}</div>
        <div class="field"><span>Alleinverdiener/-erzieher (Kinder)</span>${sel("t.avab", sal.tax.avab, [[0, "nein"], [1, "ja, 1 Kind"], [2, "ja, 2 Kinder"], [3, "ja, 3 Kinder"], [4, "ja, 4 Kinder"]])}</div>
        <div class="field"><span>Pendlerpauschale €/Monat</span>${num("t.pendlerMonth", sal.tax.pendlerMonth)}</div>
        <div class="field"><span>Pendlereuro €/Jahr</span>${num("t.pendlerEuroYear", sal.tax.pendlerEuroYear)}</div>
        <div class="field"><span>Gewerkschaft</span><span>${sel("t.unionMode", sal.tax.unionMode, [["pct", "% vom Gehalt"], ["eur", "€/Monat"]])} ${num("t.union", sal.tax.union)}</span></div>
        <div class="field"><span>Zukunftssicherung § 3 (1) Z 15a €/Monat</span>${num("t.zukunft", sal.tax.zukunft)}</div>
        <div class="field"><span>Freibetrag lt. Finanzamt €/Monat</span>${num("t.freibetragMonth", sal.tax.freibetragMonth)}</div>
        <div class="field"><span>Sonstige Abzüge €/Monat</span>${num("t.otherMonth", sal.tax.otherMonth)}</div>
      </div>
      <h3>Steuerwerte ${sal.taxParams.year}</h3><div class="list form">
        <div class="field col"><span>Tarifstufen (Grenze € : Satz %, je Zeile)</span><textarea data-s="tp.brackets" rows="7">${sal.taxParams.brackets.map(([l, p]) => `${l >= 1e12 ? "darüber" : l} : ${p}`).join("\n")}</textarea></div>
        <div class="field"><span>Verkehrsabsetzbetrag €/Jahr</span>${num("tp.vab", sal.taxParams.vab)}</div>
        <div class="field"><span>Steuerfrei SFN/SEG €/Monat</span>${num("tp.sfnMax", sal.taxParams.sfnMax)}</div>
        <div class="field"><span>Steuerfreie ÜD-Zuschläge: Stunden / max €</span><span>${num("tp.udMaxH", sal.taxParams.udMaxH, "1")} ${num("tp.udMax", sal.taxParams.udMax)}</span></div>
        <div class="field"><span>Sonderzahlung: Freibetrag / Satz % / Freigrenze</span><span>${num("tp.szFree", sal.taxParams.szFree)} ${num("tp.szRate", sal.taxParams.szRate)} ${num("tp.szFreigrenze", sal.taxParams.szFreigrenze)}</span></div>
        <div class="field"><span>Familienbonus €/Monat (u18 / ab 18)</span><span>${num("tp.fbU18", sal.taxParams.fbU18)} ${num("tp.fbO18", sal.taxParams.fbO18)}</span></div>
      </div>
      <button class="btn primary" data-g="save">Speichern</button>
      <button class="btn" data-g="resetHours">Stundenmodell zurücksetzen</button>`;
    openSheet(html);
  }
  function readSettings() {
    const body = $("#sheet-body");
    body.querySelectorAll("[data-s]").forEach((el) => {
      const k = el.dataset.s, v = el.type === "checkbox" ? el.checked : el.value;
      const n = (x) => (x === "" ? 0 : +x);
      if (k === "dv" || k === "group" || k === "stufe" || k === "daz") sal[k] = v;
      else if (k === "schema" || k === "journalCol" || k === "payDelay" || k === "nightShiftMinH") sal[k] = n(v);
      else if (k.startsWith("func.")) sal.func[k.slice(5)] = k === "func.group" ? v : n(v);
      else if (k.startsWith("z.")) { const [, i, f] = k.split("."); sal.zulagen[+i][f] = f === "type" ? v : v; }
      else if (k.startsWith("o.")) { const id = k.slice(2); if (v === "") delete sal.overrides[id]; else sal.overrides[id] = +v; }
      else if (k.startsWith("h.")) { const [, rw, c, f] = k.split("."); sal.hours[rw][c][f] = f === "rest" ? v : n(v); }
      else if (k.startsWith("we.")) sal.weNight[k.slice(3)] = typeof v === "boolean" ? v : n(v);
      else if (k.startsWith("r.")) sal.rates[k.slice(2)] = n(v);
      else if (k.startsWith("sv.")) sal.sv[k.slice(3)] = typeof v === "boolean" ? v : n(v);
      else if (k.startsWith("t.")) sal.tax[k.slice(2)] = k === "t.unionMode" ? v : n(v);
      else if (k === "tp.brackets") {
        const b = v.split("\n").map((l) => l.split(":").map((x) => x.trim())).filter((p) => p.length === 2)
          .map(([l, p]) => [/darüber|^$/i.test(l) ? 1e12 : +l.replace(/\./g, "").replace(",", "."), +p.replace(",", ".")]);
        if (b.length) sal.taxParams.brackets = b;
      } else if (k.startsWith("tp.")) sal.taxParams[k.slice(3)] = n(v);
    });
    sal.rates.nightFrom = 22; sal.rates.nightTo = 6;
    sal.overrides ||= {};
  }

  // ---------- Tabellen-Editor ----------
  function openTable() {
    if (!tarif) { openSheet(`<div class="sheet-head"><h2>Gehaltstabelle</h2><button class="close" data-close>✕</button></div><div class="warn">Noch keine Tabelle importiert.</div>`); return; }
    const inp = (path, v) => `<input type="number" step="0.01" class="cell" data-t="${path}" value="${v ?? ""}">`;
    let html = `<div class="sheet-head"><h2>Gehaltstabelle</h2><button class="close" data-close>✕</button></div>
      <p class="info">${tarif.fileName ? esc(tarif.fileName) + " · " : ""}gültig ab ${tarif.validFrom ? new Date(tarif.validFrom + "T12:00").toLocaleDateString("de-AT") : "?"}. Werte antippen und ändern, dann Speichern.</p>`;
    tarif.schemas.forEach((s, si) => {
      html += `<h3>${esc(s.title || "Gehälter")}</h3><div class="tscroll"><table class="gt"><tr><th>Stufe</th>${s.groups.map((g) => `<th>${esc(g)}</th>`).join("")}</tr>
        ${s.rows.map((r, ri) => `<tr><th>${esc(r.label)}</th>${s.groups.map((g) => `<td>${inp(`s.${si}.${ri}.${g}`, r.values[g])}</td>`).join("")}</tr>`).join("")}</table></div>`;
    });
    tarif.functions.forEach((f, fi) => {
      html += `<h3>${esc(f.title || "Funktionszulage")}</h3><div class="tscroll"><table class="gt"><tr><th></th>${f.levels.map((l) => `<th>${esc(l)}</th>`).join("")}</tr>
        ${Object.entries(f.groups).map(([g, rows]) => rows.map((r, ri) => `<tr><th>${esc(g)} / ${ri + 1}</th>${r.map((v, li) => `<td>${inp(`f.${fi}.${g}.${ri}.${li}`, v)}</td>`).join("")}</tr>`).join("")).join("")}</table></div>`;
    });
    tarif.lists.forEach((l, li) => {
      html += `<h3>${esc(l.title)}</h3><div class="tscroll"><table class="gt">${l.columns ? `<tr><th></th>${l.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>` : ""}
        ${l.entries.map((e, ei) => `<tr><th>${esc(e.label)}</th>${e.values.map((v, vi) => `<td>${inp(`l.${li}.${ei}.${vi}`, v)}</td>`).join("")}</tr>`).join("")}</table></div>`;
    });
    html += `<button class="btn primary" data-g="saveTable">Speichern</button>`;
    openSheet(html);
  }
  function readTable() {
    $("#sheet-body").querySelectorAll("[data-t]").forEach((el) => {
      const p = el.dataset.t.split("."), v = el.value === "" ? null : +el.value;
      if (p[0] === "s") tarif.schemas[+p[1]].rows[+p[2]].values[p[3]] = v;
      else if (p[0] === "f") tarif.functions[+p[1]].groups[p[2]][+p[3]][+p[4]] = v;
      else if (p[0] === "l") tarif.lists[+p[1]].entries[+p[2]].values[+p[3]] = v;
    });
  }

  // ---------- Abgleich-Rechner ----------
  let calcInp = {};
  function openCalc() {
    const f = (k, l) => `<div class="field"><span>${l}</span><input type="number" step="0.25" inputmode="decimal" data-c="${esc(k)}" value="${calcInp[k] ?? ""}" placeholder="0"></div>`;
    const zs = (sal.zulagen || []).filter((z) => z.on && z.type !== "monthly" && z.type !== "none");
    openSheet(`<div class="sheet-head"><h2>Abgleich-Rechner</h2><button class="close" data-close>✕</button></div>
      <p class="info">Stunden vom Bezugszettel eingeben – der Betrag wird sofort berechnet.</p>
      <h3>Überstunden</h3><div class="list form">${f("ud50", "Mo–Sa 06–22 (50 %)")}${f("ud100", "Mo–Sa 22–06 (100 %)")}${f("sun100", "Sonn-/Feiertag bis 8. Std.")}${f("sun200", "Sonn-/Feiertag ab 9. Std.")}</div>
      <h3>Journal</h3><div class="list form">${f("jwt1", "Werktag 1.–6. Std.")}${f("jwt6", "Werktag ab 6. Std.")}${f("jso1", "Sonn-/Feiertag 1.–6. Std.")}${f("jso6", "Sonn-/Feiertag ab 6. Std.")}</div>
      ${zs.length ? `<h3>Zulagen (Anzahl)</h3><div class="list form">${zs.map((z) => f("z:" + z.id, z.label)).join("")}</div>` : ""}
      <h3>Ergebnis</h3><div class="list" id="calc-out"></div>`);
    updCalc();
  }
  function updCalc() {
    const out = $("#calc-out"); if (!out) return;
    if (!ready()) { out.innerHTML = `<div class="row"><div class="grow muted">Bitte zuerst Gehalt einstellen.</div></div>`; return; }
    const r = G.calcManual(calcInp, tarif, sal);
    out.innerHTML = row("Überstunden-Stundensatz (Grund)", eur(r.udRate)) + r.lines.filter((l) => l[1]).map(([l, a]) => row(esc(l), eur(a))).join("") + row("<b>Summe brutto</b>", "<b>" + eur(r.sum) + "</b>");
  }

  // ---------- Tagesansicht: Stunden bearbeiten ----------
  function daySection(ds) {
    const entries = entriesFor(ctx.personDay(ctx.planForDate(ds), ctx.me(), ds)).entries;
    const e = edits[ds] || {};
    const sick = ctx.isSick(ds, ctx.me());
    const one = G.workMonth([{ ds, entries, sick, edit: e }], tarif || { lists: [] }, sal, SHIFTS);
    const ud = one.ud50 + one.ud100 + one.sun100 + one.sun200;
    const hasMdl = entries.some((x) => x.overtime);
    let html = `<h3>Stunden an diesem Tag</h3><div class="list">
      <div class="field"><span>Plan · Journal · ÜD</span><span class="val">${hrs(one.plan)} · ${hrs(one.journal)} · ${hrs(ud)}</span></div>
      ${ready() && one.variable ? `<div class="field"><span>Variable Bezüge</span><span class="val">${eur(one.variable)}</span></div>` : ""}
      ${sick ? `<div class="field"><span class="muted">Du bist krank gemeldet – Journal, Überstunden und Zulagen entfallen.</span></div>` : ""}
      ${hasMdl ? `<div class="field"><span>Überstunden aus dem Plan entfernen</span><input type="checkbox" class="switch sm" data-g="noMdl" data-ds="${ds}" ${e.noMdl ? "checked" : ""}></div>` : ""}
      ${(e.manual || []).map((m, i) => `<div class="field"><span>${m.kind === "ud" ? "Überstunden" : "Journal"} ${esc(m.from)}–${esc(m.to)}</span><button class="mini" data-g="delMan" data-ds="${ds}" data-i="${i}">Entfernen</button></div>`).join("")}
      <div class="field addman"><select id="man-kind"><option value="ud">Überstunden</option><option value="journal">Journal</option></select>
        <input type="time" id="man-from" value="18:00"><span>–</span><input type="time" id="man-to" value="22:00">
        <button class="mini on" data-g="addMan" data-ds="${ds}">＋</button></div>
    </div>`;
    return html;
  }

  // ---------- Import ----------
  async function importTarif(file, pages) {
    const t = parseTarif(pages);
    if (!t.schemas.length) { toast("In diesem PDF wurde keine Gehaltstabelle erkannt."); return false; }
    t.fileName = file.name; t.importedAt = new Date().toISOString();
    const had = !!tarif;
    tarif = t; store.set("tarif", tarif);
    // Zulagen neu aufbauen, bestehende Auswahl übernehmen
    const old = Object.fromEntries((sal.zulagen || []).map((z) => [z.id, z]));
    sal.zulagen = G.defaultZulagen(tarif).map((z) => (old[z.id] ? { ...z, on: old[z.id].on, type: old[z.id].type, sz: old[z.id].sz, ud: old[z.id].ud, sfn: old[z.id].sfn } : z));
    if (!t.schemas[sal.schema]) sal.schema = 0;
    saveSal();
    toast(had ? "Gehaltstabelle aktualisiert." : "Gehaltstabelle importiert.");
    openSettings();
    return true;
  }

  // ---------- Klicks ----------
  function handleClick(e) {
    const b = e.target.closest("[data-g]"); if (!b) return false;
    const a = b.dataset.g;
    if (a === "open") openSalary(+b.dataset.y, +b.dataset.m);
    else if (a === "mon") { const n = shift(gView.y, gView.m, +b.dataset.d); openSalary(n.y, n.m); }
    else if (a === "settings") openSettings();
    else if (a === "table") openTable();
    else if (a === "calc") openCalc();
    else if (a === "save") { readSettings(); saveSal(); toast("Gespeichert."); ctx.render(); const v = gView || ctx.view(); openSalary(v.y, v.m); }
    else if (a === "resetHours") { sal.hours = JSON.parse(JSON.stringify(G.DEFAULT_HOURS)); saveSal(); openSettings(); toast("Stundenmodell zurückgesetzt."); }
    else if (a === "saveTable") { readTable(); store.set("tarif", tarif); toast("Tabelle gespeichert."); openTable(); }
    else if (a === "noMdl") { const ds = b.dataset.ds; edits[ds] = { ...(edits[ds] || {}), noMdl: b.checked }; saveEdits(); ctx.render(); ctx.reopenDay(ds); }
    else if (a === "delMan") { const ds = b.dataset.ds; edits[ds].manual.splice(+b.dataset.i, 1); saveEdits(); ctx.render(); ctx.reopenDay(ds); }
    else if (a === "addMan") {
      const ds = b.dataset.ds, from = $("#man-from").value, to = $("#man-to").value, kind = $("#man-kind").value;
      if (!from || !to || from === to) { toast("Bitte Uhrzeit von–bis angeben."); return true; }
      edits[ds] = { ...(edits[ds] || {}), manual: [...(edits[ds]?.manual || []), { kind, from, to }] };
      saveEdits(); ctx.render(); ctx.reopenDay(ds); toast("Hinzugefügt.");
    } else return false;
    return true;
  }
  function handleInput(e) {
    // Einstellungen: Auswahlfelder, die andere Felder beeinflussen, sofort übernehmen
    const s = e.target.dataset?.s;
    if (s && ["dv", "schema", "group", "func.table", "func.group", "sv.pbAll"].includes(s)) { readSettings(); saveSal(); openSettings(); return; }
    if (e.target.dataset?.c !== undefined) { calcInp[e.target.dataset.c] = e.target.value; updCalc(); }
  }

  // Kalender: selbst hinzugefügte Überstunden als "+ÜD" kennzeichnen
  function manualChip(ds) {
    const n = (edits[ds]?.manual || []).filter((m) => m.kind === "ud").length;
    return n ? `<span class="chip ot manual" title="Selbst hinzugefügte Überstunden">+ÜD</span>` : "";
  }
  return { openSalary, summaryHtml, manualChip, daySection, importTarif, handleClick, handleInput,
    wipe() { tarif = null; sal = G.DEFAULT_SALARY(); edits = {}; } };
}
