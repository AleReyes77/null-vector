// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * The analysis pipeline:
 *
 *   model → knowledge map → conclusion audits → null vectors → findings → accepted → next steps → report
 */
import { ASPECT_ORDER } from './catalog.js';
import { auditConclusion } from './conclusions.js';
import { BUILT_IN_DETECTORS } from './detectors/index.js';
import { buildState, riskWeightedUncertainty } from './engine.js';
import { aspectLabel } from './i18n.js';
import { loadModel } from './model.js';
import type {
  AnalyzeOptions,
  AssessmentModel,
  Category,
  Detector,
  DetectorContext,
  Finding,
  FindingDraft,
  KnownWeakness,
  Lang,
  NullVectorPlugin,
  Priority,
  Report,
  Summary,
  Verdict,
} from './types.js';
import { CATEGORIES, KNOWLEDGE_STATES, PRIORITIES } from './types.js';
import { clean, daysBetween, parseDate, round, today } from './util.js';
import { buildNullVectors, nextSteps, severityFor } from './vectors.js';
import { TOOL_NAME, VERSION } from './version.js';

const SEVERITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function validDraft(d: FindingDraft | undefined): d is FindingDraft {
  return (
    !!d &&
    typeof d.key === 'string' &&
    d.key.length > 0 &&
    PRIORITIES.includes(d.severity) &&
    typeof d.title === 'string' &&
    typeof d.explanation === 'string' &&
    typeof d.suggestion === 'string'
  );
}

export function analyze(model: AssessmentModel, options: AnalyzeOptions = {}): Report {
  const lang: Lang = options.lang ?? 'en';
  const warnings = [...(options.warnings ?? [])];
  const asOf = options.asOf ?? model.assessed ?? today();
  if (parseDate(asOf) === undefined) throw new Error(`Invalid assessment date "${asOf}" (use YYYY-MM-DD)`);
  const t = (en: string, es: string): string => (lang === 'es' ? es : en);

  const st = buildState(model, asOf, warnings);
  const audits = model.conclusions.map((c) => auditConclusion(c, st, lang));
  const vectors = buildNullVectors(st, audits, lang);

  const ctx: DetectorContext = {
    model,
    map: st.map,
    conclusions: audits,
    asOf,
    lang,
    t,
    knowledge: (id) => st.byId.get(id),
    cell: (asset, aspect) => st.byId.get(asset)?.cells.find((c) => c.aspect === aspect),
    aspectLabel: (aspect) => aspectLabel(lang, aspect),
    assetLabel: (id) => `“${st.byId.get(id)?.asset.name ?? id}”`,
    severity: severityFor,
    ageDays: (date) => daysBetween(date, asOf),
  };

  // Detectors (built-in, then plugins). A detector that throws never breaks the analysis.
  const plugins: NullVectorPlugin[] = options.plugins ?? [];
  const categories = options.categories;
  const detectors: { d: Detector; plugin?: string }[] = [
    ...BUILT_IN_DETECTORS.map((d) => ({ d })),
    ...plugins.flatMap((p) => (p.detectors ?? []).map((d) => ({ d, plugin: p.name }))),
  ];
  const findings: Finding[] = [];
  const seen = new Set<string>();
  for (const { d, plugin } of detectors) {
    if (categories && !categories.includes(d.category)) continue;
    let drafts: FindingDraft[];
    try {
      drafts = d.detect(ctx) ?? [];
    } catch (error) {
      warnings.push(`Detector ${plugin ? `${plugin}/` : ''}${d.id} failed: ${(error as Error)?.message ?? String(error)}`);
      continue;
    }
    if (!Array.isArray(drafts)) {
      warnings.push(`Detector ${d.id} returned something that is not a list; ignored`);
      continue;
    }
    for (const draft of drafts) {
      if (!validDraft(draft)) {
        warnings.push(`Detector ${d.id} returned a malformed finding; ignored`);
        continue;
      }
      const id = `${d.id}:${draft.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const category = draft.category && CATEGORIES.includes(draft.category) ? draft.category : d.category;
      const f: Finding = {
        id,
        detector: d.id,
        category,
        severity: draft.severity,
        title: clean(draft.title),
        explanation: clean(draft.explanation),
        suggestion: clean(draft.suggestion),
        locations: draft.locations ?? [],
      };
      if (draft.asset) f.asset = draft.asset;
      if (draft.aspect) f.aspect = draft.aspect;
      if (draft.zone) f.zone = draft.zone;
      findings.push(f);
    }
  }
  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.id.localeCompare(b.id));
  const byZone = new Map(vectors.map((v) => [v.id, v]));
  for (const f of findings) if (f.zone) byZone.get(f.zone)?.findings.push(f.id);

  // Accepted uncertainty: explained on purpose, excluded from --fail-on. Expired acceptances stop counting.
  let acceptedCount = 0;
  for (const acc of model.accepted) {
    if (acc.until && daysBetween(asOf, acc.until) !== undefined && (daysBetween(asOf, acc.until) as number) < 0) {
      warnings.push(`Acceptance of "${acc.target}" expired on ${acc.until}; it no longer applies`);
      continue;
    }
    const mark = { reason: acc.reason, ...(acc.by ? { by: acc.by } : {}) };
    const v = byZone.get(acc.target);
    const matching = findings.filter((f) => f.id === acc.target || f.zone === acc.target);
    if (!v && matching.length === 0) {
      warnings.push(`Accepted target "${acc.target}" matches no null vector or finding`);
      continue;
    }
    if (v) v.accepted = mark;
    for (const f of matching) f.accepted = mark;
    acceptedCount += 1;
  }

  const steps = nextSteps(st, vectors, audits, lang, options.nextSteps ?? 10);

  const knownWeaknesses: KnownWeakness[] = [];
  for (const ak of st.map) {
    for (const c of ak.cells) {
      if ((c.state === 'verified' || c.state === 'observed') && c.result === 'fail') {
        const w: KnownWeakness = { zone: `${c.asset}/${c.aspect}`, asset: c.asset, aspect: c.aspect, state: c.state, sources: c.sources };
        const note = c.evidence.find((e) => e.result === 'fail' && e.note)?.note;
        if (note) w.note = note;
        knownWeaknesses.push(w);
      }
    }
  }

  // Summary
  let impactSum = 0;
  let k = 0;
  let a = 0;
  for (const m of st.map) {
    impactSum += m.impact;
    k += m.impact * m.knowledge;
    a += m.impact * m.assurance;
  }
  const states = Object.fromEntries(KNOWLEDGE_STATES.map((s) => [s, 0])) as Summary['states'];
  let zones = 0;
  let silent = 0;
  let stale = 0;
  for (const m of st.map) {
    for (const c of m.cells) {
      zones += 1;
      states[c.state] += 1;
      if (c.silent && c.expected) silent += 1;
      if (c.stale) stale += 1;
    }
  }
  const nv = Object.fromEntries(PRIORITIES.map((p) => [p, 0])) as Record<Priority, number>;
  for (const v of vectors) if (!v.accepted) nv[v.priority] += 1;
  const fc = Object.fromEntries(PRIORITIES.map((p) => [p, 0])) as Record<Priority, number>;
  for (const f of findings) if (!f.accepted) fc[f.severity] += 1;
  const verdicts: Record<Verdict, number> = { supported: 0, weak: 0, unsupported: 0, contradicted: 0 };
  for (const au of audits) verdicts[au.verdict] += 1;
  const knowledge = impactSum === 0 ? 0 : (100 * k) / impactSum;
  const assurance = impactSum === 0 ? 0 : (100 * a) / impactSum;
  const notBacked = verdicts.weak + verdicts.unsupported + verdicts.contradicted;
  const top = vectors.find((v) => !v.accepted);
  const headline = [
    t(`${Math.round(knowledge)}% of what matters is known.`, `Se conoce el ${Math.round(knowledge)}% de lo que importa.`),
    audits.length === 0
      ? ''
      : notBacked > 0
        ? t(
            `${notBacked} of ${audits.length} conclusion${audits.length === 1 ? ' is' : 's are'} not backed by the evidence.`,
            `${notBacked} de ${audits.length} ${audits.length === 1 ? 'conclusión no está respaldada' : 'conclusiones no están respaldadas'} por la evidencia.`,
          )
        : t('Every conclusion is backed by the evidence.', 'Todas las conclusiones están respaldadas por la evidencia.'),
    top ? t(`The most dangerous unknown: ${top.title}.`, `La incógnita más peligrosa: ${top.title}.`) : '',
  ]
    .filter(Boolean)
    .join(' ');

  const summary: Summary = {
    knowledge: round(knowledge, 1),
    assurance: round(assurance, 1),
    riskWeightedUncertainty: round(riskWeightedUncertainty(st.map, st.knowledge), 4),
    zones,
    states,
    silent,
    stale,
    nullVectors: nv,
    findings: fc,
    verdicts,
    accepted: acceptedCount,
    knownWeaknesses: knownWeaknesses.length,
    headline,
  };

  const aspectSet = new Set<string>();
  for (const m of st.map) for (const c of m.cells) aspectSet.add(c.aspect);
  const aspects = [...ASPECT_ORDER.filter((x) => aspectSet.has(x)), ...[...aspectSet].filter((x) => !ASPECT_ORDER.includes(x)).sort()];

  for (const m of st.map) {
    m.impact = round(m.impact);
    m.knowledge = round(m.knowledge);
    m.assurance = round(m.assurance);
    m.ownKnowledge = round(m.ownKnowledge);
    m.ownAssurance = round(m.ownAssurance);
    for (const c of m.cells) {
      c.support = round(c.support);
      c.uncertainty = round(c.uncertainty);
      c.coverage = round(c.coverage);
    }
  }

  let report: Report = {
    tool: TOOL_NAME,
    version: VERSION,
    lang,
    system: { name: model.name, file: model.file, ...(model.description ? { description: model.description } : {}) },
    asOf,
    aspects,
    summary,
    map: st.map,
    conclusions: audits,
    nullVectors: vectors,
    nextSteps: steps,
    knownWeaknesses,
    findings,
    warnings: [...new Set(warnings)],
  };
  for (const p of plugins) {
    if (!p.transformReport) continue;
    try {
      report = p.transformReport(report, ctx) ?? report;
    } catch (error) {
      report.warnings.push(`Plugin ${p.name} failed to transform the report: ${(error as Error)?.message ?? String(error)}`);
    }
  }
  return report;
}

/** Reads and analyzes a model in one call. */
export function analyzeText(source: string, options: AnalyzeOptions & { file?: string } = {}): Report {
  const { model, warnings } = loadModel(source, options.file ?? 'model.yaml');
  return analyze(model, { ...options, warnings: [...(options.warnings ?? []), ...warnings] });
}

/** Null vectors and findings at or above a priority that are not accepted. */
export function atOrAbove(report: Report, threshold: Priority): { vectors: number; findings: number } {
  const limit = SEVERITY_RANK[threshold];
  return {
    vectors: report.nullVectors.filter((v) => !v.accepted && SEVERITY_RANK[v.priority] <= limit).length,
    findings: report.findings.filter((f) => !f.accepted && SEVERITY_RANK[f.severity] <= limit).length,
  };
}

export function parsePriority(value: string): Priority {
  const v = value.toLowerCase() as Priority;
  if (!PRIORITIES.includes(v)) throw new Error(`Unknown priority "${value}" (use ${PRIORITIES.join(', ')})`);
  return v;
}

export function parseCategories(values: string[]): Category[] {
  return values.map((v) => {
    const c = v.toLowerCase() as Category;
    if (!CATEGORIES.includes(c)) throw new Error(`Unknown category "${v}" (use ${CATEGORIES.join(', ')})`);
    return c;
  });
}

