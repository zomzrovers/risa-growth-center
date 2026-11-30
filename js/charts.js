/* Minimal dependency-free SVG charts with hover tooltips. Colors follow a fixed categorical order (validated palette). */
(function () {
  'use strict';
  const C = {};
  C.SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  C.esc = esc;
  const fmt = v => (v == null ? '–' : Math.abs(v) >= 1000 ? v.toLocaleString('en-IN', { maximumFractionDigits: 0 }) : (+v).toLocaleString('en-IN', { maximumFractionDigits: 1 }));
  C.fmt = fmt;
  function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  const shortDate = d => { const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return (+d.slice(8, 10)) + ' ' + m[+d.slice(5, 7) - 1]; };
  C.shortDate = shortDate;

  // Line chart: series [{name, points:[{x,y}]}], x categorical (dates). Optional refLines [{y,label}] ; markers on hover.
  C.line = function (series, o = {}) {
    const W = o.width || 640, H = o.height || 240, P = { l: 48, r: 16, t: 14, b: 28 };
    const xs = [...new Set(series.flatMap(s => s.points.map(p => p.x)))].sort();
    const ymax = niceMax(Math.max(1, ...series.flatMap(s => s.points.map(p => p.y || 0)), ...(o.refLines || []).map(r => r.y)));
    const X = i => P.l + (xs.length <= 1 ? 0 : i * (W - P.l - P.r) / (xs.length - 1)), Y = v => H - P.b - (v / ymax) * (H - P.t - P.b);
    let g = '';
    for (let k = 0; k <= 4; k++) { const v = ymax * k / 4, y = Y(v); g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}" class="grid"/><text x="${P.l - 6}" y="${y + 4}" class="axis" text-anchor="end">${fmt(v)}</text>`; }
    const step = Math.max(1, Math.ceil(xs.length / 7));
    xs.forEach((x, i) => { if (i % step === 0) g += `<text x="${X(i)}" y="${H - 8}" class="axis" text-anchor="middle">${esc(o.xLabel ? o.xLabel(x) : shortDate(x))}</text>`; });
    for (const r of o.refLines || []) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(r.y)}" y2="${Y(r.y)}" class="ref"/><text x="${W - P.r}" y="${Y(r.y) - 4}" class="axis" text-anchor="end">${esc(r.label)}</text>`;
    series.forEach((s, si) => {
      const col = s.color || C.SERIES[si % 8]; const map = new Map(s.points.map(p => [p.x, p.y]));
      const pts = xs.map((x, i) => map.has(x) ? `${X(i)},${Y(map.get(x) || 0)}` : null).filter(Boolean);
      g += `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" ${s.dashed ? 'stroke-dasharray="5 4"' : ''}/>`;
    });
    // hover columns
    xs.forEach((x, i) => {
      const tip = esc((o.xLabel ? o.xLabel(x) : x) + '\n' + series.map(s => { const p = s.points.find(q => q.x === x); return s.name + ': ' + (p ? fmt(p.y) : '–'); }).join('\n'));
      const w = xs.length > 1 ? (W - P.l - P.r) / (xs.length - 1) : 20;
      g += `<g class="hov"><rect x="${X(i) - w / 2}" y="${P.t}" width="${w}" height="${H - P.t - P.b}" fill="transparent"><title>${tip}</title></rect><line x1="${X(i)}" x2="${X(i)}" y1="${P.t}" y2="${H - P.b}" class="cross"/>${series.map((s, si) => { const p = s.points.find(q => q.x === x); return p ? `<circle cx="${X(i)}" cy="${Y(p.y || 0)}" r="4" fill="${s.color || C.SERIES[si % 8]}" stroke="#fff" stroke-width="2"/>` : ''; }).join('')}</g>`;
    });
    const legend = series.length > 1 ? `<div class="legend">${series.map((s, si) => `<span><i style="background:${s.color || C.SERIES[si % 8]}${s.dashed ? ';opacity:.6' : ''}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
    return `<div class="chart">${legend}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title || 'line chart')}">${g}</svg></div>`;
  };

  // Horizontal bars: rows [{label, value, sub, color}]
  C.hbar = function (rows, o = {}) {
    const W = o.width || 520, rowH = 30, P = { l: o.labelWidth || 150, r: 70, t: 6 }; const H = P.t + rows.length * rowH + 4;
    const max = o.max || niceMax(Math.max(1, ...rows.map(r => r.value || 0)));
    let g = '';
    rows.forEach((r, i) => {
      const y = P.t + i * rowH, w = Math.max(0, (r.value || 0) / max * (W - P.l - P.r)); const col = r.color || o.color || C.SERIES[0];
      g += `<g class="hov"><title>${esc(r.label + ': ' + (o.valueFmt ? o.valueFmt(r.value) : fmt(r.value)) + (r.sub ? ' · ' + r.sub : ''))}</title>
      <text x="${P.l - 8}" y="${y + 19}" class="lbl" text-anchor="end">${esc(r.label)}</text>
      <rect x="${P.l}" y="${y + 6}" width="${w}" height="16" rx="4" fill="${col}"/>
      <text x="${P.l + w + 6}" y="${y + 19}" class="val">${esc(o.valueFmt ? o.valueFmt(r.value) : fmt(r.value))}</text></g>`;
      if (o.marker != null) { const mx = P.l + o.marker / max * (W - P.l - P.r); g += `<line x1="${mx}" x2="${mx}" y1="${y + 2}" y2="${y + 26}" class="ref"/>`; }
    });
    return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title || 'bar chart')}">${g}</svg></div>`;
  };

  // Grouped comparison bars: share of spend vs share of visitors, etc. rows [{label, a, b}], names [aName,bName]
  C.paired = function (rows, names, o = {}) {
    const W = o.width || 560, rowH = 40, P = { l: o.labelWidth || 150, r: 56, t: 22 }; const H = P.t + rows.length * rowH;
    const max = niceMax(Math.max(1, ...rows.flatMap(r => [r.a || 0, r.b || 0])));
    let g = `<g class="legend-svg"><rect x="${P.l}" y="4" width="10" height="10" rx="2" fill="${C.SERIES[0]}"/><text x="${P.l + 14}" y="13" class="axis">${esc(names[0])}</text><rect x="${P.l + 130}" y="4" width="10" height="10" rx="2" fill="${C.SERIES[1]}"/><text x="${P.l + 144}" y="13" class="axis">${esc(names[1])}</text></g>`;
    rows.forEach((r, i) => {
      const y = P.t + i * rowH; const wa = (r.a || 0) / max * (W - P.l - P.r), wb = (r.b || 0) / max * (W - P.l - P.r);
      g += `<g class="hov"><title>${esc(`${r.label}\n${names[0]}: ${fmt(r.a)}${o.unit || ''}\n${names[1]}: ${fmt(r.b)}${o.unit || ''}`)}</title><text x="${P.l - 8}" y="${y + 20}" class="lbl" text-anchor="end">${esc(r.label)}</text>
      <rect x="${P.l}" y="${y + 6}" width="${wa}" height="12" rx="3" fill="${C.SERIES[0]}"/><rect x="${P.l}" y="${y + 20}" width="${wb}" height="12" rx="3" fill="${C.SERIES[1]}"/>
      <text x="${P.l + wa + 5}" y="${y + 16}" class="val">${fmt(r.a)}${o.unit || ''}</text><text x="${P.l + wb + 5}" y="${y + 30}" class="val">${fmt(r.b)}${o.unit || ''}</text></g>`;
    });
    return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title || 'comparison chart')}">${g}</svg></div>`;
  };

  // Funnel: stages [{label, value, note}] ordinal blue ramp
  C.funnel = function (stages, o = {}) {
    const ramp = ['#84b9f3', '#519ced', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
    const max = Math.max(1, ...stages.map(s => s.value || 0)); const W = o.width || 560, rowH = 44, P = { l: 170, r: 110 };
    let g = '';
    stages.forEach((s, i) => {
      const w = Math.max(2, (s.value || 0) / max * (W - P.l - P.r)); const y = i * rowH; const prev = i ? stages[i - 1].value : null;
      const conv = prev ? (100 * s.value / prev).toFixed(1) + '% of previous' : '';
      g += `<g class="hov"><title>${esc(s.label + ': ' + fmt(s.value) + (conv ? ' (' + conv + ')' : '') + (s.note ? '\n' + s.note : ''))}</title>
      <text x="${P.l - 10}" y="${y + 20}" class="lbl" text-anchor="end">${esc(s.label)}</text>${s.note ? `<text x="${P.l - 10}" y="${y + 34}" class="axis" text-anchor="end">${esc(s.note)}</text>` : ''}
      <rect x="${P.l}" y="${y + 6}" width="${w}" height="26" rx="4" fill="${s.color || ramp[Math.min(i, ramp.length - 1)]}"/>
      <text x="${P.l + w + 8}" y="${y + 20}" class="val">${fmt(s.value)}</text>${conv ? `<text x="${P.l + w + 8}" y="${y + 33}" class="axis">${conv.replace(' of previous', '')}</text>` : ''}</g>`;
    });
    return `<div class="chart"><svg viewBox="0 0 ${W} ${stages.length * rowH}" role="img" aria-label="funnel">${g}</svg></div>`;
  };

  // Progress meter vs target
  C.meter = function (pct, o = {}) {
    const p = Math.max(0, Math.min(100, pct || 0)); const col = pct >= 100 ? '#0aac23' : pct >= 85 ? '#257de0' : '#f18a59';
    return `<div class="meter" title="${esc((pct == null ? '–' : pct.toFixed(1)) + '% of goal')}"><div style="width:${p}%;background:${col}"></div>${o.pace != null ? `<span class="pace" style="left:${Math.min(100, o.pace)}%" title="expected pace ${o.pace.toFixed(0)}%"></span>` : ''}</div>`;
  };

  C.spark = function (vals, o = {}) {
    const W = o.width || 90, H = o.height || 24; const max = Math.max(1, ...vals); const n = vals.length;
    const pts = vals.map((v, i) => `${(n <= 1 ? 0 : i * (W - 4) / (n - 1)) + 2},${H - 2 - (v / max) * (H - 4)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${o.color || C.SERIES[0]}" stroke-width="1.5"/></svg>`;
  };
  window.Charts = C;
})();
