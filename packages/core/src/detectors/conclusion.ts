// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Conclusions the evidence does not back — or contradicts. */
import { mainDrivers } from '../conclusions.js';
import type { Detector, FindingDraft, Priority } from '../types.js';
import { pct } from '../util.js';
import { refs } from './helpers.js';

const ORDER: Priority[] = ['low', 'medium', 'high', 'critical'];
const atLeast = (p: Priority, floor: Priority): Priority => (ORDER.indexOf(p) >= ORDER.indexOf(floor) ? p : floor);

export const unsupportedConclusion: Detector = {
  id: 'unsupported-conclusion',
  category: 'conclusion',
  summary: { en: 'A conclusion people rely on is not backed by the evidence.', es: 'Una conclusión en la que se confía no está respaldada por la evidencia.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const audit of ctx.conclusions) {
      if (audit.verdict !== 'unsupported' && audit.verdict !== 'weak') continue;
      const impact = Math.max(0.3, ...audit.about.map((id) => ctx.knowledge(id)?.impact ?? 0));
      const base = ctx.severity(impact, 3, 1 - audit.assurance / audit.required + 0.3);
      const named = mainDrivers(audit.drivers);
      const top = audit.drivers[0];
      out.push({
        key: audit.id,
        severity: audit.verdict === 'unsupported' ? atLeast(base, 'high') : base,
        ...(audit.about[0] ? { asset: audit.about[0] } : {}),
        ...(top ? { zone: top.zone } : {}),
        title:
          audit.verdict === 'unsupported'
            ? ctx.t(`“${audit.claim}” is not supported by the evidence`, `“${audit.claim}” no está respaldada por la evidencia`)
            : ctx.t(`“${audit.claim}” is only weakly supported`, `“${audit.claim}” tiene un respaldo débil`),
        explanation: `${audit.statement} ${ctx.t(`Assurance ${pct(audit.assurance)} of the ${pct(audit.required)} required.`, `Respaldo del ${pct(audit.assurance)} frente al ${pct(audit.required)} requerido.`)}`,
        suggestion: named.length
          ? ctx.t(
              `Verify ${named.map((d) => d.label).join(' and ')} before relying on the claim — or state it together with its uncertainty.`,
              `Verifica ${named.map((d) => d.label).join(' y ')} antes de confiar en la afirmación, o exprésala junto con su incertidumbre.`,
            )
          : ctx.t('Collect evidence for the assets it is about.', 'Reúne evidencia de los activos a los que se refiere.'),
        locations: refs(audit.ref),
      });
    }
    return out;
  },
};

export const contradictedConclusion: Detector = {
  id: 'contradicted-conclusion',
  category: 'conclusion',
  summary: { en: 'The evidence contradicts a conclusion people rely on.', es: 'La evidencia contradice una conclusión en la que se confía.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const audit of ctx.conclusions) {
      if (audit.verdict !== 'contradicted') continue;
      const impact = Math.max(0.3, ...audit.about.map((id) => ctx.knowledge(id)?.impact ?? 0));
      out.push({
        key: audit.id,
        severity: atLeast(ctx.severity(impact, 3, 1), 'high'),
        ...(audit.about[0] ? { asset: audit.about[0] } : {}),
        ...(audit.contradictions[0] ? { zone: audit.contradictions[0] } : {}),
        title: ctx.t(`The evidence contradicts “${audit.claim}”`, `La evidencia contradice “${audit.claim}”`),
        explanation: audit.statement,
        suggestion: ctx.t(
          'Withdraw or correct the claim until the contradiction is resolved; fix what is known to fail.',
          'Retira o corrige la afirmación hasta resolver la contradicción; corrige lo que se sabe que falla.',
        ),
        locations: refs(audit.ref),
      });
    }
    return out;
  },
};

export const CONCLUSION_DETECTORS = [unsupportedConclusion, contradictedConclusion];
