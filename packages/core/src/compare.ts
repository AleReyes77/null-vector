// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** What changed between two assessments: knowledge gained or lost, null vectors closed or opened, verdicts. */
import type { KnowledgeState, NullVector, Report, Verdict } from './types.js';

export interface ZoneChange {
  zone: string;
  from: KnowledgeState;
  to: KnowledgeState;
  supportBefore: number;
  supportAfter: number;
}

export interface Comparison {
  before: { knowledge: number; assurance: number; riskWeightedUncertainty: number; asOf: string };
  after: { knowledge: number; assurance: number; riskWeightedUncertainty: number; asOf: string };
  gained: ZoneChange[];
  lost: ZoneChange[];
  closed: NullVector[];
  opened: NullVector[];
  remaining: number;
  conclusions: { id: string; claim: string; before?: Verdict; after?: Verdict; assuranceBefore?: number; assuranceAfter?: number }[];
}

export function compareReports(before: Report, after: Report): Comparison {
  const cells = (r: Report): Map<string, { state: KnowledgeState; support: number }> =>
    new Map(r.map.flatMap((m) => m.cells.map((c) => [`${c.asset}/${c.aspect}`, { state: c.state, support: c.support }] as const)));
  const a = cells(before);
  const b = cells(after);
  const gained: ZoneChange[] = [];
  const lost: ZoneChange[] = [];
  for (const [zone, x] of b) {
    const y = a.get(zone) ?? { state: 'not-evaluated' as KnowledgeState, support: 0 };
    const change = { zone, from: y.state, to: x.state, supportBefore: y.support, supportAfter: x.support };
    if (x.support > y.support + 1e-6) gained.push(change);
    else if (x.support < y.support - 1e-6 || (x.state === 'contradictory' && y.state !== 'contradictory')) lost.push(change);
  }
  const open = (r: Report): Map<string, NullVector> => new Map(r.nullVectors.filter((v) => !v.accepted).map((v) => [v.id, v]));
  const va = open(before);
  const vb = open(after);
  const ids = new Set([...before.conclusions.map((c) => c.id), ...after.conclusions.map((c) => c.id)]);
  return {
    before: { knowledge: before.summary.knowledge, assurance: before.summary.assurance, riskWeightedUncertainty: before.summary.riskWeightedUncertainty, asOf: before.asOf },
    after: { knowledge: after.summary.knowledge, assurance: after.summary.assurance, riskWeightedUncertainty: after.summary.riskWeightedUncertainty, asOf: after.asOf },
    gained: gained.sort((x, y) => y.supportAfter - y.supportBefore - (x.supportAfter - x.supportBefore)),
    lost,
    closed: [...va.values()].filter((v) => !vb.has(v.id)),
    opened: [...vb.values()].filter((v) => !va.has(v.id)),
    remaining: [...vb.keys()].filter((id) => va.has(id)).length,
    conclusions: [...ids].map((id) => {
      const x = before.conclusions.find((c) => c.id === id);
      const y = after.conclusions.find((c) => c.id === id);
      return {
        id,
        claim: (y ?? x)?.claim ?? id,
        ...(x ? { before: x.verdict, assuranceBefore: x.assurance } : {}),
        ...(y ? { after: y.verdict, assuranceAfter: y.assurance } : {}),
      };
    }),
  };
}
