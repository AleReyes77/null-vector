# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/) and
the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- HTML report on narrow screens: the headline and the summary chips use the full width under the two gauges.

## [0.1.0] - 2026-12-03

### Added

- Assessment model in YAML or JSON, in English or Spanish: assets, aspects and their evidence, telemetry,
  detection rules, controls, tested security behaviors, conclusions and accepted uncertainty.
- Knowledge map with six states (verified, observed, inferred, unknown, not evaluated, contradictory), coverage,
  freshness (stale evidence loses a level), contradictions and *silent* zones nobody mentioned.
- Evidence derived from controls, behavior tests, telemetry and detection rules.
- Propagation of uncertainty through dependencies, with incomplete dependency maps and uncertain relations.
- Conclusion audit: supported, weakly supported, unsupported or contradicted, with the drivers of the missing
  assurance and a plain-language verdict.
- Null vectors: zones ranked by impact × importance × uncertainty, with modifiers for unbacked conclusions,
  contradictions and silence.
- "Verify next": simulation of each verification, ranked by risk-weighted uncertainty removed and conclusion
  assurance gained per unit of effort.
- 28 detectors in 8 categories (evidence, telemetry, inventory, detection, testing, dependency, control,
  conclusion).
- Reports: text, Markdown, JSON, SARIF 2.1.0 and a self-contained HTML report.
- CLI `null-vector`: analyze, map, audit, next, compare, validate, init, explain; plugins; `--fail-on`.
- Open-core boundary guard, secret scanner and copyright evidence bundle.
