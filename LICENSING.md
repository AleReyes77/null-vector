# Licensing

NULL VECTOR follows an **open core** model.

| Part | Where | License |
| --- | --- | --- |
| Engine, knowledge map, conclusion audit, prioritization, 28 detectors, YAML reader, renderers, CLI, examples (this repository) | Public | [AGPL-3.0-or-later](LICENSE) |
| Premium plugins (evidence importers from scanners, SIEM, cloud inventories and ticketing; continuous freshness tracking; attack-path correlation; team history and hosted service) | Private repository | Commercial, all rights reserved |
| Name and logo "NULL VECTOR" | — | Not licensed, see [TRADEMARKS.md](TRADEMARKS.md) |

## What the AGPL means for you

- **Evaluate, learn, use internally, run it in your CI:** allowed, free of charge.
- **Modify it:** allowed. If you distribute your modified version, or **let people use it over a network**
  (for example as a hosted assessment service), you must publish the full source code of your version under the
  AGPL.
- **Sell it as a closed product or a competing SaaS without publishing your changes:** not allowed under the AGPL.
  You need a commercial license.

## Commercial license

A commercial license removes the AGPL obligations (closed-source embedding, private SaaS, OEM) and gives access to
the premium plugins. To ask for one, open a
[licensing request](https://github.com/AleReyes77/null-vector/issues/new?template=licensing.yml).
Do not put personal or company data in the public issue; the conversation continues privately.

Dual licensing is possible because every contributor signs the [Contributor License Agreement](CLA.md).

## Third-party code

NULL VECTOR has **zero runtime dependencies** (it reads YAML with its own parser). Development tools (TypeScript,
Node.js type definitions) are used only to build and are not distributed with the program.
