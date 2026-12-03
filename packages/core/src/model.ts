// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * Turns a parsed assessment file into an {@link AssessmentModel}: fills defaults, resolves English and Spanish
 * words, checks references and collects every problem with its line. Structural problems throw a
 * {@link ModelError}; doubtful things (unknown fields, custom aspects…) become warnings.
 *
 * References to assets that are not in the inventory are not errors: they are exactly what NULL VECTOR looks
 * for. Such assets are added as *unidentified* and reported.
 */
import {
  ASPECT_WORDS,
  CRITICALITY_WORDS,
  EXPOSURE_WORDS,
  KIND_WORDS,
  LEVEL_REQUIRED,
  LEVEL_WORDS,
  MAP_WORDS,
  RELATION_WORDS,
  RESULT_WORDS,
  STATE_WORDS,
} from './catalog.js';
import { ModelError, type ModelIssue } from './errors.js';
import type {
  Acceptance,
  AspectDecl,
  AssessmentModel,
  Asset,
  Behavior,
  Conclusion,
  Control,
  Criticality,
  DependencyEdge,
  Detection,
  Evidence,
  Policy,
  Result,
  SourceRef,
  Telemetry,
} from './types.js';
import { clean, closest, fold, parseDate, slug, unique } from './util.js';
import { parseYaml } from './yaml.js';

export const MODEL_LIMITS = {
  assets: 2000,
  items: 5000,
  evidencePerAspect: 50,
  aspectsPerAsset: 64,
  text: 2000,
} as const;

export const DEFAULT_POLICY: Policy = {
  maxAgeDays: { verified: 365, observed: 180, inferred: 365 },
  testMaxAgeDays: 180,
  minRetentionDays: 90,
  partialCoverage: 0.8,
};

const ID = /^[\p{L}\p{N}][\p{L}\p{N}._\-/:]*$/u;

const FIELDS = {
  root: ['system', 'name', 'description', 'assessed', 'asOf', 'date', 'policy', 'assets', 'telemetry', 'detections', 'controls', 'behaviors', 'tests', 'conclusions', 'accepted'],
  system: ['name', 'description', 'assessed', 'asOf', 'date'],
  policy: ['maxAge', 'maxAgeDays', 'testMaxAge', 'testMaxAgeDays', 'minRetention', 'minRetentionDays', 'partialCoverage'],
  maxAge: ['verified', 'observed', 'inferred'],
  asset: ['id', 'name', 'kind', 'type', 'owner', 'exposure', 'criticality', 'critical', 'data', 'dependsOn', 'depends', 'dependencies', 'dependencyMap', 'telemetry', 'alerts', 'aspects', 'tags', 'description'],
  aspect: ['state', 'result', 'coverage', 'source', 'by', 'date', 'note', 'evidence', 'weight', 'effort'],
  evidence: ['state', 'result', 'coverage', 'source', 'by', 'date', 'note'],
  edge: ['id', 'to', 'asset', 'critical', 'known'],
  telemetry: ['id', 'name', 'covers', 'aspects', 'events', 'retention', 'retentionDays', 'description'],
  detection: ['id', 'name', 'source', 'covers', 'aspect', 'tested', 'result', 'routesTo', 'alertsTo', 'description'],
  control: ['id', 'name', 'protects', 'covers', 'aspect', 'tested', 'result', 'coverage', 'description'],
  behavior: ['id', 'name', 'asset', 'aspect', 'tests', 'tested', 'lastRun', 'result', 'description'],
  conclusion: ['id', 'claim', 'statement', 'about', 'level', 'requires', 'aspects', 'rating', 'source'],
  accepted: ['target', 'zone', 'finding', 'reason', 'by', 'until'],
} as const;

export interface LoadResult {
  model: AssessmentModel;
  warnings: string[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

class Reader {
  readonly issues: ModelIssue[] = [];
  readonly warnings: string[] = [];
  private readonly lines: Map<string, number>;
  private readonly file: string;

  constructor(lines: Map<string, number>, file: string) {
    this.lines = lines;
    this.file = file;
  }

  line(path: string): number | undefined {
    let p = path;
    while (p) {
      const l = this.lines.get(p);
      if (l !== undefined) return l;
      const cut = Math.max(p.lastIndexOf('.'), p.lastIndexOf('['));
      if (cut <= 0) break;
      p = p.slice(0, cut);
    }
    return undefined;
  }

  ref(path: string): SourceRef {
    const line = this.line(path);
    return line === undefined ? { file: this.file, path } : { file: this.file, line, path };
  }

  error(path: string, message: string): void {
    this.issues.push({ message, path, line: this.line(path) });
  }

  warn(path: string, message: string): void {
    const line = this.line(path);
    this.warnings.push(`${line ? `line ${line}: ` : ''}${message}`);
  }

  /** Warns about fields the reader does not know, with a "did you mean" hint. */
  fields(obj: Obj, allowed: readonly string[], path: string, what: string): void {
    for (const key of Object.keys(obj)) {
      if (allowed.includes(key)) continue;
      const hint = closest(key, allowed);
      this.warn(`${path}.${key}`, `Unknown field "${key}" in ${what}${hint ? ` (did you mean "${hint}"?)` : ''}; it is ignored`);
    }
  }

  text(value: unknown, path: string): string | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const s = clean(String(value)).trim();
      if (s.length > MODEL_LIMITS.text) {
        this.warn(path, `Text longer than ${MODEL_LIMITS.text} characters was cut`);
        return s.slice(0, MODEL_LIMITS.text);
      }
      return s;
    }
    this.error(path, 'Expected a text value');
    return undefined;
  }

  /** A list of ids: `[a, b]`, `a, b`, or a single `a`. */
  ids(value: unknown, path: string): string[] {
    if (value === undefined || value === null) return [];
    const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value];
    const out: string[] = [];
    items.forEach((item, i) => {
      const s = this.text(item, Array.isArray(value) ? `${path}[${i}]` : path);
      if (s) out.push(s);
    });
    return unique(out);
  }

  /** Coverage: 0.4, "40%", 40 or "4/10". */
  share(value: unknown, path: string): number | undefined {
    if (value === undefined || value === null) return undefined;
    let n: number | undefined;
    if (typeof value === 'number') n = value > 1 ? value / 100 : value;
    else if (typeof value === 'string') {
      const t = value.trim();
      const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t);
      const pctm = /^(\d+(?:\.\d+)?)\s*%$/.exec(t);
      if (frac) n = Number(frac[2]) === 0 ? undefined : Number(frac[1]) / Number(frac[2]);
      else if (pctm) n = Number(pctm[1]) / 100;
      else if (/^\d+(?:\.\d+)?$/.test(t)) n = Number(t) > 1 ? Number(t) / 100 : Number(t);
    }
    if (n === undefined || !Number.isFinite(n) || n < 0 || n > 1) {
      this.error(path, `Expected a share between 0 and 1, a percentage ("40%") or a fraction ("4/10"), got "${String(value)}"`);
      return undefined;
    }
    return n;
  }

  number(value: unknown, path: string, min: number, max: number): number | undefined {
    if (value === undefined || value === null) return undefined;
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
    if (!Number.isFinite(n) || n < min || n > max) {
      this.error(path, `Expected a number between ${min} and ${max}`);
      return undefined;
    }
    return n;
  }

  date(value: unknown, path: string): string | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const s = String(value).trim();
    if (parseDate(s) === undefined) {
      this.warn(path, `"${s}" is not a date (use YYYY-MM-DD); it is ignored`);
      return undefined;
    }
    return s.slice(0, 10);
  }

  word<T extends string>(value: unknown, words: Record<string, T>, path: string, what: string): T | undefined {
    if (value === undefined || value === null) return undefined;
    const key = fold(String(value));
    const found = words[key] ?? words[key.replace(/[\s_]+/g, '-')];
    if (found) return found;
    const hint = closest(key, Object.keys(words));
    this.error(path, `Unknown ${what} "${String(value)}"${hint ? ` (did you mean "${hint}"?)` : ''}`);
    return undefined;
  }

  result(value: unknown, path: string): Result | undefined {
    return this.word(value, RESULT_WORDS, path, 'result');
  }

  aspectName(value: unknown, path: string): string | undefined {
    const raw = this.text(value, path);
    if (!raw) return undefined;
    const key = fold(raw).replace(/[\s_]+/g, '-');
    const known = ASPECT_WORDS[key];
    if (known) return known;
    if (!ID.test(key)) {
      this.error(path, `"${raw}" is not a valid aspect name`);
      return undefined;
    }
    const hint = closest(key, Object.keys(ASPECT_WORDS));
    this.warn(path, `Custom aspect "${raw}"${hint ? ` (did you mean "${ASPECT_WORDS[hint]}"?)` : ''}`);
    return key;
  }

  /** `tested: never | false | 2026-06-01 | true`. */
  tested(value: unknown, path: string): { tested: boolean; testedOn?: string } {
    if (value === undefined || value === null || value === false) return { tested: false };
    if (value === true) return { tested: true };
    const s = fold(String(value));
    if (['never', 'no', 'nunca', 'none', 'untested', 'not-tested', 'sin probar', 'jamas'].includes(s)) return { tested: false };
    if (['yes', 'si', 'tested', 'probado', 'probada'].includes(s)) return { tested: true };
    const date = this.date(value, path);
    return date ? { tested: true, testedOn: date } : { tested: true };
  }
}

function readEvidence(r: Reader, raw: unknown, path: string): Evidence | undefined {
  let state: Evidence['state'] | undefined;
  let coverage: number | undefined;
  let result: Result | undefined;
  let source: string | undefined;
  let date: string | undefined;
  let note: string | undefined;
  let partial = false;
  if (isObj(raw)) {
    r.fields(raw, FIELDS.evidence, path, 'evidence');
    if (raw.state !== undefined) {
      const w = r.word(raw.state, STATE_WORDS, `${path}.state`, 'knowledge state');
      if (w === 'partial') partial = true;
      else state = w;
      if (!w) return undefined;
    } else if (raw.result !== undefined) state = 'verified';
    else {
      r.warn(path, 'Evidence without a state; assumed "inferred"');
      state = 'inferred';
    }
    coverage = r.share(raw.coverage, `${path}.coverage`);
    result = raw.result === undefined ? undefined : r.result(raw.result, `${path}.result`);
    source = r.text(raw.source ?? raw.by, `${path}.source`);
    date = r.date(raw.date, `${path}.date`);
    note = r.text(raw.note, `${path}.note`);
  } else {
    const w = r.word(raw, STATE_WORDS, path, 'knowledge state');
    if (!w) return undefined;
    if (w === 'partial') partial = true;
    else state = w;
  }
  if (partial) {
    state = 'verified';
    coverage ??= 0.5;
  }
  const s = state as Evidence['state'];
  const ev: Evidence = {
    state: s,
    result: result ?? (s === 'contradictory' ? 'mixed' : 'pass'),
    coverage: coverage ?? 1,
    origin: 'declared',
    ref: r.ref(path),
  };
  if (source) ev.source = source;
  if (date) ev.date = date;
  if (note) ev.note = note;
  return ev;
}

function readAspects(r: Reader, raw: unknown, path: string): AspectDecl[] {
  if (raw === undefined || raw === null) return [];
  const out = new Map<string, AspectDecl>();
  const add = (nameRaw: unknown, value: unknown, p: string): void => {
    const aspect = r.aspectName(nameRaw, p);
    if (!aspect) return;
    if (out.size >= MODEL_LIMITS.aspectsPerAsset) {
      r.error(p, `Too many aspects (limit ${MODEL_LIMITS.aspectsPerAsset})`);
      return;
    }
    const decl: AspectDecl = out.get(aspect) ?? { aspect, evidence: [], ref: r.ref(p) };
    const pushEvidence = (item: unknown, ip: string): void => {
      if (decl.evidence.length >= MODEL_LIMITS.evidencePerAspect) {
        r.error(ip, `Too much evidence for one aspect (limit ${MODEL_LIMITS.evidencePerAspect})`);
        return;
      }
      const ev = readEvidence(r, item, ip);
      if (ev) decl.evidence.push(ev);
    };
    if (Array.isArray(value)) value.forEach((item, i) => pushEvidence(item, `${p}[${i}]`));
    else if (isObj(value) && value.evidence !== undefined) {
      r.fields(value, FIELDS.aspect, p, 'aspect');
      const list = Array.isArray(value.evidence) ? value.evidence : [value.evidence];
      list.forEach((item, i) => pushEvidence(item, Array.isArray(value.evidence) ? `${p}.evidence[${i}]` : `${p}.evidence`));
    } else if (isObj(value)) {
      r.fields(value, FIELDS.aspect, p, 'aspect');
      const { weight: _w, effort: _e, ...rest } = value;
      pushEvidence(rest, p);
    } else pushEvidence(value, p);
    if (isObj(value)) {
      const weight = r.number(value.weight, `${p}.weight`, 1, 3);
      const effort = r.number(value.effort, `${p}.effort`, 1, 3);
      if (weight !== undefined) decl.weight = weight;
      if (effort !== undefined) decl.effort = effort;
    }
    out.set(aspect, decl);
  };
  if (isObj(raw)) for (const [k, v] of Object.entries(raw)) add(k, v, `${path}.${k}`);
  else if (Array.isArray(raw)) {
    // aspects: [ { aspect: recovery, state: never } ]
    raw.forEach((item, i) => {
      const p = `${path}[${i}]`;
      if (!isObj(item) || item.aspect === undefined) {
        r.error(p, 'Each aspect in a list needs an "aspect" name; or write aspects as a mapping (recovery: not-evaluated)');
        return;
      }
      const { aspect, ...rest } = item;
      add(aspect, rest, p);
    });
  } else r.error(path, 'Expected "aspects" to be a mapping, e.g. "recovery: not-evaluated"');
  return [...out.values()];
}

function readEdges(r: Reader, raw: unknown, path: string): DependencyEdge[] {
  if (raw === undefined || raw === null) return [];
  const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [raw];
  const edges: DependencyEdge[] = [];
  items.forEach((item, i) => {
    const p = Array.isArray(raw) ? `${path}[${i}]` : path;
    if (isObj(item)) {
      r.fields(item, FIELDS.edge, p, 'dependency');
      const to = r.text(item.id ?? item.to ?? item.asset, `${p}.id`);
      if (!to) {
        r.error(p, 'A dependency needs an "id"');
        return;
      }
      const known = item.known === undefined ? 'yes' : item.known === true ? 'yes' : item.known === false ? 'no' : r.word(item.known, RELATION_WORDS, `${p}.known`, 'relation knowledge');
      edges.push({ to, critical: item.critical === true, known: known ?? 'yes', ref: r.ref(p) });
    } else {
      const to = r.text(item, p);
      if (to) edges.push({ to, critical: false, known: 'yes', ref: r.ref(p) });
    }
  });
  return edges;
}

function readPolicy(r: Reader, raw: unknown): Policy {
  const policy: Policy = { ...DEFAULT_POLICY, maxAgeDays: { ...DEFAULT_POLICY.maxAgeDays } };
  if (raw === undefined || raw === null) return policy;
  if (!isObj(raw)) {
    r.error('policy', 'Expected "policy" to be a mapping');
    return policy;
  }
  r.fields(raw, FIELDS.policy, 'policy', 'policy');
  const maxAge = raw.maxAge ?? raw.maxAgeDays;
  if (typeof maxAge === 'number') {
    const n = r.number(maxAge, 'policy.maxAge', 1, 36500);
    if (n !== undefined) policy.maxAgeDays = { verified: n, observed: n, inferred: n };
  } else if (isObj(maxAge)) {
    r.fields(maxAge, FIELDS.maxAge, 'policy.maxAge', 'maxAge');
    for (const k of ['verified', 'observed', 'inferred'] as const) {
      const n = r.number(maxAge[k], `policy.maxAge.${k}`, 1, 36500);
      if (n !== undefined) policy.maxAgeDays[k] = n;
    }
  }
  const test = r.number(raw.testMaxAge ?? raw.testMaxAgeDays, 'policy.testMaxAge', 1, 36500);
  if (test !== undefined) policy.testMaxAgeDays = test;
  const retention = r.number(raw.minRetention ?? raw.minRetentionDays, 'policy.minRetention', 0, 36500);
  if (retention !== undefined) policy.minRetentionDays = retention;
  const partial = r.share(raw.partialCoverage, 'policy.partialCoverage');
  if (partial !== undefined) policy.partialCoverage = partial;
  return policy;
}

function list(r: Reader, raw: unknown, path: string): unknown[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    r.error(path, `Expected "${path}" to be a list`);
    return [];
  }
  if (raw.length > MODEL_LIMITS.items) {
    r.error(path, `Too many entries in "${path}" (limit ${MODEL_LIMITS.items})`);
    return raw.slice(0, MODEL_LIMITS.items);
  }
  return raw;
}

/** Id from `id`, else from `name`; reports duplicates. */
function idOf(r: Reader, item: Obj, path: string, seen: Set<string>, what: string): string | undefined {
  const raw = r.text(item.id, `${path}.id`) ?? (typeof item.name === 'string' ? slug(item.name) : undefined);
  if (!raw) {
    r.error(path, `Every ${what} needs an "id" (or a "name")`);
    return undefined;
  }
  if (!ID.test(raw)) {
    r.error(`${path}.id`, `"${raw}" is not a valid id (letters, digits and . _ - / : only, starting with a letter or digit)`);
    return undefined;
  }
  if (seen.has(raw)) {
    r.error(`${path}.id`, `Duplicate ${what} id "${raw}"`);
    return undefined;
  }
  seen.add(raw);
  return raw;
}

/** Builds a model from an already parsed document. */
export function normalizeModel(doc: unknown, lines: Map<string, number> = new Map(), file = 'model.yaml'): LoadResult {
  const r = new Reader(lines, file);
  if (!isObj(doc)) throw new ModelError([{ message: 'The file does not describe an assessment: expected a mapping with "assets"' }]);
  r.fields(doc, FIELDS.root, '', 'the model');

  // System
  let name = 'Unnamed system';
  let description: string | undefined;
  let assessed = r.date(doc.assessed ?? doc.asOf ?? doc.date, 'assessed');
  if (isObj(doc.system)) {
    r.fields(doc.system, FIELDS.system, 'system', 'system');
    name = r.text(doc.system.name, 'system.name') ?? name;
    description = r.text(doc.system.description, 'system.description');
    assessed ??= r.date(doc.system.assessed ?? doc.system.asOf ?? doc.system.date, 'system.assessed');
  } else name = r.text(doc.system ?? doc.name, 'system') ?? name;
  description ??= r.text(doc.description, 'description');
  const policy = readPolicy(r, doc.policy);

  // Assets
  const assets: Asset[] = [];
  const assetIds = new Set<string>();
  const rawAssets = list(r, doc.assets, 'assets');
  if (rawAssets.length === 0 && r.issues.length === 0) r.error('assets', 'The model has no "assets": list the services, data stores and providers you assessed');
  if (rawAssets.length > MODEL_LIMITS.assets) r.error('assets', `Too many assets (limit ${MODEL_LIMITS.assets})`);
  rawAssets.slice(0, MODEL_LIMITS.assets).forEach((raw, i) => {
    const p = `assets[${i}]`;
    if (!isObj(raw)) {
      r.error(p, 'Each asset must be a mapping with at least an "id"');
      return;
    }
    r.fields(raw, FIELDS.asset, p, 'asset');
    const id = idOf(r, raw, p, assetIds, 'asset');
    if (!id) return;
    const kindRaw = raw.kind ?? raw.type;
    const kind = kindRaw === undefined ? undefined : r.word(kindRaw, KIND_WORDS, `${p}.kind`, 'asset kind');
    const exposure = raw.exposure === undefined ? undefined : r.word(raw.exposure, EXPOSURE_WORDS, `${p}.exposure`, 'exposure');
    let criticality: Criticality | undefined;
    if (raw.criticality !== undefined) criticality = r.word(raw.criticality, CRITICALITY_WORDS, `${p}.criticality`, 'criticality');
    else if (raw.critical === true) criticality = 'critical';
    // `dependencies: incomplete` describes the map; `dependencies: [a, b]` lists the edges.
    let edgesRaw = raw.dependsOn ?? raw.depends;
    let mapRaw = raw.dependencyMap;
    if (Array.isArray(raw.dependencies)) edgesRaw ??= raw.dependencies;
    else if (raw.dependencies !== undefined) mapRaw ??= raw.dependencies;
    const dependencyMap = mapRaw === undefined ? undefined : r.word(mapRaw, MAP_WORDS, `${p}.dependencyMap`, 'dependency map knowledge');
    const alerts = r.number(raw.alerts, `${p}.alerts`, 0, Number.MAX_SAFE_INTEGER);
    const asset: Asset = {
      id,
      name: r.text(raw.name, `${p}.name`) ?? id,
      kind: kind ?? 'other',
      exposure: exposure ?? 'internet',
      criticality: criticality ?? 'medium',
      declared: { kind: kind !== undefined, exposure: exposure !== undefined, criticality: criticality !== undefined, dependencyMap: dependencyMap !== undefined },
      data: r.ids(raw.data, `${p}.data`),
      dependsOn: readEdges(r, edgesRaw, `${p}.dependsOn`),
      dependencyMap: dependencyMap ?? 'unknown',
      telemetry: r.ids(raw.telemetry, `${p}.telemetry`),
      aspects: readAspects(r, raw.aspects, `${p}.aspects`),
      tags: r.ids(raw.tags, `${p}.tags`),
      unidentified: false,
      referencedBy: [],
      ref: r.ref(p),
    };
    const owner = r.text(raw.owner, `${p}.owner`);
    if (owner) asset.owner = owner;
    if (alerts !== undefined) asset.alerts = alerts;
    const desc = r.text(raw.description, `${p}.description`);
    if (desc) asset.description = desc;
    assets.push(asset);
  });

  // Telemetry
  const telemetry: Telemetry[] = [];
  const telemetryIds = new Set<string>();
  list(r, doc.telemetry, 'telemetry').forEach((raw, i) => {
    const p = `telemetry[${i}]`;
    if (!isObj(raw)) return r.error(p, 'Each telemetry source must be a mapping with an "id"');
    r.fields(raw, FIELDS.telemetry, p, 'telemetry source');
    const id = idOf(r, raw, p, telemetryIds, 'telemetry source');
    if (!id) return;
    const aspects = r.ids(raw.aspects ?? raw.events, `${p}.aspects`).map((a, j) => r.aspectName(a, `${p}.aspects[${j}]`)).filter((a): a is string => !!a);
    const t: Telemetry = { id, name: r.text(raw.name, `${p}.name`) ?? id, covers: r.ids(raw.covers, `${p}.covers`), aspects: unique(aspects), ref: r.ref(p) };
    const retention = r.number(raw.retention ?? raw.retentionDays, `${p}.retention`, 0, 36500);
    if (retention !== undefined) t.retentionDays = retention;
    telemetry.push(t);
  });
  // Telemetry listed on assets: add coverage, and describe sources nobody declared.
  for (const asset of assets) {
    for (const tid of asset.telemetry) {
      let t = telemetry.find((x) => x.id === tid);
      if (!t) {
        r.warn(`assets.${asset.id}`, `Asset "${asset.id}" lists telemetry "${tid}", which is not described under "telemetry"`);
        t = { id: tid, name: tid, covers: [], aspects: [], ref: asset.ref ?? { file } };
        telemetry.push(t);
        telemetryIds.add(tid);
      }
      if (!t.covers.includes(asset.id)) t.covers.push(asset.id);
    }
  }

  // Detections
  const detections: Detection[] = [];
  const detectionIds = new Set<string>();
  list(r, doc.detections, 'detections').forEach((raw, i) => {
    const p = `detections[${i}]`;
    if (!isObj(raw)) return r.error(p, 'Each detection rule must be a mapping with an "id"');
    r.fields(raw, FIELDS.detection, p, 'detection rule');
    const id = idOf(r, raw, p, detectionIds, 'detection rule');
    if (!id) return;
    const d: Detection = {
      id,
      name: r.text(raw.name, `${p}.name`) ?? id,
      covers: r.ids(raw.covers, `${p}.covers`),
      aspect: (raw.aspect === undefined ? undefined : r.aspectName(raw.aspect, `${p}.aspect`)) ?? 'detection',
      ...r.tested(raw.tested, `${p}.tested`),
      ref: r.ref(p),
    };
    const source = r.text(raw.source, `${p}.source`);
    if (source) d.source = source;
    const routes = r.text(raw.routesTo ?? raw.alertsTo, `${p}.routesTo`);
    if (routes) d.routesTo = routes;
    if (raw.result !== undefined) {
      const res = r.result(raw.result, `${p}.result`);
      if (res) d.result = res;
    }
    detections.push(d);
  });

  // Controls
  const controls: Control[] = [];
  const controlIds = new Set<string>();
  list(r, doc.controls, 'controls').forEach((raw, i) => {
    const p = `controls[${i}]`;
    if (!isObj(raw)) return r.error(p, 'Each control must be a mapping with an "id"');
    r.fields(raw, FIELDS.control, p, 'control');
    const id = idOf(r, raw, p, controlIds, 'control');
    if (!id) return;
    const aspect = r.aspectName(raw.aspect, `${p}.aspect`);
    if (!aspect) return r.error(p, `Control "${id}" needs an "aspect" (what it protects: authentication, recovery…)`);
    const c: Control = {
      id,
      name: r.text(raw.name, `${p}.name`) ?? id,
      protects: r.ids(raw.protects ?? raw.covers, `${p}.protects`),
      aspect,
      ...r.tested(raw.tested, `${p}.tested`),
      coverage: r.share(raw.coverage, `${p}.coverage`) ?? 1,
      ref: r.ref(p),
    };
    if (raw.result !== undefined) {
      const res = r.result(raw.result, `${p}.result`);
      if (res) c.result = res;
    }
    controls.push(c);
  });

  // Behaviors (security requirements and their tests)
  const behaviors: Behavior[] = [];
  const behaviorIds = new Set<string>();
  const rawBehaviors = doc.behaviors ?? doc.tests;
  list(r, rawBehaviors, doc.behaviors !== undefined ? 'behaviors' : 'tests').forEach((raw, i) => {
    const p = `behaviors[${i}]`;
    if (!isObj(raw)) return r.error(p, 'Each behavior must be a mapping with an "id"');
    r.fields(raw, FIELDS.behavior, p, 'behavior');
    const id = idOf(r, raw, p, behaviorIds, 'behavior');
    if (!id) return;
    const asset = r.text(raw.asset, `${p}.asset`);
    const aspect = r.aspectName(raw.aspect, `${p}.aspect`);
    if (!asset || !aspect) return r.error(p, `Behavior "${id}" needs an "asset" and an "aspect"`);
    let tests = r.ids(raw.tests, `${p}.tests`);
    const tested = raw.tested === undefined ? undefined : r.tested(raw.tested, `${p}.tested`);
    if (tested && !tested.tested) tests = [];
    else if (tested?.tested && tests.length === 0) tests = ['(unnamed)'];
    const b: Behavior = { id, name: r.text(raw.name, `${p}.name`) ?? id, asset, aspect, tests, ref: r.ref(p) };
    const lastRun = r.date(raw.lastRun, `${p}.lastRun`);
    if (lastRun) b.lastRun = lastRun;
    if (raw.result !== undefined) {
      const res = r.result(raw.result, `${p}.result`);
      if (res) b.result = res;
    }
    behaviors.push(b);
  });

  // Conclusions
  const conclusions: Conclusion[] = [];
  const conclusionIds = new Set<string>();
  list(r, doc.conclusions, 'conclusions').forEach((raw, i) => {
    const p = `conclusions[${i}]`;
    if (!isObj(raw)) return r.error(p, 'Each conclusion must be a mapping with a "claim" and "about"');
    r.fields(raw, FIELDS.conclusion, p, 'conclusion');
    const claim = r.text(raw.claim ?? raw.statement, `${p}.claim`);
    if (!claim) return r.error(p, 'A conclusion needs a "claim" (what is being asserted)');
    const withId: Obj = raw.id === undefined ? { ...raw, id: slug(claim) || `conclusion-${i + 1}` } : raw;
    const id = idOf(r, withId, p, conclusionIds, 'conclusion');
    if (!id) return;
    const about = r.ids(raw.about, `${p}.about`);
    if (about.length === 0) return r.error(p, `Conclusion "${id}" needs "about": the asset(s) it is about`);
    const level = (raw.level === undefined ? undefined : r.word(raw.level, LEVEL_WORDS, `${p}.level`, 'conclusion level')) ?? (raw.rating !== undefined ? 'rating' : 'claim');
    const requires = r.share(raw.requires, `${p}.requires`) ?? LEVEL_REQUIRED[level];
    const aspects = r.ids(raw.aspects, `${p}.aspects`).map((a, j) => r.aspectName(a, `${p}.aspects[${j}]`)).filter((a): a is string => !!a);
    const c: Conclusion = { id, claim, about, level, requires, aspects: unique(aspects), ref: r.ref(p) };
    const rating = r.text(raw.rating, `${p}.rating`);
    if (rating) c.rating = rating;
    const source = r.text(raw.source, `${p}.source`);
    if (source) c.source = source;
    conclusions.push(c);
  });

  // Accepted uncertainty
  const accepted: Acceptance[] = [];
  list(r, doc.accepted, 'accepted').forEach((raw, i) => {
    const p = `accepted[${i}]`;
    if (!isObj(raw)) return r.error(p, 'Each accepted entry needs a "target" and a "reason"');
    r.fields(raw, FIELDS.accepted, p, 'accepted entry');
    let target = r.text(raw.target ?? raw.zone ?? raw.finding, `${p}.target`);
    // `asset/aspect` may name the aspect in Spanish: `equipos/parches` → `equipos/patching`.
    const slash = target?.lastIndexOf('/') ?? -1;
    if (target && slash > 0 && !target.includes(':')) {
      const known = ASPECT_WORDS[fold(target.slice(slash + 1)).replace(/[\s_]+/g, '-')];
      if (known) target = `${target.slice(0, slash)}/${known}`;
    }
    const reason = r.text(raw.reason, `${p}.reason`);
    if (!target) return r.error(p, 'An accepted entry needs a "target" (a null vector id such as "api/recovery", or a finding id)');
    if (!reason) return r.error(p, `Accepting "${target}" needs a "reason": accepted uncertainty must be explained`);
    const a: Acceptance = { target, reason, ref: r.ref(p) };
    const by = r.text(raw.by, `${p}.by`);
    if (by) a.by = by;
    const until = r.date(raw.until, `${p}.until`);
    if (until) a.until = until;
    accepted.push(a);
  });

  if (r.issues.length > 0) throw new ModelError(r.issues);

  // Unidentified assets: referenced somewhere, never inventoried.
  const byId = new Map(assets.map((a) => [a.id, a]));
  const reference = (id: string, by: string, critical: boolean): void => {
    let a = byId.get(id);
    if (!a) {
      a = {
        id,
        name: id,
        kind: 'other',
        exposure: 'internal',
        criticality: 'medium',
        declared: { kind: false, exposure: false, criticality: false, dependencyMap: false },
        data: [],
        dependsOn: [],
        dependencyMap: 'unknown',
        telemetry: [],
        aspects: [],
        tags: [],
        unidentified: true,
        referencedBy: [],
      };
      byId.set(id, a);
      assets.push(a);
    }
    if (a.unidentified) {
      if (!a.referencedBy.includes(by)) a.referencedBy.push(by);
      if (critical) a.criticality = 'high';
    }
  };
  for (const a of [...assets]) for (const e of a.dependsOn) reference(e.to, a.id, e.critical || a.criticality === 'critical');
  for (const t of telemetry) for (const id of t.covers) reference(id, t.id, false);
  for (const d of detections) for (const id of d.covers) reference(id, d.id, false);
  for (const c of controls) for (const id of c.protects) reference(id, c.id, false);
  for (const b of behaviors) reference(b.asset, b.id, false);
  for (const c of conclusions) for (const id of c.about) reference(id, c.id, true);

  const model: AssessmentModel = { name, policy, assets, telemetry, detections, controls, behaviors, conclusions, accepted, file };
  if (description) model.description = description;
  if (assessed) model.assessed = assessed;
  return { model, warnings: r.warnings };
}

/** Reads an assessment written in YAML (or JSON). */
export function loadModel(source: string, file = 'model.yaml'): LoadResult {
  const { value, lines } = parseYaml(source);
  return normalizeModel(value, lines, file);
}
