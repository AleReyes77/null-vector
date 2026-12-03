// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * Null vectors: the zones where the assessment does not know enough, ranked by what not knowing could cost.
 *
 *   score = 100 × impact(asset) × importance(aspect)/3 × uncertainty × modifiers
 *
 * Modifiers: ×1.2 when a conclusion that is not backed rests on the zone (that is where a false sense of
 * security comes from), ×1.2 when the evidence is contradictory (misleading knowledge is worse than none),
 * ×1.1 when the zone is silent (nobody mentioned it, so no report will ever show it).
 *
 * "Verify next" simulates verifying each zone and measures how much risk-weighted uncertainty of the whole
 * system disappears, per unit of effort — dependencies included, so verifying a shared provider counts for
 * everything that relies on it.
 */
import { ASPECTS, EXTERNAL_VERIFY, KIND_WITH_ARTICLE, STATE_VALUE } from './catalog.js';
import { conclusionValue, verdictOf } from './conclusions.js';
import { type EngineState, evaluate, riskWeightedUncertainty, zoneId } from './engine.js';
import { effectiveMap } from './graph.js';
import { aspectLabel, aspectThe, join, tr } from './i18n.js';
import type { Asset, Cell, ConclusionAudit, Lang, NextStep, NullVector, Priority } from './types.js';
import { clamp, pct, round } from './util.js';

export const PRIORITY_THRESHOLDS: [Priority, number][] = [
  ['critical', 60],
  ['high', 40],
  ['medium', 20],
  ['low', 0],
];

/** Zones scoring below this are not worth listing. */
export const MIN_SCORE = 5;

export const MAP_UNCERTAINTY = { complete: 0, partial: 0.5, unknown: 1 } as const;

export function priorityOf(score: number): Priority {
  for (const [p, min] of PRIORITY_THRESHOLDS) if (score >= min) return p;
  return 'low';
}

/** Uncapped score; reports cap it at 100. */
export function zoneScore(impact: number, weight: number, uncertainty: number, modifier = 1): number {
  return 100 * impact * (weight / 3) * uncertainty * modifier;
}

const q = (name: string): string => `“${name}”`;

function cellWhy(lang: Lang, cell: Cell): string {
  const es = lang === 'es';
  const notes = [...new Set(cell.evidence.map((e) => e.note).filter((n): n is string => !!n && !n.startsWith('stale')))];
  const sources = cell.sources.filter((s) => !s.startsWith('behaviors:'));
  let text: string;
  switch (cell.state) {
    case 'not-evaluated':
      text = cell.silent
        ? es
          ? 'Nadie lo evaluó y nada en la evaluación lo menciona: su ausencia no aparece en ningún informe.'
          : 'Nobody evaluated it, and nothing in the assessment mentions it: its absence is invisible in any report.'
        : es
          ? 'Nunca se evaluó.'
          : 'Never evaluated.';
      break;
    case 'unknown':
      text = es ? 'Alguien lo revisó y no pudo saberlo: falta la respuesta, no es negativa.' : 'Someone looked and could not tell: the answer is missing, not negative.';
      break;
    case 'inferred':
      text = es
        ? `Solo se infiere${sources.length ? ` (${sources.join(', ')})` : ''}: nadie lo comprobó.`
        : `Only inferred${sources.length ? ` (${sources.join(', ')})` : ''}: nobody checked it.`;
      break;
    case 'observed':
      text = es ? 'Se observó en operación, pero no se probó' : 'Observed in operation but not tested';
      text += cell.coverage < 1 ? (es ? `, y solo para el ${pct(cell.coverage)} de la zona.` : `, and only for ${pct(cell.coverage)} of the zone.`) : '.';
      break;
    case 'verified':
      text = es
        ? `Verificado solo para el ${pct(cell.coverage)} de la zona; el resto es desconocido.`
        : `Verified for only ${pct(cell.coverage)} of the zone; the rest is unknown.`;
      break;
    case 'contradictory':
      text = es ? `La evidencia se contradice${sources.length ? ` (${sources.join(', ')})` : ''}.` : `The evidence contradicts itself${sources.length ? ` (${sources.join(', ')})` : ''}.`;
      break;
  }
  if (cell.stale) text += es ? ' La evidencia está vencida.' : ' The evidence is out of date.';
  if (notes.length > 0) text += ` ${es ? 'Nota' : 'Note'}: ${notes.join('; ')}.`;
  return text;
}

function cellVerify(lang: Lang, aspect: string, asset?: Asset): string {
  if (asset?.kind === 'external' && EXTERNAL_VERIFY[aspect]) return (EXTERNAL_VERIFY[aspect] as { en: string; es: string })[lang];
  return ASPECTS[aspect]?.verify[lang] ?? (lang === 'es' ? `Reúne evidencia sobre ${aspectThe(lang, aspect)} y registra su resultado y fecha.` : `Collect evidence about ${aspectThe(lang, aspect)} and record its result and date.`);
}

/** Which conclusions rest on which zones (every zone in the scope of each conclusion). */
function conclusionZones(st: EngineState, audits: ConclusionAudit[]): Map<string, ConclusionAudit[]> {
  const out = new Map<string, ConclusionAudit[]>();
  const add = (zone: string, a: ConclusionAudit): void => {
    out.set(zone, [...(out.get(zone) ?? []), a]);
  };
  for (const audit of audits) {
    const c = st.model.conclusions.find((x) => x.id === audit.id);
    if (!c) continue;
    for (const id of c.about) {
      const ak = st.byId.get(id);
      if (!ak) continue;
      add(zoneId.asset(id), audit);
      for (const cell of ak.cells) if (c.aspects.length === 0 || c.aspects.includes(cell.aspect)) add(zoneId.aspect(id, cell.aspect), audit);
      for (const a of c.aspects) if (!ak.cells.some((cell) => cell.aspect === a)) add(zoneId.aspect(id, a), audit);
      if (c.aspects.length === 0 || c.aspects.includes('dependencies')) {
        add(zoneId.map(id), audit);
        for (const e of ak.asset.dependsOn) add(zoneId.dependency(id, e.to), audit);
      }
    }
  }
  return out;
}

export function buildNullVectors(st: EngineState, audits: ConclusionAudit[], lang: Lang): NullVector[] {
  const es = lang === 'es';
  const restsOn = conclusionZones(st, audits);
  const modFor = (zone: string): { mod: number; ids: string[] } => {
    const list = restsOn.get(zone) ?? [];
    return { mod: list.some((a) => a.verdict !== 'supported') ? 1.2 : 1, ids: list.map((a) => a.id) };
  };
  const out: NullVector[] = [];
  const raw = new Map<string, number>();
  const push = (v: NullVector): void => {
    raw.set(v.id, v.score);
    out.push(v);
  };

  for (const ak of st.map) {
    const a = ak.asset;
    if (a.unidentified) {
      const id = zoneId.asset(a.id);
      const { mod, ids } = modFor(id);
      const score = zoneScore(ak.impact, 3, 1, mod);
      push({
        id,
        kind: 'asset',
        asset: a.id,
        state: 'not-evaluated',
        score: score,
        priority: priorityOf(score),
        uncertainty: 1,
        impact: round(ak.impact),
        weight: 3,
        title: es ? `${q(a.id)} (no identificado)` : `${q(a.id)} (unidentified)`,
        why: es
          ? `${join(lang, a.referencedBy.map(q))} lo mencionan, pero no está en el inventario: sin responsable, sin clasificación, sin evidencia.`
          : `Referenced by ${join(lang, a.referencedBy.map(q))} but not in the inventory: no owner, no classification, no evidence.`,
        verify: es
          ? 'Identifícalo: agrégalo al inventario con su tipo, responsable, exposición y criticidad; luego evalúalo.'
          : 'Identify it: add it to the inventory with its kind, owner, exposure and criticality, then assess it.',
        conclusions: ids,
        findings: [],
        silent: true,
        stale: false,
      });
      continue;
    }

    for (const cell of ak.cells) {
      if (cell.uncertainty < 0.05) continue;
      const id = zoneId.aspect(a.id, cell.aspect);
      const { mod, ids } = modFor(id);
      const modifier = mod * (cell.state === 'contradictory' ? 1.2 : 1) * (cell.silent && cell.expected ? 1.1 : 1);
      const score = zoneScore(ak.impact, cell.weight, cell.uncertainty, modifier);
      if (score < MIN_SCORE) continue;
      push({
        id,
        kind: 'aspect',
        asset: a.id,
        aspect: cell.aspect,
        state: cell.state,
        score: score,
        priority: priorityOf(score),
        uncertainty: round(cell.uncertainty),
        impact: round(ak.impact),
        weight: cell.weight,
        title: `${a.name} › ${aspectLabel(lang, cell.aspect)}`,
        why: cellWhy(lang, cell),
        verify: cellVerify(lang, cell.aspect, a),
        conclusions: ids,
        findings: [],
        silent: cell.silent,
        stale: cell.stale,
      });
    }

    const map = effectiveMap(a);
    if (map !== 'complete') {
      const id = zoneId.map(a.id);
      const { mod, ids } = modFor(id);
      const u = MAP_UNCERTAINTY[map];
      const score = zoneScore(ak.impact, 2, u, mod);
      if (score >= MIN_SCORE) {
        push({
          id,
          kind: 'dependency-map',
          asset: a.id,
          state: map === 'partial' ? 'observed' : 'unknown',
          score: score,
          priority: priorityOf(score),
          uncertainty: u,
          impact: round(ak.impact),
          weight: 2,
          title: es ? `${a.name} → ? (dependencias sin mapear)` : `${a.name} → ? (unmapped dependencies)`,
          why:
            map === 'partial'
              ? es
                ? 'Su lista de dependencias está incompleta: lo que falta se confía a ciegas.'
                : 'Its list of dependencies is incomplete: whatever is missing is trusted blindly.'
              : es
                ? 'Nadie sabe de qué depende: cada dependencia sin listar se confía sin evaluarla.'
                : 'Nobody knows what it depends on: every unlisted dependency is trusted without being assessed.',
          verify: es
            ? 'Mapea a qué llama y quién lo llama (tráfico, configuración, SBOM) y marca el mapa como completo.'
            : 'Map what it calls and what calls it (traffic, configuration, SBOM) and mark the map complete.',
          conclusions: ids,
          findings: [],
          silent: !a.declared.dependencyMap,
          stale: false,
        });
      }
    }

    for (const e of a.dependsOn) {
      const target = st.byId.get(e.to);
      if (!target) continue;
      const k = st.knowledge.get(e.to) ?? 0;
      const relevant = target.asset.unidentified || e.known !== 'yes' || (target.asset.kind === 'external' && k < 0.5);
      if (!relevant) continue;
      const id = zoneId.dependency(a.id, e.to);
      const { mod, ids } = modFor(id);
      const u = clamp(1 - k * (e.known === 'yes' ? 1 : e.known === 'partial' ? 0.7 : 0.4));
      const score = zoneScore(ak.impact, e.critical ? 2.4 : 1.5, u, mod);
      if (score < MIN_SCORE) continue;
      const t = target.asset;
      push({
        id,
        kind: 'dependency',
        asset: a.id,
        dependency: e.to,
        state: t.unidentified ? 'not-evaluated' : e.known !== 'yes' ? 'unknown' : k > 0 ? 'inferred' : 'not-evaluated',
        score: score,
        priority: priorityOf(score),
        uncertainty: round(u),
        impact: round(ak.impact),
        weight: e.critical ? 3 : 2,
        title: `${a.name} → ${t.name}`,
        why: t.unidentified
          ? es
            ? `Depende de ${q(t.id)}, que no está en el inventario: no se sabe nada de él.`
            : `Depends on ${q(t.id)}, which is not in the inventory: nothing is known about it.`
          : e.known !== 'yes'
            ? es
              ? `No está claro si depende de ${q(t.name)} ni cómo (relación ${e.known === 'partial' ? 'parcialmente conocida' : 'desconocida'}).`
              : `Whether and how it depends on ${q(t.name)} is unclear (relation ${e.known === 'partial' ? 'partly known' : 'unknown'}).`
            : es
              ? `Depende de ${q(t.name)}, ${tr(lang, KIND_WITH_ARTICLE[t.kind])} del que solo se conoce el ${pct(k)} de lo que importa.`
              : `Depends on ${q(t.name)}, ${tr(lang, KIND_WITH_ARTICLE[t.kind])} of which only ${pct(k)} of what matters is known.`,
        verify: t.unidentified
          ? es
            ? `Agrega ${q(t.id)} al inventario con su responsable y exposición, y evalúalo.`
            : `Add ${q(t.id)} to the inventory with its owner and exposure, then assess it.`
          : e.known !== 'yes'
            ? es
              ? 'Confirma la relación (qué se llama, con qué credenciales, qué datos fluyen) y márcala como conocida.'
              : 'Confirm the relation (what is called, with which credentials, what data flows) and mark it known.'
            : t.kind === 'external'
              ? es
                ? `Evalúa ${q(t.name)}: pide su informe SOC 2 / ISO 27001 vigente y define qué hace ${q(a.name)} cuando falla.`
                : `Assess ${q(t.name)}: request its current SOC 2 / ISO 27001 report and define what ${q(a.name)} does when it fails.`
              : es
                ? `Evalúa ${q(t.name)} antes de confiar en lo que se concluye sobre ${q(a.name)}.`
                : `Assess ${q(t.name)} before relying on conclusions about ${q(a.name)}.`,
        conclusions: ids,
        findings: [],
        silent: false,
        stale: false,
      });
    }
  }
  // Sort on the uncapped score so that zones above 100 keep their order, then cap for display.
  return out
    .sort((x, y) => (raw.get(y.id) ?? y.score) - (raw.get(x.id) ?? x.score) || x.id.localeCompare(y.id))
    .map((v) => ({ ...v, score: round(Math.min(100, v.score), 1) }));
}

/** Simulates verifying each candidate zone and ranks them by uncertainty removed per unit of effort. */
export function nextSteps(st: EngineState, vectors: NullVector[], audits: ConclusionAudit[], lang: Lang, limit = 10): NextStep[] {
  if (limit <= 0) return [];
  const es = lang === 'es';
  const baseCells = new Map(st.map.map((m) => [m.asset.id, m.cells]));
  const baseAssets = st.model.assets;
  const baseRwu = riskWeightedUncertainty(st.map, st.knowledge);
  const conclusions = st.model.conclusions;
  const before = new Map(audits.map((a) => [a.id, a.assurance]));

  const candidates = vectors.filter((v) => (v.kind === 'aspect' || v.kind === 'dependency-map') && !v.accepted).slice(0, 150);
  const steps: NextStep[] = [];
  for (const v of candidates) {
    const ak = st.byId.get(v.asset);
    if (!ak) continue;
    let cells = baseCells;
    let assets = baseAssets;
    let effort = 1;
    let action: string;
    if (v.kind === 'aspect' && v.aspect) {
      const original = ak.cells.find((c) => c.aspect === v.aspect);
      if (!original) continue;
      const verified: Cell = { ...original, state: 'verified', result: 'pass', coverage: 1, support: STATE_VALUE.verified, uncertainty: 0, silent: false, stale: false };
      cells = new Map(baseCells);
      cells.set(v.asset, ak.cells.map((c) => (c === original ? verified : c)));
      effort = original.effort;
      action = v.verify;
    } else {
      const changed: Asset = { ...ak.asset, dependencyMap: 'complete', declared: { ...ak.asset.declared, dependencyMap: true } };
      assets = baseAssets.map((a) => (a.id === v.asset ? changed : a));
      effort = 1;
      action = v.verify;
    }
    const sim = evaluate(assets, cells);
    const gain = Math.max(0, baseRwu - riskWeightedUncertainty(st.map, sim.knowledge));
    let backing = 0;
    const assetOf = (id: string): Asset | undefined => assets.find((a) => a.id === id);
    const changedConclusions: NextStep['conclusions'] = [];
    for (const c of conclusions) {
      const after = conclusionValue(c, st, (id) => cells.get(id) ?? [], assetOf, sim.assurance, sim.knowledge, lang);
      const was = before.get(c.id) ?? 0;
      if (after.assurance > was && was < c.requires) backing += Math.min(after.assurance, c.requires) - was;
      if (after.assurance - was > 0.005) {
        changedConclusions.push({ id: c.id, before: round(was), after: round(after.assurance), verdict: verdictOf(after.assurance, c.requires, after.contradictions.length > 0) });
      }
    }
    if (gain <= 0.0005 && changedConclusions.length === 0) continue;
    steps.push({
      zone: v.id,
      asset: v.asset,
      ...(v.aspect ? { aspect: v.aspect } : {}),
      title: v.kind === 'aspect' ? v.title : es ? `Mapear las dependencias de ${q(ak.asset.name)}` : `Map the dependencies of ${q(ak.asset.name)}`,
      action,
      effort,
      gain: round(gain, 4),
      // Uncertainty removed from the whole system, plus the assurance it adds to conclusions that still need it.
      value: round((gain + backing) / effort, 4),
      conclusions: changedConclusions,
    });
  }
  // Uncertainty removed per effort first; flipping a conclusion breaks ties.
  const flips = (s: NextStep): number => s.conclusions.filter((c) => c.verdict === 'supported').length;
  steps.sort((a, b) => b.value - a.value || flips(b) - flips(a) || b.gain - a.gain || a.zone.localeCompare(b.zone));
  return steps.slice(0, limit);
}

/** Severity of a finding about a zone, on the same scale as null vectors. */
export function severityFor(impact: number, weight = 2, uncertainty = 1): Priority {
  return priorityOf(zoneScore(impact, weight, uncertainty));
}

