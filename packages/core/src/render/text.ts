// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Terminal report. Colors are optional (ANSI); all text from the model was cleaned of control characters. */
import { NOT_EXPECTED_SYMBOL, STATE_SYMBOL, WEAKNESS_SYMBOL } from '../catalog.js';
import type { Comparison } from '../compare.js';
import { aspectLabel, aspectShort, categoryLabel, effortDots, priorityCount, priorityLabel, stateCount, stateLabel, ui, VERDICT_SYMBOL, verdictLabel } from '../i18n.js';
import type { KnowledgeState, Lang, Priority, Report, Verdict } from '../types.js';
import { pct } from '../util.js';
import { assetName, bar, cellSymbol, location, looseFindings, pad, padStart, PRIORITY_ORDER, wrap } from './common.js';

export interface TextOptions {
  color?: boolean;
  width?: number;
  /** How many null vectors, next steps and findings to list. Undefined: defaults; Infinity: all. */
  limit?: number;
  verbose?: boolean;
}

const ANSI = { reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m' };
type Paint = (code: keyof typeof ANSI, text: string) => string;
const painter = (on: boolean): Paint => (code, text) => (on ? `${ANSI[code]}${text}${ANSI.reset}` : text);

const STATE_COLOR: Record<KnowledgeState, keyof typeof ANSI> = { verified: 'green', observed: 'cyan', inferred: 'yellow', unknown: 'magenta', 'not-evaluated': 'red', contradictory: 'red' };
const PRIORITY_COLOR: Record<Priority, keyof typeof ANSI> = { critical: 'red', high: 'red', medium: 'yellow', low: 'dim' };
const VERDICT_COLOR: Record<Verdict, keyof typeof ANSI> = { supported: 'green', weak: 'yellow', unsupported: 'red', contradicted: 'red' };

function heading(p: Paint, title: string, hint?: string): string {
  return `\n${p('bold', title.toUpperCase())}${hint ? p('dim', ` — ${hint}`) : ''}`;
}

function header(report: Report, p: Paint): string[] {
  const l = report.lang;
  const s = report.summary;
  const lines = [
    `${p('bold', 'NULL VECTOR')} ${report.version} · ${report.system.name} · ${ui(l, 'asOf')} ${report.asOf}`,
    '',
    `${pad(ui(l, 'knowledge'), 26)}${padStart(String(Math.round(s.knowledge)), 3)}/100  ${p('cyan', bar(s.knowledge / 100))}  ${p('dim', ui(l, 'knowledgeHint'))}`,
    `${pad(ui(l, 'assurance'), 26)}${padStart(String(Math.round(s.assurance)), 3)}/100  ${p('green', bar(s.assurance / 100))}  ${p('dim', ui(l, 'assuranceHint'))}`,
  ];
  return lines;
}

function stateCounts(report: Report, p: Paint): string {
  const l = report.lang;
  const s = report.summary;
  const parts = (Object.keys(s.states) as KnowledgeState[])
    .filter((k) => s.states[k] > 0)
    .map((k) => p(STATE_COLOR[k], `${STATE_SYMBOL[k]} ${stateCount(l, k, s.states[k])}`) + (k === 'not-evaluated' && s.silent > 0 ? p('dim', ` (${s.silent} ${ui(l, 'silent')})`) : ''));
  return `${s.zones} ${ui(l, 'zones')}: ${parts.join(' · ')}`;
}

function priorityCounts(lang: Lang, counts: Record<Priority, number>, p: Paint): string {
  return PRIORITY_ORDER.filter((k) => counts[k] > 0)
    .map((k) => p(PRIORITY_COLOR[k], priorityCount(lang, k, counts[k])))
    .join(' · ') || '0';
}

function conclusionLines(report: Report, p: Paint, width: number, detail: boolean): string[] {
  const l = report.lang;
  const out: string[] = [];
  if (report.conclusions.length === 0) return [wrap(ui(l, 'noConclusions'), width, '  ')];
  for (const c of report.conclusions) {
    const meta = [c.rating ? `${l === 'es' ? 'calificación' : 'rating'} “${c.rating}”` : '', c.source ?? ''].filter(Boolean).join(', ');
    out.push(`${p(VERDICT_COLOR[c.verdict], `${VERDICT_SYMBOL[c.verdict]} ${verdictLabel(l, c.verdict)}`)}  “${c.claim}”${meta ? p('dim', `  (${meta})`) : ''}`);
    out.push(`   ${l === 'es' ? 'Respaldo' : 'Assurance'} ${p('bold', pct(c.assurance))} ${l === 'es' ? 'de' : 'of'} ${pct(c.required)} ${ui(l, 'required')} · ${ui(l, 'knowledge').toLowerCase()} ${pct(c.knowledge)}`);
    out.push(wrap(c.statement, width, '   '));
    if (detail && c.drivers.length > 0) {
      out.push(p('dim', `   ${l === 'es' ? 'Qué explica lo que falta' : 'What explains the gap'}:`));
      for (const d of c.drivers) out.push(`     ${padStart(pct(d.share), 4)}  ${d.label}${p('dim', `  [${d.zone}]`)}`);
    }
    out.push('');
  }
  out.pop();
  return out;
}

function mapLines(report: Report, p: Paint): string[] {
  const l = report.lang;
  const nameWidth = Math.min(26, Math.max(10, ...report.map.map((m) => m.asset.name.length + (m.asset.unidentified ? 2 : 0))));
  const cols = report.aspects.map((a) => ({ aspect: a, head: aspectShort(a), width: Math.max(aspectShort(a).length, 1) + 1 }));
  const head = `${pad('', nameWidth)}  ${pad('', 5)}${cols.map((c) => pad(c.head, c.width)).join('')}${l === 'es' ? 'conoc.' : 'known'}`;
  const out = [p('dim', head)];
  for (const m of report.map) {
    const name = (m.asset.unidentified ? `${m.asset.name} ⊘` : m.asset.name).slice(0, nameWidth);
    const crit = m.asset.criticality.slice(0, 4);
    const cells = cols
      .map((c) => {
        const cell = m.cells.find((x) => x.aspect === c.aspect);
        const sym = cellSymbol(cell);
        const color = !cell ? 'dim' : sym === WEAKNESS_SYMBOL ? 'red' : STATE_COLOR[cell.state];
        return p(color, sym) + ' '.repeat(c.width - 1);
      })
      .join('');
    out.push(`${pad(name, nameWidth)}  ${p('dim', pad(crit, 5))}${cells}${padStart(pct(m.knowledge), 4)}`);
  }
  const legend = [
    ...(['verified', 'observed', 'inferred', 'unknown', 'not-evaluated', 'contradictory'] as KnowledgeState[]).map((s) => `${STATE_SYMBOL[s]} ${stateLabel(l, s)}`),
    `${WEAKNESS_SYMBOL} ${ui(l, 'knownWeakness')}`,
    `${NOT_EXPECTED_SYMBOL} ${ui(l, 'notExpected')}`,
    `⊘ ${ui(l, 'unidentified')}`,
  ];
  out.push(p('dim', `${ui(l, 'legend')}: ${legend.join('  ')}`));
  return out;
}

function vectorLines(report: Report, p: Paint, width: number, limit: number): string[] {
  const l = report.lang;
  const list = report.nullVectors.filter((v) => !v.accepted);
  const out: string[] = [];
  list.slice(0, limit).forEach((v, i) => {
    const ak = report.map.find((m) => m.asset.id === v.asset);
    out.push(
      `${padStart(String(i + 1), 3)}  ${p(PRIORITY_COLOR[v.priority], pad(priorityLabel(l, v.priority).toUpperCase(), 9))}${padStart(String(Math.round(v.score)), 3)}  ${p('bold', v.title)}${p('dim', `  ${stateLabel(l, v.state)}${v.silent && v.kind === 'aspect' ? `, ${l === 'es' ? 'silenciosa' : 'silent'}` : ''}`)}`,
    );
    out.push(wrap(v.why, width, '      '));
    if (ak) out.push(p('dim', wrap(`${ui(l, 'impact')}: ${ak.impactReasons.map((r) => r[l]).join(', ')}`, width, '      ')));
    if (v.conclusions.length) out.push(p('dim', `      ${ui(l, 'restsOn')}: ${v.conclusions.join(', ')}`));
    out.push(wrap(`→ ${v.verify}`, width, '      '));
  });
  if (list.length > limit) out.push(p('dim', `      … ${list.length - limit} ${ui(l, 'more')} (--all)`));
  if (list.length === 0) out.push(`  ${ui(l, 'none')}`);
  const accepted = report.nullVectors.filter((v) => v.accepted);
  if (accepted.length) out.push(p('dim', `  ${ui(l, 'accept')}: ${accepted.map((v) => `${v.id} (${v.accepted?.reason})`).join('; ')}`));
  return out;
}

function nextLines(report: Report, p: Paint, width: number, limit: number): string[] {
  const l = report.lang;
  const out: string[] = [];
  report.nextSteps.slice(0, limit).forEach((s, i) => {
    const gain = `−${(s.gain * 100).toFixed(1)}% ${ui(l, 'riskWeighted')}`;
    out.push(`${padStart(String(i + 1), 3)}  ${p('bold', s.title)}  ${p('dim', `${ui(l, 'effort')} ${effortDots(s.effort)}`)}  ${p('cyan', gain)}`);
    for (const c of s.conclusions) {
      out.push(`      “${report.conclusions.find((x) => x.id === c.id)?.claim ?? c.id}”: ${pct(c.before)} → ${p(VERDICT_COLOR[c.verdict], `${pct(c.after)} (${verdictLabel(l, c.verdict).toLowerCase()})`)}`);
    }
    out.push(wrap(`→ ${s.action}`, width, '      '));
  });
  if (report.nextSteps.length === 0) out.push(`  ${ui(l, 'none')}`);
  return out;
}

function findingLines(report: Report, list: Report['findings'], p: Paint, width: number, limit: number): string[] {
  const l = report.lang;
  const out: string[] = [];
  for (const f of list.slice(0, limit)) {
    out.push(`  ${p(PRIORITY_COLOR[f.severity], `[${priorityLabel(l, f.severity).toUpperCase()}]`)} ${p('bold', f.title)}${f.accepted ? p('dim', ` (${ui(l, 'accepted')}: ${f.accepted.reason})`) : ''}`);
    out.push(p('dim', `     ${categoryLabel(l, f.category)} · ${f.id}${f.locations[0] ? ` · ${location(f.locations[0])}` : ''}`));
    out.push(wrap(f.explanation, width, '     '));
    out.push(wrap(`→ ${f.suggestion}`, width, '     '));
  }
  if (list.length > limit) out.push(p('dim', `     … ${list.length - limit} ${ui(l, 'more')} (--all)`));
  return out;
}

export function toText(report: Report, options: TextOptions = {}): string {
  const p = painter(options.color === true);
  const width = options.width ?? 100;
  const limit = options.limit ?? 10;
  const l = report.lang;
  const s = report.summary;
  const out = header(report, p);
  out.push('', wrap(s.headline, width));
  out.push('', stateCounts(report, p));
  out.push(`${ui(l, 'nullVectors')}: ${priorityCounts(l, s.nullVectors, p)}    ${ui(l, 'findings')}: ${priorityCounts(l, s.findings, p)}    ${ui(l, 'weaknesses')}: ${s.knownWeaknesses}`);

  out.push(heading(p, ui(l, 'conclusions')), ...conclusionLines(report, p, width, options.verbose === true));
  out.push(heading(p, ui(l, 'map')), ...mapLines(report, p));
  out.push(heading(p, ui(l, 'nullVectors'), ui(l, 'nullVectorsHint')), ...vectorLines(report, p, width, limit));
  out.push(heading(p, ui(l, 'next'), ui(l, 'nextHint')), ...nextLines(report, p, width, Math.min(limit, 5)));
  if (report.knownWeaknesses.length > 0) {
    out.push(heading(p, ui(l, 'weaknesses'), ui(l, 'weaknessesHint')));
    for (const w of report.knownWeaknesses) {
      out.push(`  ${p('red', WEAKNESS_SYMBOL)} ${assetName(report, w.asset)} › ${aspectLabel(l, w.aspect)}${p('dim', ` (${stateLabel(l, w.state)}${w.sources.length ? `: ${w.sources.join(', ')}` : ''})`)}${w.note ? ` — ${w.note}` : ''}`);
    }
  }
  const findings = options.verbose ? report.findings : looseFindings(report);
  if (findings.length > 0) {
    out.push(heading(p, options.verbose ? ui(l, 'findings') : ui(l, 'otherFindings')), ...findingLines(report, findings, p, width, options.verbose ? (options.limit ?? Infinity) : limit));
  }
  if (report.warnings.length > 0) {
    out.push(heading(p, ui(l, 'warnings')));
    for (const w of report.warnings) out.push(p('yellow', wrap(`! ${w}`, width, '  ')));
  }
  return `${out.join('\n')}\n`;
}

export function mapToText(report: Report, options: TextOptions = {}): string {
  const p = painter(options.color === true);
  const l = report.lang;
  return `${[...header(report, p), '', stateCounts(report, p), heading(p, ui(l, 'map')), ...mapLines(report, p)].join('\n')}\n`;
}

export function auditToText(report: Report, options: TextOptions = {}): string {
  const p = painter(options.color === true);
  const width = options.width ?? 100;
  return `${[`${p('bold', 'NULL VECTOR')} · ${report.system.name} · ${ui(report.lang, 'asOf')} ${report.asOf}`, heading(p, ui(report.lang, 'conclusions')), ...conclusionLines(report, p, width, true)].join('\n')}\n`;
}

export function nextToText(report: Report, options: TextOptions = {}): string {
  const p = painter(options.color === true);
  const width = options.width ?? 100;
  const l = report.lang;
  return `${[`${p('bold', 'NULL VECTOR')} · ${report.system.name} · ${ui(l, 'asOf')} ${report.asOf}`, heading(p, ui(l, 'next'), ui(l, 'nextHint')), ...nextLines(report, p, width, options.limit ?? 10)].join('\n')}\n`;
}

export function compareToText(cmp: Comparison, lang: Lang, options: TextOptions = {}): string {
  const p = painter(options.color === true);
  const es = lang === 'es';
  const delta = (a: number, b: number): string => {
    const d = b - a;
    return p(d > 0 ? 'green' : d < 0 ? 'red' : 'dim', `${d >= 0 ? '+' : ''}${d.toFixed(1)}`);
  };
  const out = [
    `${p('bold', 'NULL VECTOR')} · ${es ? 'comparación' : 'comparison'} ${cmp.before.asOf} → ${cmp.after.asOf}`,
    '',
    `${pad(ui(lang, 'knowledge'), 26)}${cmp.before.knowledge.toFixed(1)} → ${cmp.after.knowledge.toFixed(1)}  (${delta(cmp.before.knowledge, cmp.after.knowledge)})`,
    `${pad(ui(lang, 'assurance'), 26)}${cmp.before.assurance.toFixed(1)} → ${cmp.after.assurance.toFixed(1)}  (${delta(cmp.before.assurance, cmp.after.assurance)})`,
    `${pad(es ? 'Vectores nulos' : 'Null vectors', 26)}${p('green', `${cmp.closed.length} ${es ? 'cerrados' : 'closed'}`)} · ${p('red', `${cmp.opened.length} ${es ? 'nuevos' : 'opened'}`)} · ${cmp.remaining} ${es ? 'siguen abiertos' : 'still open'}`,
  ];
  if (cmp.conclusions.length) {
    out.push(heading(p, ui(lang, 'conclusions')));
    for (const c of cmp.conclusions) {
      const from = c.before ? `${verdictLabel(lang, c.before)} ${pct(c.assuranceBefore ?? 0)}` : '—';
      const to = c.after ? p(VERDICT_COLOR[c.after], `${verdictLabel(lang, c.after)} ${pct(c.assuranceAfter ?? 0)}`) : '—';
      out.push(`  “${c.claim}”: ${from} → ${to}`);
    }
  }
  if (cmp.gained.length) {
    out.push(heading(p, es ? 'Conocimiento ganado' : 'Knowledge gained'));
    for (const g of cmp.gained) out.push(`  ${p('green', '+')} ${g.zone}: ${stateLabel(lang, g.from)} → ${stateLabel(lang, g.to)} (${pct(g.supportBefore)} → ${pct(g.supportAfter)})`);
  }
  if (cmp.lost.length) {
    out.push(heading(p, es ? 'Conocimiento perdido' : 'Knowledge lost'));
    for (const g of cmp.lost) out.push(`  ${p('red', '−')} ${g.zone}: ${stateLabel(lang, g.from)} → ${stateLabel(lang, g.to)} (${pct(g.supportBefore)} → ${pct(g.supportAfter)})`);
  }
  if (cmp.opened.length) {
    out.push(heading(p, es ? 'Vectores nulos nuevos' : 'New null vectors'));
    for (const v of cmp.opened) out.push(`  ${p(PRIORITY_COLOR[v.priority], `[${priorityLabel(lang, v.priority).toUpperCase()}]`)} ${v.title}`);
  }
  return `${out.join('\n')}\n`;
}
