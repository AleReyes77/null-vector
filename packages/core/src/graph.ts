// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * Dependencies carry uncertainty. An asset is only as trustworthy as what it relies on: if a service depends on
 * a provider nobody assessed, part of the service's assurance is borrowed from that unknown.
 *
 *   value(asset) = own(asset) × ((1 − λ) + λ × inherited(asset))
 *   inherited    = map × Σ weight(edge) × value(target) × relation(edge) / Σ weight(edge)
 *
 * λ (DEPENDENCY_SHARE) is 0.25: dependencies can take away up to a quarter of what an asset knows about itself,
 * never add to it. `map` discounts assets whose list of dependencies is itself incomplete or unknown.
 */
import { DEPENDENCY_SHARE, MAP_VALUE, RELATION_VALUE } from './catalog.js';
import { mapIsExpected } from './knowledge.js';
import type { Asset, DependencyEdge, MapKnowledge } from './types.js';

/** How well the dependencies of an asset are known; assets that rarely call others default to complete. */
export function effectiveMap(asset: Asset): MapKnowledge {
  if (asset.declared.dependencyMap) return asset.dependencyMap;
  if (asset.unidentified) return 'unknown';
  return mapIsExpected(asset) ? 'unknown' : 'complete';
}

export const edgeWeight = (edge: DependencyEdge): number => (edge.critical ? 2 : 1);

/** Every asset that depends on each asset, directly or through others. */
export function dependentsMap(assets: Asset[]): Map<string, Set<string>> {
  const reverse = new Map<string, Set<string>>();
  for (const a of assets) {
    for (const e of a.dependsOn) {
      const set = reverse.get(e.to) ?? new Set<string>();
      set.add(a.id);
      reverse.set(e.to, set);
    }
  }
  const out = new Map<string, Set<string>>();
  for (const a of assets) {
    const seen = new Set<string>();
    const queue = [...(reverse.get(a.id) ?? [])];
    while (queue.length > 0) {
      const id = queue.pop() as string;
      if (id === a.id || seen.has(id)) continue;
      seen.add(id);
      queue.push(...(reverse.get(id) ?? []));
    }
    out.set(a.id, seen);
  }
  return out;
}

/** The inherited term of an asset, given the propagated values of the others. */
export function inherited(asset: Asset, values: Map<string, number>): number {
  const map = MAP_VALUE[effectiveMap(asset)];
  if (asset.dependsOn.length === 0) return map;
  let num = 0;
  let den = 0;
  for (const e of asset.dependsOn) {
    const w = edgeWeight(e);
    num += w * (values.get(e.to) ?? 0) * RELATION_VALUE[e.known];
    den += w;
  }
  return map * (num / den);
}

/** Propagates own values through the dependency graph. Cycles fall back to the own value of the asset met twice. */
export function propagate(assets: Asset[], own: Map<string, number>): Map<string, number> {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const done = new Map<string, number>();
  const visiting = new Set<string>();

  const value = (id: string): number => {
    const cached = done.get(id);
    if (cached !== undefined) return cached;
    const asset = byId.get(id);
    const base = own.get(id) ?? 0;
    if (!asset) return 0;
    if (visiting.has(id)) return base;
    visiting.add(id);
    const deps = new Map<string, number>();
    for (const e of asset.dependsOn) deps.set(e.to, value(e.to));
    visiting.delete(id);
    const v = base * (1 - DEPENDENCY_SHARE + DEPENDENCY_SHARE * inherited(asset, deps));
    done.set(id, v);
    return v;
  };

  for (const a of assets) value(a.id);
  return done;
}
