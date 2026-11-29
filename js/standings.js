"use strict";
/* The Standings page and the Points progression page. */

function standingsSub(st, team) {
  const d = S.data;
  const done = d.scored.length, all = d.cols.length;
  const drop = d.drop_worst ? `  ·  best results count (worst ${d.drop_worst} ${d.drop_by === "round" ? (d.drop_worst === 1 ? "round" : "rounds") : "dropped"}${d.drop_by === "round" ? " dropped" : ""})` : "";
  const best = team && d.team_best_n ? `  ·  the best ${d.team_best_n} drivers of a team score in each race` : "";
  return `${done} of ${all} races completed  ·  ${st.length} ${team ? "teams" : "drivers"}${drop}${best}`;
}

/* a race that was run, and the driver is not in it: shown as DNS (not a real result, so it is never clicked or counted) */
const DNS_CELL = { pos: 0, pts: 0, status: "DNS", fl: false, ml: false, pole: false, dropped: false };

function resultCell(c, onclick) {
  if (!c) return h("td", { class: "rc" });
  const cls = ["cell"];
  const mc = c.pos && c.status !== "DSQ" ? medalClass(c.pos) : "";
  if (mc) cls.push(mc);
  else if (c.status === "DSQ") cls.push("dsq");
  else if (c.status === "DNS") cls.push("dns");
  else if (c.pts > 0) cls.push("pts");
  if (c.dropped && dropsApplied()) cls.push("dropped");        // the red line only while the 'Show dropped points' box is ticked
  const statusOnly = ["DNF", "DSQ", "DNS"].includes(c.status) && c.pts === 0;
  const main = statusOnly ? h("div", { class: "cs " + (c.status === "DNS" ? "dim" : "bad"), text: c.status }) : h("div", { class: "cp", text: fmtPts(c.pts) });
  const tags = h("div", { class: "tags" });
  if (c.fl) tags.append(h("span", { class: "purple", text: "FL" }));
  if (c.pole) tags.append(h("span", { class: "blue", text: "PP" }));
  if (c.ml) tags.append(h("span", { class: "green", text: "ML" }));
  const cell = h("div", { class: cls.join(" ") }, c.pos ? h("div", { class: "pn", text: `P${c.pos}` }) : null,
    c.pts > 0 && c.status === "DSQ" ? h("div", { class: "pn st2 bad", title: "Disqualified", text: "DQ" }) : c.pts > 0 && c.status === "DNF" ? h("div", { class: "pn st2 bad", title: "Did not finish", text: "DNF" }) : null, main, tags);
  return h("td", { class: "rc" + (onclick ? " link" : ""), onclick }, cell);
}

/* the championship's background picture (a file next to its data file), soft behind the left side of the table */
function standingsBackground(root) {      // (root = the box that holds the table)
  const b = S.data.branding;
  if (!b || !b.background || !S.current) return;
  const s = Math.min(100, Math.max(0, +b.strength || 50)) / 100, a0 = 1 - s;
  root.classList.add("hasbg");
  const url = new URL(S.current.replace(/[^/]*$/, "") + encodeURIComponent(b.background), document.baseURI).href;       // absolute: a url() in a CSS variable is read relative to the stylesheet
  root.style.setProperty("--bgimg", `url("${url}")`);
  const im = new Image();                          // the picture is shown whole (top to bottom); the fade runs across the picture's own width (at most 70% of the table), like the desktop
  let ar = 0;
  const fit = () => {
    if (!ar || !root.isConnected) return;
    const hgt = Math.max(360, window.innerHeight - 160);
    root.style.setProperty("--bgw", Math.max(1, Math.min(root.clientWidth * 0.7, hgt * ar)).toFixed(1) + "px");
  };
  im.onload = () => { ar = im.naturalWidth / im.naturalHeight; fit(); };
  im.src = url;
  if (window._bgFit) window.removeEventListener("resize", window._bgFit);
  window._bgFit = fit; window.addEventListener("resize", fit);
  [a0, a0 + (1 - a0) * 0.36, a0 + (1 - a0) * 0.84, 1].forEach((v, i) => root.style.setProperty("--ba" + i, v.toFixed(3)));
}

function viewStandings() {
  const d = S.data, team = S.mode === "teams", st = d.standings[S.mode];
  const root = h("div", { class: "page" });
  const modeSel = h("select", { "aria-label": "View", onchange: () => { S.mode = modeSel.value; render(); } },
    option("drivers", "Drivers", !team), option("teams", "Teams", team));
  const holder = h("div");
  standingsBackground(holder);                 // the picture starts under the table headings, not behind the title
  const pref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  let hideStats = pref("hide_stats", "0") === "1", raceW = Math.min(220, Math.max(64, +pref("race_col_w", 87) || 87));
  const statsToggle = h("button", { class: "btn", type: "button", title: "Hide the Wins, Podiums, Poles, FL and ML columns to make room for more races", onclick: () => {
    hideStats = !hideStats; setPref("hide_stats", hideStats ? "1" : "0"); applyLayout(); } });
  S.redrawStandings = () => render();           // the 'Show dropped points' tick box sits in the header (app.js), next to the dark / light switch
  let nameW = +pref("name_col_w", 0) || 0;       // 0 = the default width of the Driver column
  /* drag the right edge of a heading to change the width of its column (every race column changes together); double-click puts it back */
  function grip(min, max, get, set, save, normal, span = 1) {
    const g = h("span", { class: "grip", title: "Drag to change the width (double-click: back to normal)", onclick: (e) => e.stopPropagation(),
      ondblclick: (e) => { e.stopPropagation(); set(normal); save(); applyLayout(); } });
    g.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation(); try { g.setPointerCapture(e.pointerId); } catch (err) { /* no capture: the move events still arrive while the pointer is over the handle */ }
      const x0 = e.clientX, w0 = g.parentElement.getBoundingClientRect().width / span;       // span: a round heading covers several race columns
      const move = (ev) => { set(Math.round(Math.min(max, Math.max(min, w0 + (ev.clientX - x0) / span)))); applyLayout(); };
      const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); save(); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up);
    });
    return g;
  }
  const nameResizer = () => grip(110, 420, () => nameW, (v) => { nameW = v; }, () => setPref("name_col_w", String(nameW)), 0);
  const raceResizer = (span) => grip(64, 220, () => raceW, (v) => { raceW = v; }, () => setPref("race_col_w", String(raceW)), 87, span);
  function applyLayout() {                    // one width for every race column, and the stats columns on or off
    statsToggle.textContent = hideStats ? "Show stats columns" : "Hide stats columns";
    holder.style.setProperty("--rw", raceW + "px");
    if (nameW) holder.style.setProperty("--dw", nameW + "px"); else holder.style.removeProperty("--dw");
    holder.classList.toggle("nostats", hideStats);
  }
  root.append(h("div", { class: "toolbar" }, h("div", { class: "grow" }, h("h2", { class: "ph", text: d.name }), h("div", { class: "sub", text: standingsSub(st, team) })),
    field("View:", modeSel), statsToggle, h("button", { class: "btn", type: "button", text: "Export CSV", onclick: () => exportStandingsCsv() }),
    discordButton(() => textStandings(S.data, S.mode))), holder,
    h("div", { class: "hint", text: "Click the round name (top of a column) for the round summary  ·  click a race name for that race's full results  ·  click a driver for their profile  ·  click a result cell for that driver's race.   FL = fastest lap   PP = pole position   ML = most laps led   DQ = disqualified (still scores)   DNF = did not finish (still scores)   LP = licence points" }));

  function render() {
    const t = S.mode === "teams";
    let rows = d.standings[S.mode];
    const canAll = !t && !!d.drop_worst, allOn = canAll && !dropsApplied();       // box unticked: every result counts
    if (allOn && rows.some((r) => r.gross != null)) {          // ... and the places follow that total too (the official order breaks a tie)
      rows = rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.gross ?? b.r.total) - (a.r.gross ?? a.r.total) || a.i - b.i).map((x, i) => ({ ...x.r, rank: i + 1 }));
    }
    root.querySelector(".sub").textContent = standingsSub(rows, t);
    updateDropsToggle();
    clear(holder);
    if (!d.cols.length) { holder.append(h("div", { class: "empty", text: "This championship has no rounds yet." })); return; }
    // header: round groups over the race columns
    const groups = [];
    d.cols.forEach((c, ci) => {
      const g = groups[groups.length - 1];
      if (g && g.round === c.round) g.cols.push(ci); else groups.push({ round: c.round, cols: [ci] });
    });
    const roundDone = (g) => g.cols.some((ci) => d.cols[ci].done);
    const r1 = h("tr", null, h("th", { rowspan: 2, class: "sticky c0", text: "Pos" }), h("th", { rowspan: 2, class: "sticky c1" }, t ? "Team" : "Driver", nameResizer()),
      groups.map((g) => {
        const rd = d.rounds[g.round], act = roundDone(g);
        return h("th", { colspan: g.cols.length, class: "rh" + (act ? " act" : ""), title: act ? "Open the round summary" : "",
          onclick: act ? () => openRound(g.round) : null }, h("div", { class: "rno", text: `R${g.round + 1}` }), h("div", { text: roundTrack(rd) }), raceResizer(g.cols.length));
      }),
      h("th", { rowspan: 2, class: "tot" }, h("div", { text: "Points" }), canAll && !allOn ? h("div", { class: "tsub", text: "(Dropped)" }) : null), ["Wins", "Podiums", "Poles", "FL", "ML"].map((x) => h("th", { rowspan: 2, class: "stat", text: x })));
    const r2 = h("tr", null, d.cols.map((c) => h("th", { class: "rn" + (c.done ? " act" : ""), title: c.done ? "Open this race's results" : "",
      onclick: c.done ? () => openRace(c.race) : null, text: c.name })));
    const lp = {};
    if (!t) for (const x of licenceRows(d)) if (x.points > 0) lp[x.d] = x.points;
    const body = rows.map((r) => {
      const sub = t ? (r.members || []).join(", ") : [r.number ? "#" + r.number : "", r.team].filter(Boolean).join(" ");
      const mc = medalClass(r.rank);
      return h("tr", null,
        h("td", { class: "sticky c0 rank" }, h("span", { class: "rk " + mc, text: String(r.rank) })),
        h("td", { class: "sticky c1 nm" + (t ? "" : " link"), onclick: t ? null : () => openDriver(r.id) },
          h("span", { class: "bar big", style: { background: safeColor(r.color) } }), h("span", { class: "nt" }, h("b", { text: r.name }), sub ? h("small", { text: sub }) : null),
          lp[r.id] ? h("span", { class: "lp", title: "Licence points", text: `LP ${lp[r.id]}` }) : null),
        d.cols.map((c, ci) => resultCell(r.cells[String(ci)] || (c.done && !t ? { ...DNS_CELL, dropped: (r.dropped || []).includes(ci) } : null), c.done && r.cells[String(ci)] ? () => openRace(c.race, t ? null : r.id) : null)),
        h("td", { class: "tot" }, h("div", { class: "total", title: [canAll && r.gross != null && r.gross !== r.total ? `${fmtPts(r.total)} pts counted  ·  ${fmtPts(r.gross)} pts with every result` : "", r.cpen ? `Includes ${fmtPts(r.cpen)} pts championship penalty` : ""].filter(Boolean).join("\n") || null, text: fmtPts(allOn && r.gross != null ? r.gross : r.total) })),
        ["wins", "podiums", "poles", "fls", "mls"].map((k) => h("td", { class: "stat " + (r[k] ? "" : "dim"), text: r[k] ? String(r[k]) : "-" })));
    });
    const wrap = h("div", { class: "tablewrap standings" }, h("table", { class: "st" }, h("thead", null, r1, r2), h("tbody", null, body)));
    wrap.addEventListener("scroll", () => wrap.classList.toggle("hscroll", wrap.scrollLeft > 0), { passive: true });       // sideways scroll: see the background picture rules in style.css
    holder.append(wrap);
    applyLayout();
  }
  S.renderStandings = render;
  render();
  return root;
}

function openRound(roundIndex) {
  const rd = S.data.rounds[roundIndex];
  const done = rd.races.map((id) => S.races[id]).filter(Boolean);
  if (rd.races.length > 1 && done.length) { S.sel = "round:" + roundIndex; S.focus = null; setTab("races"); }
  else if (done.length) openRace(done[0].id);
}

function exportStandingsCsv() {
  const d = S.data, team = S.mode === "teams", st = d.standings[S.mode];
  const head = ["Pos", "Name", "Team", ...d.cols.map((c) => `${roundTrack(d.rounds[c.round])} ${c.name}`), "Points", "Wins", "Podiums", "Poles", "Fastest laps", "Most laps led"];
  const out = [head];
  for (const r of st) {
    const row = [r.rank, r.name, team ? "" : r.team];
    d.cols.forEach((c, ci) => {
      const x = r.cells[String(ci)];
      row.push(!x ? "" : (x.pos ? `P${x.pos} / ${fmtPts(x.pts)}` : `${x.status} / ${fmtPts(x.pts)}`));
    });
    out.push([...row, fmtPts(r.total), r.wins, r.podiums, r.poles, r.fls, r.mls || 0]);
  }
  const q = (v) => { v = String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  download(slug(d.name + (team ? "_team_standings" : "_standings")) + ".csv", new Blob(["﻿" + out.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
}

/* ---------------------------------------------------------------- points progression */
/* The progression with every result counted (nothing dropped), worked out from the standings cells: the same sums, places and
   tie-breaks as the desktop program.  Newer exports carry it ready made (pts_all / place_all). */
function grossProgression(d, pg) {
  const rows = d.standings.drivers, pts_all = {}, place_all = {}, run = {};
  for (const r of rows) { pts_all[r.id] = []; place_all[r.id] = []; run[r.id] = 0; }
  const seen = {}, cnt = {};
  pg.scored.forEach((ci, i) => {
    const k = i + 1, snap = [];
    for (const r of rows) {
      const c = r.cells[String(ci)];
      if (c) { seen[r.id] = true; run[r.id] += c.pts || 0; if (c.pos && c.status !== "DSQ") (cnt[r.id] ||= {})[c.pos] = ((cnt[r.id] || {})[c.pos] || 0) + 1; }
      const tot = run[r.id] - (k === pg.scored.length ? (r.cpen || 0) : 0);
      pts_all[r.id].push([k, tot]);
      if (seen[r.id]) snap.push({ id: r.id, tot, name: (r.name || "").toLowerCase() });
    }
    snap.sort((a, b) => {
      if (b.tot !== a.tot) return b.tot - a.tot;
      for (let n = 1; n <= 20; n++) { const x = (cnt[a.id] || {})[n] || 0, y = (cnt[b.id] || {})[n] || 0; if (x !== y) return y - x; }
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
    snap.forEach((x, rank) => place_all[x.id].push([k, rank + 1]));
  });
  const order = rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.gross ?? b.r.total) - (a.r.gross ?? a.r.total) || a.i - b.i);
  order.forEach((x, i) => { const pl = place_all[x.r.id]; if (pl.length && pl[pl.length - 1][0] === pg.scored.length) pl[pl.length - 1] = [pg.scored.length, i + 1]; });
  return { pts_all, place_all };
}

function viewProgress() {
  const d = S.data, team = S.mode === "teams";
  const root = h("div", { class: "page" });
  const by = h("select", { "aria-label": "Show", onchange: () => { S.prog.by = by.value; draw(); } },
    option("points", "Championship points", S.prog.by === "points"), option("place", "Championship position", S.prog.by === "place"));
  const top = h("select", { "aria-label": "Lines for", onchange: () => { S.prog.top = +top.value; draw(); } },
    [["Top 10", 10], ["Top 16", 16], ["Everyone", 0]].map(([l, n]) => option(String(n), l, S.prog.top === n)));
  const mode = h("select", { "aria-label": "View", onchange: () => { S.mode = mode.value; draw(); } },
    option("drivers", "Drivers", !team), option("teams", "Teams", team));
  const { cv, chart } = chartBox(520);
  root.append(h("div", { class: "toolbar" }, field("Show:", by), field("Lines for:", top), field("View:", mode),
    h("span", { class: "grow" }), h("button", { class: "btn", type: "button", text: "Copy image", title: "Copy the chart as a picture, ready to paste", onclick: async (e) => {
      const place = S.prog.by === "place", btn = e.currentTarget;
      const blob = await chart.png(d.name, `${place ? "Championship position" : "Championship points"} after each race  ·  ${top.options[top.selectedIndex].text.toLowerCase()}`);
      const say = (t) => { const was = btn.textContent; btn.textContent = t; setTimeout(() => { btn.textContent = was; }, 1800); };
      try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); say("Copied"); }
      catch (err) { download(slug(place ? "championship_position" : "points_progression") + ".png", blob); say("Saved (no clipboard)"); }       // a browser that will not copy pictures: save the file instead
    } })), h("div", { class: "chartwrap" }, cv),
    h("div", { class: "hint", text: "Hover a line, or a name in the key, to highlight it and fade the rest." }));
  function draw() {
    const t = S.mode === "teams", pg = d.progression[S.mode];
    updateDropsToggle();
    let rows = d.standings[S.mode], ptsOf = pg.pts, placeOf = pg.place;
    if (!t && d.drop_worst && !dropsApplied()) {
      if (!pg.pts_all) Object.assign(pg, grossProgression(d, pg));        // an older export: worked out here from the race cells
        // 'Show dropped points' unticked: every result counts, the places follow that total
      rows = rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.gross ?? b.r.total) - (a.r.gross ?? a.r.total) || a.i - b.i).map((x) => x.r);
      ptsOf = pg.pts_all; placeOf = pg.place_all;
    }
    const n = S.prog.top, use = n ? rows.slice(0, n) : rows, place = S.prog.by === "place";
    const series = [];
    for (const r of use) {
      const s = place ? placeOf[r.id] : [[0, 0], ...ptsOf[r.id]];
      if (s && s.length) series.push({ label: r.name, color: r.color, pts: s });
    }
    const labels = place ? {} : { 0: "Start" };
    pg.scored.forEach((ci, k) => {
      const c = d.cols[ci], rd = d.rounds[c.round];
      labels[k + 1] = `R${c.round + 1}` + (rd.races.length > 1 ? `.${c.name.slice(-1)}` : "");
    });
    if (place) chart.setData(series, { xlabels: labels, invert: true, integer: true, yfmt: (v) => `P${pyRound(v)}` });
    else chart.setData(series, { xlabels: labels, integer: true, zero: true });
  }
  S.redrawStandings = draw;               // the 'Show dropped points' box (app.js) redraws whichever of the two pages is showing
  draw();
  return root;
}
