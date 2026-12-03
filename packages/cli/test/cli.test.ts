import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { run } from '@null-vector/cli';

const root = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), 'null-vector-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

async function cli(args: string[], cwd = root, env: Record<string, string> = {}): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, {
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
    env,
    cwd,
    isTTY: false,
    columns: 100,
  });
  return { code, out, err };
}

describe('null-vector CLI', () => {
  it('analyze prints the knowledge map, conclusions and null vectors', async () => {
    const r = await cli(['analyze', 'examples/payments.yaml']);
    assert.equal(r.code, 0);
    assert.match(r.out, /Security knowledge/);
    assert.match(r.out, /UNSUPPORTED/);
    assert.match(r.out, /Checkout API › Recovery/);
  });

  it('analyze in Spanish', async () => {
    const r = await cli(['analyze', 'examples/clinica.yaml', '--lang', 'es', '--limit', '3']);
    assert.equal(r.code, 0);
    assert.match(r.out, /CONTRADICHA/);
    assert.match(r.out, /Conocimiento de seguridad/);
  });

  it('writes JSON and HTML reports, never over the model', async () => {
    const json = await cli(['analyze', 'examples/payments.yaml', '--format', 'json']);
    assert.equal(JSON.parse(json.out).conclusions[0].verdict, 'unsupported');
    const out = join(tmp, 'report.html');
    const html = await cli(['analyze', 'examples/payments.yaml', '--out', out]);
    assert.equal(html.code, 0);
    assert.match(readFileSync(out, 'utf8'), /<!DOCTYPE html>/);
    const model = join(tmp, 'model.yaml');
    writeFileSync(model, readFileSync(join(root, 'examples/payments.yaml')));
    const refused = await cli(['analyze', model, '--out', model, '--format', 'json']);
    assert.equal(refused.code, 2);
    assert.match(refused.err, /Refusing to overwrite the model/);
  });

  it('--fail-on turns null vectors into an exit code', async () => {
    assert.equal((await cli(['analyze', 'examples/payments.yaml', '--fail-on', 'critical'])).code, 1);
    assert.equal((await cli(['analyze', 'examples/payments-verified.yaml', '--fail-on', 'high'])).code, 0);
    assert.equal((await cli(['analyze', 'examples/payments.yaml', '--fail-on', 'severe'])).code, 2);
  });

  it('audit fails when a conclusion is not backed', async () => {
    const bad = await cli(['audit', 'examples/payments.yaml']);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /What explains the gap/);
    const good = await cli(['audit', 'examples/payments-verified.yaml']);
    assert.equal(good.code, 0);
    assert.match(good.out, /SUPPORTED/);
  });

  it('next, map and compare', async () => {
    const next = await cli(['next', 'examples/payments.yaml', '--limit', '3']);
    assert.equal(next.code, 0);
    assert.match(next.out, /VERIFY NEXT/);
    const map = await cli(['map', 'examples/clinica.yaml', '--lang', 'es']);
    assert.match(map.out, /Leyenda/);
    const cmp = await cli(['compare', 'examples/payments.yaml', 'examples/payments-verified.yaml']);
    assert.equal(cmp.code, 0);
    assert.match(cmp.out, /UNSUPPORTED 60% → SUPPORTED/);
    const md = await cli(['compare', 'examples/payments.yaml', 'examples/payments-verified.yaml', '--format', 'md']);
    assert.match(md.out, /\| Security knowledge \|/);
  });

  it('validate reports unidentified assets; model errors exit 2 with the line', async () => {
    const ok = await cli(['validate', 'examples/payments.yaml']);
    assert.equal(ok.code, 0);
    assert.match(ok.out, /Referenced but not inventoried: legacy-ledger/);
    const broken = join(tmp, 'broken.yaml');
    writeFileSync(broken, 'assets:\n  - id: a\n    kind: spaceship\n');
    const r = await cli(['validate', broken]);
    assert.equal(r.code, 2);
    assert.match(r.err, /line 3: Unknown asset kind "spaceship"/);
  });

  it('init writes a starter model that analyzes, and refuses to overwrite it', async () => {
    for (const lang of ['en', 'es']) {
      const file = join(tmp, `start-${lang}.yaml`);
      assert.equal((await cli(['init', file, '--lang', lang])).code, 0);
      assert.ok(existsSync(file));
      const r = await cli(['analyze', file, '--lang', lang]);
      assert.equal(r.code, 0, r.err);
      assert.equal((await cli(['init', file])).code, 2);
    }
  });

  it('explain lists detectors, one detector, states and scoring', async () => {
    assert.match((await cli(['explain'])).out, /quiet-but-blind/);
    assert.match((await cli(['explain', 'quiet-but-blind'])).out, /no alerts/);
    assert.match((await cli(['explain', 'states'])).out, /verified\s+100%/);
    assert.match((await cli(['explain', 'scoring', '--lang', 'es'])).out, /prioridad/);
  });

  it('loads plugins', async () => {
    const r = await cli(['analyze', 'examples/clinica.yaml', '--plugin', './examples/plugins/regulated-data.mjs', '--format', 'json']);
    assert.equal(r.code, 0, r.err);
    assert.ok(JSON.parse(r.out).findings.some((f: { detector: string }) => f.detector === 'regulated-data-needs-verification'));
  });

  it('usage errors exit 2', async () => {
    assert.equal((await cli(['analyze'])).code, 2);
    assert.equal((await cli(['frobnicate'])).code, 2);
    assert.equal((await cli(['analyze', 'examples/payments.yaml', '--as-of', 'yesterday'])).code, 2);
    assert.equal((await cli(['analyze', 'nope.yaml'])).code, 2);
    assert.match((await cli(['--version'])).out, /^\d+\.\d+\.\d+/);
  });
});
