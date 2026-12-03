// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Builds the knowledge map of a model and keeps what the rest of the engine needs to reason about it. */
import { dependentsMap, propagate } from './graph.js';
import { buildCells, impactOf, ownValues } from './knowledge.js';
import type { AssessmentModel, Asset, AssetKnowledge, Cell } from './types.js';

export interface EngineState {
  model: AssessmentModel;
  asOf: string;
  map: AssetKnowledge[];
  byId: Map<string, AssetKnowledge>;
  /** Propagated knowledge and assurance by asset id. */
  knowledge: Map<string, number>;
  assurance: Map<string, number>;
}

export function buildState(model: AssessmentModel, asOf: string, warnings: string[]): EngineState {
  const dependents = dependentsMap(model.assets);
  const assetById = new Map(model.assets.map((a) => [a.id, a]));
  const cellsOf = new Map<string, Cell[]>();
  for (const asset of model.assets) cellsOf.set(asset.id, buildCells(model, asset, asOf, warnings));

  const { knowledge, assurance, own } = evaluate(model.assets, cellsOf);
  const map: AssetKnowledge[] = model.assets.map((asset) => {
    const deps = [...(dependents.get(asset.id) ?? [])].map((id) => assetById.get(id)).filter((a): a is Asset => !!a);
    const { impact, reasons } = impactOf(asset, deps);
    const o = own.get(asset.id) ?? { knowledge: 0, assurance: 0 };
    return {
      asset,
      impact,
      impactReasons: reasons,
      dependents: deps.map((d) => d.id),
      cells: cellsOf.get(asset.id) ?? [],
      ownKnowledge: o.knowledge,
      knowledge: knowledge.get(asset.id) ?? 0,
      ownAssurance: o.assurance,
      assurance: assurance.get(asset.id) ?? 0,
    };
  });
  return { model, asOf, map, byId: new Map(map.map((m) => [m.asset.id, m])), knowledge, assurance };
}

/** Own and propagated values for a set of assets and their cells. Unidentified assets know nothing. */
export function evaluate(
  assets: Asset[],
  cellsOf: Map<string, Cell[]>,
): { knowledge: Map<string, number>; assurance: Map<string, number>; own: Map<string, { knowledge: number; assurance: number }> } {
  const own = new Map<string, { knowledge: number; assurance: number }>();
  for (const a of assets) own.set(a.id, a.unidentified ? { knowledge: 0, assurance: 0 } : ownValues(cellsOf.get(a.id) ?? []));
  const knowledge = propagate(assets, new Map([...own].map(([id, v]) => [id, v.knowledge])));
  const assurance = propagate(assets, new Map([...own].map(([id, v]) => [id, v.assurance])));
  return { knowledge, assurance, own };
}

/** Σ impact × (1 − knowledge) / Σ impact: how much of what matters is unknown (0..1). */
export function riskWeightedUncertainty(map: AssetKnowledge[], knowledge: Map<string, number>): number {
  let num = 0;
  let den = 0;
  for (const m of map) {
    num += m.impact * (1 - (knowledge.get(m.asset.id) ?? 0));
    den += m.impact;
  }
  return den === 0 ? 0 : num / den;
}

export const zoneId = {
  aspect: (asset: string, aspect: string): string => `${asset}/${aspect}`,
  dependency: (asset: string, to: string): string => `${asset}->${to}`,
  map: (asset: string): string => `${asset}->?`,
  asset: (asset: string): string => asset,
};
