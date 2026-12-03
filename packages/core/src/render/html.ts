// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * Self-contained HTML report. No scripts and no external resources: a Content-Security-Policy forbids both, and
 * every string from the model is escaped. The knowledge map is drawn as a grid where what is known is solid and
 * what is not is a void — dashed, hatched or crossed out.
 */
import { CRITICALITY_LABEL, EXPOSURE_LABEL, KIND_LABEL, WEAKNESS_SYMBOL } from '../catalog.js';
import { aspectLabel, aspectShort, categoryLabel, effortDots, priorityLabel, stateLabel, ui, verdictLabel } from '../i18n.js';
import type { Cell, KnowledgeState, Report } from '../types.js';
import { pct } from '../util.js';
import { assetName, esc, location, PRIORITY_ORDER } from './common.js';

const CSS = `
:root{--bg:#07090c;--panel:#0d1117;--panel2:#11161e;--line:#1e2631;--text:#e6edf3;--muted:#8b98a8;--faint:#4a5566;
--verified:#2dd4a7;--observed:#38bdf8;--inferred:#f5b942;--unknown:#c084fc;--void:#f87171;--contra:#ff4d5e;
--critical:#ff4d5e;--high:#ff8a4c;--medium:#f5b942;--low:#6b7a8c;--accent:#7cf2ff}
*{box-sizing:border-box}html{background:var(--bg)}
body{margin:0;color:var(--text);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:
radial-gradient(1200px 500px at 85% -10%,rgba(124,242,255,.07),transparent 60%),radial-gradient(900px 400px at -10% 10%,rgba(192,132,252,.06),transparent 60%),var(--bg)}
main{max-width:1180px;margin:0 auto;padding:40px 28px 64px}
.mono,.num{font-family:ui-monospace,"Cascadia Mono","SF Mono",Consolas,monospace}
header{display:flex;align-items:center;gap:18px;margin-bottom:28px}
header .brand{font:700 13px/1 ui-monospace,Consolas,monospace;letter-spacing:.32em;color:var(--accent)}
header h1{margin:4px 0 0;font-size:26px;font-weight:650;letter-spacing:-.01em}
header .meta{color:var(--muted);font-size:13px}
.hero{display:grid;grid-template-columns:auto auto 1fr;gap:28px;align-items:center;background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:18px;padding:26px 30px}
.gauge{--v:0;--c:var(--accent);width:132px;height:132px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--c) calc(var(--v)*1%),#1a2230 0)}
.gauge>div{width:104px;height:104px;border-radius:50%;background:var(--panel);display:grid;place-items:center;text-align:center}
.gauge b{font:700 30px/1 ui-monospace,Consolas,monospace}.gauge span{display:block;color:var(--muted);font-size:11px;letter-spacing:.06em;text-transform:uppercase;margin-top:4px;max-width:90px}
.headline{font-size:18px;line-height:1.5}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.chip{border:1px solid var(--line);border-radius:999px;padding:3px 10px;font-size:12px;color:var(--muted);background:#0a0e13}
.chip i{font-style:normal;color:var(--text)}
section{margin-top:40px}
h2{font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted);font-weight:600;margin:0 0 4px}
.hint{color:var(--faint);font-size:13px;margin:0 0 16px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin-bottom:12px}
.verdict{display:inline-block;font:700 11px/1 ui-monospace,Consolas,monospace;letter-spacing:.14em;padding:6px 9px;border-radius:6px;border:1px solid}
.v-supported{color:var(--verified);border-color:rgba(45,212,167,.5);background:rgba(45,212,167,.08)}
.v-weak{color:var(--medium);border-color:rgba(245,185,66,.5);background:rgba(245,185,66,.08)}
.v-unsupported,.v-contradicted{color:var(--critical);border-color:rgba(255,77,94,.5);background:rgba(255,77,94,.08)}
.claim{font-size:18px;font-weight:600;margin:10px 0 4px}
.claim small{color:var(--muted);font-weight:400;font-size:13px;margin-left:8px}
.meter{position:relative;height:10px;border-radius:5px;background:#18202b;margin:12px 0 6px;overflow:visible}
.meter>span{position:absolute;inset:0 auto 0 0;border-radius:5px;background:linear-gradient(90deg,#4f46e5,var(--accent))}
.meter>em{position:absolute;top:-5px;bottom:-5px;width:2px;background:var(--text);opacity:.85}
.meter-legend{display:flex;justify-content:space-between;font-size:12px;color:var(--muted)}
.statement{margin:12px 0 0;font-size:15.5px}
.drivers{margin:14px 0 0;padding:0;list-style:none;display:grid;gap:6px}
.drivers li{display:grid;grid-template-columns:52px 160px 1fr;gap:12px;align-items:center;font-size:13.5px}
.drivers .db{height:6px;border-radius:3px;background:#18202b;overflow:hidden}.drivers .db span{display:block;height:100%;background:var(--void)}
.map-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
table.map{border-collapse:separate;border-spacing:0;width:100%;min-width:760px}
.map th,.map td{padding:8px 6px;text-align:center;border-bottom:1px solid #151c25}
.map thead th{font:600 11px/1.2 ui-monospace,Consolas,monospace;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;position:sticky;top:0;background:var(--panel)}
.map th.asset{text-align:left;padding-left:16px;min-width:190px;font:500 14px/1.3 system-ui,sans-serif;color:var(--text)}
.map th.asset small{display:block;color:var(--muted);font-size:11.5px;font-weight:400}
.map td.k{font:600 13px ui-monospace,Consolas,monospace;color:var(--muted);padding-right:16px;text-align:right}
.c{position:relative;display:inline-block;width:30px;height:30px;border-radius:7px;vertical-align:middle;overflow:hidden}
.c>i{position:absolute;left:0;right:0;bottom:0;display:block}
.c.verified{background:rgba(45,212,167,.14);box-shadow:inset 0 0 0 1px rgba(45,212,167,.55)}.c.verified>i{background:var(--verified)}
.c.observed{background:rgba(56,189,248,.12);box-shadow:inset 0 0 0 1px rgba(56,189,248,.5)}.c.observed>i{background:rgba(56,189,248,.75)}
.c.inferred{box-shadow:inset 0 0 0 1.5px var(--inferred);background:rgba(245,185,66,.06)}.c.inferred>i{background:rgba(245,185,66,.28)}
.c.unknown{background:repeating-linear-gradient(45deg,rgba(192,132,252,.35) 0 3px,transparent 3px 7px);box-shadow:inset 0 0 0 1px rgba(192,132,252,.6)}
.c.not-evaluated{background:transparent;border:1.5px dashed rgba(248,113,113,.55)}
.c.not-evaluated.silent{border-style:dotted;border-color:rgba(248,113,113,.85);background:radial-gradient(circle,rgba(248,113,113,.18) 0 2px,transparent 3px)}
.c.contradictory{background:linear-gradient(45deg,transparent 45%,var(--contra) 45% 55%,transparent 55%),linear-gradient(-45deg,transparent 45%,var(--contra) 45% 55%,transparent 55%);box-shadow:inset 0 0 0 1px rgba(255,77,94,.6)}
.c.weak{background:rgba(255,77,94,.85);box-shadow:none}.c.weak::after{content:"▲";position:absolute;inset:0;display:grid;place-items:center;font-size:12px;color:#140608}
.c.na{width:30px;height:2px;border-radius:1px;background:#1c2430}
.c.stale{opacity:.6}
.legend{display:flex;flex-wrap:wrap;gap:16px;margin:12px 4px 0;color:var(--muted);font-size:12.5px;align-items:center}
.legend .c{width:16px;height:16px;border-radius:4px;margin-right:6px}
.legend .c.na{width:16px;height:2px}
.nv{display:grid;grid-template-columns:44px 1fr;gap:14px;padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-bottom:10px}
.nv .rank{font:700 20px/1 ui-monospace,Consolas,monospace;color:var(--faint);padding-top:4px}
.nv h3{margin:0;font-size:16px;font-weight:620}
.nv .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:6px}
.prio{font:700 10.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.14em;padding:5px 8px;border-radius:5px;text-transform:uppercase}
.p-critical{background:rgba(255,77,94,.16);color:var(--critical)}.p-high{background:rgba(255,138,76,.14);color:var(--high)}.p-medium{background:rgba(245,185,66,.12);color:var(--medium)}.p-low{background:rgba(107,122,140,.16);color:#9aa7b6}
.score{display:inline-flex;align-items:center;gap:8px;font:600 12px ui-monospace,Consolas,monospace;color:var(--muted)}
.score .sb{width:90px;height:5px;border-radius:3px;background:#18202b;overflow:hidden}.score .sb span{display:block;height:100%;background:linear-gradient(90deg,var(--medium),var(--critical))}
.state{font-size:12px;color:var(--muted)}
.nv p{margin:6px 0 0;color:#c9d3de}.nv .impact{color:var(--muted);font-size:13px}
.nv .verify{margin-top:10px;padding:10px 12px;border-left:2px solid var(--accent);background:rgba(124,242,255,.05);border-radius:0 8px 8px 0;font-size:14px}
.rests{font-size:12.5px;color:var(--inferred);margin-top:6px}
ol.next{list-style:none;margin:0;padding:0;counter-reset:n}
ol.next li{counter-increment:n;display:grid;grid-template-columns:44px 1fr auto;gap:14px;padding:14px 18px;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-bottom:10px}
ol.next li::before{content:counter(n);font:700 20px/1 ui-monospace,Consolas,monospace;color:var(--accent);padding-top:3px}
ol.next .gain{text-align:right;font:600 13px ui-monospace,Consolas,monospace;color:var(--accent)}
ol.next .gain small{display:block;color:var(--muted);font-weight:400}
ol.next .flip{font-size:13px;color:var(--verified);margin-top:4px}
.weak-list li{margin-bottom:6px}
details.f{border:1px solid var(--line);border-radius:12px;background:var(--panel);margin-bottom:8px}
details.f summary{cursor:pointer;padding:12px 16px;display:flex;gap:12px;align-items:center;list-style:none}
details.f summary::-webkit-details-marker{display:none}
details.f .body{padding:0 16px 14px 16px;color:#c9d3de;font-size:14px}
details.f .loc{color:var(--muted);font:12px ui-monospace,Consolas,monospace}
.accepted{opacity:.55}
.warn{color:var(--medium);font-size:13.5px}
footer{margin-top:56px;color:var(--faint);font-size:12.5px;border-top:1px solid var(--line);padding-top:18px}
@media (max-width:760px){.hero{grid-template-columns:1fr 1fr;padding:22px 20px;gap:20px}.hero>div:last-child{grid-column:1/-1}.gauge{width:116px;height:116px;margin:0 auto}.gauge>div{width:92px;height:92px}.gauge span{font-size:9px;letter-spacing:.04em}.gauge b{font-size:26px}.drivers li{grid-template-columns:44px 1fr}.drivers .db{display:none}ol.next li{grid-template-columns:32px 1fr}ol.next .gain{grid-column:2;text-align:left}}
@media print{body{background:#fff;color:#111}.card,.nv,ol.next li,.hero,.map-wrap,details.f{background:#fff;border-color:#ccc}}
`;

const LOGO = `<svg width="44" height="44" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="22" fill="none" stroke="#7cf2ff" stroke-width="3" stroke-dasharray="5 4"/><path d="M14 50 50 14" stroke="#ff4d5e" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="32" r="3.5" fill="#e6edf3"/></svg>`;

function cellHtml(report: Report, cell: Cell | undefined): string {
  const l = report.lang;
  if (!cell) return `<span class="c na" title="${esc(ui(l, 'notExpected'))}"></span>`;
  const weakness = (cell.state === 'verified' || cell.state === 'observed') && cell.result === 'fail';
  const tip = [
    `${aspectLabel(l, cell.aspect)}: ${weakness ? ui(l, 'knownWeakness') : stateLabel(l, cell.state)}`,
    cell.coverage < 1 && cell.coverage > 0 ? `${l === 'es' ? 'cobertura' : 'coverage'} ${pct(cell.coverage)}` : '',
    cell.silent && cell.expected ? (l === 'es' ? 'nadie lo menciona' : 'nobody mentions it') : '',
    cell.stale ? (l === 'es' ? 'evidencia vencida' : 'stale evidence') : '',
    cell.sources.length ? cell.sources.join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const cls = ['c', weakness ? 'weak' : cell.state, cell.silent && cell.expected ? 'silent' : '', cell.stale ? 'stale' : ''].filter(Boolean).join(' ');
  const fill = !weakness && (cell.state === 'verified' || cell.state === 'observed' || cell.state === 'inferred') ? `<i style="height:${Math.round(cell.coverage * 100)}%"></i>` : '';
  return `<span class="${cls}" title="${esc(tip)}">${fill}</span>`;
}

function legendItem(cls: string, label: string): string {
  return `<span><span class="c ${cls}"></span>${esc(label)}</span>`;
}

export function toHtml(report: Report): string {
  const l = report.lang;
  const s = report.summary;
  const parts: string[] = [];

  // Hero
  const chip = (label: string, value: string | number): string => `<span class="chip">${esc(label)} <i>${esc(String(value))}</i></span>`;
  const nvCounts = PRIORITY_ORDER.filter((p) => s.nullVectors[p] > 0).map((p) => chip(`${ui(l, 'nullVectors')} · ${priorityLabel(l, p)}`, s.nullVectors[p]));
  parts.push(`<div class="hero">
<div class="gauge" style="--v:${Math.round(s.knowledge)};--c:var(--accent)"><div><div><b>${Math.round(s.knowledge)}</b><span>${esc(ui(l, 'knowledge'))}</span></div></div></div>
<div class="gauge" style="--v:${Math.round(s.assurance)};--c:var(--verified)"><div><div><b>${Math.round(s.assurance)}</b><span>${esc(ui(l, 'assurance'))}</span></div></div></div>
<div><div class="headline">${esc(s.headline)}</div><div class="chips">${chip(ui(l, 'zones'), s.zones)}${chip(stateLabel(l, 'not-evaluated'), s.states['not-evaluated'])}${chip(ui(l, 'silent'), s.silent)}${chip(ui(l, 'stale'), s.stale)}${nvCounts.join('')}${chip(ui(l, 'weaknesses'), s.knownWeaknesses)}</div></div>
</div>`);

  // Conclusions
  parts.push(`<section><h2>${esc(ui(l, 'conclusions'))}</h2><p class="hint">${esc(l === 'es' ? '¿La evidencia respalda lo que se concluye?' : 'Does the evidence back what is being concluded?')}</p>`);
  if (report.conclusions.length === 0) parts.push(`<div class="card">${esc(ui(l, 'noConclusions'))}</div>`);
  for (const c of report.conclusions) {
    const meta = [c.rating ? `${l === 'es' ? 'calificación' : 'rating'} “${c.rating}”` : '', c.source ?? ''].filter(Boolean).join(' · ');
    const drivers = c.drivers
      .slice(0, 5)
      .map((d) => `<li><span class="num">${pct(d.share)}</span><span class="db"><span style="width:${Math.round(d.share * 100)}%"></span></span><span>${esc(d.label)}</span></li>`)
      .join('');
    parts.push(`<div class="card"><span class="verdict v-${c.verdict}">${esc(verdictLabel(l, c.verdict))}</span>
<div class="claim">“${esc(c.claim)}”${meta ? `<small>${esc(meta)}</small>` : ''}</div>
<div class="meter" role="img" aria-label="${esc(`${pct(c.assurance)} / ${pct(c.required)}`)}"><span style="width:${Math.round(c.assurance * 100)}%"></span><em style="left:${Math.round(c.required * 100)}%"></em></div>
<div class="meter-legend"><span>${esc(l === 'es' ? 'Respaldo' : 'Assurance')} <b class="num">${pct(c.assurance)}</b></span><span>${esc(ui(l, 'required'))} <b class="num">${pct(c.required)}</b></span></div>
<p class="statement">${esc(c.statement)}</p>${drivers ? `<ul class="drivers">${drivers}</ul>` : ''}</div>`);
  }
  parts.push('</section>');

  // Knowledge map
  const head = report.aspects.map((a) => `<th title="${esc(aspectLabel(l, a))}">${esc(aspectShort(a))}</th>`).join('');
  const rows = report.map
    .map((m) => {
      const sub = m.asset.unidentified ? ui(l, 'unidentified') : `${KIND_LABEL[m.asset.kind][l]} · ${CRITICALITY_LABEL[m.asset.criticality][l]} · ${EXPOSURE_LABEL[m.asset.exposure][l]}`;
      return `<tr><th class="asset" scope="row">${esc(m.asset.name)}<small>${esc(sub)}</small></th>${report.aspects.map((a) => `<td>${cellHtml(report, m.cells.find((c) => c.aspect === a))}</td>`).join('')}<td class="k">${pct(m.knowledge)}</td></tr>`;
    })
    .join('\n');
  const states: KnowledgeState[] = ['verified', 'observed', 'inferred', 'unknown', 'not-evaluated', 'contradictory'];
  parts.push(`<section><h2>${esc(ui(l, 'map'))}</h2><p class="hint">${esc(l === 'es' ? 'Lo sólido se sabe; lo vacío no. El relleno indica la cobertura.' : 'Solid is known; void is not. The fill shows coverage.')}</p>
<div class="map-wrap"><table class="map"><thead><tr><th class="asset">${esc(ui(l, 'asset'))}</th>${head}<th>${esc(l === 'es' ? 'conoc.' : 'known')}</th></tr></thead><tbody>
${rows}
</tbody></table></div>
<div class="legend">${states.map((st) => legendItem(st, stateLabel(l, st))).join('')}${legendItem('not-evaluated silent', l === 'es' ? 'silenciosa (nadie la menciona)' : 'silent (nobody mentions it)')}${legendItem('weak', ui(l, 'knownWeakness'))}${legendItem('na', ui(l, 'notExpected'))}</div></section>`);

  // Null vectors
  const vectors = report.nullVectors;
  parts.push(`<section><h2>${esc(ui(l, 'nullVectors'))}</h2><p class="hint">${esc(ui(l, 'nullVectorsHint'))}</p>`);
  if (vectors.length === 0) parts.push(`<div class="card">${esc(ui(l, 'none'))}</div>`);
  vectors.slice(0, 40).forEach((v, i) => {
    const ak = report.map.find((m) => m.asset.id === v.asset);
    parts.push(`<article class="nv${v.accepted ? ' accepted' : ''}"><div class="rank">${i + 1}</div><div>
<div class="row"><span class="prio p-${v.priority}">${esc(priorityLabel(l, v.priority))}</span><span class="score"><span class="sb"><span style="width:${Math.round(v.score)}%"></span></span>${Math.round(v.score)}</span><span class="state">${esc(stateLabel(l, v.state))}${v.silent && v.kind === 'aspect' ? ` · ${esc(l === 'es' ? 'silenciosa' : 'silent')}` : ''}${v.accepted ? ` · ${esc(ui(l, 'accepted'))}: ${esc(v.accepted.reason)}` : ''}</span></div>
<h3>${esc(v.title)}</h3><p>${esc(v.why)}</p>${ak ? `<p class="impact">${esc(ui(l, 'impact'))}: ${esc(ak.impactReasons.map((r) => r[l]).join(', '))}</p>` : ''}${v.conclusions.length ? `<div class="rests">${esc(ui(l, 'restsOn'))}: ${esc(v.conclusions.join(', '))}</div>` : ''}
<div class="verify">→ ${esc(v.verify)}</div></div></article>`);
  });
  if (vectors.length > 40) parts.push(`<p class="hint">… ${vectors.length - 40} ${esc(ui(l, 'more'))}</p>`);
  parts.push('</section>');

  // Next steps
  if (report.nextSteps.length) {
    parts.push(`<section><h2>${esc(ui(l, 'next'))}</h2><p class="hint">${esc(ui(l, 'nextHint'))}</p><ol class="next">`);
    for (const st of report.nextSteps) {
      const flips = st.conclusions
        .map((c) => `<div class="flip">“${esc(report.conclusions.find((x) => x.id === c.id)?.claim ?? c.id)}”: ${pct(c.before)} → ${pct(c.after)} (${esc(verdictLabel(l, c.verdict).toLowerCase())})</div>`)
        .join('');
      parts.push(`<li><div><b>${esc(st.title)}</b><div class="state">${esc(ui(l, 'effort'))} ${effortDots(st.effort)}</div><p>${esc(st.action)}</p>${flips}</div><div class="gain">−${(st.gain * 100).toFixed(1)}%<small>${esc(ui(l, 'gain'))}</small></div></li>`);
    }
    parts.push('</ol></section>');
  }

  // Known weaknesses
  if (report.knownWeaknesses.length) {
    parts.push(`<section><h2>${esc(ui(l, 'weaknesses'))}</h2><p class="hint">${esc(ui(l, 'weaknessesHint'))}</p><div class="card"><ul class="weak-list">`);
    for (const w of report.knownWeaknesses) parts.push(`<li>${WEAKNESS_SYMBOL} <b>${esc(assetName(report, w.asset))} › ${esc(aspectLabel(l, w.aspect))}</b>${w.note ? ` — ${esc(w.note)}` : ''} <span class="state">(${esc(w.sources.join(', '))})</span></li>`);
    parts.push('</ul></div></section>');
  }

  // Findings
  if (report.findings.length) {
    parts.push(`<section><h2>${esc(ui(l, 'findings'))}</h2><p class="hint">${report.findings.length}</p>`);
    for (const f of report.findings) {
      parts.push(`<details class="f${f.accepted ? ' accepted' : ''}"><summary><span class="prio p-${f.severity}">${esc(priorityLabel(l, f.severity))}</span><span>${esc(f.title)}</span></summary><div class="body"><p>${esc(f.explanation)}</p><p>→ ${esc(f.suggestion)}</p><div class="loc">${esc(categoryLabel(l, f.category))} · ${esc(f.id)}${f.locations[0] ? ` · ${esc(location(f.locations[0]))}` : ''}${f.accepted ? ` · ${esc(ui(l, 'accepted'))}: ${esc(f.accepted.reason)}` : ''}</div></div></details>`);
    }
    parts.push('</section>');
  }

  if (report.warnings.length) {
    parts.push(`<section><h2>${esc(ui(l, 'warnings'))}</h2>${report.warnings.map((w) => `<p class="warn">! ${esc(w)}</p>`).join('')}</section>`);
  }

  return `<!DOCTYPE html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="referrer" content="no-referrer">
<title>${esc(ui(l, 'title'))} — ${esc(report.system.name)}</title>
<style>${CSS}</style>
</head>
<body><main>
<header>${LOGO}<div><div class="brand">NULL VECTOR</div><h1>${esc(report.system.name)}</h1><div class="meta">${esc(ui(l, 'title'))} · ${esc(ui(l, 'asOf'))} ${esc(report.asOf)} · ${esc(report.system.file)}</div></div></header>
${parts.join('\n')}
<footer>${esc(ui(l, 'generated'))} NULL VECTOR ${esc(report.version)} — ${esc(l === 'es' ? 'la ausencia de una alerta no es ausencia de riesgo.' : 'the absence of an alert is not the absence of risk.')}</footer>
</main></body>
</html>
`;
}
