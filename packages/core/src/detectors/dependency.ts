// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Uncertainty that travels along dependencies: unmapped dependencies, unassessed providers, unclear relations. */
import { KIND_LABEL } from '../catalog.js';
import { effectiveMap } from '../graph.js';
import type { Detector, FindingDraft } from '../types.js';
import { pct } from '../util.js';
import { refs, zoneId } from './helpers.js';

export const unknownDependencyMap: Detector = {
  id: 'unknown-dependency-map',
  category: 'dependency',
  summary: { en: 'Nobody knows (completely) what an asset depends on.', es: 'Nadie sabe (del todo) de qué depende un activo.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      if (a.unidentified) continue;
      const map = effectiveMap(a);
      if (map === 'complete') continue;
      out.push({
        key: a.id,
        severity: ctx.severity(ak.impact, 2, map === 'partial' ? 0.5 : 1),
        asset: a.id,
        zone: zoneId.map(a.id),
        title:
          map === 'partial'
            ? ctx.t(`The dependencies of ${ctx.assetLabel(a.id)} are only partly known`, `Las dependencias de ${ctx.assetLabel(a.id)} solo se conocen en parte`)
            : ctx.t(`Nobody knows what ${ctx.assetLabel(a.id)} depends on`, `Nadie sabe de qué depende ${ctx.assetLabel(a.id)}`),
        explanation:
          (a.declared.dependencyMap
            ? ctx.t(`The assessment says its dependency map is ${map}. `, `La evaluación dice que su mapa de dependencias es ${map === 'partial' ? 'parcial' : 'desconocido'}. `)
            : ctx.t('The assessment does not say whether its dependencies are complete. ', 'La evaluación no dice si sus dependencias están completas. ')) +
          ctx.t(
            'Every dependency that is not listed is trusted without being assessed, and its failures arrive as surprises.',
            'Cada dependencia que no está en la lista se confía sin evaluarla, y sus fallas llegan como sorpresas.',
          ),
        suggestion: ctx.t(
          'Map what it calls and what calls it (network flows, configuration, SBOM), then set "dependencyMap: complete".',
          'Mapea a qué llama y quién lo llama (flujos de red, configuración, SBOM) y luego declara "dependencyMap: complete".',
        ),
        locations: refs(a.ref),
      });
    }
    return out;
  },
};

export const unassessedDependency: Detector = {
  id: 'unassessed-dependency',
  category: 'dependency',
  summary: { en: 'An asset relies on something whose security is mostly unknown.', es: 'Un activo depende de algo cuya seguridad es mayormente desconocida.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      const a = ak.asset;
      for (const e of a.dependsOn) {
        const t = ctx.knowledge(e.to);
        if (!t || t.knowledge >= 0.5) continue;
        const external = t.asset.kind === 'external';
        out.push({
          key: `${a.id}->${e.to}`,
          severity: ctx.severity(ak.impact * (e.critical ? 1 : 0.7), 2.4, 1 - t.knowledge),
          asset: a.id,
          zone: zoneId.dependency(a.id, e.to),
          title: t.asset.unidentified
            ? ctx.t(`${ctx.assetLabel(a.id)} depends on “${e.to}”, which nobody assessed`, `${ctx.assetLabel(a.id)} depende de “${e.to}”, que nadie evaluó`)
            : ctx.t(
                `${ctx.assetLabel(a.id)} depends on ${ctx.assetLabel(e.to)}, whose security is mostly unknown`,
                `${ctx.assetLabel(a.id)} depende de ${ctx.assetLabel(e.to)}, cuya seguridad es mayormente desconocida`,
              ),
          explanation: ctx.t(
            `Only ${pct(t.knowledge)} of what matters about this ${KIND_LABEL[t.asset.kind].en} is known${e.critical ? ', and the dependency is critical' : ''}. Part of the trust placed in ${ctx.assetLabel(a.id)} is borrowed from it.`,
            `Solo se conoce el ${pct(t.knowledge)} de lo que importa de este ${KIND_LABEL[t.asset.kind].es}${e.critical ? ', y la dependencia es crítica' : ''}. Parte de la confianza puesta en ${ctx.assetLabel(a.id)} se toma prestada de él.`,
          ),
          suggestion: external
            ? ctx.t(
                `Request current evidence from the provider (SOC 2 / ISO 27001 report), and define what ${ctx.assetLabel(a.id)} does when it fails or is compromised.`,
                `Pide evidencia vigente al proveedor (informe SOC 2 / ISO 27001) y define qué hace ${ctx.assetLabel(a.id)} cuando falla o es comprometido.`,
              )
            : ctx.t(`Assess ${ctx.assetLabel(e.to)} before relying on conclusions about ${ctx.assetLabel(a.id)}.`, `Evalúa ${ctx.assetLabel(e.to)} antes de confiar en las conclusiones sobre ${ctx.assetLabel(a.id)}.`),
          locations: refs(e.ref),
        });
      }
    }
    return out;
  },
};

export const uncertainRelation: Detector = {
  id: 'uncertain-relation',
  category: 'dependency',
  summary: { en: 'It is unclear whether or how an asset depends on another.', es: 'No está claro si un activo depende de otro ni cómo.' },
  detect(ctx) {
    const out: FindingDraft[] = [];
    for (const ak of ctx.map) {
      for (const e of ak.asset.dependsOn) {
        if (e.known === 'yes') continue;
        out.push({
          key: `${ak.asset.id}->${e.to}`,
          severity: ctx.severity(ak.impact, 2, e.known === 'partial' ? 0.5 : 0.8),
          asset: ak.asset.id,
          zone: zoneId.dependency(ak.asset.id, e.to),
          title: ctx.t(`It is unclear how ${ctx.assetLabel(ak.asset.id)} depends on ${ctx.assetLabel(e.to)}`, `No está claro cómo depende ${ctx.assetLabel(ak.asset.id)} de ${ctx.assetLabel(e.to)}`),
          explanation: ctx.t(
            `The relation is marked ${e.known === 'partial' ? 'partly known' : 'unknown'}: which calls, credentials and data flow between them is not known, so neither is what a failure on one side does to the other.`,
            `La relación está marcada como ${e.known === 'partial' ? 'parcialmente conocida' : 'desconocida'}: no se sabe qué llamadas, credenciales y datos circulan entre ellos, ni qué le hace una falla de un lado al otro.`,
          ),
          suggestion: ctx.t('Confirm the relation from traffic, configuration or code, and mark it "known: yes".', 'Confirma la relación a partir del tráfico, la configuración o el código, y márcala "known: yes".'),
          locations: refs(e.ref),
        });
      }
    }
    return out;
  },
};

export const DEPENDENCY_DETECTORS = [unknownDependencyMap, unassessedDependency, uncertainRelation];
