// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * Conclusion audit: does the evidence actually back what people conclude ("the API is low risk", "rating A")?
 *
 * The assurance of a conclusion is the assurance of the weakest asset it is about, over the aspects it covers,
 * including what those assets inherit from their dependencies. The missing assurance is split into *drivers* —
 * the zones that explain it — so the verdict can say which uncertainty matters most.
 */
import { DEFAULT_WEIGHT, DEPENDENCY_SHARE, KIND_LABEL, MAP_VALUE, RELATION_VALUE } from './catalog.js';
import { type EngineState, zoneId } from './engine.js';
import { edgeWeight, effectiveMap, inherited } from './graph.js';
import { aspectThe, join, tr } from './i18n.js';
import { assuranceOf } from './knowledge.js';
import type { Asset, Cell, Conclusion, ConclusionAudit, Driver, Lang, Verdict } from './types.js';
import { round } from './util.js';

interface RawDriver {
  zone: string;
  label: string;
  loss: number;
}

export interface ScopeValue {
  assurance: number;
  knowledge: number;
  drivers: RawDriver[];
  contradictions: string[];
}

const q = (name: string): string => `“${name}”`;

/** Cells a conclusion looks at; aspects it names that the asset lacks count as never evaluated. */
function scopeCells(c: Conclusion, asset: Asset, cells: Cell[]): Cell[] {
  if (c.aspects.length === 0) return cells;
  return c.aspects.map(
    (aspect) =>
      cells.find((cell) => cell.aspect === aspect) ?? {
        asset: asset.id,
        aspect,
        state: 'not-evaluated',
        support: 0,
        uncertainty: 1,
        coverage: 0,
        weight: DEFAULT_WEIGHT,
        expected: false,
        silent: true,
        stale: false,
        sources: [],
        evidence: [],
        effort: 2,
      },
  );
}

function dependencyLabel(lang: Lang, target: Asset | undefined, id: string): string {
  if (!target || target.unidentified) {
    return lang === 'es' ? `la dependencia de ${q(id)}, que no está en el inventario` : `the dependency on ${q(id)}, which is not in the inventory`;
  }
  if (target.kind === 'external') return lang === 'es' ? `la dependencia del servicio externo ${q(target.name)}` : `the dependency on the external service ${q(target.name)}`;
  return lang === 'es' ? `la dependencia de ${q(target.name)} (${tr(lang, KIND_LABEL[target.kind])})` : `the dependency on ${q(target.name)} (${tr(lang, KIND_LABEL[target.kind])})`;
}

/** Assurance and knowledge of one asset for one conclusion, with the drivers of what is missing. */
export function scopeValue(
  c: Conclusion,
  asset: Asset,
  cells: Cell[],
  st: Pick<EngineState, 'byId'>,
  assurance: Map<string, number>,
  knowledge: Map<string, number>,
  lang: Lang,
  multi: boolean,
): ScopeValue {
  const of = multi ? (lang === 'es' ? ` de ${q(asset.name)}` : ` of ${q(asset.name)}`) : '';
  if (asset.unidentified) {
    return {
      assurance: 0,
      knowledge: 0,
      drivers: [{ zone: zoneId.asset(asset.id), label: lang === 'es' ? `${q(asset.id)}, que no está en el inventario` : `${q(asset.id)}, which is not in the inventory`, loss: 1 }],
      contradictions: [],
    };
  }
  const scoped = scopeCells(c, asset, cells);
  let w = 0;
  let ownA = 0;
  let ownK = 0;
  for (const cell of scoped) {
    w += cell.weight;
    ownA += cell.weight * assuranceOf(cell);
    ownK += cell.weight * cell.support;
  }
  ownA = w === 0 ? 0 : ownA / w;
  ownK = w === 0 ? 0 : ownK / w;
  const withDeps = c.aspects.length === 0 || c.aspects.includes('dependencies');
  const inhA = withDeps ? inherited(asset, assurance) : 1;
  const inhK = withDeps ? inherited(asset, knowledge) : 1;
  const mA = 1 - DEPENDENCY_SHARE + DEPENDENCY_SHARE * inhA;
  const mK = 1 - DEPENDENCY_SHARE + DEPENDENCY_SHARE * inhK;

  const drivers: RawDriver[] = [];
  for (const cell of scoped) {
    const loss = w === 0 ? 0 : (mA * cell.weight * (1 - assuranceOf(cell))) / w;
    if (loss > 0) drivers.push({ zone: zoneId.aspect(asset.id, cell.aspect), label: `${aspectThe(lang, cell.aspect)}${of}`, loss });
  }
  if (withDeps) {
    const map = effectiveMap(asset);
    const mapValue = MAP_VALUE[map];
    if (mapValue < 1) {
      drivers.push({
        zone: zoneId.map(asset.id),
        label:
          lang === 'es'
            ? `el mapa ${map === 'partial' ? 'incompleto' : 'desconocido'} de dependencias${of}`
            : `the ${map === 'partial' ? 'incomplete' : 'unknown'} map of dependencies${of}`,
        loss: DEPENDENCY_SHARE * (1 - mapValue),
      });
    }
    const total = asset.dependsOn.reduce((n, e) => n + edgeWeight(e), 0);
    for (const e of asset.dependsOn) {
      const part = (edgeWeight(e) * (1 - (assurance.get(e.to) ?? 0) * RELATION_VALUE[e.known])) / total;
      const loss = DEPENDENCY_SHARE * mapValue * part;
      if (loss > 0) drivers.push({ zone: zoneId.dependency(asset.id, e.to), label: dependencyLabel(lang, st.byId.get(e.to)?.asset, e.to), loss });
    }
  }
  const contradictions = scoped
    .filter((cell) => cell.state === 'contradictory' || ((cell.state === 'verified' || cell.state === 'observed') && cell.result === 'fail'))
    .map((cell) => zoneId.aspect(asset.id, cell.aspect));
  return { assurance: ownA * mA, knowledge: ownK * mK, drivers, contradictions };
}

export function verdictOf(assurance: number, required: number, contradicted: boolean): Verdict {
  if (contradicted) return 'contradicted';
  if (assurance >= required - 1e-9) return 'supported';
  if (assurance >= required * 0.85) return 'weak';
  return 'unsupported';
}

/** Numeric part of an audit, reused when simulating "what if this were verified". */
export function conclusionValue(
  c: Conclusion,
  st: Pick<EngineState, 'byId'>,
  cellsOf: (id: string) => Cell[],
  assetOf: (id: string) => Asset | undefined,
  assurance: Map<string, number>,
  knowledge: Map<string, number>,
  lang: Lang,
): { assurance: number; knowledge: number; drivers: RawDriver[]; contradictions: string[] } {
  const values = c.about.map((id) => {
    const asset = assetOf(id);
    if (!asset) return { assurance: 0, knowledge: 0, drivers: [], contradictions: [] } as ScopeValue;
    return scopeValue(c, asset, cellsOf(id), st, assurance, knowledge, lang, c.about.length > 1);
  });
  const assuranceMin = Math.min(...values.map((v) => v.assurance));
  const knowledgeMin = Math.min(...values.map((v) => v.knowledge));
  // Drivers come from every asset below the bar, weighted by how far below it is.
  const below = values.filter((v) => v.assurance < c.requires);
  const sources = below.length > 0 ? below : values.filter((v) => v.assurance === assuranceMin);
  const merged = new Map<string, RawDriver>();
  for (const v of sources) {
    const total = v.drivers.reduce((n, d) => n + d.loss, 0) || 1;
    for (const d of v.drivers) {
      const weight = (1 - v.assurance) * (d.loss / total);
      const prev = merged.get(d.zone);
      if (prev) prev.loss += weight;
      else merged.set(d.zone, { ...d, loss: weight });
    }
  }
  return {
    assurance: assuranceMin,
    knowledge: knowledgeMin,
    drivers: [...merged.values()].sort((a, b) => b.loss - a.loss),
    contradictions: values.flatMap((v) => v.contradictions),
  };
}

function levelPhrase(lang: Lang, c: Conclusion): string {
  switch (c.level) {
    case 'low-risk':
      return lang === 'es' ? 'una conclusión de bajo riesgo' : 'a low-risk conclusion';
    case 'secure':
      return lang === 'es' ? 'la conclusión de que es seguro' : 'the conclusion that it is secure';
    case 'acceptable':
      return lang === 'es' ? 'una conclusión de riesgo aceptable' : 'an acceptable-risk conclusion';
    case 'compliant':
      return lang === 'es' ? 'una conclusión de cumplimiento' : 'a compliance conclusion';
    case 'rating':
      if (c.rating) return lang === 'es' ? `la calificación ${q(c.rating)}` : `the rating ${q(c.rating)}`;
      return lang === 'es' ? 'la calificación' : 'the rating';
    default:
      return lang === 'es' ? `la afirmación ${q(c.claim)}` : `the claim ${q(c.claim)}`;
  }
}

/** Drivers worth naming: the first, the second if it is at least a quarter of the first, a third if close. */
export function mainDrivers(drivers: Driver[]): Driver[] {
  const [first, second, third] = drivers;
  if (!first) return [];
  const out = [first];
  if (second && second.share >= first.share * 0.25) out.push(second);
  if (third && second && out.length === 2 && third.share >= first.share * 0.75) out.push(third);
  return out;
}

function contradictionText(lang: Lang, zone: string, st: EngineState): string {
  const [assetId, aspect] = zone.split('/') as [string, string];
  const ak = st.byId.get(assetId);
  const cell = ak?.cells.find((c) => c.aspect === aspect);
  const name = q(ak?.asset.name ?? assetId);
  if (cell?.state === 'contradictory') {
    return lang === 'es' ? `la evidencia sobre ${aspectThe(lang, aspect)} de ${name} es contradictoria` : `the evidence about ${aspectThe(lang, aspect)} of ${name} is contradictory`;
  }
  const how = cell?.state === 'observed' ? (lang === 'es' ? 'se observó' : 'was observed') : lang === 'es' ? 'se verificó' : 'was verified';
  return lang === 'es' ? `${how} que ${aspectThe(lang, aspect)} de ${name} falla` : `${aspectThe(lang, aspect)} of ${name} ${how} to fail`;
}

/** The plain-language verdict. */
export function statementOf(lang: Lang, c: Conclusion, verdict: Verdict, drivers: Driver[], contradictions: string[], st: EngineState): string {
  const phrase = levelPhrase(lang, c);
  const named = mainDrivers(drivers).map((d) => d.label);
  const because = (): string => {
    if (named.length === 0) return '';
    if (lang === 'es') return ` La principal incertidumbre es ${join(lang, named)}.`;
    return named.length === 1 ? ` The main uncertainty is ${named[0]}.` : ` The main uncertainties are ${join(lang, named)}.`;
  };
  switch (verdict) {
    case 'contradicted': {
      const list = join(lang, [...new Set(contradictions)].slice(0, 3).map((z) => contradictionText(lang, z, st)));
      return lang === 'es' ? `La evidencia contradice ${phrase}: ${list}.` : `The evidence contradicts ${phrase}: ${list}.`;
    }
    case 'unsupported':
      return (lang === 'es' ? `La evaluación de seguridad es insuficiente para respaldar ${phrase}.` : `The security assessment is insufficient to support ${phrase}.`) + because();
    case 'weak':
      return (lang === 'es' ? `La evaluación de seguridad respalda solo parcialmente ${phrase}.` : `The security assessment only partially supports ${phrase}.`) + because();
    default: {
      const base = lang === 'es' ? `La evidencia respalda ${phrase}.` : `The evidence supports ${phrase}.`;
      if (named.length === 0) return base;
      return `${base} ${lang === 'es' ? 'Incertidumbre restante' : 'Remaining uncertainty'}: ${join(lang, named)}.`;
    }
  }
}

export function auditConclusion(c: Conclusion, st: EngineState, lang: Lang): ConclusionAudit {
  const v = conclusionValue(
    c,
    st,
    (id) => st.byId.get(id)?.cells ?? [],
    (id) => st.byId.get(id)?.asset,
    st.assurance,
    st.knowledge,
    lang,
  );
  const totalLoss = v.drivers.reduce((n, d) => n + d.loss, 0) || 1;
  const drivers: Driver[] = v.drivers.slice(0, 8).map((d) => ({ zone: d.zone, label: d.label, share: round(d.loss / totalLoss) }));
  const verdict = verdictOf(v.assurance, c.requires, v.contradictions.length > 0);
  const audit: ConclusionAudit = {
    id: c.id,
    claim: c.claim,
    about: c.about,
    level: c.level,
    verdict,
    assurance: round(v.assurance),
    required: c.requires,
    knowledge: round(v.knowledge),
    drivers,
    statement: statementOf(lang, c, verdict, drivers, v.contradictions, st),
    contradictions: [...new Set(v.contradictions)],
  };
  if (c.rating) audit.rating = c.rating;
  if (c.source) audit.source = c.source;
  if (c.ref) audit.ref = c.ref;
  return audit;
}
