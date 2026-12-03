// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** What the evidence itself does not say: never evaluated, unknown, only inferred, partial, stale, contradictory. */
import { KIND_LABEL, STATE_VALUE } from '../catalog.js';
import type { Detector, FindingDraft } from '../types.js';
import { pct } from '../util.js';
import { aspectIn, cap, refs, verifyText, zoneId } from './helpers.js';

export const unevaluatedAspect: Detector = {
  id: 'unevaluated-aspect',
  category: 'evidence',
  summary: {
    en: 'An aspect that matters for this kind of asset was never evaluated — often without anyone noticing.',
    es: 'Un aspecto que importa para este tipo de activo nunca se evaluó, a menudo sin que nadie lo note.',
  },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (a.unidentified) continue;
      const hasTelemetry = ctx.model.telemetry.some((t) => t.covers.includes(a.id));
      const hasRules = ctx.model.detections.some((d) => d.covers.includes(a.id));
      for (const cell of ak.cells) {
        if (cell.state !== 'not-evaluated' || !cell.expected) continue;
        // Logging and detection without any source are reported once, by no-telemetry.
        if (!hasTelemetry && a.kind !== 'external' && (cell.aspect === 'logging' || (cell.aspect === 'detection' && !hasRules))) continue;
        const what = aspectIn(ctx, cell.aspect);
        const kind = KIND_LABEL[a.kind][ctx.lang];
        out.push({
          key: `${a.id}/${cell.aspect}`,
          severity: ctx.severity(ak.impact, cell.weight, 1),
          asset: a.id,
          aspect: cell.aspect,
          zone: zoneId.aspect(a.id, cell.aspect),
          title: cell.silent
            ? ctx.t(`Nobody evaluated ${what} of ${ctx.assetLabel(a.id)} — and nothing says so`, `Nadie evaluó ${what} de ${ctx.assetLabel(a.id)}, y nada lo dice`)
            : ctx.t(`${cap(what)} of ${ctx.assetLabel(a.id)} was never evaluated`, `Nunca se evaluó el estado de ${what} de ${ctx.assetLabel(a.id)}`),
          explanation: cell.silent
            ? ctx.t(
                `The assessment does not mention ${what} for this ${kind} at all. A report built from it shows no problem there — not because there is none, but because nobody looked. The absence of an alert is not the absence of risk.`,
                `La evaluación no menciona ${what} de este ${kind} en absoluto. Un informe hecho a partir de ella no muestra ningún problema ahí, no porque no lo haya, sino porque nadie miró. La ausencia de una alerta no es ausencia de riesgo.`,
              )
            : ctx.t(
                `The assessment states that ${what} was not evaluated. Any conclusion about this ${kind} is silent on it.`,
                `La evaluación declara que ${what} no se evaluó. Cualquier conclusión sobre este ${kind} calla sobre ello.`,
              ),
          suggestion: verifyText(ctx, cell.aspect),
          locations: refs(cell.ref ?? a.ref),
        });
      }
    }
    return out;
  },
};

export const unknownAspect: Detector = {
  id: 'unknown-aspect',
  category: 'evidence',
  summary: { en: 'Someone looked at an aspect and could not tell.', es: 'Alguien revisó un aspecto y no pudo saberlo.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      for (const cell of ak.cells) {
        if (cell.state !== 'unknown' || cell.stale) continue;
        const what = aspectIn(ctx, cell.aspect);
        const note = cell.evidence.map((e) => e.note).find((n) => !!n);
        out.push({
          key: `${ak.asset.id}/${cell.aspect}`,
          severity: ctx.severity(ak.impact, cell.weight, 1),
          asset: ak.asset.id,
          aspect: cell.aspect,
          zone: zoneId.aspect(ak.asset.id, cell.aspect),
          title: ctx.t(`${cap(what)} of ${ctx.assetLabel(ak.asset.id)} is unknown`, `No se sabe el estado de ${what} de ${ctx.assetLabel(ak.asset.id)}`),
          explanation:
            (note ? `${note}. ` : '') +
            ctx.t(
              'Someone looked and could not tell. The answer is missing, not negative — and a missing answer must not be read as a good one.',
              'Alguien revisó y no pudo saberlo. Falta la respuesta, no es negativa, y una respuesta que falta no debe leerse como buena.',
            ),
          suggestion: verifyText(ctx, cell.aspect),
          locations: refs(cell.ref),
        });
      }
    }
    return out;
  },
};

export const inferredOnly: Detector = {
  id: 'inferred-only',
  category: 'evidence',
  summary: { en: 'An important aspect rests only on inference: a belief, not a check.', es: 'Un aspecto importante solo se apoya en una inferencia: una creencia, no una comprobación.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      for (const cell of ak.cells) {
        if (cell.state !== 'inferred' || cell.weight < 2 || ak.impact < 0.4 || cell.stale) continue;
        const what = aspectIn(ctx, cell.aspect);
        const sources = cell.sources.join(', ');
        out.push({
          key: `${ak.asset.id}/${cell.aspect}`,
          severity: ctx.severity(ak.impact, cell.weight, cell.uncertainty),
          asset: ak.asset.id,
          aspect: cell.aspect,
          zone: zoneId.aspect(ak.asset.id, cell.aspect),
          title: ctx.t(`${cap(what)} of ${ctx.assetLabel(ak.asset.id)} is only inferred`, `El estado de ${what} de ${ctx.assetLabel(ak.asset.id)} solo se infiere`),
          explanation: ctx.t(
            `The only support is ${sources || 'an unverified statement'}. Inferred knowledge counts ${pct(STATE_VALUE.inferred)} of verified knowledge: it is what people believe, not what anyone checked.`,
            `El único respaldo es ${sources || 'una afirmación sin verificar'}. El conocimiento inferido vale el ${pct(STATE_VALUE.inferred)} del verificado: es lo que se cree, no lo que alguien comprobó.`,
          ),
          suggestion: verifyText(ctx, cell.aspect),
          locations: refs(cell.ref),
        });
      }
    }
    return out;
  },
};

export const partialCoverage: Detector = {
  id: 'partial-coverage',
  category: 'evidence',
  summary: { en: 'An aspect was checked for only part of the asset.', es: 'Un aspecto se comprobó solo para una parte del activo.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    const limit = ctx.model.policy.partialCoverage;
    for (const ak of ctx.map) {
      for (const cell of ak.cells) {
        if ((cell.state !== 'verified' && cell.state !== 'observed') || cell.coverage >= limit || cell.result === 'fail') continue;
        const what = aspectIn(ctx, cell.aspect);
        const note = cell.evidence.map((e) => e.note).find((n) => !!n && !n.startsWith('stale'));
        out.push({
          key: `${ak.asset.id}/${cell.aspect}`,
          severity: ctx.severity(ak.impact, cell.weight, 1 - cell.coverage),
          asset: ak.asset.id,
          aspect: cell.aspect,
          zone: zoneId.aspect(ak.asset.id, cell.aspect),
          title: ctx.t(
            `${cap(what)} of ${ctx.assetLabel(ak.asset.id)} was ${cell.state} for only ${pct(cell.coverage)}`,
            `El estado de ${what} de ${ctx.assetLabel(ak.asset.id)} se ${cell.state === 'verified' ? 'verificó' : 'observó'} solo en un ${pct(cell.coverage)}`,
          ),
          explanation:
            (note ? `${note}. ` : '') +
            ctx.t(
              `The other ${pct(1 - cell.coverage)} is treated as unknown. A conclusion about the whole asset cannot rest on a part of it.`,
              `El ${pct(1 - cell.coverage)} restante se trata como desconocido. Una conclusión sobre todo el activo no puede apoyarse en una parte.`,
            ),
          suggestion: ctx.t('Extend the check to the whole zone, or record exactly what was left out. ', 'Extiende la comprobación a toda la zona o registra exactamente qué quedó fuera. ') + verifyText(ctx, cell.aspect),
          locations: refs(cell.ref),
        });
      }
    }
    return out;
  },
};

export const staleEvidence: Detector = {
  id: 'stale-evidence',
  category: 'evidence',
  summary: { en: 'The evidence about an aspect is older than the policy accepts.', es: 'La evidencia sobre un aspecto es más vieja de lo que acepta la política.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      for (const cell of ak.cells) {
        if (!cell.stale) continue;
        const what = aspectIn(ctx, cell.aspect);
        const dated = cell.evidence.filter((e) => e.date).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
        const age = ctx.ageDays(dated?.date);
        out.push({
          key: `${ak.asset.id}/${cell.aspect}`,
          severity: ctx.severity(ak.impact, cell.weight, Math.max(0.3, cell.uncertainty)),
          asset: ak.asset.id,
          aspect: cell.aspect,
          zone: zoneId.aspect(ak.asset.id, cell.aspect),
          title: ctx.t(`The evidence about ${what} of ${ctx.assetLabel(ak.asset.id)} is out of date`, `La evidencia sobre ${what} de ${ctx.assetLabel(ak.asset.id)} está vencida`),
          explanation: ctx.t(
            `The latest evidence is from ${dated?.date ?? 'an unknown date'}${age !== undefined ? ` (${age} days before the assessment)` : ''}. Systems change: it now counts one level lower, as ${cell.state}.`,
            `La evidencia más reciente es del ${dated?.date ?? 'una fecha desconocida'}${age !== undefined ? ` (${age} días antes de la evaluación)` : ''}. Los sistemas cambian: ahora cuenta un nivel más abajo, como ${cell.state === 'observed' ? 'observada' : cell.state === 'inferred' ? 'inferida' : 'desconocida'}.`,
          ),
          suggestion: ctx.t('Repeat the check, or limit the claim to what is still current. ', 'Repite la comprobación o limita la afirmación a lo que sigue vigente. ') + verifyText(ctx, cell.aspect),
          locations: refs(dated?.ref ?? cell.ref),
        });
      }
    }
    return out;
  },
};

export const contradictoryEvidence: Detector = {
  id: 'contradictory-evidence',
  category: 'evidence',
  summary: { en: 'The evidence about an aspect disagrees with itself.', es: 'La evidencia sobre un aspecto se contradice.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      for (const cell of ak.cells) {
        if (cell.state !== 'contradictory') continue;
        const what = aspectIn(ctx, cell.aspect);
        const says = cell.evidence
          .filter((e) => e.state === 'verified' || e.state === 'observed' || e.state === 'contradictory')
          .map((e) => `${e.source ?? ctx.t('unnamed source', 'fuente sin nombre')}: ${e.state === 'contradictory' ? ctx.t('contradictory', 'contradictoria') : e.result === 'fail' ? ctx.t('fail', 'falla') : ctx.t('pass', 'pasa')}`);
        out.push({
          key: `${ak.asset.id}/${cell.aspect}`,
          severity: ctx.severity(ak.impact, cell.weight, 1),
          asset: ak.asset.id,
          aspect: cell.aspect,
          zone: zoneId.aspect(ak.asset.id, cell.aspect),
          title: ctx.t(`The evidence about ${what} of ${ctx.assetLabel(ak.asset.id)} contradicts itself`, `La evidencia sobre ${what} de ${ctx.assetLabel(ak.asset.id)} se contradice`),
          explanation:
            (says.length ? `${says.join(' · ')}. ` : '') +
            ctx.t(
              'Until it is resolved nothing can be concluded from it — and whichever report someone happens to read decides what they believe.',
              'Mientras no se resuelva no se puede concluir nada de ella, y el informe que alguien lea por casualidad decide lo que cree.',
            ),
          suggestion: ctx.t('Find out which evidence is right (re-test), then record one result with its date.', 'Averigua qué evidencia es la correcta (vuelve a probar) y registra un solo resultado con su fecha.'),
          locations: refs(...cell.evidence.map((e) => e.ref), cell.ref),
        });
      }
    }
    return out;
  },
};

export const EVIDENCE_DETECTORS = [unevaluatedAspect, unknownAspect, inferredOnly, partialCoverage, staleEvidence, contradictoryEvidence];
