// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** What the assessment does not even know exists, or does not know how to weigh. */
import { CRITICALITY_LABEL, EXPOSURE_LABEL } from '../catalog.js';
import type { Detector, FindingDraft } from '../types.js';
import { refs, zoneId } from './helpers.js';

export const unidentifiedAsset: Detector = {
  id: 'unidentified-asset',
  category: 'inventory',
  summary: { en: 'Something is referenced but not in the inventory: nobody assessed it.', es: 'Algo se menciona pero no está en el inventario: nadie lo evaluó.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (!a.unidentified) continue;
      const by = a.referencedBy.map((id) => `“${id}”`).join(', ');
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, 3, 1),
        asset: a.id,
        zone: zoneId.asset(a.id),
        title: ctx.t(`“${a.id}” is referenced but not in the inventory`, `“${a.id}” se menciona pero no está en el inventario`),
        explanation: ctx.t(
          `${by} refer${a.referencedBy.length === 1 ? 's' : ''} to it, but the assessment does not describe it: no owner, no exposure, no evidence. Whatever it does, nobody assessed it — and it appears in no report.`,
          `${by} ${a.referencedBy.length === 1 ? 'lo menciona' : 'lo mencionan'}, pero la evaluación no lo describe: sin responsable, sin exposición, sin evidencia. Haga lo que haga, nadie lo evaluó, y no aparece en ningún informe.`,
        ),
        suggestion: ctx.t(
          'Add it to the inventory with its kind, owner, exposure and criticality — or remove the stale reference.',
          'Agrégalo al inventario con su tipo, responsable, exposición y criticidad, o elimina la referencia obsoleta.',
        ),
        locations: [],
      });
    }
    return out;
  },
};

export const assetWithoutOwner: Detector = {
  id: 'asset-without-owner',
  category: 'inventory',
  summary: { en: 'Nobody owns an asset, so nobody is expected to resolve what is unknown about it.', es: 'Nadie es responsable de un activo, así que nadie debe resolver lo que se desconoce de él.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (a.unidentified || a.owner) continue;
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, 2, 0.6),
        asset: a.id,
        title: ctx.t(`Nobody owns ${ctx.assetLabel(a.id)}`, `${ctx.assetLabel(a.id)} no tiene responsable`),
        explanation: ctx.t(
          'Without an owner, nobody is expected to know its state, answer questions about it or act on findings. What is unknown about it has nobody to resolve it.',
          'Sin responsable, nadie debe conocer su estado, responder preguntas sobre él ni actuar sobre los hallazgos. Lo que se desconoce de él no tiene quién lo resuelva.',
        ),
        suggestion: ctx.t('Name an owner (a team or a person) with "owner".', 'Nombra un responsable (un equipo o una persona) con "owner".'),
        locations: refs(a.ref),
      });
    }
    return out;
  },
};

export const unclassifiedAsset: Detector = {
  id: 'unclassified-asset',
  category: 'inventory',
  summary: { en: 'The kind, exposure or criticality of an asset is not stated; the worst case is assumed.', es: 'No se declara el tipo, la exposición o la criticidad de un activo; se asume el peor caso.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (a.unidentified) continue;
      const missing: string[] = [];
      if (!a.declared.kind) missing.push('kind');
      if (!a.declared.exposure) missing.push('exposure');
      if (!a.declared.criticality) missing.push('criticality');
      if (missing.length === 0) continue;
      const es: Record<string, string> = { kind: 'tipo', exposure: 'exposición', criticality: 'criticidad' };
      const assumed: { en: string; es: string }[] = [];
      if (!a.declared.kind) assumed.push({ en: 'a generic kind', es: 'un tipo genérico' });
      if (!a.declared.exposure) assumed.push({ en: `“${EXPOSURE_LABEL[a.exposure].en}” exposure`, es: `exposición «${EXPOSURE_LABEL[a.exposure].es}»` });
      if (!a.declared.criticality) assumed.push({ en: `“${CRITICALITY_LABEL[a.criticality].en}” criticality`, es: `criticidad «${CRITICALITY_LABEL[a.criticality].es}»` });
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, 2, 0.4 + 0.2 * missing.length),
        asset: a.id,
        title: ctx.t(`${ctx.assetLabel(a.id)} is not classified (${missing.join(', ')})`, `${ctx.assetLabel(a.id)} no está clasificado (${missing.map((m) => es[m]).join(', ')})`),
        explanation: ctx.t(
          `NULL VECTOR assumed ${assumed.map((x) => x.en).join(' and ')}. The priority of everything about it depends on these guesses.`,
          `NULL VECTOR asumió ${assumed.map((x) => x.es).join(' y ')}. La prioridad de todo lo relacionado con él depende de estas suposiciones.`,
        ),
        suggestion: ctx.t('State "kind", "exposure" and "criticality".', 'Declara "kind", "exposure" y "criticality".'),
        locations: refs(a.ref),
      });
    }
    return out;
  },
};

export const INVENTORY_DETECTORS = [unidentifiedAsset, assetWithoutOwner, unclassifiedAsset];

