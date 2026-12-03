# How NULL VECTOR scores uncertainty

Every number in a report comes from a small set of explainable rules. None of them is a secret weight learned from
data: you can recompute any score by hand.

## 1. Support of a zone

A *zone* is one aspect of one asset. Its support is how much is known about it:

```
support = value(state) × coverage
value: verified 1 · observed 0.7 · inferred 0.35 · unknown 0 · not-evaluated 0 · contradictory 0
uncertainty = 1 − support
```

When several pieces of evidence exist, the strongest one counts; on a tie, the pessimistic one. If verified or
observed evidence says both `pass` and `fail`, the zone is contradictory. Evidence older than the policy allows
loses one level first.

## 2. Knowledge and assurance of an asset

Each aspect has an importance (1–3) for each kind of asset (`EXPECTED` in `catalog.ts`), raised for sensitive
data, internet exposure and critical assets.

```
own knowledge = Σ importance × support / Σ importance
own assurance = Σ importance × support × result / Σ importance      result: pass 1 · mixed 0.5 · fail 0
```

## 3. Dependencies

An asset is only as trustworthy as what it relies on:

```
value(asset) = own × ((1 − λ) + λ × inherited)                       λ = 0.25
inherited    = map × Σ w(edge) × value(target) × relation(edge) / Σ w(edge)
w: critical edge 2, other 1 · relation: yes 1, partial 0.7, no 0.4 · map: complete 1, partial 0.8, unknown 0.5
```

Dependencies can only take away up to a quarter of an asset's value, never add to it. Cycles are cut at the asset
met twice.

## 4. Impact

```
impact = criticality × (0.55 + 0.45 × exposure) + data + blast radius        (0.1 … 1)
criticality: critical 0.8 · high 0.6 · medium 0.4 · low 0.2
exposure:    internet 1 · partner 0.75 · internal 0.45 · isolated 0.15
data:        +0.15 sensitive classes, +0.08 other classes
blast:       +0.05 per critical/high dependent, +0.025 per other dependent (max +0.15)
```

## 5. Null vectors

```
score = 100 × impact × importance/3 × uncertainty × modifiers               (shown capped at 100)
modifiers: ×1.2 a conclusion that is not backed rests on the zone
           ×1.2 the evidence is contradictory
           ×1.1 the zone is silent (expected, never mentioned)
priority:  critical ≥ 60 · high ≥ 40 · medium ≥ 20 · low ≥ 5 (lower scores are not listed)
```

Besides aspect zones there are dependency zones (`api->vendor`, when the target is unidentified, the relation is
unclear, or it is an external service known below 50%), dependency-map zones (`api->?`) and unidentified-asset
zones.

## 6. Conclusions

```
assurance(conclusion) = min over its assets of own assurance (over its aspects) × ((1 − λ) + λ × inherited)
verdict: contradicted  if a zone in scope is contradictory or known to fail
         supported     if assurance ≥ required
         weak          if assurance ≥ 0.85 × required
         unsupported   otherwise
```

The missing assurance `1 − assurance` is split exactly into *drivers*: each aspect contributes
`m × importance × (1 − support × result) / Σ importance` (with `m` the dependency multiplier), the dependency map
contributes `λ × (1 − map)`, and each dependency `λ × map × w × (1 − value × relation) / Σ w`. The verdict names
the first driver, the second if it is at least a quarter of the first, and a third if it is close to the first.

## 7. Verify next

For each candidate zone (aspect zones and dependency maps), the engine simulates that it becomes verified with full
coverage and recomputes everything, dependencies included:

```
risk-weighted uncertainty (RWU) = Σ impact × (1 − knowledge) / Σ impact
gain    = RWU before − RWU after
backing = Σ over conclusions below their bar of (min(after, required) − before)
value   = (gain + backing) / effort                 effort: 1 small · 2 medium · 3 large
```

Steps are sorted by value. Verifying a provider that several assets rely on counts for all of them.
