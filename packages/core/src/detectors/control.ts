// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Controls nobody knows to work: never tested, tested long ago, or tested and failing. */
import type { Control, DetectorContext, Detector, FindingDraft, Priority } from '../types.js';
import { aspectIn, byImpact, cap, names, refs, verifyText, zoneId } from './helpers.js';

function target(ctx: DetectorContext, c: Control, uncertainty: number, weightFloor = 1): { severity: Priority; asset?: string; aspect: string; zone?: string } {
  const top = byImpact(ctx, c.protects)[0];
  if (!top) return { severity: ctx.severity(0.3, 2, uncertainty), aspect: c.aspect };
  const weight = Math.max(weightFloor, ctx.cell(top.asset.id, c.aspect)?.weight ?? 2);
  return { severity: ctx.severity(top.impact, weight, uncertainty), asset: top.asset.id, aspect: c.aspect, zone: zoneId.aspect(top.asset.id, c.aspect) };
}

const protectedText = (ctx: DetectorContext, c: Control): string =>
  `${aspectIn(ctx, c.aspect)} ${ctx.t('of', 'de')} ${names(ctx, c.protects) || ctx.t('the assets it protects', 'los activos que protege')}`;

export const untestedControl: Detector = {
  id: 'untested-control',
  category: 'control',
  summary: { en: 'A control was never tested: nobody knows whether it works.', es: 'Un control nunca se probó: nadie sabe si funciona.' },
  detect(ctx) {
    return ctx.model.controls
      .filter((c) => !c.tested)
      .map((c): FindingDraft => ({
        key: c.id,
        ...target(ctx, c, 0.65),
        title: ctx.t(`Control “${c.name}” was never tested`, `El control “${c.name}” nunca se probó`),
        explanation: ctx.t(
          `It is claimed to protect ${protectedText(ctx, c)}, but nobody checked that it works. Until then it counts as an inference, not as a protection.`,
          `Se afirma que protege ${protectedText(ctx, c)}, pero nadie comprobó que funcione. Mientras tanto cuenta como una inferencia, no como una protección.`,
        ),
        suggestion:
          c.aspect === 'recovery'
            ? verifyText(ctx, 'recovery')
            : ctx.t(
                'Test it: try to do what it should prevent, and record the result and the date in "tested".',
                'Pruébalo: intenta hacer lo que debería impedir y registra el resultado y la fecha en "tested".',
              ),
        locations: refs(c.ref),
      }));
  },
};

export const staleControlTest: Detector = {
  id: 'stale-control-test',
  category: 'control',
  summary: { en: 'A control was tested too long ago to trust it today.', es: 'Un control se probó hace demasiado tiempo para confiar en él hoy.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const c of ctx.model.controls) {
      const age = ctx.ageDays(c.testedOn);
      if (!c.tested || age === undefined || age <= ctx.model.policy.testMaxAgeDays) continue;
      out.push({
        key: c.id,
        ...target(ctx, c, 0.4),
        title: ctx.t(`Control “${c.name}” was last tested ${age} days ago`, `El control “${c.name}” se probó por última vez hace ${age} días`),
        explanation: ctx.t(
          `The policy accepts ${ctx.model.policy.testMaxAgeDays} days. Configuration, people and infrastructure change; an old passing test is history, not evidence.`,
          `La política acepta ${ctx.model.policy.testMaxAgeDays} días. La configuración, las personas y la infraestructura cambian; una prueba aprobada antigua es historia, no evidencia.`,
        ),
        suggestion: ctx.t('Test it again and record the date.', 'Vuelve a probarlo y registra la fecha.'),
        locations: refs(c.ref),
      });
    }
    return out;
  },
};

export const failedControl: Detector = {
  id: 'failed-control',
  category: 'control',
  summary: { en: 'A control failed its last test but is still relied on.', es: 'Un control falló su última prueba pero se sigue confiando en él.' },
  detect(ctx) {
    return ctx.model.controls
      .filter((c) => c.tested && c.result === 'fail')
      .map((c): FindingDraft => ({
        key: c.id,
        ...target(ctx, c, 1, 3),
        title: ctx.t(`Control “${c.name}” failed its last test`, `El control “${c.name}” falló su última prueba`),
        explanation: ctx.t(
          `${cap(protectedText(ctx, c))} relies on a control that is known not to work. This is known risk, not uncertainty.`,
          `${cap(protectedText(ctx, c))} depende de un control que se sabe que no funciona. Esto es riesgo conocido, no incertidumbre.`,
        ),
        suggestion: ctx.t('Fix the control and test it again.', 'Corrige el control y vuelve a probarlo.'),
        locations: refs(c.ref),
      }));
  },
};

export const CONTROL_DETECTORS = [untestedControl, staleControlTest, failedControl];
