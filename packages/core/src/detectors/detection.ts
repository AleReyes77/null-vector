// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Detection rules nobody knows to work: never tested, blind to their source, alerting no one. */
import type { Detection, DetectorContext, Detector, FindingDraft, Priority } from '../types.js';
import { byImpact, names, refs, zoneId } from './helpers.js';

function target(ctx: DetectorContext, d: Detection, weight: number, uncertainty: number): { severity: Priority; asset?: string; zone?: string } {
  const top = byImpact(ctx, d.covers)[0];
  if (!top) return { severity: ctx.severity(0.3, weight, uncertainty) };
  return { severity: ctx.severity(top.impact, weight, uncertainty), asset: top.asset.id, zone: zoneId.aspect(top.asset.id, 'detection') };
}

const covered = (ctx: DetectorContext, d: Detection): string => names(ctx, d.covers) || ctx.t('the assets it should watch', 'los activos que debería vigilar');

export const untestedDetection: Detector = {
  id: 'untested-detection',
  category: 'detection',
  summary: { en: 'A detection rule was never tested: nothing shows it would fire.', es: 'Una regla de detección nunca se probó: nada demuestra que se dispararía.' },
  detect(ctx) {
    return ctx.model.detections
      .filter((d) => !d.tested)
      .map((d): FindingDraft => ({
        key: d.id,
        ...target(ctx, d, 2, 0.65),
        title: ctx.t(`Detection rule “${d.name}” was never tested`, `La regla de detección “${d.name}” nunca se probó`),
        explanation: ctx.t(
          `Nothing shows that it would fire. A rule that never fired and was never tested is a belief; its silence says nothing about ${covered(ctx, d)}.`,
          `Nada demuestra que se dispararía. Una regla que nunca se disparó ni se probó es una creencia; su silencio no dice nada sobre ${covered(ctx, d)}.`,
        ),
        suggestion: ctx.t(
          'Trigger a harmless event that should match it, confirm the alert arrives, and record the date in "tested".',
          'Provoca un evento inofensivo que debería coincidir, confirma que llega la alerta y registra la fecha en "tested".',
        ),
        locations: refs(d.ref),
      }));
  },
};

export const detectionWithoutSource: Detector = {
  id: 'detection-without-source',
  category: 'detection',
  summary: { en: 'A detection rule reads from a source that does not exist or does not cover what it watches.', es: 'Una regla de detección lee de una fuente que no existe o que no cubre lo que vigila.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const d of ctx.model.detections) {
      const source = d.source ? ctx.model.telemetry.find((t) => t.id === d.source) : undefined;
      let problem: { en: string; es: string } | undefined;
      if (!d.source) problem = { en: 'names no data source', es: 'no indica ninguna fuente de datos' };
      else if (!source) problem = { en: `reads from “${d.source}”, which is not described under "telemetry"`, es: `lee de “${d.source}”, que no está descrita en "telemetry"` };
      else {
        const blind = d.covers.filter((id) => !source.covers.includes(id));
        if (blind.length > 0) problem = { en: `reads from “${source.name}”, which does not cover ${names(ctx, blind)}`, es: `lee de “${source.name}”, que no cubre ${names(ctx, blind)}` };
      }
      if (!problem) continue;
      out.push({
        key: d.id,
        ...target(ctx, d, 2, 0.8),
        title: ctx.t(`Detection rule “${d.name}” ${problem.en}`, `La regla de detección “${d.name}” ${problem.es}`),
        explanation: ctx.t(
          `A rule can only see what its source records. As written, it cannot know what happens on ${covered(ctx, d)}.`,
          `Una regla solo ve lo que registra su fuente. Tal como está, no puede saber lo que pasa en ${covered(ctx, d)}.`,
        ),
        suggestion: ctx.t('Connect the rule to a source that covers what it watches, and declare that source.', 'Conecta la regla a una fuente que cubra lo que vigila y declara esa fuente.'),
        locations: refs(d.ref),
      });
    }
    return out;
  },
};

export const alertWithoutDestination: Detector = {
  id: 'alert-without-destination',
  category: 'detection',
  summary: { en: 'A detection rule alerts nobody.', es: 'Una regla de detección no avisa a nadie.' },
  detect(ctx) {
    return ctx.model.detections
      .filter((d) => !d.routesTo)
      .map((d): FindingDraft => ({
        key: d.id,
        ...target(ctx, d, 2, 0.5),
        title: ctx.t(`Alerts of “${d.name}” go nowhere`, `Las alertas de “${d.name}” no van a ninguna parte`),
        explanation: ctx.t(
          'The rule names no destination (a team, an on-call rotation, a monitored queue). If it fires, nobody is known to see it.',
          'La regla no indica destino (un equipo, una guardia, una cola vigilada). Si se dispara, no se sabe que alguien lo vea.',
        ),
        suggestion: ctx.t('Route it to a person or a monitored queue with "routesTo".', 'Envíala a una persona o a una cola vigilada con "routesTo".'),
        locations: refs(d.ref),
      }));
  },
};

export const staleDetectionTest: Detector = {
  id: 'stale-detection-test',
  category: 'detection',
  summary: { en: 'A detection rule was tested too long ago to trust it today.', es: 'Una regla de detección se probó hace demasiado tiempo para confiar en ella hoy.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const d of ctx.model.detections) {
      const age = ctx.ageDays(d.testedOn);
      if (!d.tested || age === undefined || age <= ctx.model.policy.testMaxAgeDays) continue;
      out.push({
        key: d.id,
        ...target(ctx, d, 2, 0.4),
        title: ctx.t(`Detection rule “${d.name}” was last tested ${age} days ago`, `La regla de detección “${d.name}” se probó por última vez hace ${age} días`),
        explanation: ctx.t(
          `Log formats, field names and sources change. The policy accepts ${ctx.model.policy.testMaxAgeDays} days; after that, a passing test is history, not evidence.`,
          `Los formatos de registro, los nombres de campos y las fuentes cambian. La política acepta ${ctx.model.policy.testMaxAgeDays} días; después, una prueba aprobada es historia, no evidencia.`,
        ),
        suggestion: ctx.t('Test it again and record the date.', 'Vuelve a probarla y registra la fecha.'),
        locations: refs(d.ref),
      });
    }
    return out;
  },
};

export const failingDetection: Detector = {
  id: 'failing-detection',
  category: 'detection',
  summary: { en: 'A detection rule failed its last test: what it should catch is currently undetected.', es: 'Una regla de detección falló su última prueba: lo que debería detectar hoy pasa sin verse.' },
  detect(ctx) {
    return ctx.model.detections
      .filter((d) => d.tested && d.result === 'fail')
      .map((d): FindingDraft => ({
        key: d.id,
        ...target(ctx, d, 3, 1),
        title: ctx.t(`Detection rule “${d.name}” failed its last test`, `La regla de detección “${d.name}” falló su última prueba`),
        explanation: ctx.t(
          `This is known, not uncertain: the rule does not work. What it should detect on ${covered(ctx, d)} goes unnoticed today.`,
          `Esto se sabe, no es incierto: la regla no funciona. Lo que debería detectar en ${covered(ctx, d)} hoy pasa inadvertido.`,
        ),
        suggestion: ctx.t('Fix the rule and test it again.', 'Corrige la regla y vuelve a probarla.'),
        locations: refs(d.ref),
      }));
  },
};

export const DETECTION_DETECTORS = [untestedDetection, detectionWithoutSource, alertWithoutDestination, staleDetectionTest, failingDetection];
