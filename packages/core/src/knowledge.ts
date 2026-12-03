// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * The knowledge map: for every asset and every security aspect, what the assessment actually knows.
 *
 * Evidence comes from what the model declares and from what it implies: a tested control is verified evidence,
 * an untested one is only an inference; tests of security behaviors cover a share of an aspect; telemetry is
 * evidence of logging; detection rules are evidence of detection. Old evidence loses a level; evidence that
 * disagrees with itself becomes contradictory. A zone nobody mentioned at all is *silent*.
 */
import {
  ASPECTS,
  CRITICALITY_LABEL,
  CRITICALITY_VALUE,
  DEFAULT_EFFORT,
  DEFAULT_WEIGHT,
  EXPECTED,
  EXPOSURE_LABEL,
  EXPOSURE_VALUE,
  SENSITIVE_DATA,
  STATE_RANK,
  STATE_VALUE,
} from './catalog.js';
import type { AssessmentModel, Asset, Cell, Evidence, KnowledgeState, Result, Text } from './types.js';
import { clamp, daysBetween, unique } from './util.js';

/** Aspects whose events a log is expected to record. */
const LOGGABLE = ['authentication', 'authorization', 'configuration', 'secrets', 'network'];

const RESULT_FACTOR: Record<Result, number> = { pass: 1, mixed: 0.5, fail: 0 };

/** Importance of each aspect for this asset (1..3), after adjusting for data, exposure and criticality. */
export function expectedWeights(asset: Asset): Record<string, number> {
  const base: Record<string, number> = { ...EXPECTED[asset.kind] };
  const bump = (aspect: string, to?: number): void => {
    const current = base[aspect];
    if (current === undefined) return;
    base[aspect] = to ?? Math.min(3, current + 1);
  };
  if (asset.data.some((d) => SENSITIVE_DATA.test(d))) {
    bump('encryption');
    bump('authorization');
    if (base.encryption === undefined && asset.kind !== 'network') base.encryption = 2;
  }
  if (asset.exposure === 'internet' && asset.kind !== 'external') {
    if (base.network === undefined) base.network = 2;
    else bump('network', 3);
  }
  if (asset.criticality === 'critical') bump('recovery', 3);
  return base;
}

/** Assets whose dependencies are expected to be mapped when the model does not say. */
export function mapIsExpected(asset: Asset): boolean {
  return asset.kind === 'service' || asset.kind === 'pipeline' || asset.kind === 'identity';
}

/** Days after which evidence of this origin and state is stale. */
function maxAge(model: AssessmentModel, ev: Evidence): number | undefined {
  if (ev.origin === 'control' || ev.origin === 'detection' || ev.origin === 'behavior') return model.policy.testMaxAgeDays;
  if (ev.state === 'verified' || ev.state === 'observed' || ev.state === 'inferred') return model.policy.maxAgeDays[ev.state];
  return undefined;
}

function downgrade(state: KnowledgeState): KnowledgeState {
  const i = STATE_RANK.indexOf(state);
  return i < 0 || i >= STATE_RANK.length - 2 ? state : (STATE_RANK[i + 1] as KnowledgeState);
}

/** Evidence the model implies through controls, behaviors, telemetry and detection rules. */
function derivedEvidence(model: AssessmentModel, asset: Asset, weights: Record<string, number>): Map<string, Evidence[]> {
  const out = new Map<string, Evidence[]>();
  const push = (aspect: string, ev: Evidence): void => {
    const list = out.get(aspect) ?? [];
    list.push(ev);
    out.set(aspect, list);
  };

  for (const c of model.controls) {
    if (!c.protects.includes(asset.id)) continue;
    const ev: Evidence = c.tested
      ? { state: 'verified', result: c.result ?? 'pass', coverage: c.coverage, source: `control:${c.id}`, origin: 'control' }
      : { state: 'inferred', result: 'pass', coverage: c.coverage, source: `control:${c.id}`, origin: 'control', note: 'never tested' };
    if (c.testedOn) ev.date = c.testedOn;
    if (c.ref) ev.ref = c.ref;
    push(c.aspect, ev);
  }

  const behaviors = new Map<string, typeof model.behaviors>();
  for (const b of model.behaviors) {
    if (b.asset !== asset.id) continue;
    behaviors.set(b.aspect, [...(behaviors.get(b.aspect) ?? []), b]);
  }
  for (const [aspect, list] of behaviors) {
    const tested = list.filter((b) => b.tests.length > 0);
    const ref = list[0]?.ref;
    if (tested.length === 0) {
      const ev: Evidence = { state: 'not-evaluated', result: 'pass', coverage: 0, source: `behaviors:${list.map((b) => b.id).join(',')}`, origin: 'behavior' };
      if (ref) ev.ref = ref;
      push(aspect, ev);
      continue;
    }
    const failing = tested.some((b) => b.result === 'fail');
    const passing = tested.some((b) => b.result !== 'fail');
    const runs = tested.map((b) => b.lastRun).filter((d): d is string => !!d).sort();
    const ev: Evidence = {
      state: 'verified',
      result: failing ? (passing ? 'mixed' : 'fail') : 'pass',
      coverage: tested.length / list.length,
      source: `tests:${tested.map((b) => b.id).join(',')}`,
      origin: 'behavior',
    };
    // The oldest run decides freshness: the claim is only as fresh as its oldest part.
    if (runs.length === tested.length && runs[0]) ev.date = runs[0];
    if (ref) ev.ref = ref;
    push(aspect, ev);
  }

  const sources = model.telemetry.filter((t) => t.covers.includes(asset.id));
  if (sources.length > 0) {
    const described = sources.filter((t) => t.aspects.length > 0);
    const ids = sources.map((t) => t.id).join(',');
    if (described.length === 0) {
      push('logging', { state: 'inferred', result: 'pass', coverage: 1, source: `telemetry:${ids}`, origin: 'telemetry', note: 'which events are recorded is not stated' });
    } else {
      const wanted = LOGGABLE.filter((a) => weights[a] !== undefined);
      const recorded = new Set(described.flatMap((t) => t.aspects));
      const coverage = wanted.length === 0 ? 1 : wanted.filter((a) => recorded.has(a)).length / wanted.length;
      push('logging', { state: 'observed', result: 'pass', coverage, source: `telemetry:${ids}`, origin: 'telemetry' });
    }
  }

  const rules = model.detections.filter((d) => d.covers.includes(asset.id));
  if (rules.length > 0) {
    const tested = rules.filter((d) => d.tested);
    const ids = rules.map((d) => d.id).join(',');
    if (tested.length === 0) {
      push('detection', { state: 'inferred', result: 'pass', coverage: 1, source: `detections:${ids}`, origin: 'detection', note: 'no rule was ever tested' });
    } else {
      const failing = tested.some((d) => d.result === 'fail');
      const passing = tested.some((d) => d.result !== 'fail');
      const dates = tested.map((d) => d.testedOn).filter((d): d is string => !!d).sort();
      const ev: Evidence = {
        state: 'verified',
        result: failing ? (passing ? 'mixed' : 'fail') : 'pass',
        coverage: tested.length / rules.length,
        source: `detections:${tested.map((d) => d.id).join(',')}`,
        origin: 'detection',
      };
      if (dates.length === tested.length && dates[0]) ev.date = dates[0];
      push('detection', ev);
    }
  }
  return out;
}

/** Builds the cells of one asset. `warnings` collects evidence dated in the future. */
export function buildCells(model: AssessmentModel, asset: Asset, asOf: string, warnings: string[]): Cell[] {
  const weights = expectedWeights(asset);
  const derived = derivedEvidence(model, asset, weights);
  const declared = new Map(asset.aspects.map((a) => [a.aspect, a]));
  const aspects = unique([...Object.keys(weights), ...declared.keys(), ...derived.keys()]);
  const cells: Cell[] = [];

  for (const aspect of aspects) {
    const decl = declared.get(aspect);
    const fresh: Evidence[] = [];
    const staleSet = new Set<Evidence>();
    for (const original of [...(decl?.evidence ?? []), ...(derived.get(aspect) ?? [])]) {
      const ev: Evidence = { ...original };
      const age = daysBetween(ev.date, asOf);
      if (age !== undefined && age < 0) warnings.push(`Evidence for ${asset.id}/${aspect} is dated ${ev.date}, after the assessment date ${asOf}`);
      const limit = maxAge(model, ev);
      if (age !== undefined && limit !== undefined && age > limit) {
        const lowered = downgrade(ev.state);
        if (lowered !== ev.state) {
          ev.note = ev.note ? `${ev.note}; stale (${age} days old, ${ev.state} → ${lowered})` : `stale (${age} days old, ${ev.state} → ${lowered})`;
          ev.state = lowered;
          staleSet.add(ev);
        }
      }
      fresh.push(ev);
    }

    const informative = fresh.filter((e) => e.state === 'verified' || e.state === 'observed');
    const results = new Set(informative.map((e) => e.result));
    const contradictory = fresh.some((e) => e.state === 'contradictory') || (results.has('pass') && results.has('fail'));

    let state: KnowledgeState;
    let coverage = 0;
    let result: Result | undefined;
    let stale = false;
    if (contradictory) {
      state = 'contradictory';
      result = 'mixed';
      coverage = Math.max(0, ...fresh.map((e) => e.coverage));
    } else {
      let best: Evidence | undefined;
      let bestValue = -1;
      for (const e of fresh) {
        if (e.state === 'unknown' || e.state === 'not-evaluated') continue;
        const v = STATE_VALUE[e.state] * e.coverage;
        // On a tie, the pessimistic evidence wins.
        if (v > bestValue || (v === bestValue && best && RESULT_FACTOR[e.result] < RESULT_FACTOR[best.result])) {
          best = e;
          bestValue = v;
        }
      }
      if (best) {
        state = best.state;
        coverage = best.coverage;
        result = best.result;
        stale = staleSet.has(best);
      } else {
        state = fresh.some((e) => e.state === 'unknown') ? 'unknown' : 'not-evaluated';
        stale = fresh.some((e) => staleSet.has(e) && e.state === state);
      }
    }

    const support = clamp(STATE_VALUE[state] * coverage);
    const expected = weights[aspect] !== undefined;
    const weight = decl?.weight ?? weights[aspect] ?? (decl ? DEFAULT_WEIGHT : 1);
    const cell: Cell = {
      asset: asset.id,
      aspect,
      state,
      support,
      uncertainty: 1 - support,
      coverage,
      weight,
      expected,
      silent: fresh.length === 0,
      stale,
      sources: unique(fresh.map((e) => e.source).filter((s): s is string => !!s)),
      evidence: fresh,
      effort: decl?.effort ?? ASPECTS[aspect]?.effort ?? DEFAULT_EFFORT,
    };
    if (result) cell.result = result;
    const ref = decl?.ref ?? fresh.find((e) => e.ref)?.ref;
    if (ref) cell.ref = ref;
    cells.push(cell);
  }
  return cells;
}

/** Confidence that the zone is secure: knowledge that also says "pass". */
export function assuranceOf(cell: Cell): number {
  return cell.support * (cell.result ? RESULT_FACTOR[cell.result] : 1);
}

/** Importance-weighted knowledge and assurance of an asset's own cells. */
export function ownValues(cells: Cell[]): { knowledge: number; assurance: number } {
  let w = 0;
  let k = 0;
  let a = 0;
  for (const c of cells) {
    w += c.weight;
    k += c.weight * c.support;
    a += c.weight * assuranceOf(c);
  }
  return w === 0 ? { knowledge: 0, assurance: 0 } : { knowledge: k / w, assurance: a / w };
}

/** Consequence of being wrong about an asset (0..1), with the reasons in words. */
export function impactOf(asset: Asset, dependents: Asset[]): { impact: number; reasons: Text[] } {
  const reasons: Text[] = [CRITICALITY_LABEL[asset.criticality], EXPOSURE_LABEL[asset.exposure]];
  let value = CRITICALITY_VALUE[asset.criticality] * (0.55 + 0.45 * EXPOSURE_VALUE[asset.exposure]);
  const sensitive = asset.data.filter((d) => SENSITIVE_DATA.test(d));
  if (sensitive.length > 0) {
    value += 0.15;
    reasons.push({ en: `handles ${sensitive.join(', ')} data`, es: `maneja datos de ${sensitive.join(', ')}` });
  } else if (asset.data.length > 0) {
    value += 0.08;
    reasons.push({ en: `handles ${asset.data.join(', ')} data`, es: `maneja datos de ${asset.data.join(', ')}` });
  }
  if (dependents.length > 0) {
    value += Math.min(0.15, dependents.reduce((n, d) => n + (d.criticality === 'critical' || d.criticality === 'high' ? 0.05 : 0.025), 0));
    reasons.push(
      dependents.length === 1
        ? { en: `“${dependents[0]?.name}” depends on it`, es: `“${dependents[0]?.name}” depende de él` }
        : { en: `${dependents.length} assets depend on it`, es: `${dependents.length} activos dependen de él` },
    );
  }
  return { impact: clamp(value, 0.1, 1), reasons };
}
