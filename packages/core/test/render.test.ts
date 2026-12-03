import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { analyzeText, mapToText, toHtml, toMarkdown, toSarif, toText } from '@null-vector/core';

const example = (name: string): string => readFileSync(new URL(`../../../examples/${name}`, import.meta.url), 'utf8');

const HOSTILE = `
system: "<script>alert(1)</script>"
assets:
  - id: api
    name: "<img src=x onerror=alert(1)>"
    owner: "[click](javascript:alert(1))"
    kind: service
    aspects:
      recovery: { state: not-evaluated, note: "<svg onload=alert(1)>" }
conclusions:
  - claim: "</title><script>steal()</script>"
    about: api
`;

describe('renderers', () => {
  const hostile = analyzeText(HOSTILE, { asOf: '2026-11-20' });

  it('HTML escapes every string, forbids scripts and loads nothing external', () => {
    const html = toHtml(hostile);
    assert.ok(!/<script/i.test(html));
    assert.ok(!/<img/i.test(html));
    assert.ok(!/<svg onload/i.test(html));
    // The payload is still there, but only as inert, escaped text.
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"/);
    assert.ok(!/(src|href)="https?:/i.test(html));
    assert.match(html, /&lt;script&gt;/);
  });

  it('Markdown escapes links, images and HTML', () => {
    const md = toMarkdown(hostile);
    assert.ok(!md.includes('<script>'));
    assert.ok(!md.includes('[click](javascript'));
    assert.match(md, /\\<script\\>/);
  });

  it('SARIF has rules for the findings and points at model lines', () => {
    const r = analyzeText(example('payments.yaml'), { file: 'examples/payments.yaml' });
    const sarif = toSarif(r) as { version: string; runs: { tool: { driver: { rules: { id: string }[] } }; results: { ruleId: string; locations: { physicalLocation: { region?: { startLine: number } } }[] }[] }[] };
    assert.equal(sarif.version, '2.1.0');
    const run = sarif.runs[0];
    assert.ok(run && run.results.length > 0);
    const rules = new Set(run.tool.driver.rules.map((x) => x.id));
    for (const res of run.results) assert.ok(rules.has(res.ruleId), res.ruleId);
    assert.ok(run.results.some((res) => (res.locations[0]?.physicalLocation.region?.startLine ?? 0) > 0));
  });

  it('text has no ANSI codes unless asked, and shows the map legend', () => {
    const r = analyzeText(example('payments.yaml'));
    const plain = toText(r);
    assert.ok(!plain.includes('\x1b['));
    assert.match(plain, /KNOWLEDGE MAP/);
    assert.match(plain, /Legend: ● verified/);
    assert.ok(toText(r, { color: true }).includes('\x1b['));
    assert.match(mapToText(r), /Checkout API/);
  });

  it('speaks Spanish', () => {
    const r = analyzeText(example('clinica.yaml'), { lang: 'es' });
    const text = toText(r);
    assert.match(text, /MAPA DE CONOCIMIENTO/);
    assert.match(text, /VECTORES NULOS/);
    assert.match(text, /\d+ críticos/);
    assert.match(toHtml(r), /<html lang="es">/);
  });

  it('never lets model text drive the terminal', () => {
    const r = analyzeText('assets:\n  - id: a\n    name: "x\\u001b]0;pwned\\u0007y"\n', { asOf: '2026-11-20' });
    assert.ok(!toText(r).includes('\u001b]'));
  });
});
