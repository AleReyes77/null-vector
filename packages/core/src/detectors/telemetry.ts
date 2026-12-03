// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Where the system cannot see: no telemetry, logs that miss security events, quiet assets nobody can hear. */
import { KIND_LABEL } from '../catalog.js';
import type { Detector, FindingDraft } from '../types.js';
import { aspectIn, byImpact, names, refs, zoneId } from './helpers.js';

const LOGGABLE = ['authentication', 'authorization', 'configuration', 'secrets', 'network'];

export const noTelemetry: Detector = {
  id: 'no-telemetry',
  category: 'telemetry',
  summary: { en: 'No log, metric or event source covers an asset: nothing would record an attack.', es: 'Ninguna fuente de registros, métricas o eventos cubre un activo: nada registraría un ataque.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (a.unidentified || a.kind === 'external') continue;
      if (ctx.model.telemetry.some((t) => t.covers.includes(a.id))) continue;
      const declaredLogging = a.aspects.some((d) => d.aspect === 'logging');
      if (declaredLogging) continue;
      const w = Math.max(ctx.cell(a.id, 'logging')?.weight ?? 2, ctx.cell(a.id, 'detection')?.weight ?? 2);
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, w, 1),
        asset: a.id,
        aspect: 'logging',
        zone: zoneId.aspect(a.id, 'logging'),
        title: ctx.t(`${ctx.assetLabel(a.id)} has no telemetry`, `${ctx.assetLabel(a.id)} no tiene telemetría`),
        explanation: ctx.t(
          `No log, metric or event source covers this ${KIND_LABEL[a.kind].en}. If it is attacked, misconfigured or failing, nothing records it: zero alerts here mean nothing.`,
          `Ninguna fuente de registros, métricas o eventos cubre este ${KIND_LABEL[a.kind].es}. Si lo atacan, lo configuran mal o falla, nada lo registra: cero alertas aquí no significan nada.`,
        ),
        suggestion: ctx.t(
          'Send its security events (logins, permission changes, admin actions, errors) to a log you can search, and declare that source under "telemetry".',
          'Envía sus eventos de seguridad (inicios de sesión, cambios de permisos, acciones de administración, errores) a un registro consultable y declara esa fuente en "telemetry".',
        ),
        locations: refs(a.ref),
      });
    }
    return out;
  },
};

export const unloggedAspect: Detector = {
  id: 'unlogged-aspect',
  category: 'telemetry',
  summary: { en: 'The logs of an asset do not record the events of an important aspect.', es: 'Los registros de un activo no guardan los eventos de un aspecto importante.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      const sources = ctx.model.telemetry.filter((t) => t.covers.includes(a.id));
      const described = sources.filter((t) => t.aspects.length > 0);
      if (sources.length === 0 || described.length !== sources.length) continue;
      const recorded = new Set(described.flatMap((t) => t.aspects));
      const missing = LOGGABLE.filter((asp) => (ctx.cell(a.id, asp)?.weight ?? 0) >= 2 && !recorded.has(asp));
      if (missing.length === 0) continue;
      const list = missing.map((m) => aspectIn(ctx, m));
      const joined = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} ${ctx.t('and', 'y')} ${list[list.length - 1]}`;
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, 2, missing.length / LOGGABLE.length + 0.3),
        asset: a.id,
        aspect: 'logging',
        zone: zoneId.aspect(a.id, 'logging'),
        title: ctx.t(`The logs of ${ctx.assetLabel(a.id)} do not record ${joined}`, `Los registros de ${ctx.assetLabel(a.id)} no guardan ${joined}`),
        explanation: ctx.t(
          `The telemetry covering it (${sources.map((t) => t.id).join(', ')}) records ${[...recorded].map((r) => aspectIn(ctx, r)).join(', ')}. Problems with ${joined} leave no trace.`,
          `La telemetría que lo cubre (${sources.map((t) => t.id).join(', ')}) guarda ${[...recorded].map((r) => aspectIn(ctx, r)).join(', ')}. Los problemas con ${joined} no dejan rastro.`,
        ),
        suggestion: ctx.t(`Log the events of ${joined} and list them in the source's "aspects".`, `Registra los eventos de ${joined} y lístalos en "aspects" de la fuente.`),
        locations: refs(...sources.map((t) => t.ref)),
      });
    }
    return out;
  },
};

export const quietButBlind: Detector = {
  id: 'quiet-but-blind',
  category: 'telemetry',
  summary: { en: 'An asset reports no alerts, but nothing shows that it could raise one.', es: 'Un activo no reporta alertas, pero nada demuestra que pudiera generarlas.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (a.alerts !== 0) continue;
      const rules = ctx.model.detections.filter((d) => d.covers.includes(a.id));
      const proven = rules.filter((d) => d.tested && d.result !== 'fail');
      if (proven.length > 0) continue;
      const hasTelemetry = ctx.model.telemetry.some((t) => t.covers.includes(a.id));
      const why = !hasTelemetry
        ? ctx.t('no telemetry covers it', 'ninguna telemetría lo cubre')
        : rules.length === 0
          ? ctx.t('no detection rule covers it', 'ninguna regla de detección lo cubre')
          : ctx.t(`none of the rules covering it (${rules.map((d) => d.id).join(', ')}) was ever shown to work`, `ninguna de las reglas que lo cubren (${rules.map((d) => d.id).join(', ')}) demostró funcionar`);
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, 3, 1),
        asset: a.id,
        aspect: 'detection',
        zone: zoneId.aspect(a.id, 'detection'),
        title: ctx.t(`${ctx.assetLabel(a.id)} raised no alerts — but nothing proves it could`, `${ctx.assetLabel(a.id)} no generó alertas, pero nada demuestra que pudiera hacerlo`),
        explanation: ctx.t(
          `The assessment reports 0 alerts for this asset, and ${why}. A quiet asset with blind detection looks exactly like a safe one: the absence of an alert is not the absence of risk.`,
          `La evaluación reporta 0 alertas para este activo, y ${why}. Un activo silencioso con la detección ciega se ve exactamente igual que uno seguro: la ausencia de una alerta no es ausencia de riesgo.`,
        ),
        suggestion: ctx.t(
          'Before reading silence as safety, trigger a harmless test event and confirm that an alert reaches a person.',
          'Antes de leer el silencio como seguridad, provoca un evento de prueba inofensivo y confirma que una alerta llega a una persona.',
        ),
        locations: refs(a.ref),
      });
    }
    return out;
  },
};

export const shortRetention: Detector = {
  id: 'short-retention',
  category: 'telemetry',
  summary: { en: 'A telemetry source keeps events for less time than an investigation needs.', es: 'Una fuente de telemetría guarda los eventos menos tiempo del que necesita una investigación.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    const min = ctx.model.policy.minRetentionDays;
    for (const t of ctx.model.telemetry) {
      if (t.retentionDays === undefined || t.retentionDays >= min) continue;
      const covered = byImpact(ctx, t.covers);
      const top = covered[0];
      out.push({
        key: t.id,
        severity: ctx.severity(top?.impact ?? 0.3, 2, 0.5),
        ...(top ? { asset: top.asset.id, aspect: 'logging', zone: zoneId.aspect(top.asset.id, 'logging') } : {}),
        title: ctx.t(`“${t.name}” keeps events for only ${t.retentionDays} days`, `“${t.name}” guarda los eventos solo ${t.retentionDays} días`),
        explanation: ctx.t(
          `Breaches are often found weeks after they start; the policy asks for ${min} days. Older events of ${names(ctx, t.covers) || 'the assets it covers'} cannot be reconstructed.`,
          `Las intrusiones suelen descubrirse semanas después de empezar; la política pide ${min} días. Los eventos más antiguos de ${names(ctx, t.covers) || 'los activos que cubre'} no se pueden reconstruir.`,
        ),
        suggestion: ctx.t(`Keep security events for at least ${min} days (archive them if storage is the problem).`, `Conserva los eventos de seguridad al menos ${min} días (archívalos si el espacio es el problema).`),
        locations: refs(t.ref),
      });
    }
    return out;
  },
};

export const TELEMETRY_DETECTORS = [noTelemetry, unloggedAspect, quietButBlind, shortRetention];
