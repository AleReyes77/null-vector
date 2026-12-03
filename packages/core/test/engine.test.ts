import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  analyze,
  analyzeText,
  atOrAbove,
  BUILT_IN_DETECTORS,
  compareReports,
  loadModel,
  type NullVectorPlugin,
  type Report,
} from '@null-vector/core';

const example = (name: string): string => readFileSync(new URL(`../../../examples/${name}`, import.meta.url), 'utf8');
const run = (yaml: string, lang: 'en' | 'es' = 'en', extra: Parameters<typeof analyzeText>[1] = {}): Report =>
  analyzeText(yaml, { lang, asOf: '2026-11-20', ...extra });
const ids = (r: Report): string[] => r.findings.filter((f) => !f.accepted).map((f) => f.id);
const has = (r: Report, id: string): boolean => ids(r).includes(id);
const cell = (r: Report, asset: string, aspect: string) => r.map.find((m) => m.asset.id === asset)?.cells.find((c) => c.aspect === aspect);

describe('the idea: a favorable rating that the evidence does not back', () => {
  it('reaches the conclusion of the idea, in Spanish', () => {
    const r = analyzeText(example('payments.yaml'), { lang: 'es' });
    const audit = r.conclusions[0];
    assert.equal(audit?.verdict, 'unsupported');
    assert.equal(
      audit?.statement,
      'La evaluación de seguridad es insuficiente para respaldar una conclusión de bajo riesgo. La principal incertidumbre es la recuperación y la dependencia del servicio externo “Fraud scoring”.',
    );
  });

  it('says the same in English and points at the drivers', () => {
    const r = analyzeText(example('payments.yaml'));
    const audit = r.conclusions[0];
    assert.match(audit?.statement ?? '', /^The security assessment is insufficient to support a low-risk conclusion\. The main uncertainties are recovery and the dependency on the external service “Fraud scoring”\.$/);
    assert.equal(audit?.drivers[0]?.zone, 'checkout-api/recovery');
    assert.equal(audit?.drivers[1]?.zone, 'checkout-api->fraud-scoring');
    assert.ok((audit?.assurance ?? 1) < (audit?.required ?? 0));
  });

  it('ranks recovery of the checkout API as the most dangerous unknown', () => {
    const r = analyzeText(example('payments.yaml'));
    assert.equal(r.nullVectors[0]?.id, 'checkout-api/recovery');
    assert.equal(r.nullVectors[0]?.priority, 'critical');
    assert.deepEqual(r.nullVectors[0]?.conclusions, ['checkout-low-risk']);
  });

  it('is backed once the evidence exists, and compare shows what was closed', () => {
    const before = analyzeText(example('payments.yaml'));
    const after = analyzeText(example('payments-verified.yaml'));
    assert.equal(after.conclusions[0]?.verdict, 'supported');
    const cmp = compareReports(before, after);
    assert.ok(cmp.after.knowledge > cmp.before.knowledge + 30);
    assert.ok(cmp.closed.some((v) => v.id === 'checkout-api/recovery'));
    assert.equal(cmp.opened.length, 0);
    assert.equal(cmp.conclusions[0]?.before, 'unsupported');
    assert.equal(cmp.conclusions[0]?.after, 'supported');
  });

  it('the Spanish example contradicts both conclusions and keeps the accepted uncertainty out', () => {
    const r = analyzeText(example('clinica.yaml'), { lang: 'es' });
    assert.deepEqual(
      r.conclusions.map((c) => c.verdict),
      ['contradicted', 'contradicted'],
    );
    const accepted = r.nullVectors.find((v) => v.id === 'equipos-recepcion/patching');
    assert.equal(accepted?.accepted?.by, 'dirección de TI');
    assert.equal(r.warnings.length, 0);
  });
});

describe('knowledge map', () => {
  it('reports silent zones: expected aspects nobody mentioned', () => {
    const r = run('assets:\n  - { id: api, kind: service, owner: t, exposure: internet, criticality: high, dependencyMap: complete }\n');
    const c = cell(r, 'api', 'recovery');
    assert.equal(c?.state, 'not-evaluated');
    assert.equal(c?.silent, true);
    const f = r.findings.find((x) => x.id === 'unevaluated-aspect:api/recovery');
    assert.match(f?.title ?? '', /Nobody evaluated recovery of “api” — and nothing says so/);
  });

  it('downgrades stale evidence one level', () => {
    const r = run('assets:\n  - id: db\n    kind: datastore\n    aspects:\n      encryption: { state: verified, date: 2024-01-01 }\n');
    const c = cell(r, 'db', 'encryption');
    assert.equal(c?.state, 'observed');
    assert.equal(c?.stale, true);
    assert.ok(has(r, 'stale-evidence:db/encryption'));
  });

  it('marks evidence that disagrees as contradictory and the claim as contradicted', () => {
    const r = run(`
assets:
  - id: api
    kind: service
    aspects:
      authorization:
        - { state: verified, result: pass, source: pentest }
        - { state: observed, result: fail, source: incident }
conclusions:
  - { claim: api is secure, about: api, level: secure }
`);
    assert.equal(cell(r, 'api', 'authorization')?.state, 'contradictory');
    assert.ok(has(r, 'contradictory-evidence:api/authorization'));
    assert.equal(r.conclusions[0]?.verdict, 'contradicted');
    assert.ok(has(r, 'contradicted-conclusion:api-is-secure'));
  });

  it('separates known weaknesses from uncertainty', () => {
    const r = run('assets:\n  - id: db\n    kind: datastore\n    aspects:\n      authorization: { state: verified, result: fail, note: everyone sees everything }\n');
    assert.equal(r.knownWeaknesses.length, 1);
    assert.equal(r.knownWeaknesses[0]?.zone, 'db/authorization');
    const m = r.map[0];
    assert.ok(m && m.assurance < m.knowledge);
    assert.ok(!r.nullVectors.some((v) => v.id === 'db/authorization'));
  });

  it('derives evidence from controls: untested is inferred, tested is verified', () => {
    const r = run(`
assets: [{ id: db, kind: datastore }, { id: db2, kind: datastore }]
controls:
  - { id: backup, protects: [db], aspect: recovery, tested: never }
  - { id: backup2, protects: [db2], aspect: recovery, tested: 2026-10-01, result: pass }
`);
    assert.equal(cell(r, 'db', 'recovery')?.state, 'inferred');
    assert.equal(cell(r, 'db2', 'recovery')?.state, 'verified');
    assert.ok(has(r, 'untested-control:backup'));
    assert.ok(!has(r, 'untested-control:backup2'));
  });

  it('derives coverage from tested security behaviors', () => {
    const r = run(`
assets: [{ id: api, kind: service }]
behaviors:
  - { id: b1, asset: api, aspect: authorization, tests: [t1] }
  - { id: b2, asset: api, aspect: authorization, tests: [] }
`);
    const c = cell(r, 'api', 'authorization');
    assert.equal(c?.state, 'verified');
    assert.equal(c?.coverage, 0.5);
    assert.ok(has(r, 'untested-behavior:b2'));
    assert.ok(has(r, 'partial-coverage:api/authorization'));
  });
});

describe('telemetry and detection', () => {
  const yaml = `
assets:
  - { id: api, kind: service, owner: t, alerts: 0 }
  - { id: db, kind: datastore, owner: t }
telemetry:
  - { id: logs, covers: [api], aspects: [authentication], retention: 14 }
detections:
  - { id: r1, source: logs, covers: [api, db], tested: never }
  - { id: r2, source: nowhere, covers: [api], tested: 2026-11-01, routesTo: soc }
`;
  it('finds assets without telemetry, short retention and logs that miss events', () => {
    const r = run(yaml);
    assert.ok(has(r, 'no-telemetry:db'));
    assert.ok(!has(r, 'no-telemetry:api'));
    assert.ok(has(r, 'short-retention:logs'));
    assert.ok(has(r, 'unlogged-aspect:api'));
  });

  it('does not read silence as safety', () => {
    const r = run(yaml.replace('tested: 2026-11-01, routesTo: soc', 'tested: never, routesTo: soc'));
    assert.ok(has(r, 'quiet-but-blind:api'));
    const ok = run(yaml);
    assert.ok(!has(ok, 'quiet-but-blind:api'), 'a tested rule covers api');
  });

  it('finds rules that were never tested, cannot see, or alert nobody', () => {
    const r = run(yaml);
    assert.ok(has(r, 'untested-detection:r1'));
    assert.ok(has(r, 'alert-without-destination:r1'));
    assert.ok(has(r, 'detection-without-source:r1'), 'logs does not cover db');
    assert.ok(has(r, 'detection-without-source:r2'), 'nowhere is not described');
  });
});

describe('dependencies and inventory', () => {
  const base = (dep: string): string => `
assets:
  - id: api
    kind: service
    criticality: critical
    exposure: internet
    dependencyMap: complete
    dependsOn: [{ id: ${dep}, critical: true }]
    aspects: { configuration: verified, authentication: verified, authorization: verified, secrets: verified, encryption: verified, dependencies: verified, patching: verified, network: verified, logging: verified, detection: verified, recovery: verified }
  - id: known
    kind: external
    aspects: { vendor: verified, authentication: verified, encryption: verified, logging: verified, recovery: verified }
  - id: unknown-vendor
    kind: external
`;
  it('lowers the assurance of an asset that relies on something nobody assessed', () => {
    const good = run(base('known'));
    const bad = run(base('unknown-vendor'));
    const a = (r: Report): number => r.map.find((m) => m.asset.id === 'api')?.assurance ?? 0;
    assert.equal(a(good), 1);
    assert.ok(a(bad) <= 0.76 && a(bad) >= 0.74, `got ${a(bad)}`);
    assert.ok(has(bad, 'unassessed-dependency:api->unknown-vendor'));
  });

  it('handles dependency cycles', () => {
    const r = run('assets:\n  - { id: a, dependsOn: [b] }\n  - { id: b, dependsOn: [c] }\n  - { id: c, dependsOn: [a] }\n');
    assert.equal(r.map.length, 3);
  });

  it('reports unidentified assets, owners, classification and unknown dependency maps', () => {
    const r = run('assets:\n  - { id: api, kind: service, dependsOn: [{ id: ghost, known: partial }] }\n  - { id: db, kind: datastore, owner: t, exposure: internal, criticality: low }\n');
    assert.ok(has(r, 'unidentified-asset:ghost'));
    assert.ok(r.nullVectors.some((v) => v.id === 'ghost' && v.kind === 'asset'));
    assert.ok(has(r, 'asset-without-owner:api'));
    assert.ok(has(r, 'unclassified-asset:api'));
    assert.ok(!has(r, 'unclassified-asset:db'));
    assert.ok(has(r, 'unknown-dependency-map:api'), 'services default to an unknown map');
    assert.ok(!has(r, 'unknown-dependency-map:db'), 'data stores default to a complete map');
    assert.ok(has(r, 'uncertain-relation:api->ghost'));
  });
});

describe('prioritization', () => {
  it('weighs impact: the same unknown matters more on a critical internet-facing asset', () => {
    const r = run(`
assets:
  - { id: crown, kind: service, exposure: internet, criticality: critical, data: [card] }
  - { id: side, kind: service, exposure: isolated, criticality: low }
`);
    const s = (id: string): number => r.nullVectors.find((v) => v.id === id)?.score ?? 0;
    assert.ok(s('crown/recovery') > s('side/recovery') * 3);
  });

  it('raises zones that an unbacked conclusion rests on', () => {
    const yaml = 'assets:\n  - { id: a, kind: service, exposure: internal, criticality: medium }\n';
    const without = run(yaml).nullVectors.find((v) => v.id === 'a/recovery')?.score ?? 0;
    const withClaim = run(`${yaml}conclusions:\n  - { claim: a is fine, about: a }\n`).nullVectors.find((v) => v.id === 'a/recovery')?.score ?? 0;
    assert.ok(withClaim > without);
  });

  it('suggests verifications that remove uncertainty and back conclusions', () => {
    const r = analyzeText(example('payments.yaml'));
    assert.ok(r.nextSteps.length > 0);
    for (let i = 1; i < r.nextSteps.length; i++) assert.ok((r.nextSteps[i - 1]?.value ?? 0) >= (r.nextSteps[i]?.value ?? 0));
    const recovery = r.nextSteps.find((s) => s.zone === 'checkout-api/recovery');
    assert.ok(recovery && (recovery.conclusions[0]?.after ?? 0) > (recovery.conclusions[0]?.before ?? 1));
  });

  it('excludes accepted uncertainty from thresholds and warns when an acceptance expires', () => {
    const yaml = 'assets:\n  - { id: a, kind: service, exposure: internet, criticality: critical }\naccepted:\n  - { target: a/recovery, reason: known, until: UNTIL }\n';
    const ok = run(yaml.replace('UNTIL', '2027-01-01'));
    assert.ok(ok.nullVectors.find((v) => v.id === 'a/recovery')?.accepted);
    const expired = run(yaml.replace('UNTIL', '2026-01-01'));
    assert.ok(!expired.nullVectors.find((v) => v.id === 'a/recovery')?.accepted);
    assert.ok(expired.warnings.some((w) => /expired/.test(w)));
    assert.ok(atOrAbove(ok, 'critical').vectors < atOrAbove(expired, 'critical').vectors);
  });
});

describe('engine', () => {
  it('runs plugins and survives a detector that throws', () => {
    const plugin: NullVectorPlugin = {
      name: 'test',
      detectors: [
        { id: 'always', category: 'evidence', summary: { en: 'x', es: 'x' }, detect: () => [{ key: 'k', severity: 'low', title: 't', explanation: 'e', suggestion: 's' }] },
        {
          id: 'boom',
          category: 'evidence',
          summary: { en: 'x', es: 'x' },
          detect: () => {
            throw new Error('kaboom');
          },
        },
      ],
    };
    const r = run('assets: [{ id: a }]\n', 'en', { plugins: [plugin] });
    assert.ok(has(r, 'always:k'));
    assert.ok(r.warnings.some((w) => /boom failed: kaboom/.test(w)));
  });

  it('filters detectors by category', () => {
    const r = run('assets: [{ id: a, kind: service }]\n', 'en', { categories: ['inventory'] });
    assert.ok(r.findings.length > 0);
    assert.ok(r.findings.every((f) => f.category === 'inventory'));
  });

  it('is deterministic and uses the assessment date', () => {
    const { model } = loadModel(example('clinica.yaml'), 'clinica.yaml');
    const a = JSON.stringify(analyze(model, { lang: 'es' }));
    const b = JSON.stringify(analyze(model, { lang: 'es' }));
    assert.equal(a, b);
    assert.equal(JSON.parse(a).asOf, '2026-11-25');
    assert.throws(() => analyze(model, { asOf: '2026-13-45' }), /Invalid assessment date/);
  });

  it('has unique detector ids with summaries in both languages', () => {
    const seen = new Set<string>();
    for (const d of BUILT_IN_DETECTORS) {
      assert.ok(!seen.has(d.id), d.id);
      seen.add(d.id);
      assert.ok(d.summary.en && d.summary.es, d.id);
    }
    assert.ok(BUILT_IN_DETECTORS.length >= 25);
  });
});
