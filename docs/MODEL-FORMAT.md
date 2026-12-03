# Model format

A NULL VECTOR model is a YAML (or JSON) file that describes **what was assessed and how it is known**. Values can be
written in English or Spanish (`verified` / `verificada`, `internet` / `publico`, `recovery` / `recuperación`…);
field names are always in English. Run `null-vector init` (or `init --lang es`) for a commented starter.

```yaml
system: Payments platform        # or { name, description }
assessed: 2026-11-20             # reference date for freshness (CLI: --as-of)
policy: { … }                    # optional
assets: [ … ]                    # required
telemetry: [ … ]
detections: [ … ]
controls: [ … ]
behaviors: [ … ]                 # alias: tests
conclusions: [ … ]
accepted: [ … ]
```

## Assets

| Field | Meaning |
| --- | --- |
| `id` | Unique id (letters, digits, `. _ - / :`). |
| `name` | Display name. |
| `kind` | `service`, `datastore`, `external`, `identity`, `network`, `pipeline`, `queue`, `endpoint`, `other`. Decides which aspects are expected. |
| `owner` | Team or person. Missing → `asset-without-owner`. |
| `exposure` | `internet`, `partner`, `internal`, `isolated`. Missing → assumed `internet` (worst case) and reported. |
| `criticality` | `critical`, `high`, `medium`, `low` (or `critical: true`). Missing → assumed `medium` and reported. |
| `data` | Data classes it handles (`card`, `health`, `personal`…). Sensitive classes raise impact and the importance of encryption and authorization. |
| `dependsOn` | Ids, or `{ id, critical: true, known: yes \| partial \| no }`. Ids that are not in the inventory become *unidentified* assets. |
| `dependencyMap` | `complete`, `partial`, `unknown` (also `dependencies: incomplete`). Services, pipelines and identity providers default to `unknown`; the rest to `complete`. |
| `telemetry` | Ids of telemetry sources that cover it. |
| `alerts` | Alerts raised in the last period. `0` means "quiet" — and NULL VECTOR checks whether the silence means anything. |
| `aspects` | What is known, per security aspect (below). |

## Aspects and evidence

Built-in aspects: `configuration`, `authentication`, `authorization`, `secrets`, `encryption`, `dependencies`,
`patching`, `network`, `logging`, `detection`, `recovery`, `vendor`. Other names are accepted as custom aspects.

```yaml
aspects:
  configuration: verified                                   # just the state
  authentication: { state: verified, source: pentest-2026, date: 2026-09-15 }
  authorization: { state: verified, coverage: 6/10, note: 6 of 10 roles tested }   # 0.6, "60%", 60 or 6/10
  logging: { state: observed, coverage: 50% }
  recovery: not-evaluated
  encryption:                                               # several pieces of evidence
    - { state: verified, result: pass, source: kms-review, date: 2026-10-20 }
    - { state: observed, result: fail, source: incident-42 }   # → contradictory
  vendor: { evidence: [ … ], weight: 3, effort: 2 }          # importance and effort overrides (1..3)
```

| State | Means | Counts as knowledge |
| --- | --- | --- |
| `verified` | Tested or checked directly. | 100% × coverage |
| `observed` | Seen in operation, not tested. | 70% × coverage |
| `inferred` | Believed from indirect signs (a document, a vendor claim, an untested control). | 35% × coverage |
| `unknown` | Someone looked and could not tell. | 0 |
| `not-evaluated` | Nobody looked. If the model does not even mention it, the zone is **silent**. | 0 |
| `contradictory` | Evidence disagrees (also: two pieces of evidence with `pass` and `fail`). | 0 |

`partial` / `comprobada parcialmente` means verified with 50% coverage unless `coverage` says otherwise.
`result` is `pass` (default), `fail` or `mixed`. A verified or observed `fail` is a **known weakness**: it is known
risk, not uncertainty, and it lowers *assurance* but not *knowledge*.

Evidence older than `policy.maxAge` for its state loses one level (verified → observed → inferred → unknown).

## Telemetry, detections, controls, behaviors

```yaml
telemetry:
  - { id: app-logs, covers: [checkout-api], aspects: [authentication], retention: 30 }

detections:
  - { id: refund-abuse, source: app-logs, covers: [checkout-api], aspect: authorization,
      tested: never, routesTo: soc }                # tested: never | YYYY-MM-DD; result: pass | fail

controls:
  - { id: nightly-backup, protects: [card-vault], aspect: recovery, tested: never }   # coverage, result

behaviors:                                           # stated security requirements and their tests
  - { id: viewer-cannot-refund, asset: checkout-api, aspect: authorization, tests: [e2e-1], lastRun: 2026-11-18 }
```

They also produce evidence:

- a **tested control** is verified evidence for the aspect it protects; an untested one is only *inferred*;
- **behaviors** give verified evidence whose coverage is tested behaviors ÷ stated behaviors;
- **telemetry** is evidence of `logging` (observed when it says which events it records, inferred otherwise);
- **detection rules** are evidence of `detection` (verified when tested, inferred when not).

## Conclusions

```yaml
conclusions:
  - id: checkout-low-risk
    claim: Checkout API is low risk
    about: checkout-api             # one or more assets
    level: low-risk                 # low-risk 80% · secure 85% · acceptable 60% · compliant 80% · rating 75% · claim 70%
    requires: 80%                   # optional: overrides the level's bar
    aspects: [encryption, logging]  # optional: only these aspects (default: all; dependencies included)
    rating: A
    source: External security scorecard, Q4
```

## Accepted uncertainty

```yaml
accepted:
  - target: kiosks/patching        # a null vector id, or a finding id (detector:key)
    reason: Replaced in January; isolated in their own VLAN
    by: IT director
    until: 2027-02-01              # after this date it counts again
```

## Policy

```yaml
policy:
  maxAge: { verified: 365, observed: 180, inferred: 365 }   # or one number for all
  testMaxAge: 180          # controls, detection rules and behavior tests
  minRetention: 90         # telemetry retention in days
  partialCoverage: 0.8     # coverage below this is reported as partial
```

## Limits

Files up to 2,000,000 characters, 2,000 assets, 5,000 entries per list, 50 pieces of evidence per aspect, nesting
depth 64. YAML anchors, aliases, tags and multiple documents are not supported on purpose.
