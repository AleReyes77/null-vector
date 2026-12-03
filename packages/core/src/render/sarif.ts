// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** SARIF 2.1.0, for GitHub code scanning and other tools that read static analysis results. */
import { BUILT_IN_DETECTORS } from '../detectors/index.js';
import type { Detector, Priority, Report } from '../types.js';
import { HOMEPAGE, VERSION } from '../version.js';

const LEVEL: Record<Priority, 'error' | 'warning' | 'note'> = { critical: 'error', high: 'error', medium: 'warning', low: 'note' };
const SCORE: Record<Priority, string> = { critical: '9.0', high: '7.0', medium: '5.0', low: '3.0' };

export function toSarif(report: Report, extraDetectors: Detector[] = []): object {
  const detectors = [...BUILT_IN_DETECTORS, ...extraDetectors];
  const used = new Set(report.findings.map((f) => f.detector));
  const rules = detectors
    .filter((d) => used.has(d.id))
    .map((d) => ({
      id: d.id,
      name: d.id.replace(/(^|-)([a-z])/g, (_m, _d, c: string) => c.toUpperCase()),
      shortDescription: { text: d.summary[report.lang] },
      fullDescription: { text: d.summary[report.lang] },
      helpUri: `${HOMEPAGE}/blob/main/docs/DETECTORS.md#${d.id}`,
      properties: { category: d.category, tags: ['security', 'uncertainty', d.category] },
    }));
  const results = report.findings
    .filter((f) => !f.accepted)
    .map((f) => ({
      ruleId: f.detector,
      level: LEVEL[f.severity],
      message: { text: `${f.title}. ${f.explanation} ${f.suggestion}` },
      locations: (f.locations.length ? f.locations : [{ file: report.system.file }]).slice(0, 5).map((loc) => ({
        physicalLocation: {
          artifactLocation: { uri: loc.file.replace(/\\/g, '/') },
          ...(loc.line ? { region: { startLine: loc.line } } : {}),
        },
      })),
      partialFingerprints: { nullVectorFinding: f.id },
      properties: { 'security-severity': SCORE[f.severity], category: f.category, ...(f.zone ? { zone: f.zone } : {}) },
    }));
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'NULL VECTOR', version: VERSION, informationUri: HOMEPAGE, rules } },
        results,
        properties: { knowledge: report.summary.knowledge, assurance: report.summary.assurance },
      },
    ],
  };
}
