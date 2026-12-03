// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Security behaviors that are stated but not tested, or tested and failing. */
import type { Detector, FindingDraft } from '../types.js';
import { aspectIn, refs, zoneId } from './helpers.js';

export const untestedBehavior: Detector = {
  id: 'untested-behavior',
  category: 'testing',
  summary: { en: 'A stated security behavior has no test: whether it holds is unknown.', es: 'Un comportamiento de seguridad declarado no tiene prueba: no se sabe si se cumple.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const b of ctx.model.behaviors) {
      if (b.tests.length > 0) continue;
      const ak = ctx.knowledge(b.asset);
      const weight = ctx.cell(b.asset, b.aspect)?.weight ?? 2;
      out.push({
        key: b.id,
        severity: ctx.severity(ak?.impact ?? 0.3, weight, 0.7),
        asset: b.asset,
        aspect: b.aspect,
        zone: zoneId.aspect(b.asset, b.aspect),
        title: ctx.t(`Security behavior “${b.name}” has no test`, `El comportamiento de seguridad “${b.name}” no tiene prueba`),
        explanation: ctx.t(
          `It is a stated requirement for ${aspectIn(ctx, b.aspect)} of ${ctx.assetLabel(b.asset)}, but no test exercises it. Whether it holds today is unknown.`,
          `Es un requisito declarado para ${aspectIn(ctx, b.aspect)} de ${ctx.assetLabel(b.asset)}, pero ninguna prueba lo ejercita. No se sabe si hoy se cumple.`,
        ),
        suggestion: ctx.t('Write a test that fails if the behavior breaks, run it in CI and list it in "tests".', 'Escribe una prueba que falle si el comportamiento se rompe, ejecútala en CI y lístala en "tests".'),
        locations: refs(b.ref),
      });
    }
    return out;
  },
};

export const failingBehavior: Detector = {
  id: 'failing-behavior',
  category: 'testing',
  summary: { en: 'A security behavior fails its test.', es: 'Un comportamiento de seguridad falla su prueba.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const b of ctx.model.behaviors) {
      if (b.tests.length === 0 || b.result !== 'fail') continue;
      const ak = ctx.knowledge(b.asset);
      out.push({
        key: b.id,
        severity: ctx.severity(ak?.impact ?? 0.3, 3, 1),
        asset: b.asset,
        aspect: b.aspect,
        zone: zoneId.aspect(b.asset, b.aspect),
        title: ctx.t(`Security behavior “${b.name}” fails its test`, `El comportamiento de seguridad “${b.name}” falla su prueba`),
        explanation: ctx.t(
          `This is known risk, not uncertainty: ${aspectIn(ctx, b.aspect)} of ${ctx.assetLabel(b.asset)} does not behave as required.`,
          `Esto es riesgo conocido, no incertidumbre: ${aspectIn(ctx, b.aspect)} de ${ctx.assetLabel(b.asset)} no se comporta como se requiere.`,
        ),
        suggestion: ctx.t('Fix the behavior; keep the test.', 'Corrige el comportamiento; conserva la prueba.'),
        locations: refs(b.ref),
      });
    }
    return out;
  },
};

export const TESTING_DETECTORS = [untestedBehavior, failingBehavior];
