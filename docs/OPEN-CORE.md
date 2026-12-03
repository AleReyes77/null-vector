# Open core and plugins

NULL VECTOR splits into two layers:

| Layer | Contents | Distribution |
| --- | --- | --- |
| **Open core** (this repository) | Model format and YAML reader, knowledge map, propagation, conclusion audit, null vector ranking, "verify next", 28 detectors, compare, renderers, CLI, plugin interface | Public, AGPL-3.0-or-later |
| **Premium** | Evidence importers (vulnerability scanners and SARIF, SBOM tools, SIEM rule inventories and their test results, cloud asset inventories, ticketing for accepted risks), continuous freshness tracking with alerts when evidence expires, correlation of null vectors with attack paths, team history and dashboards, hosted service | Private repository, commercial license |

Two mechanisms keep the valuable parts private without crippling the open version:

1. **Plugins.** Premium detectors and importers implement the same `NullVectorPlugin` interface as community
   plugins. They are installed privately (a private npm package or a local folder) and loaded with `--plugin` or
   `NULL_VECTOR_PLUGINS`.
2. **Server-side processing.** A hosted deployment runs the engine and the premium plugins on its own servers;
   clients only ever receive reports, never plugin code.

## Plugin interface

```js
// my-plugin.mjs
export default {
  name: 'my-plugin',
  version: '1.0.0',
  tier: 'community', // or 'premium'
  detectors: [
    {
      id: 'my-detector',
      category: 'evidence', // evidence | telemetry | inventory | detection | testing | dependency | control | conclusion
      summary: { en: 'One line in English.', es: 'Una línea en español.' },
      detect(ctx) {
        // ctx.model, ctx.map (assets with cells), ctx.conclusions, ctx.cell(asset, aspect), ctx.knowledge(asset),
        // ctx.severity(impact, weight, uncertainty), ctx.ageDays(date), ctx.t(en, es), ctx.lang
        return [
          {
            key: 'unique-inside-this-detector',
            severity: 'medium', // critical | high | medium | low
            title: ctx.t('…', '…'),
            explanation: ctx.t('…', '…'),
            suggestion: ctx.t('…', '…'),
            asset: 'checkout-api',
            aspect: 'logging',
            zone: 'checkout-api/logging', // attaches the finding to a null vector
            locations: [/* SourceRef from the model, e.g. cell.ref */],
          },
        ];
      },
    },
  ],
  transformReport(report, ctx) {
    return report; // enrich or reshape the final report
  },
};
```

A detector that throws, or returns malformed findings, never breaks an analysis: the problem is recorded in
`report.warnings`. See [examples/plugins/regulated-data.mjs](../examples/plugins/regulated-data.mjs).

## Loading plugins

```bash
null-vector analyze model.yaml --plugin ./examples/plugins/regulated-data.mjs
null-vector analyze model.yaml --plugin @my-company/null-vector-premium
NULL_VECTOR_PLUGINS=./a.mjs,./b.mjs null-vector analyze model.yaml
```

A plugin is code that runs with your permissions: only load plugins you trust.

## Keeping the private repository separate

- Private plugins live in their own repository; `plugins-private/` and `premium/` are git-ignored here as a safety
  net, and `npm run scan:open-core` (part of `npm run check` and CI) fails if such code — or a plugin marked
  `tier: 'premium'` copied into the open core — is ever tracked here.
- Never copy premium code into this repository: anything pushed here is public and AGPL-licensed.
- Premium code depends on `@null-vector/core` only through its public types and plugin interface.
