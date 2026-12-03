import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadModel, ModelError, parseYaml } from '@null-vector/core';

const load = (yaml: string) => loadModel(yaml, 'm.yaml');

describe('YAML reader', () => {
  it('keeps dates as text and reads flow collections', () => {
    const { value } = parseYaml('a: 2026-11-20\nb: [x, y]\nc: { d: 1, e: "40%" }\n');
    assert.deepEqual(value, { a: '2026-11-20', b: ['x', 'y'], c: { d: 1, e: '40%' } });
  });

  it('records the line of every key', () => {
    const { lines } = parseYaml('assets:\n  - id: a\n    kind: service\n');
    assert.equal(lines.get('assets[0].kind'), 3);
  });

  it('rejects prototype keys', () => {
    assert.throws(() => parseYaml('__proto__: { polluted: true }\n'), ModelError);
  });

  it('does not support anchors and aliases', () => {
    assert.throws(() => parseYaml('a: &x 1\nb: *x\n'), ModelError);
  });
});

describe('model reader', () => {
  it('accepts Spanish words for kinds, exposure, criticality, aspects and states', () => {
    const { model } = load(`
assets:
  - id: api
    kind: servicio
    exposure: publico
    criticality: critica
    aspects:
      recuperación: no evaluada
      autorización: { state: comprobada parcialmente }
      registros: observada
`);
    const a = model.assets[0];
    assert.ok(a);
    assert.equal(a.kind, 'service');
    assert.equal(a.exposure, 'internet');
    assert.equal(a.criticality, 'critical');
    const byAspect = Object.fromEntries(a.aspects.map((d) => [d.aspect, d.evidence[0]]));
    assert.equal(byAspect.recovery?.state, 'not-evaluated');
    assert.equal(byAspect.authorization?.state, 'verified');
    assert.equal(byAspect.authorization?.coverage, 0.5);
    assert.equal(byAspect.logging?.state, 'observed');
  });

  it('reads coverage as a share, a percentage, a number or a fraction', () => {
    const { model } = load(`
assets:
  - id: a
    aspects:
      configuration: { state: verified, coverage: 0.4 }
      authentication: { state: verified, coverage: "40%" }
      authorization: { state: verified, coverage: 40 }
      logging: { state: verified, coverage: 4/10 }
`);
    for (const d of model.assets[0]?.aspects ?? []) assert.equal(d.evidence[0]?.coverage, 0.4, d.aspect);
  });

  it('reports unknown words with a hint and the line', () => {
    try {
      load('assets:\n  - id: a\n    aspects:\n      recovery: verifed\n');
      assert.fail('expected an error');
    } catch (error) {
      assert.ok(error instanceof ModelError);
      assert.match(error.message, /line 4/);
      assert.match(error.message, /did you mean "verified"/);
    }
  });

  it('rejects duplicate ids and empty models', () => {
    assert.throws(() => load('assets:\n  - id: a\n  - id: a\n'), /Duplicate asset id "a"/);
    assert.throws(() => load('system: x\n'), /no "assets"/);
  });

  it('adds referenced assets that are not in the inventory as unidentified', () => {
    const { model } = load(`
assets:
  - id: api
    dependsOn: [{ id: ledger, critical: true }]
controls:
  - { id: c1, protects: [backup-host], aspect: recovery }
`);
    const ledger = model.assets.find((a) => a.id === 'ledger');
    const host = model.assets.find((a) => a.id === 'backup-host');
    assert.equal(ledger?.unidentified, true);
    assert.deepEqual(ledger?.referencedBy, ['api']);
    assert.equal(host?.referencedBy[0], 'c1');
  });

  it('warns about unknown fields and custom aspects', () => {
    const { warnings } = load('assets:\n  - id: a\n    ownr: me\n    aspects:\n      fuzzing: verified\n');
    assert.ok(warnings.some((w) => /Unknown field "ownr".*did you mean "owner"/.test(w)));
    assert.ok(warnings.some((w) => /Custom aspect "fuzzing"/.test(w)));
  });

  it('distinguishes a dependency map from a list of dependencies', () => {
    const { model } = load('assets:\n  - id: a\n    dependencies: incomplete\n  - id: b\n    dependencies: [a]\n');
    assert.equal(model.assets[0]?.dependencyMap, 'partial');
    assert.equal(model.assets[0]?.declared.dependencyMap, true);
    assert.equal(model.assets[1]?.dependsOn[0]?.to, 'a');
  });

  it('reads tests as never or as a date', () => {
    const { model } = load(`
assets: [{ id: a }]
controls:
  - { id: c1, protects: [a], aspect: recovery, tested: never }
  - { id: c2, protects: [a], aspect: recovery, tested: 2026-01-02 }
`);
    assert.equal(model.controls[0]?.tested, false);
    assert.equal(model.controls[1]?.tested, true);
    assert.equal(model.controls[1]?.testedOn, '2026-01-02');
  });

  it('gives conclusions the bar of their level and needs "about"', () => {
    const { model } = load('assets: [{ id: a }]\nconclusions:\n  - { claim: A is fine, about: a, level: aceptable }\n  - { claim: B, about: a, requires: 90% }\n');
    assert.equal(model.conclusions[0]?.level, 'acceptable');
    assert.equal(model.conclusions[0]?.requires, 0.6);
    assert.equal(model.conclusions[1]?.requires, 0.9);
    assert.throws(() => load('assets: [{ id: a }]\nconclusions:\n  - { claim: x }\n'), /needs "about"/);
  });

  it('requires a reason to accept uncertainty and normalizes Spanish aspect names in targets', () => {
    assert.throws(() => load('assets: [{ id: a }]\naccepted:\n  - { target: a/recovery }\n'), /needs a "reason"/);
    const { model } = load('assets: [{ id: a }]\naccepted:\n  - { target: a/recuperación, reason: lo sabemos }\n');
    assert.equal(model.accepted[0]?.target, 'a/recovery');
  });

  it('strips control characters from text', () => {
    const { model } = load('assets:\n  - id: a\n    name: "Evil\\u001b[31m name"\n');
    assert.equal(model.assets[0]?.name.includes('\u001b'), false);
  });
});
