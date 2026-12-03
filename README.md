<p align="center"><img src="docs/assets/logo.svg" width="72" height="72" alt="NULL VECTOR logo"></p>

# NULL VECTOR

[![CI](https://github.com/AleReyes77/null-vector/actions/workflows/ci.yml/badge.svg)](https://github.com/AleReyes77/null-vector/actions/workflows/ci.yml)
[![CodeQL](https://github.com/AleReyes77/null-vector/actions/workflows/codeql.yml/badge.svg)](https://github.com/AleReyes77/null-vector/actions/workflows/codeql.yml)
[![Secret scan](https://github.com/AleReyes77/null-vector/actions/workflows/secret-scan.yml/badge.svg)](https://github.com/AleReyes77/null-vector/actions/workflows/secret-scan.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A522.18-0b8a62)
![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-6250d6)

🇪🇸 [Leer en español](README.es.md)

**Finds the zones where your security assessment does not know what it is talking about — and ranks them by what
not knowing could cost.**

Security tools produce alerts and results. But a service can have a favorable rating while nobody ever tested its
recovery, half of its roles were never checked, its logs miss the events that matter and it depends on a provider
nobody assessed. Nothing is red, so it looks safe.

**The absence of an alert is not the absence of risk.** NULL VECTOR does not look for vulnerabilities. It looks
for what the assessment does not know:

- there is no telemetry;
- an asset is not identified;
- a detection rule was never tested;
- a behavior is not covered by tests;
- a dependency is unknown;
- nobody knows whether a control works;
- a conclusion rests on incomplete information.

You describe what was assessed and **how it is known**. NULL VECTOR builds a map of knowledge and uncertainty,
audits every conclusion against its evidence, and tells you which unknowns matter most and what to verify next.

```text
$ null-vector analyze examples/payments.yaml

Security knowledge         47/100  █████████░░░░░░░░░░░  how much of what matters is actually known
Security assurance         47/100  █████████░░░░░░░░░░░  how much is known to be secure

CONCLUSIONS
✗ UNSUPPORTED  “Checkout API is low risk”  (rating “A”, External security scorecard, Q4)
   Assurance 60% of 80% required · security knowledge 60%
   The security assessment is insufficient to support a low-risk conclusion. The main uncertainties
   are recovery and the dependency on the external service “Fraud scoring”.

KNOWLEDGE MAP
                      cfg authn authz secr encr deps patch net logs detect recov vendor known
Checkout API     crit ●   ●     ●     ●    ●    ◐    ●     ●   ◐    ●      ·     ─       60%
Card vault       crit ●   ●     ◐     ●    ●    ─    ●     ●   ◐    ○      ○     ─       81%
Fraud scoring    high ─   ◐     ─     ─    ◐    ─    ─     ─   ·    ─      ·     ?       29%
legacy-ledger ⊘  high ·   ·     ·     ─    ─    ─    ─     ─   ·    ─      ·     ─        0%

NULL VECTORS — where not knowing can do the most damage
  1  CRITICAL 100  Checkout API › Recovery  not evaluated
      Never evaluated. Note: no restore has ever been attempted.
      Impact: critical, internet-facing, handles card, personal data
      → Restore from backup into a clean environment, time it, and compare the result with the
      recovery objective.
  2  CRITICAL  88  Fraud scoring › Recovery  not evaluated, silent
      Nobody evaluated it, and nothing in the assessment mentions it: its absence is invisible in
      any report.
  …
```

## How it works

1. **Knowledge map** — every security aspect of every asset gets a state: **verified**, **observed**,
   **inferred**, **unknown**, **not evaluated** or **contradictory**, with its coverage ("6 of 10 roles tested").
   Evidence also comes from what the model implies: a tested control is verified evidence, an untested one only an
   inference; telemetry is evidence of logging; tested security behaviors cover a share of an aspect. Old evidence
   loses a level. Aspects that matter for this kind of asset but that nobody mentions are **silent** — the most
   dangerous unknowns, because no report will ever show them.
2. **Propagation** — an asset is only as trustworthy as what it depends on. Unassessed providers, incomplete
   dependency maps and assets that are referenced but not in the inventory carry their uncertainty to everything
   that relies on them.
3. **Conclusion audit** — "low risk", "rating A", "compliant": every claim is checked against the assurance its
   evidence provides, and the verdict names the uncertainties that explain the gap.
4. **Null vectors** — every zone is ranked by `impact × importance × uncertainty`, raised when an unbacked
   conclusion rests on it, when the evidence contradicts itself or when the zone is silent.
   ([scoring](docs/SCORING.md))
5. **Verify next** — the engine simulates each verification and ranks them by how much uncertainty of the whole
   system they remove, and how much they bring conclusions closer to being backed, per unit of effort.

Known failures are kept apart as **known weaknesses**: they are risk, not uncertainty.

<p align="center"><img src="docs/assets/report.png" width="860" alt="HTML report: two gauges for knowledge and assurance, an unsupported conclusion with its drivers, and the knowledge map where known zones are solid and unknown ones are voids"></p>

## Quick start

Requires Node.js 22.18 or newer. No runtime dependencies.

```bash
git clone https://github.com/AleReyes77/null-vector.git
cd null-vector
npm ci && npm run build

node packages/cli/dist/main.js init my-assessment.yaml          # commented starter (--lang es for Spanish)
node packages/cli/dist/main.js analyze my-assessment.yaml
node packages/cli/dist/main.js analyze my-assessment.yaml --out report.html
```

(After `npm link -w packages/cli` the command is simply `null-vector`.)

A model in a few lines — values may be written in English or Spanish:

```yaml
assessed: 2026-11-20
assets:
  - id: checkout-api
    kind: service
    exposure: internet
    criticality: critical
    dependsOn: [{ id: fraud-scoring, critical: true }]
    aspects:
      authentication: { state: verified, source: pentest-2026, date: 2026-09-15 }
      authorization: { state: verified, coverage: 6/10, note: 6 of 10 roles tested }
      logging: { state: observed, coverage: 50% }
      recovery: not-evaluated
  - id: fraud-scoring
    kind: external
    aspects:
      vendor: unknown
conclusions:
  - claim: Checkout API is low risk
    about: checkout-api
    level: low-risk
```

Full reference: [model format](docs/MODEL-FORMAT.md).

## Commands

| Command | What it does |
| --- | --- |
| `analyze <model>` | Full report (`--format text\|md\|json\|html\|sarif`, `--out`, `--lang en\|es`, `--as-of`, `--fail-on <priority>`, `--only <categories>`, `--all`, `--verbose`). |
| `map <model>` | Only the knowledge map. |
| `audit <model>` | Every conclusion against its evidence; exit 1 if one is unsupported or contradicted (`--strict`: also weak). |
| `next <model>` | What to verify next, most uncertainty removed per unit of effort. |
| `compare <before> <after>` | Knowledge gained and lost, null vectors closed and opened, verdict changes. |
| `validate <model>` | Check the model only, with line numbers and "did you mean" hints. |
| `init [file]` | Write a commented starter model (`--lang es` for Spanish). |
| `explain [detector\|states\|scoring]` | What each of the 28 detectors looks for and how scores are computed. |

Exit codes: `0` ok · `1` threshold reached or conclusion not backed · `2` usage or model error.

## In CI

Keep the assessment model next to the code (in a **private** repository — it lists what you do not know about
your own security) and let the pipeline tell you when a conclusion stops being backed or evidence expires:

```bash
null-vector audit security/assessment.yaml                                   # claims must be backed
null-vector analyze security/assessment.yaml --fail-on critical --as-of "$(date -u +%F)"
null-vector analyze security/assessment.yaml --format sarif --out null-vector.sarif   # GitHub code scanning
```

A complete workflow is in [examples/ci/null-vector.yml](examples/ci/null-vector.yml).

## Examples

| File | What it shows |
| --- | --- |
| [`examples/payments.yaml`](examples/payments.yaml) | A checkout API rated "A" whose recovery was never tested and that depends on an unassessed provider: the rating is not backed. |
| [`examples/payments-verified.yaml`](examples/payments-verified.yaml) | The same platform one month later: the conclusion is backed. Try `npm run demo:compare`. |
| [`examples/clinica.yaml`](examples/clinica.yaml) | A clinical records system in Spanish: contradictory evidence, stale evidence, a failing backup, a quiet asset nobody can hear and accepted uncertainty (`npm run demo:es`). |
| [`examples/plugins/regulated-data.mjs`](examples/plugins/regulated-data.mjs) | A plugin: regulated data needs verified encryption and logging. |

## Library

```js
import { readFileSync } from 'node:fs';
import { analyze, loadModel, toText } from '@null-vector/core';

const { model, warnings } = loadModel(readFileSync('assessment.yaml', 'utf8'), 'assessment.yaml');
const report = analyze(model, { lang: 'en', warnings });
console.log(report.conclusions.map((c) => `${c.verdict}: ${c.statement}`));
console.log(report.nullVectors.slice(0, 5).map((v) => `${v.priority} ${v.title}`));
console.log(toText(report));
```

The core has no Node-only APIs and runs in the browser as well.

## What NULL VECTOR is not

It does not scan systems, find vulnerabilities or prove that anything is secure. It measures **how well an
assessment knows what it claims**. A "supported" verdict means the evidence written in the model backs the
conclusion — not that the evidence is true. Garbage in, honest uncertainty out.

## Project

- [Model format](docs/MODEL-FORMAT.md) · [Scoring](docs/SCORING.md) · [Detectors](docs/DETECTORS.md) ·
  [Architecture](docs/ARCHITECTURE.md) · [Open core and plugins](docs/OPEN-CORE.md)
- [Contributing](CONTRIBUTING.md) (CLA and signed commits) · [Security](SECURITY.md) ·
  [Code of conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

## License

NULL VECTOR is **open core**: this repository is licensed under the
[GNU Affero General Public License v3.0 or later](LICENSE). Premium plugins (evidence importers, continuous
freshness tracking, attack-path correlation, team history, hosted service) are commercial. A commercial license is
available for uses the AGPL does not allow — see [LICENSING.md](LICENSING.md).

"NULL VECTOR" and its logo are trademarks of Alejandro Reyes and are not covered by the code license — see
[TRADEMARKS.md](TRADEMARKS.md).

Copyright © 2026 Alejandro Reyes.
