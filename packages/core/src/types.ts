// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Public types of the NULL VECTOR engine. */

export type Lang = 'en' | 'es';

/** A text in both languages the tool speaks. */
export interface Text {
  en: string;
  es: string;
}

/** Where something was written in the assessment model. */
export interface SourceRef {
  file: string;
  line?: number;
  path?: string;
}

/**
 * How much the assessment knows about one zone of the system.
 *
 * - `verified`: tested or checked directly, with a result.
 * - `observed`: seen in operation (logs, dashboards, configuration exports) but not tested.
 * - `inferred`: believed from indirect signs (a document, a vendor claim, a control that "should" work).
 * - `unknown`: someone looked and could not tell.
 * - `not-evaluated`: nobody looked. When the model does not even mention it, the absence is *silent*.
 * - `contradictory`: the evidence disagrees with itself.
 */
export const KNOWLEDGE_STATES = ['verified', 'observed', 'inferred', 'unknown', 'not-evaluated', 'contradictory'] as const;
export type KnowledgeState = (typeof KNOWLEDGE_STATES)[number];

/** What the evidence says about the zone, when it says anything. */
export type Result = 'pass' | 'fail' | 'mixed';

export const ASSET_KINDS = ['service', 'datastore', 'external', 'identity', 'network', 'pipeline', 'queue', 'endpoint', 'other'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const EXPOSURES = ['internet', 'partner', 'internal', 'isolated'] as const;
export type Exposure = (typeof EXPOSURES)[number];

export const CRITICALITIES = ['critical', 'high', 'medium', 'low'] as const;
export type Criticality = (typeof CRITICALITIES)[number];

/** Priority of a null vector and severity of a finding share one scale. */
export const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** How completely the dependencies of an asset are known. */
export type MapKnowledge = 'complete' | 'partial' | 'unknown';

/** How well a dependency relation itself is known. */
export type RelationKnowledge = 'yes' | 'partial' | 'no';

export const CONCLUSION_LEVELS = ['low-risk', 'secure', 'acceptable', 'compliant', 'rating', 'claim'] as const;
export type ConclusionLevel = (typeof CONCLUSION_LEVELS)[number];

/** Kinds of uncertainty the detectors look for. */
export const CATEGORIES = ['evidence', 'telemetry', 'inventory', 'detection', 'testing', 'dependency', 'control', 'conclusion'] as const;
export type Category = (typeof CATEGORIES)[number];

// ─── Model ────────────────────────────────────────────────────────────────────────────────────────────────

export type EvidenceOrigin = 'declared' | 'control' | 'behavior' | 'telemetry' | 'detection';

export interface Evidence {
  state: KnowledgeState;
  /** `pass` unless the evidence says otherwise. Meaningless for unknown / not-evaluated. */
  result: Result;
  /** 0..1: share of the zone the evidence covers (4 of 10 roles tested → 0.4). */
  coverage: number;
  source?: string;
  /** ISO date (YYYY-MM-DD) the evidence was produced. */
  date?: string;
  note?: string;
  origin: EvidenceOrigin;
  ref?: SourceRef;
}

export interface AspectDecl {
  aspect: string;
  evidence: Evidence[];
  /** Importance override (1..3). */
  weight?: number;
  /** Effort to verify (1 small · 2 medium · 3 large). */
  effort?: number;
  ref?: SourceRef;
}

export interface DependencyEdge {
  to: string;
  critical: boolean;
  known: RelationKnowledge;
  ref?: SourceRef;
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  exposure: Exposure;
  criticality: Criticality;
  /** Which classification fields were written in the model (the rest are assumed). */
  declared: { kind: boolean; exposure: boolean; criticality: boolean; dependencyMap: boolean };
  owner?: string;
  /** Data classes the asset handles (card, health, personal…). */
  data: string[];
  dependsOn: DependencyEdge[];
  dependencyMap: MapKnowledge;
  /** Telemetry sources listed on the asset itself. */
  telemetry: string[];
  /** Alerts raised in the last period, when the model says. `0` means "quiet". */
  alerts?: number;
  aspects: AspectDecl[];
  tags: string[];
  description?: string;
  /** True for assets the engine had to add because something referenced them. */
  unidentified: boolean;
  /** Who referenced an unidentified asset. */
  referencedBy: string[];
  ref?: SourceRef;
}

export interface Telemetry {
  id: string;
  name: string;
  covers: string[];
  /** Aspects whose events reach this source. Empty: not stated. */
  aspects: string[];
  retentionDays?: number;
  ref?: SourceRef;
}

export interface Detection {
  id: string;
  name: string;
  source?: string;
  covers: string[];
  aspect: string;
  /** Was the rule ever exercised on purpose (a test event that should fire it)? */
  tested: boolean;
  /** ISO date of the last test, when known. */
  testedOn?: string;
  result?: Result;
  routesTo?: string;
  ref?: SourceRef;
}

export interface Control {
  id: string;
  name: string;
  protects: string[];
  aspect: string;
  /** Was the control ever tested (does it actually work)? */
  tested: boolean;
  /** ISO date of the last test, when known. */
  testedOn?: string;
  result?: Result;
  coverage: number;
  ref?: SourceRef;
}

export interface Behavior {
  id: string;
  name: string;
  asset: string;
  aspect: string;
  tests: string[];
  lastRun?: string;
  result?: Result;
  ref?: SourceRef;
}

export interface Conclusion {
  id: string;
  claim: string;
  about: string[];
  level: ConclusionLevel;
  /** Minimum assurance (0..1) needed to back the claim. */
  requires: number;
  /** Aspects the claim is about. Empty: every aspect expected for the assets. */
  aspects: string[];
  rating?: string;
  source?: string;
  ref?: SourceRef;
}

export interface Acceptance {
  /** A null vector id (`asset/aspect`) or a finding id (`detector:key`). */
  target: string;
  reason: string;
  by?: string;
  until?: string;
  ref?: SourceRef;
}

export interface Policy {
  /** Days before evidence of each state goes stale. */
  maxAgeDays: { verified: number; observed: number; inferred: number };
  /** Days before a control or detection test is considered stale. */
  testMaxAgeDays: number;
  minRetentionDays: number;
  /** Coverage below this share counts as partial. */
  partialCoverage: number;
}

export interface AssessmentModel {
  name: string;
  description?: string;
  /** Date of the assessment (YYYY-MM-DD), the reference for freshness. */
  assessed?: string;
  policy: Policy;
  assets: Asset[];
  telemetry: Telemetry[];
  detections: Detection[];
  controls: Control[];
  behaviors: Behavior[];
  conclusions: Conclusion[];
  accepted: Acceptance[];
  file: string;
}

// ─── Knowledge map ────────────────────────────────────────────────────────────────────────────────────────

export interface Cell {
  asset: string;
  aspect: string;
  /** Effective state after freshness and contradiction checks. */
  state: KnowledgeState;
  result?: Result;
  /** 0..1: how much is known (state value × coverage). */
  support: number;
  /** 1 − support. */
  uncertainty: number;
  coverage: number;
  /** Importance of this aspect for this asset (1..3; 0 when not expected). */
  weight: number;
  expected: boolean;
  /** Nobody mentioned this zone anywhere: its absence is invisible in any report. */
  silent: boolean;
  stale: boolean;
  sources: string[];
  /** Everything known about the zone, declared and derived, after freshness. */
  evidence: Evidence[];
  effort: number;
  ref?: SourceRef;
}

export interface AssetKnowledge {
  asset: Asset;
  /** 0..1 consequence of being wrong about this asset. */
  impact: number;
  impactReasons: Text[];
  /** Assets that depend on this one, directly or not. */
  dependents: string[];
  cells: Cell[];
  /** Knowledge of the asset itself, weighted by importance (0..1). */
  ownKnowledge: number;
  /** Knowledge including what is inherited from dependencies (0..1). */
  knowledge: number;
  /** Confidence that the asset is secure: knowledge that also says "pass" (0..1). */
  ownAssurance: number;
  assurance: number;
}

// ─── Results ──────────────────────────────────────────────────────────────────────────────────────────────

export interface Finding {
  /** `detector:key` — stable, usable in `accepted:`. */
  id: string;
  detector: string;
  category: Category;
  severity: Priority;
  title: string;
  explanation: string;
  suggestion: string;
  asset?: string;
  aspect?: string;
  /** Null vector this finding explains, when there is one. */
  zone?: string;
  locations: SourceRef[];
  accepted?: { reason: string; by?: string };
}

/** A finding as a detector returns it; the engine fills in the rest. */
export interface FindingDraft {
  key: string;
  category?: Category;
  severity: Priority;
  title: string;
  explanation: string;
  suggestion: string;
  asset?: string;
  aspect?: string;
  zone?: string;
  locations?: SourceRef[];
}

export type ZoneKind = 'aspect' | 'dependency' | 'dependency-map' | 'asset';

/** A zone where the assessment does not know enough, ranked by what not knowing could cost. */
export interface NullVector {
  /** `asset/aspect`, `asset->dependency`, `asset->?` or `asset` for an unidentified asset. */
  id: string;
  kind: ZoneKind;
  asset: string;
  aspect?: string;
  dependency?: string;
  state: KnowledgeState;
  /** 0..100. */
  score: number;
  priority: Priority;
  uncertainty: number;
  impact: number;
  weight: number;
  title: string;
  why: string;
  /** What to do to reduce the uncertainty. */
  verify: string;
  /** Conclusions that rest on this zone. */
  conclusions: string[];
  findings: string[];
  silent: boolean;
  stale: boolean;
  accepted?: { reason: string; by?: string };
}

export type Verdict = 'supported' | 'weak' | 'unsupported' | 'contradicted';

export interface Driver {
  /** Zone id the driver points to. */
  zone: string;
  label: string;
  /** Share of the missing assurance this driver explains (0..1). */
  share: number;
}

export interface ConclusionAudit {
  id: string;
  claim: string;
  about: string[];
  level: ConclusionLevel;
  rating?: string;
  source?: string;
  verdict: Verdict;
  assurance: number;
  required: number;
  knowledge: number;
  drivers: Driver[];
  /** The plain-language verdict ("The security assessment is insufficient to support…"). */
  statement: string;
  contradictions: string[];
  ref?: SourceRef;
}

export interface NextStep {
  zone: string;
  asset: string;
  aspect?: string;
  title: string;
  action: string;
  effort: number;
  /** Reduction of the risk-weighted uncertainty of the whole system (0..1). */
  gain: number;
  /** Gain per unit of effort. */
  value: number;
  /** Conclusions whose assurance would change: id, before, after, verdict after. */
  conclusions: { id: string; before: number; after: number; verdict: Verdict }[];
}

export interface KnownWeakness {
  zone: string;
  asset: string;
  aspect: string;
  state: KnowledgeState;
  sources: string[];
  note?: string;
}

export interface Summary {
  /** 0..100 impact-weighted knowledge of the whole system. */
  knowledge: number;
  /** 0..100 impact-weighted assurance. */
  assurance: number;
  /** Risk-weighted uncertainty (0..1): Σ impact × (1 − knowledge) / Σ impact. */
  riskWeightedUncertainty: number;
  zones: number;
  states: Record<KnowledgeState, number>;
  silent: number;
  stale: number;
  nullVectors: Record<Priority, number>;
  findings: Record<Priority, number>;
  verdicts: Record<Verdict, number>;
  accepted: number;
  knownWeaknesses: number;
  /** One sentence that answers "can we trust this assessment?". */
  headline: string;
}

export interface Report {
  tool: string;
  version: string;
  lang: Lang;
  system: { name: string; description?: string; file: string };
  asOf: string;
  aspects: string[];
  summary: Summary;
  map: AssetKnowledge[];
  conclusions: ConclusionAudit[];
  nullVectors: NullVector[];
  nextSteps: NextStep[];
  knownWeaknesses: KnownWeakness[];
  findings: Finding[];
  warnings: string[];
}

// ─── Plugins ──────────────────────────────────────────────────────────────────────────────────────────────

export interface DetectorContext {
  model: AssessmentModel;
  map: AssetKnowledge[];
  conclusions: ConclusionAudit[];
  asOf: string;
  lang: Lang;
  t(en: string, es: string): string;
  knowledge(asset: string): AssetKnowledge | undefined;
  cell(asset: string, aspect: string): Cell | undefined;
  aspectLabel(aspect: string): string;
  assetLabel(asset: string): string;
  /** Severity for a zone with this impact, importance (1..3) and uncertainty (0..1). */
  severity(impact: number, weight?: number, uncertainty?: number): Priority;
  /** Whole days from `date` to the assessment date; undefined for missing or invalid dates. */
  ageDays(date: string | undefined): number | undefined;
}

export interface Detector {
  id: string;
  category: Category;
  summary: Text;
  detect(ctx: DetectorContext): FindingDraft[];
}

export interface NullVectorPlugin {
  name: string;
  version?: string;
  tier?: 'community' | 'premium';
  detectors?: Detector[];
  transformReport?(report: Report, ctx: DetectorContext): Report;
}

export interface AnalyzeOptions {
  lang?: Lang;
  /** Reference date (YYYY-MM-DD). Default: the model's `assessed`, else today. */
  asOf?: string;
  plugins?: NullVectorPlugin[];
  warnings?: string[];
  /** Only run detectors of these categories. */
  categories?: Category[];
  /** How many next steps to compute. Default 10. */
  nextSteps?: number;
}
