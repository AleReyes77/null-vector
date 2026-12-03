# Security policy

## Reporting a vulnerability

**Do not open a public issue for security problems.** Use GitHub's private reporting:
[Report a vulnerability](https://github.com/AleReyes77/null-vector/security/advisories/new).

Include the affected version, steps to reproduce and the expected impact. You will get a first answer within
5 working days. Fixes are released as soon as possible and credited to the reporter unless you prefer otherwise.

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | ✅ |

## Your assessments are sensitive

A NULL VECTOR model lists **what an organization does not know about its own security**: unmonitored assets,
untested backups, rules that never fired. That is a map for an attacker. Keep real models in private
repositories; `null-vector-report.*`, `*.sarif`, `reports/` and `assessments/` are git-ignored here so they are
not committed by accident.

## Threat model

NULL VECTOR reads **models written by people** — sometimes merged from other teams, tickets or vendor
questionnaires — and turns them into reports that other people open. A model file is treated as untrusted input.

| Risk | Protection |
| --- | --- |
| A model injects markup or script into the HTML report | Every string is HTML-escaped; the report contains no `<script>` at all and declares `Content-Security-Policy: default-src 'none'`. A test feeds `<script>`, `onerror=` and `onload=` payloads through names, notes and claims on every build. |
| A model injects escape sequences into the terminal | Control characters (C0/C1, including ESC) are stripped from every string when the model is read. |
| A model injects links or markup into Markdown (PR comments) | Markdown control characters are escaped. |
| A crafted YAML file exhausts memory or the CPU | The reader is bounded (file size, nesting depth, number of values, assets, evidence per aspect); anchors and aliases — the usual "billion laughs" vector — are not supported. The "verify next" simulation is capped. |
| Prototype pollution through keys such as `__proto__` | Those keys are rejected by the YAML reader; the model is normalized into fresh objects and unknown fields are ignored with a warning. |
| A report overwrites the model | `--out` refuses to write onto the analyzed model; `init` refuses to overwrite files without `--force`; files are created atomically. |
| Plugins | Plugins are code and run with your permissions. Only load plugins you trust; a detector that throws or returns malformed findings never breaks an analysis. |

The engine never opens network connections, never executes anything from the model and has zero runtime
dependencies.

## How the repository protects itself

- **No secrets in the repository.** `npm run scan:secrets` runs locally and in CI; TruffleHog scans every push and
  the full history; GitHub secret scanning with push protection is enabled.
- **Open-core boundary.** `npm run scan:open-core` fails if private or premium code is tracked here.
- **Dependencies:** zero runtime dependencies; Dependabot keeps development tools and GitHub Actions up to date.
- **Static analysis:** CodeQL (`security-extended`) runs on every push, every pull request and weekly.
- **Pinned actions:** every GitHub Action is pinned to a full commit SHA; workflows use least-privilege permissions.
- **Signed commits:** commits on `main` are cryptographically signed and show as Verified; force-pushes and branch
  deletion are blocked.
