// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

import { ASPECTS } from '../catalog.js';
import { zoneId } from '../engine.js';
import type { AssetKnowledge, DetectorContext, SourceRef } from '../types.js';

export { zoneId };

export const q = (name: string): string => `“${name}”`;

/** Assets a model element points to, highest impact first. */
export function byImpact(ctx: DetectorContext, ids: string[]): AssetKnowledge[] {
  return ids
    .map((id) => ctx.knowledge(id))
    .filter((k): k is AssetKnowledge => !!k)
    .sort((a, b) => b.impact - a.impact);
}

export function names(ctx: DetectorContext, ids: string[]): string {
  const list = ids.map((id) => ctx.assetLabel(id));
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} ${ctx.lang === 'es' ? 'y' : 'and'} ${list[list.length - 1]}`;
}

export function verifyText(ctx: DetectorContext, aspect: string): string {
  return ASPECTS[aspect]?.verify[ctx.lang] ?? ctx.t(`Collect evidence about ${aspect} and record its result and date.`, `Reúne evidencia sobre ${aspect} y registra su resultado y fecha.`);
}

export const refs = (...items: (SourceRef | undefined)[]): SourceRef[] => items.filter((r): r is SourceRef => !!r);

/** "Recovery" → "recovery" for use inside an English sentence; Spanish uses the article form. */
export function aspectIn(ctx: DetectorContext, aspect: string): string {
  return ASPECTS[aspect]?.the[ctx.lang] ?? q(aspect);
}

/** First letter upper case. */
export const cap = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
