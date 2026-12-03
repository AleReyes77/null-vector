// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * NULL VECTOR — maps what a security assessment actually knows and ranks the zones where not knowing can hurt
 * the most. Zero dependencies; runs in Node.js and in the browser.
 */
export { analyze, analyzeText, atOrAbove, parseCategories, parsePriority } from './analyze.js';
export {
  ASPECT_ORDER,
  ASPECTS,
  CRITICALITY_VALUE,
  DEPENDENCY_SHARE,
  EXPECTED,
  EXPOSURE_VALUE,
  LEVEL_REQUIRED,
  STATE_SYMBOL,
  STATE_VALUE,
} from './catalog.js';
export { compareReports, type Comparison, type ZoneChange } from './compare.js';
export { auditConclusion, mainDrivers } from './conclusions.js';
export { BUILT_IN_DETECTORS } from './detectors/index.js';
export { buildState, evaluate, riskWeightedUncertainty, zoneId, type EngineState } from './engine.js';
export { ModelError, formatIssue, type ModelIssue } from './errors.js';
export { effectiveMap, inherited, propagate } from './graph.js';
export { aspectLabel, categoryLabel, parseLang, priorityLabel, stateLabel, verdictLabel } from './i18n.js';
export { assuranceOf, buildCells, expectedWeights, impactOf, ownValues } from './knowledge.js';
export { DEFAULT_POLICY, loadModel, MODEL_LIMITS, normalizeModel, type LoadResult } from './model.js';
export { toHtml } from './render/html.js';
export { toMarkdown, compareToMarkdown } from './render/markdown.js';
export { toSarif } from './render/sarif.js';
export { auditToText, compareToText, mapToText, nextToText, toText, type TextOptions } from './render/text.js';
export { clean, daysBetween, fold, parseDate, slug } from './util.js';
export { MIN_SCORE, PRIORITY_THRESHOLDS, priorityOf, zoneScore } from './vectors.js';
export { HOMEPAGE, TOOL_NAME, VERSION } from './version.js';
export { parseYaml, toYaml, YAML_LIMITS } from './yaml.js';
export * from './types.js';
