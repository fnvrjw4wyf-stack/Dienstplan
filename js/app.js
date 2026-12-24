import { parsePages, buildPlan, extractPages, entriesFor, SHIFTS, iso } from "./parser.js";
import { setupGehalt } from "./gehalt-ui.js";

const VERSION = "1.5.6";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MONTH_NAMES = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const WD_LONG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

// ---------- Speicher (nur lokal auf dem Gerät) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem("dp." + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { localStorage.setItem("dp." + k, JSON.stringify(v)); },
  clear() { Object.keys(localStorage).filter((k) => k.startsWith("dp.")).forEach((k) => localStorage.removeItem(k)); },
};
let plans = store.get("plans", {});   // { "2026-11": plan }
let me = store.get("me", "");
let events = store.get("events", []); // eigene Termine
// Persönliche Einstellungen – nur auf diesem Gerät, stehen bewusst NICHT im Code:
// rankOrder = Dienstgrade in Sortier-Reihenfolge, excludeTags = Kennzeichen, die nicht in den Stand zählen
let settings = { rankOrder: [], excludeTags: [], ...store.get("settings", {}) };
// Vergleich ohne Rücksicht auf Groß-/Kleinschreibung, Leerzeichen, Punkte und Striche aller Art
// (auch geschützte/unsichtbare Leerzeichen und typografische Bindestriche aus PDFs)
let sick = store.get("sick", {});   // { "2026-11-14": ["Name", ...] } – an diesem Tag krank
let stars = store.get("stars", {}); // { "Name": "gold" | "silver" | "bronze" } – Lieblingskollegen
const STAR = { gold: "Gold", silver: "Silber", bronze: "Bronze" };
const STAR_ORDER = ["gold", "silver", "bronze"];
const isSick = (ds, name) => (sick[ds] || []).includes(name);
function toggleSick(ds, name) {
  const l = new Set(sick[ds] || []);
  l.has(name) ? l.delete(name) : l.add(name);
  if (l.size) sick[ds] = [...l]; else delete sick[ds];
  store.set("sick", sick);
}
const starHtml = (name) => stars[name] ? `<span class="star s-${stars[name]}" title="Lieblingskollege (${STAR[stars[name]]})">★</span>` : "";
// Feld neben dem Dienstgrad nur anzeigen, wenn dort etwas Besonderes steht (nicht die Spaltenüberschrift "uEB")
const infoNote = (p) => (p.info && norm(p.info) !== "ueb" ? p.info : "");
const norm = (x) => String(x || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const now = new Date();
let view = store.get("view", { y: now.getFullYear(), m: now.getMonth() + 1 });
let selected = null;

if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

// ---------- Datenzugriff ----------
function planForDate(d) {
  const key = d.slice(0, 7);
  if (plans[key] && plans[key].from <= d && plans[key].to >= d) return plans[key];
  return Object.values(plans).find((p) => p.from <= d && p.to >= d) || null;
}
function personDay(plan, name, d) {
  const p = plan?.people.find((x) => x.name === name);
  return p ? p.days[d] : undefined;
}
function myEntries(d) {
  const plan = planForDate(d);
  return entriesFor(personDay(plan, me, d));
}
function shiftInfo(e) {
  return SHIFTS[e.code] || { label: e.raw, short: e.raw, cls: "other" };
}
function chipHtml(e) {
  const s = shiftInfo(e);
  let txt = s.short;
  if (e.overtime) txt = "+" + txt;
  return `<span class="chip ${s.cls}${e.overtime ? " ot" : ""}">${esc(txt)}</span>`;
}
function allNames() {
  const set = new Set();
  Object.values(plans).forEach((p) => p.people.forEach((x) => set.add(x.name)));
  return [...set].sort((a, b) => a.localeCompare(b, "de"));
}

// ---------- Kalender ----------
function render() {
  const has = Object.keys(plans).length > 0;
  $("#empty").hidden = has;
  $("#month-title").textContent = `${MONTH_NAMES[view.m - 1]} ${view.y}`;
  store.set("view", view);

  const first = new Date(view.y, view.m - 1, 1, 12);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const today = iso(new Date());
  let html = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i >= 35 && d.getMonth() !== view.m - 1) break;
    const ds = iso(d);
    const { entries, note } = myEntries(ds);
    const cls = ["day", d.getMonth() !== view.m - 1 && "out", ds === today && "today", ds === selected && "sel"].filter(Boolean).join(" ");
    html += `<button class="${cls}" data-date="${ds}"><span class="num">${d.getDate()}</span>${entries.map((e) => chipHtml(e) + (e.notes?.length ? `<span class="anno">${esc(e.notes.join(" · "))}</span>` : "")).join("")}${note ? `<span class="anno">${esc(note)}</span>` : ""}${gehalt.manualChip(ds)}${eventsCellHtml(ds)}${(() => { const st = starsWithMe(ds); return st.length ? `<span class="stars">${st.slice(0, 4).map((c) => `<span class="star s-${c}">★</span>`).join("")}${st.length > 4 ? "+" : ""}</span>` : ""; })()}</button>`;
  }
  $("#grid").innerHTML = html;
  renderSummary();
}

function renderSummary() {
  const days = new Date(view.y, view.m, 0).getDate();
  let hours = 0, otHours = 0, credit = 0, off = 0, any = false;
  const counts = {};
  for (let i = 1; i <= days; i++) {
    const ds = `${view.y}-${String(view.m).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
    if (!planForDate(ds)) continue;
    any = true;
    for (const e of myEntries(ds).entries) {
      const s = SHIFTS[e.code];
      const key = (e.overtime ? "+" : "") + (s ? s.short : e.raw);
      counts[key] = (counts[key] || 0) + 1;
      if (!s) continue;
      if (s.credit) credit += s.h;
      else if (!s.off) (e.overtime ? (otHours += s.h) : (hours += s.h));
      if (s.off) off++;
    }
  }
  if (!any) {
    $("#summary").innerHTML = `<p class="muted">Für ${MONTH_NAMES[view.m - 1]} ist noch kein Plan importiert.</p>`;
    return;
  }
  const order = Object.keys(counts).sort();
  void hours; void otHours; void credit;
  $("#summary").innerHTML = `
    <h3>Mein Monat</h3>
    ${gehalt.summaryHtml(view.y, view.m)}
    <div class="counts">${order.map((k) => {
      const ot = k.startsWith("+"); const code = Object.keys(SHIFTS).find((c) => SHIFTS[c].short === k.replace("+", ""));
      const cls = code ? SHIFTS[code].cls : "other";
      return `<span class="chip ${cls}${ot ? " ot" : ""}">${esc(k)} × ${counts[k]}</span>`;
    }).join("")}</div>
    <p class="info">Stunden laut Stundenmodell (änderbar unter Stunden &amp; Gehalt → Gehalt einstellen).</p>`;
}

function renderLegend() {
  $("#legend").innerHTML = ["T", "N", "TN", "INTER", "PLANQ", "WF", "U"].map((c) =>
    `<span class="chip ${SHIFTS[c].cls}">${esc(SHIFTS[c].short)} ${esc(SHIFTS[c].label)}</span>`).join("") +
    `<span class="chip t ot">+ Überstunden</span>` + `<span class="chip ot manual">+ÜD selbst eingetragen</span>` +
    `<span class="chip other"><span class="s-gold">★</span> Lieblingskollege mit dir im Dienst</span>`;
}

// ---------- Tagesdetail ----------
function openDay(ds) {
  selected = ds; render();
  const d = new Date(ds + "T12:00");
  const plan = planForDate(ds);
  const mine = myEntries(ds);
  let html = `<div class="sheet-head"><h2>${WD_LONG[d.getDay()]}, ${d.getDate()}. ${MONTH_NAMES[d.getMonth()]}</h2><button class="close" data-close>✕</button></div>`;

  html += `<h3>Mein Dienst</h3><div class="list">`;
  if (!plan) html += `<div class="row"><div class="grow muted">Kein Plan für diesen Tag importiert.</div></div>`;
  else if (!mine.entries.length) html += `<div class="row"><div class="grow">Frei</div></div>`;
  for (const e of mine.entries) {
    const s = shiftInfo(e);
    const time = s.from ? `${s.from} – ${s.to} Uhr` : "";
    html += `<div class="row">${chipHtml(e)}<div class="grow"><div>${esc(s.label)}${e.overtime ? '<span class="badge ot">Überstunden</span>' : ""}</div>
      <div class="sub">${esc(time)}</div>${e.notes?.length ? `<div class="note">${esc(e.notes.join(" · "))}</div>` : ""}</div></div>`;
  }
  if (mine.note) html += `<div class="row"><div class="grow"><div class="sub">Anmerkung</div>${esc(mine.note)}</div></div>`;
  html += `</div>`;

  if (plan) html += gehalt.daySection(ds);
  html += `<h3>Meine Termine</h3><div class="list">`;
  for (const ev of eventsOn(ds)) {
    html += `<button class="row ev-row" data-ev="${ev.id}"><span class="ev-dot c-${ev.color}"></span><div class="grow"><div>${esc(ev.title)}</div>
      <div class="sub">${esc([eventTime(ev), ev.repeat !== "none" ? REPEAT[ev.repeat] : ""].filter(Boolean).join(" · "))}</div>
      ${ev.note ? `<div class="sub">${esc(ev.note)}</div>` : ""}</div><span class="chev">›</span></button>`;
  }
  html += `<button class="row add-row" data-new-ev="${ds}">＋ Termin hinzufügen</button></div>`;

  if (plan) html += colleaguesHtml(plan, ds, mine.entries);
  openSheet(html);
}

// ---------- Eigene Termine ----------
const REPEAT = { none: "Einmalig", weekly: "Jede Woche", monthly: "Jeden Monat", yearly: "Jedes Jahr" };
const COLORS = { blue: "Blau", green: "Grün", orange: "Orange", red: "Rot", purple: "Lila", gray: "Grau" };
const addDays = (ds, n) => { const d = new Date(ds + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
const dayDiff = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);

function occursOn(ev, ds) {
  const span = Math.max(0, dayDiff(ev.date, ev.endDate || ev.date));
  for (let k = 0; k <= span; k++) {
    const base = addDays(ds, -k);
    if (base < ev.date) break;
    if (base === ev.date) return true;
    const b = new Date(base + "T12:00"), s = new Date(ev.date + "T12:00");
    if (ev.repeat === "weekly" && dayDiff(ev.date, base) % 7 === 0) return true;
    if (ev.repeat === "monthly" && b.getDate() === s.getDate()) return true;
    if (ev.repeat === "yearly" && b.getDate() === s.getDate() && b.getMonth() === s.getMonth()) return true;
  }
  return false;
}
function eventsOn(ds) {
  return events.filter((e) => occursOn(e, ds))
    .sort((a, b) => (a.allDay === b.allDay ? (a.start || "").localeCompare(b.start || "") : a.allDay ? -1 : 1));
}
function eventTime(ev) {
  const multi = ev.endDate && ev.endDate !== ev.date;
  const fmt = (x) => { const d = new Date(x + "T12:00"); return `${d.getDate()}.${d.getMonth() + 1}.`; };
  if (ev.allDay) return multi ? `ganztägig, ${fmt(ev.date)} – ${fmt(ev.endDate)}` : "ganztägig";
  const t = `${ev.start || "?"}${ev.end ? " – " + ev.end : ""} Uhr`;
  return multi ? `${fmt(ev.date)} ${ev.start || ""} – ${fmt(ev.endDate)} ${ev.end || ""}` : t;
}
function eventsCellHtml(ds) {
  const list = eventsOn(ds);
  if (!list.length) return "";
  const shown = list.slice(0, 2).map((e) => `<span class="ev c-${e.color}">${esc(e.title)}</span>`).join("");
  return shown + (list.length > 2 ? `<span class="anno">+${list.length - 2} weitere</span>` : "");
}
function saveEvents() { store.set("events", events); }

function openEventEditor(ev) {
  const isNew = !ev.id;
  const e = { allDay: true, start: "", end: "", endDate: "", repeat: "none", color: "blue", note: "", title: "", ...ev };
  openSheet(`<div class="sheet-head"><h2>${isNew ? "Neuer Termin" : "Termin bearbeiten"}</h2><button class="close" data-close>✕</button></div>
    <div class="list form">
      <div class="field"><input id="ev-title" type="text" placeholder="Titel" maxlength="80" value="${esc(e.title)}" autocomplete="off"></div>
      <div class="field"><span>Ganztägig</span><input id="ev-allday" type="checkbox" class="switch" ${e.allDay ? "checked" : ""}></div>
      <div class="field"><span>Datum</span><input id="ev-date" type="date" value="${e.date}"></div>
      <div class="field timefield"><span>Von</span><input id="ev-start" type="time" value="${e.start}"></div>
      <div class="field timefield"><span>Bis</span><input id="ev-end" type="time" value="${e.end}"></div>
      <div class="field"><span>Endet am <small class="muted">(mehrtägig)</small></span><input id="ev-enddate" type="date" value="${e.endDate || ""}"></div>
      <div class="field"><span>Wiederholen</span><select id="ev-repeat">${Object.entries(REPEAT).map(([k, v]) => `<option value="${k}" ${k === e.repeat ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="field"><span>Farbe</span><span class="colors">${Object.entries(COLORS).map(([k, v]) => `<button type="button" class="ev-dot big c-${k}${k === e.color ? " on" : ""}" data-color="${k}" aria-label="${v}"></button>`).join("")}</span></div>
      <div class="field"><textarea id="ev-note" rows="3" placeholder="Notiz" maxlength="500">${esc(e.note)}</textarea></div>
    </div>
    <button class="btn primary" id="ev-save">Speichern</button>
    ${isNew ? "" : `<button class="btn danger" id="ev-del">Termin löschen</button>`}
    <button class="btn" id="ev-cancel">Abbrechen</button>`);

  let color = e.color;
  const syncTime = () => document.querySelectorAll(".timefield").forEach((f) => (f.hidden = $("#ev-allday").checked));
  syncTime();
  $("#ev-allday").onchange = syncTime;
  document.querySelectorAll("[data-color]").forEach((b) => (b.onclick = () => {
    color = b.dataset.color;
    document.querySelectorAll("[data-color]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  $("#ev-cancel").onclick = () => openDay(e.date);
  $("#ev-save").onclick = () => {
    const title = $("#ev-title").value.trim();
    const date = $("#ev-date").value;
    if (!title) { toast("Bitte einen Titel eingeben."); return; }
    if (!date) { toast("Bitte ein Datum wählen."); return; }
    let endDate = $("#ev-enddate").value;
    if (endDate && endDate < date) { toast("Das Ende liegt vor dem Beginn."); return; }
    if (endDate === date) endDate = "";
    const allDay = $("#ev-allday").checked;
    const rec = { id: e.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), title, date, endDate,
      allDay, start: allDay ? "" : $("#ev-start").value, end: allDay ? "" : $("#ev-end").value,
      repeat: $("#ev-repeat").value, color, note: $("#ev-note").value.trim() };
    events = events.filter((x) => x.id !== rec.id).concat(rec);
    try { saveEvents(); } catch (err) { toast("Speichern fehlgeschlagen: " + err.message); return; }
    toast(isNew ? "Termin gespeichert." : "Termin geändert.");
    openDay(date);
  };
  if (!isNew) $("#ev-del").onclick = () => {
    if (!confirm(`Termin „${e.title}“ löschen?${e.repeat !== "none" ? " (alle Wiederholungen)" : ""}`)) return;
    events = events.filter((x) => x.id !== e.id); saveEvents();
    toast("Termin gelöscht."); openDay(e.date);
  };
  if (isNew) setTimeout(() => $("#ev-title")?.focus(), 250);
}

function openAddMenu() {
  const d = selected || (view.y === now.getFullYear() && view.m === now.getMonth() + 1 ? iso(new Date()) : `${view.y}-${String(view.m).padStart(2, "0")}-01`);
  openSheet(`<div class="sheet-head"><h2>Hinzufügen</h2><button class="close" data-close>✕</button></div>
    <div class="list">
      <button class="row add-row" data-new-ev="${d}">📅 Eigener Termin</button>
      <label class="row add-row">📄 Dienstplan-PDF importieren<input type="file" accept="application/pdf,.pdf" hidden></label>
      <label class="row add-row">💶 Gehaltstabelle (PDF) importieren<input type="file" data-kind="tarif" accept="application/pdf,.pdf" hidden></label>
    </div>`);
}

// Kennzeichen aus den Einstellungen, wegen denen jemand nicht in den Stand zählt.
// Geprüft werden Dienstgrad, Feld neben dem Dienstgrad und die Einträge des Tages.
function excludedTag(person, day) {
  const tags = settings.excludeTags.map(norm);
  if (!person || !tags.some(Boolean)) return null;
  const txt = norm([person.rank, person.info, day?.pd, day?.mdl, day?.anm].join(" "));
  const i = tags.findIndex((t) => t && txt.includes(t));
  return i >= 0 ? settings.excludeTags[i] : null;
}
const GROUPS = [
  { key: "day", test: (s) => s.day },
  { key: "night", test: (s) => s.night && s !== SHIFTS.PLANQ },
  { key: "planq", test: (s) => s === SHIFTS.PLANQ },
];
// In welchen Dienstgruppen (Tag/Nacht/PlanQ) ist jemand an diesem Tag im Stand?
function standGroups(plan, p, ds) {
  const out = new Set();
  if (!p || isSick(ds, p.name) || excludedTag(p, p.days[ds])) return out;
  for (const e of entriesFor(p.days[ds]).entries) {
    const s = SHIFTS[e.code];
    if (s && !s.off) GROUPS.forEach((g) => g.test(s) && out.add(g.key));
  }
  return out;
}
// Sterne der Lieblingskollegen, die mit mir im Dienst sind (für den Kalender)
function starsWithMe(ds) {
  const plan = planForDate(ds);
  if (!plan || !Object.keys(stars).length) return [];
  const mine = standGroups(plan, plan.people.find((x) => x.name === me), ds);
  if (!mine.size) return [];
  return plan.people.filter((p) => p.name !== me && stars[p.name] && [...standGroups(plan, p, ds)].some((g) => mine.has(g)))
    .map((p) => stars[p.name]).sort((a, b) => STAR_ORDER.indexOf(a) - STAR_ORDER.indexOf(b));
}

function colleaguesHtml(plan, ds, myE) {
  const groups = [
    { key: "day", title: "Tagdienst 06 – 18", test: (s) => s.day },
    { key: "night", title: "Nachtdienst 18 – 06", test: (s) => s.night && s !== SHIFTS.PLANQ },
    { key: "planq", title: "Planquadrat 18 – 02", test: (s) => s === SHIFTS.PLANQ },
  ];
  const myGroups = new Set();
  const meP = plan.people.find((x) => x.name === me);
  if (!excludedTag(meP, meP?.days[ds]) && !isSick(ds, me)) {
    for (const e of myE) { const s = SHIFTS[e.code]; if (s) groups.forEach((g) => g.test(s) && myGroups.add(g.key)); }
  }

  const members = Object.fromEntries(groups.map((g) => [g.key, []]));
  const offList = [], otherList = [];
  for (const p of plan.people) {
    const day = p.days[ds];
    const { entries } = entriesFor(day);
    const tag = excludedTag(p, day);
    const ill = isSick(ds, p.name);
    for (const e of entries) {
      const s = SHIFTS[e.code];
      if (s && !s.off && ill) { otherList.push({ p, e, ill: true, canSick: true }); continue; }
      if (!s || (tag && !s.off)) { otherList.push({ p, e, tag }); continue; }
      if (s.off) { offList.push({ p, e }); continue; }
      groups.forEach((g) => { if (g.test(s)) members[g.key].push({ p, e, canSick: true }); });
    }
  }
  // Sortierung: Dienstgrad laut eigener Reihenfolge, dann Name
  const order = settings.rankOrder.map(norm);
  const rankIdx = (r) => { const i = order.indexOf(norm(r)); return i < 0 ? order.length : i; };
  const rowsFor = (arr) => arr.sort((a, b) => rankIdx(a.p.rank) - rankIdx(b.p.rank) || a.p.name.localeCompare(b.p.name, "de"))
    .map(({ p, e, tag, ill, canSick }) => {
      const info = infoNote(p);
      const sub = [p.rank, info && norm(info) !== norm(tag) ? info : "", tag && !(e.notes || []).includes(tag) ? tag : "", ...(e.notes || [])].filter(Boolean).join(" · ");
      return `<div class="row tap${p.name === me ? " me" : ""}${ill ? " ill" : ""}" data-person="${esc(p.name)}" data-day="${ds}">${chipHtml(e)}
      <div class="grow">${esc(p.name)}${starHtml(p.name)}${p.name === me ? '<span class="badge">Du</span>' : ""}${ill ? '<span class="badge sick">Krank</span>' : ""}
      <div class="sub">${esc(sub)}</div></div>
      <span class="chev">›</span></div>`;
    }).join("");

  const sorted = [...groups].sort((a, b) => myGroups.has(b.key) - myGroups.has(a.key));
  let html = "";
  for (const g of sorted) {
    const arr = members[g.key];
    if (!arr.length) continue;
    const n = arr.filter((x) => x.p.name !== me).length;
    // gleiche Person (z. B. TN) nur einmal pro Gruppe
    html += `<h3>${myGroups.has(g.key) ? "Mit dir · " : ""}${g.title} (${n}${myGroups.has(g.key) ? " Kolleg:innen" : ""})</h3><div class="list">${rowsFor(arr)}</div>`;
  }
  if (!html) html = `<h3>Kolleg:innen</h3><div class="list"><div class="row"><div class="grow muted">An diesem Tag ist niemand eingeteilt.</div></div></div>`;
  if (otherList.length) html += `<h3>Sonstiges</h3><div class="list">${rowsFor(otherList)}</div>`;
  if (offList.length) html += `<h3></h3><details class="list"><summary>Urlaub / frei (${offList.length})</summary>${rowsFor(offList)}</details>`;
  return html;
}

// Zeigt, was die App für eine Person aus dem Plan gelesen hat (zur Kontrolle)
function openPersonInfo(name, ds) {
  const plan = planForDate(ds);
  const p = plan?.people.find((x) => x.name === name);
  if (!p) return;
  const day = p.days[ds] || {};
  const tags = settings.excludeTags;
  const txt = norm([p.rank, p.info, day.pd, day.mdl, day.anm].join(" "));
  const hit = tags.find((t) => norm(t) && txt.includes(norm(t)));
  const row = (k, v) => `<div class="field"><span>${k}</span><span class="val">${v ? `„${esc(v)}“` : '<span class="muted">leer</span>'}</span></div>`;
  const ill = isSick(ds, name);
  const onDuty = entriesFor(day).entries.some((e) => SHIFTS[e.code] && !SHIFTS[e.code].off);
  openSheet(`<div class="sheet-head"><h2>${esc(p.name)}${starHtml(name)}</h2><button class="close" data-close>✕</button></div>
    ${onDuty ? `<h3>Stand am ${new Date(ds + "T12:00").toLocaleDateString("de-AT")}</h3>
    <button class="btn ${ill ? "" : "danger"}" data-sick="${esc(name)}" data-day="${ds}">${ill ? "Wieder in den Stand stellen" : "Als krank markieren"}</button>
    <p class="info">${ill ? "Ist an diesem Tag als krank markiert und steht unter „Sonstiges“." : "Nimmt die Person an diesem Tag aus dem Stand; sie steht dann mit „Krank“ unter „Sonstiges“."}</p>` : ""}
    <h3>Lieblingskollege</h3>
    <div class="list"><div class="field"><span>Stern</span><span class="colors">${STAR_ORDER.map((k) =>
      `<button class="starbtn s-${k}${stars[name] === k ? " on" : ""}" data-star="${k}" data-name="${esc(name)}" data-day="${ds}" aria-label="${STAR[k]}">★</button>`).join("")}
      <button class="starbtn none${!stars[name] ? " on" : ""}" data-star="none" data-name="${esc(name)}" data-day="${ds}" aria-label="Kein Stern">✕</button></span></div></div>
    <p class="info">Gold, Silber oder Bronze antippen. Lieblingskollegen werden mit Stern angezeigt, wenn sie im Dienst sind.</p>
    <h3>Gelesen aus dem Plan · ${new Date(ds + "T12:00").toLocaleDateString("de-AT")}</h3>
    <div class="list">
      ${row("Dienstgrad", p.rank)}
      ${row("Feld neben Dienstgrad", p.info === undefined ? "" : p.info)}
      ${row("PD", day.pd)}${row("MDL", day.mdl)}${row("Anm.", day.anm)}${row("Weitere Zeilen", day.x)}
    </div>
    ${p.info === undefined ? `<div class="warn">Dieser Plan wurde mit einer älteren Version importiert. Bitte den Plan neu importieren.</div>` : ""}
    <div class="${hit || ill ? "info" : "warn"}">${ill ? "An diesem Tag als krank markiert – zählt nicht zum Stand. " : ""}${hit ? `Kennzeichen „${esc(hit)}“ erkannt – zählt nicht zum Stand.` : (tags.length ? `Keines der Kennzeichen (${esc(tags.join(", "))}) gefunden.` : "Es sind keine Kennzeichen eingestellt (⚙︎ → Sortierung und Stand).")}</div>
    <button class="btn" data-back="${ds}">Zurück zum Tag</button>`);
}

// ---------- Sheet / Toast ----------
function openSheet(html) {
  $("#sheet-body").innerHTML = html;
  $("#sheet").hidden = false; $("#backdrop").hidden = false;
  $("#sheet-body").scrollTop = 0;
}
function closeSheet() {
  $("#sheet").hidden = true; $("#backdrop").hidden = true;
  if (selected) { selected = null; render(); }
}
let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3000);
}

// ---------- Import ----------
let pdfjs = null;
async function loadPdfJs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import("../lib/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../lib/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs;
}

let pending = null;
async function handleFile(file) {
  if (!file) return;
  toast("PDF wird gelesen …");
  try {
    const lib = await loadPdfJs();
    const data = new Uint8Array(await file.arrayBuffer());
    const pages = await extractPages(lib, data, { standardFontDataUrl: new URL("../lib/standard_fonts/", import.meta.url).href });
    const parsed = parsePages(pages);
    if (!parsed.people.length || !parsed.weekdays.length) {
      openSheet(`<div class="sheet-head"><h2>Nicht erkannt</h2><button class="close" data-close>✕</button></div>
        <p>In diesem PDF wurde keine Dienstplan-Tabelle gefunden (keine Zeile mit Wochentagen Mo.–So.).</p>
        <p class="muted">Ist es ein eingescannter Plan? Dann enthält das PDF keinen Text, der ausgelesen werden kann.</p>`);
      return;
    }
    let guess = parsed.monthGuess || guessFromName(file.name);
    if (!guess) { const n = new Date(); n.setMonth(n.getMonth() + 1); guess = { year: n.getFullYear(), month: n.getMonth() + 1 }; }
    pending = { parsed, fileName: file.name, year: guess.year, month: guess.month, detected: !!(parsed.monthGuess || guessFromName(file.name)) };
    showImportDialog();
    $("#toast").hidden = true;
  } catch (err) {
    console.error(err);
    toast("Fehler beim Lesen: " + (err?.message || err));
  }
}
async function handleTarifFile(file) {
  if (!file) return;
  toast("Gehaltstabelle wird gelesen …");
  try {
    const lib = await loadPdfJs();
    const pages = await extractPages(lib, new Uint8Array(await file.arrayBuffer()), { standardFontDataUrl: new URL("../lib/standard_fonts/", import.meta.url).href });
    await gehalt.importTarif(file, pages);
  } catch (err) { console.error(err); toast("Fehler beim Lesen: " + (err?.message || err)); }
}

function guessFromName(name) {
  const m = name.match(/(20\d\d)[-_. ]?(0[1-9]|1[0-2])/) || null;
  if (m) return { year: +m[1], month: +m[2] };
  const n = name.match(/(0[1-9]|1[0-2])[-_. ](20\d\d)/);
  return n ? { year: +n[2], month: +n[1] } : null;
}

function showImportDialog() {
  const { parsed, year, month } = pending;
  const plan = buildPlan(parsed, year, month, pending.fileName);
  const names = parsed.people.map((p) => p.name);
  const meSel = pending.meChoice ?? (names.includes(me) ? me : "");
  const yearOpts = [year - 1, year, year + 1].map((y) => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("");
  const monthOpts = MONTH_NAMES.map((n, i) => `<option value="${i + 1}" ${i + 1 === month ? "selected" : ""}>${n}</option>`).join("");
  const fmt = (s) => { const d = new Date(s + "T12:00"); return `${WD_LONG[d.getDay()].slice(0, 2)} ${d.getDate()}.${d.getMonth() + 1}.`; };
  const exists = plans[plan.key];

  openSheet(`<div class="sheet-head"><h2>Plan importieren</h2><button class="close" data-close>✕</button></div>
    <p class="info">${esc(pending.fileName)} · ${parsed.people.length} Personen · ${parsed.weekdays.length} Tage</p>
    <div class="list">
      <div class="field"><span>Monat</span><span><select id="imp-month">${monthOpts}</select> <select id="imp-year">${yearOpts}</select></span></div>
      <div class="field"><span>Zeitraum</span><span>${fmt(plan.from)} – ${fmt(plan.to)}</span></div>
      <div class="field"><span>Ich bin</span><select id="imp-me"><option value="">– bitte wählen –</option>${names.map((n) => `<option ${n === meSel ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
    </div>
    ${!pending.detected ? `<div class="warn">Der Monat steht nicht im PDF. Bitte prüfen, ob <b>${MONTH_NAMES[month - 1]} ${year}</b> stimmt.</div>` : ""}
    ${plan.mismatches ? `<div class="warn">Achtung: Bei ${plan.mismatches} Spalten passt der Wochentag nicht zum Datum. Bitte Monat prüfen.</div>` : ""}
    ${exists ? `<div class="warn">Für ${MONTH_NAMES[month - 1]} ${year} gibt es schon einen Plan. Er wird ersetzt.</div>` : ""}
    <h3>Vorschau: meine ersten Dienste</h3><div class="list" id="imp-preview"></div>
    <button class="btn primary" id="imp-ok">Übernehmen</button>
    <p class="info">Gespeichert wird nur auf diesem iPhone. Das PDF selbst wird nicht aufbewahrt.</p>`);

  const updatePreview = () => {
    const name = $("#imp-me").value;
    const p = plan.people.find((x) => x.name === name);
    if (!p) { $("#imp-preview").innerHTML = `<div class="row"><div class="grow muted">Wähle oben deinen Namen.</div></div>`; return; }
    const ds = Object.keys(p.days).sort().filter((d) => entriesFor(p.days[d]).entries.length).slice(0, 6);
    $("#imp-preview").innerHTML = ds.map((d) => `<div class="row"><div class="grow">${fmt(d)}</div>${entriesFor(p.days[d]).entries.map(chipHtml).join(" ")}</div>`).join("")
      || `<div class="row"><div class="grow muted">Keine Dienste gefunden.</div></div>`;
  };
  updatePreview();
  $("#imp-me").onchange = () => { pending.meChoice = $("#imp-me").value; updatePreview(); };
  const reparse = () => { pending.year = +$("#imp-year").value; pending.month = +$("#imp-month").value; pending.detected = true; pending.meChoice = $("#imp-me").value; showImportDialog(); };
  $("#imp-month").onchange = reparse; $("#imp-year").onchange = reparse;
  $("#imp-ok").onclick = () => {
    const name = $("#imp-me").value;
    if (!name) { toast("Bitte zuerst deinen Namen wählen."); return; }
    try {
      plans[plan.key] = plan; store.set("plans", plans);
      me = name; store.set("me", me);
    } catch (e) { toast("Speichern fehlgeschlagen: " + e.message); return; }
    pending = null;
    view = { y: plan.year, m: plan.month };
    closeSheet(); render();
    toast(`${MONTH_NAMES[plan.month - 1]} ${plan.year} importiert.`);
  };
}

// ---------- Einstellungen ----------
function foundRanks() {
  const c = {};
  Object.values(plans).forEach((pl) => pl.people.forEach((x) => { if (x.rank) c[x.rank] = (c[x.rank] || 0) + 1; }));
  return Object.keys(c).sort((a, b) => c[b] - c[a]);
}
function openSettings() {
  const keys = Object.keys(plans).sort().reverse();
  const names = allNames();
  openSheet(`<div class="sheet-head"><h2>Einstellungen</h2><button class="close" data-close>✕</button></div>
    <div class="list"><div class="field"><span>Ich bin</span><select id="set-me"><option value="">–</option>${names.map((n) => `<option ${n === me ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div></div>
    <h3>Importierte Pläne</h3>
    <div class="list">${keys.length ? keys.map((k) => { const p = plans[k]; return `<div class="row"><div class="grow">${MONTH_NAMES[p.month - 1]} ${p.year}
      <div class="sub">${p.people.length} Personen · importiert ${new Date(p.importedAt).toLocaleDateString("de-AT")}</div></div>
      <button class="close" data-del="${k}" aria-label="Löschen">🗑</button></div>`; }).join("") : `<div class="row"><div class="grow muted">Keine</div></div>`}</div>
    <h3>Sortierung und Stand</h3>
    <div class="list form">
      <div class="field col"><span>Reihenfolge der Dienstgrade <small class="muted">(höchster zuerst, mit Beistrich getrennt)</small></span>
        <textarea id="set-ranks" rows="2" placeholder="z. B. A, B, C">${esc(settings.rankOrder.join(", "))}</textarea>
        ${foundRanks().length ? `<span class="sub">Im Plan gefunden: ${esc(foundRanks().join(", "))}</span>` : ""}</div>
      <div class="field col"><span>Nicht in den Stand zählen, wenn im Plan steht: <small class="muted">(mit Beistrich getrennt)</small></span>
        <textarea id="set-excl" rows="2" placeholder="z. B. Kurs, Sonderdienst">${esc(settings.excludeTags.join(", "))}</textarea>
        <span class="sub">Diese Personen erscheinen dann unter „Sonstiges“.</span></div>
    </div>
    <button class="btn" id="set-save-sort">Speichern</button>
    <p class="info">Diese Angaben werden nur auf diesem iPhone gespeichert und stehen nicht im öffentlichen Programmcode.</p>
    <h3>Lieblingskollegen</h3>
    <div class="list">${Object.keys(stars).length ? Object.entries(stars).sort((a, b) => STAR_ORDER.indexOf(a[1]) - STAR_ORDER.indexOf(b[1]) || a[0].localeCompare(b[0], "de"))
      .map(([n, c]) => `<div class="row"><div class="grow">${esc(n)}<span class="star s-${c}">★</span><div class="sub">${STAR[c]}</div></div>
      <button class="mini" data-star="none" data-name="${esc(n)}">Entfernen</button></div>`).join("")
      : `<div class="row"><div class="grow muted">Noch keine. In der Tagesansicht auf eine Person tippen und einen Stern vergeben.</div></div>`}</div>
    <h3>Daten</h3>
    <button class="btn danger" id="set-wipe">Alle Daten löschen</button>
    <h3>Datenschutz</h3>
    <p class="info">Die App arbeitet vollständig offline. PDFs werden ausschließlich auf diesem Gerät ausgelesen; es gibt keinen Server, keine Analyse und keine Weitergabe. Eine Sicherheitsrichtlinie im Code blockiert zusätzlich Datenanfragen an fremde Server. Wichtig: Wer dein GitHub-Konto übernimmt, könnte den Code verändern – schütze es deshalb mit Zwei-Faktor-Anmeldung. Gespeichert werden nur die erkannten Dienste, Namen und deine eigenen Termine, im App-Speicher dieses iPhones.</p>
    <p class="info">Hinweis: Wird die App vom Home-Bildschirm gelöscht, sind auch die Daten weg. Dann einfach die PDFs neu importieren.</p>
    <p class="info">Version ${VERSION}</p>
    <button class="btn" id="set-update">Nach neuer Version suchen</button>`);
  $("#set-update").onclick = checkUpdate;
  $("#set-me").onchange = (e) => { me = e.target.value; store.set("me", me); render(); };
  $("#set-save-sort").onclick = () => {
    const list = (v) => v.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
    settings = { ...settings, rankOrder: list($("#set-ranks").value), excludeTags: list($("#set-excl").value) };
    store.set("settings", settings); toast("Gespeichert.");
  };
  $("#set-wipe").onclick = () => {
    if (!confirm("Alle importierten Pläne, eigenen Termine und Einstellungen von diesem iPhone löschen?")) return;
    store.clear(); gehalt.wipe(); plans = {}; me = ""; events = []; settings = { rankOrder: [], excludeTags: [] }; sick = {}; stars = {}; closeSheet(); render(); toast("Alle Daten gelöscht.");
  };
  $("#sheet-body").querySelectorAll("[data-del]").forEach((b) => b.onclick = () => {
    const k = b.dataset.del;
    if (!confirm(`Plan ${MONTH_NAMES[plans[k].month - 1]} ${plans[k].year} löschen?`)) return;
    delete plans[k]; store.set("plans", plans); render(); openSettings();
  });
}

// ---------- Stunden & Gehalt ----------
const gehalt = setupGehalt({
  $, esc, store, openSheet, toast, MONTH_NAMES, entriesFor, SHIFTS,
  planForDate, personDay, me: () => me, isSick, render: () => render(), view: () => view,
  reopenDay: (ds) => { const y = $("#sheet-body").scrollTop; openDay(ds); $("#sheet-body").scrollTop = y; },
});

// ---------- Ereignisse ----------
document.addEventListener("change", (e) => {
  if (e.target.matches('input[type=file]')) {
    const f = e.target.files[0], kind = e.target.dataset.kind; e.target.value = ""; closeSheet();
    kind === "tarif" ? handleTarifFile(f) : handleFile(f);
    return;
  }
  if (e.target.closest("#sheet")) gehalt.handleInput(e);
});
document.addEventListener("input", (e) => { if (e.target.dataset?.c !== undefined) gehalt.handleInput(e); });
$("#btn-salary").onclick = () => gehalt.openSalary(view.y, view.m);
$("#btn-add").onclick = openAddMenu;
$("#grid").addEventListener("click", (e) => { const b = e.target.closest(".day"); if (b) openDay(b.dataset.date); });
$("#btn-prev").onclick = () => { view = view.m === 1 ? { y: view.y - 1, m: 12 } : { y: view.y, m: view.m - 1 }; render(); };
$("#btn-next").onclick = () => { view = view.m === 12 ? { y: view.y + 1, m: 1 } : { y: view.y, m: view.m + 1 }; render(); };
$("#btn-settings").onclick = openSettings;
$("#backdrop").onclick = closeSheet;
$("#sheet").addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) return closeSheet();
  if (gehalt.handleClick(e)) return;
  const n = e.target.closest("[data-new-ev]"); if (n) return openEventEditor({ date: n.dataset.newEv });
  const o = e.target.closest("[data-ev]"); if (o) return openEventEditor(events.find((x) => x.id === o.dataset.ev));
  const sk = e.target.closest("[data-sick]");
  if (sk) { toggleSick(sk.dataset.day, sk.dataset.sick); render(); openDay(sk.dataset.day);
    toast(isSick(sk.dataset.day, sk.dataset.sick) ? "Als krank markiert." : "Wieder im Stand."); return; }
  const st = e.target.closest("[data-star]");
  if (st) {
    const { star, name, day } = st.dataset;
    if (star === "none" || stars[name] === star) delete stars[name]; else stars[name] = star;
    store.set("stars", stars); render();
    return day ? openPersonInfo(name, day) : openSettings();
  }
  const pr = e.target.closest("[data-person]"); if (pr) return openPersonInfo(pr.dataset.person, pr.dataset.day);
  const bk = e.target.closest("[data-back]"); if (bk) return openDay(bk.dataset.back);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
// Wischen im Kalender wechselt den Monat
let tx = null;
$("#calendar").addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; }, { passive: true });
$("#calendar").addEventListener("touchend", (e) => {
  if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; tx = null;
  if (Math.abs(dx) > 70) (dx < 0 ? $("#btn-next") : $("#btn-prev")).click();
});

// ---------- Updates ----------
let swReg = null;
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // Sobald eine neue Version aktiv ist: einmal neu laden, damit sie sofort angezeigt wird
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true; location.reload();
  });
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((r) => {
    swReg = r; r.update().catch(() => {});
  }).catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") swReg?.update().catch(() => {}); });
}
async function checkUpdate() {
  if (!swReg) { toast("Update-Prüfung hier nicht möglich."); return; }
  if (!navigator.onLine) { toast("Kein Internet – Update-Prüfung nicht möglich."); return; }
  toast("Suche nach neuer Version …");
  try {
    await swReg.update();
    const w = swReg.installing || swReg.waiting;
    if (!w) { toast(`Du hast die neueste Version (${VERSION}).`); return; }
    toast("Neue Version wird geladen …");
    w.addEventListener("statechange", () => { if (w.state === "activated") location.reload(); });
  } catch (e) { toast("Update-Prüfung fehlgeschlagen: " + e.message); }
}
renderLegend();
render();
