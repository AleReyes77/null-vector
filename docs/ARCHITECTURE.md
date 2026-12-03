# Architecture

```
model.yaml ──► yaml.ts ──► model.ts ──► knowledge.ts ──► graph.ts ──► engine.ts
                parse       normalize    cells, evidence    propagate      state
                (bounded)   (en/es words, freshness,          through
                            unidentified  contradictions      dependencies
                            assets)
                                                │
          ┌─────────────────────────────────────┼──────────────────────────────┐
          ▼                                     ▼                              ▼
   conclusions.ts                          vectors.ts                    detectors/*.ts
   audit each claim,                       rank null vectors,            28 detectors in 8
   drivers, verdict                        simulate "verify next"        categories (+ plugins)
          └─────────────────────────────────────┼──────────────────────────────┘
                                                ▼
                                           analyze.ts ──► Report ──► render/text · markdown · html · sarif · JSON
```

## Packages

| Package | Contents |
| --- | --- |
| `@null-vector/core` | The engine. Zero dependencies and no Node-only APIs: it runs in browsers too. |
| `@null-vector/cli` | The `null-vector` command: file handling, options, plugins, exit codes. |

## Core modules

| Module | Role |
| --- | --- |
| `yaml.ts` | Strict, bounded YAML reader that records the line of every key. No anchors, aliases or tags. |
| `model.ts` | Validates and normalizes the model; accepts English and Spanish words; turns references to assets that are not in the inventory into *unidentified* assets. |
| `catalog.ts` | Vocabulary: states and their value, aspects, what each kind of asset is expected to have evaluated, impact factors, words. |
| `knowledge.ts` | Builds the cells of the knowledge map: declared and derived evidence, freshness, contradictions, silence; impact of each asset. |
| `graph.ts` | Dependents (blast radius) and propagation of knowledge and assurance through dependencies. |
| `engine.ts` | The state shared by the rest; risk-weighted uncertainty; zone ids. |
| `conclusions.ts` | Conclusion audit: assurance, drivers and the plain-language verdict. |
| `vectors.ts` | Null vectors (scoring, priority, texts) and the "verify next" simulation. |
| `detectors/` | One file per category; each detector returns findings with a stable key. |
| `analyze.ts` | Orchestrates everything, applies accepted uncertainty, builds the summary, runs plugins. |
| `compare.ts` | Knowledge gained and lost, null vectors closed and opened, verdict changes. |
| `render/` | Text (terminal), Markdown, HTML (no scripts, CSP), SARIF 2.1.0. |

## Design decisions

- **Uncertainty is not risk.** A zone known to fail is reported as a known weakness; null vectors are only about
  what is not known. A tool that mixes both hides the unknowns behind the known problems.
- **Absence is data.** Expected aspects that the model never mentions are *silent* zones, scored higher than zones
  that were explicitly marked as not evaluated.
- **Everything is explainable.** Every score is a product of named factors ([SCORING.md](SCORING.md)) and every
  conclusion verdict names its drivers.
- **Deterministic.** The same model and date always produce the same report (tests check it).
