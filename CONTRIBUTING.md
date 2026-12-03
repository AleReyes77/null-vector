# Contributing to NULL VECTOR

Thanks for helping make security assessments honest about what they do not know. Issues and pull requests are
welcome in English or Spanish.

## Before you start

1. **Sign the CLA.** On your first pull request a bot asks you to sign the [Contributor License Agreement](CLA.md)
   by posting a comment. Pull requests cannot be merged without it. The CLA keeps the open core and the commercial
   license compatible; you keep the copyright of your work.
2. **Sign your commits.** `main` only accepts signed commits. The simplest way is SSH signing:

   ```bash
   git config gpg.format ssh
   git config user.signingkey ~/.ssh/id_ed25519.pub
   git config commit.gpgsign true
   ```

   Then add the same public key to GitHub as a **Signing key** (Settings → SSH and GPG keys).
3. **Never commit real assessments.** A model of a real system lists what its owners do not know about its
   security. Use fictional examples. `npm run scan:secrets` must pass.

## Development

```bash
npm ci
npm run build          # TypeScript project references → packages/*/dist
npm test               # node:test, no extra tools
npm run check          # build + type-check + tests + secret scan + open-core boundary (run before every push)
npm run demo           # analyze examples/payments.yaml
npm run demo:es        # the Spanish example
```

## Guidelines

- The engine (`packages/core`) must stay **dependency-free** and must not use Node-only APIs: it also runs in
  browsers.
- **Uncertainty is not risk.** A zone that is known to fail is a *known weakness*, not a null vector. Keep the two
  apart: NULL VECTOR's job is to say what is not known.
- **Every finding explains itself**: what is unknown, why it matters for this asset and how to verify it. A
  detector that cannot say how to reduce the uncertainty should not report it.
- **Prefer fewer, truer findings.** When two detectors would report the same unknown, one must step aside (see
  how `unevaluated-aspect` leaves logging and detection to `no-telemetry` when there is no telemetry at all).
- Finding ids (`detector:key`) and zone ids (`asset/aspect`) are part of the public contract (teams use them in
  `accepted:`). Do not change them casually.
- New detectors need a test with a minimal model that proves the unknown is found — and one that proves it is
  quiet once the evidence exists.
- User-facing text exists in English and Spanish.

## Plugins

Rules specific to a domain or a regulation often belong in a plugin instead of the core. See
[docs/OPEN-CORE.md](docs/OPEN-CORE.md) and [examples/plugins/regulated-data.mjs](examples/plugins/regulated-data.mjs).
