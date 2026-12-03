// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Markdown report, for pull request comments and wikis. Every string from the model is escaped. */
import type { Comparison } from '../compare.js';
import { aspectLabel, aspectShort, categoryLabel, effortDots, priorityCount, priorityLabel, stateLabel, ui, VERDICT_SYMBOL, verdictLabel } from '../i18n.js';
import type { Lang, Priority, Report } from '../types.js';
import { pct } from '../util.js';
import { assetName, cellSymbol, escMd, location, looseFindings, PRIORITY_ORDER } from './common.js';

export function toMarkdown(report: Report, options: { limit?: number } = {}): string {
  const l = report.lang;
  const s = report.summary;
  const limit = options.limit ?? 10;
  const out: string[] = [];
  out.push(`## NULL VECTOR · ${escMd(report.system.name)}`, '');
  out.push(`${ui(l, 'asOf')} ${escMd(report.asOf)} · NULL VECTOR ${report.version}`, '');
  out.push(`| ${ui(l, 'knowledge')} | ${ui(l, 'assurance')} | ${ui(l, 'nullVectors')} | ${ui(l, 'findings')} |`);
  out.push('| --- | --- | --- | --- |');
  const counts = (c: Record<Priority, number>): string => PRIORITY_ORDER.filter((p) => c[p] > 0).map((p) => priorityCount(l, p, c[p])).join(' · ') || '0';
  out.push(`| **${Math.round(s.knowledge)}/100** | **${Math.round(s.assurance)}/100** | ${counts(s.nullVectors)} | ${counts(s.findings)} |`, '');
  out.push(`> ${escMd(s.headline)}`, '');

  out.push(`### ${ui(l, 'conclusions')}`, '');
  if (report.conclusions.length === 0) out.push(escMd(ui(l, 'noConclusions')), '');
  for (const c of report.conclusions) {
    out.push(`- ${VERDICT_SYMBOL[c.verdict]} **${verdictLabel(l, c.verdict)}** — “${escMd(c.claim)}” (${pct(c.assurance)} / ${pct(c.required)})`);
    out.push(`  ${escMd(c.statement)}`);
  }
  out.push('');

  out.push(`### ${ui(l, 'map')}`, '');
  out.push(`| ${ui(l, 'asset')} | ${report.aspects.map((a) => escMd(aspectShort(a))).join(' | ')} | % |`);
  out.push(`| --- | ${report.aspects.map(() => ':-:').join(' | ')} | --: |`);
  for (const m of report.map) {
    const cells = report.aspects.map((a) => cellSymbol(m.cells.find((c) => c.aspect === a)));
    out.push(`| ${escMd(m.asset.name)}${m.asset.unidentified ? ' ⊘' : ''} | ${cells.join(' | ')} | ${pct(m.knowledge)} |`);
  }
  out.push('', `<sub>● ${stateLabel(l, 'verified')} · ◐ ${stateLabel(l, 'observed')} · ○ ${stateLabel(l, 'inferred')} · ? ${stateLabel(l, 'unknown')} · · ${stateLabel(l, 'not-evaluated')} · ✕ ${stateLabel(l, 'contradictory')} · ▲ ${ui(l, 'knownWeakness')} · ─ ${ui(l, 'notExpected')}</sub>`, '');

  const vectors = report.nullVectors.filter((v) => !v.accepted);
  out.push(`### ${ui(l, 'nullVectors')}`, '', `_${ui(l, 'nullVectorsHint')}_`, '');
  if (vectors.length === 0) out.push(ui(l, 'none'));
  else {
    out.push(`| # | ${l === 'es' ? 'Prioridad' : 'Priority'} | ${l === 'es' ? 'Zona' : 'Zone'} | ${l === 'es' ? 'Estado' : 'State'} | ${ui(l, 'verify')} |`, '| --: | --- | --- | --- | --- |');
    vectors.slice(0, limit).forEach((v, i) => {
      out.push(`| ${i + 1} | ${priorityLabel(l, v.priority)} (${Math.round(v.score)}) | **${escMd(v.title)}**<br>${escMd(v.why)} | ${stateLabel(l, v.state)} | ${escMd(v.verify)} |`);
    });
    if (vectors.length > limit) out.push('', `… ${vectors.length - limit} ${ui(l, 'more')}`);
  }
  out.push('');

  if (report.nextSteps.length) {
    out.push(`### ${ui(l, 'next')}`, '', `_${ui(l, 'nextHint')}_`, '');
    report.nextSteps.slice(0, 5).forEach((st, i) => {
      const conc = st.conclusions.map((c) => `“${escMd(report.conclusions.find((x) => x.id === c.id)?.claim ?? c.id)}” ${pct(c.before)} → ${pct(c.after)}`).join('; ');
      out.push(`${i + 1}. **${escMd(st.title)}** — ${ui(l, 'effort')} ${effortDots(st.effort)}, −${(st.gain * 100).toFixed(1)}% ${ui(l, 'riskWeighted')}${conc ? `; ${conc}` : ''}. ${escMd(st.action)}`);
    });
    out.push('');
  }

  if (report.knownWeaknesses.length) {
    out.push(`### ${ui(l, 'weaknesses')}`, '', `_${ui(l, 'weaknessesHint')}_`, '');
    for (const w of report.knownWeaknesses) out.push(`- ▲ ${escMd(assetName(report, w.asset))} › ${escMd(aspectLabel(l, w.aspect))}${w.note ? ` — ${escMd(w.note)}` : ''}`);
    out.push('');
  }

  const loose = looseFindings(report).filter((f) => !f.accepted);
  if (loose.length) {
    out.push(`### ${ui(l, 'otherFindings')}`, '');
    for (const f of loose.slice(0, limit)) {
      out.push(`- **[${priorityLabel(l, f.severity)}] ${escMd(f.title)}** — ${escMd(f.explanation)} _${escMd(f.suggestion)}_ (${categoryLabel(l, f.category)}${f.locations[0] ? `, \`${escMd(location(f.locations[0])).replace(/\\/g, '')}\`` : ''})`);
    }
    if (loose.length > limit) out.push(`- … ${loose.length - limit} ${ui(l, 'more')}`);
    out.push('');
  }
  return `${out.join('\n')}\n`;
}

export function compareToMarkdown(cmp: Comparison, lang: Lang): string {
  const es = lang === 'es';
  const out = [
    `## NULL VECTOR · ${es ? 'comparación' : 'comparison'}`,
    '',
    `| | ${es ? 'Antes' : 'Before'} | ${es ? 'Después' : 'After'} |`,
    '| --- | --: | --: |',
    `| ${ui(lang, 'knowledge')} | ${cmp.before.knowledge.toFixed(1)} | ${cmp.after.knowledge.toFixed(1)} |`,
    `| ${ui(lang, 'assurance')} | ${cmp.before.assurance.toFixed(1)} | ${cmp.after.assurance.toFixed(1)} |`,
    '',
    `${es ? 'Vectores nulos' : 'Null vectors'}: **${cmp.closed.length}** ${es ? 'cerrados' : 'closed'}, **${cmp.opened.length}** ${es ? 'nuevos' : 'opened'}, ${cmp.remaining} ${es ? 'siguen abiertos' : 'still open'}.`,
    '',
  ];
  for (const c of cmp.conclusions) {
    out.push(`- “${escMd(c.claim)}”: ${c.before ? verdictLabel(lang, c.before) : '—'} → ${c.after ? `**${verdictLabel(lang, c.after)}**` : '—'}`);
  }
  if (cmp.opened.length) {
    out.push('', `### ${es ? 'Vectores nulos nuevos' : 'New null vectors'}`, '');
    for (const v of cmp.opened) out.push(`- [${priorityLabel(lang, v.priority)}] ${escMd(v.title)}`);
  }
  return `${out.join('\n')}\n`;
}
