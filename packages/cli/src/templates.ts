// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/** Starter models written by `null-vector init`. */

export const TEMPLATE_EN = `# NULL VECTOR assessment model.
# Describe what you assessed and HOW you know it. NULL VECTOR maps what is known, what is not,
# and ranks the unknowns by what they could cost.  Docs: docs/MODEL-FORMAT.md
#
# Knowledge states: verified · observed · inferred · unknown · not-evaluated · contradictory
# (Spanish works too: verificada · observada · inferida · desconocida · no evaluada · contradictoria)

system: My system
assessed: ${'{{today}}'}            # the date the assessment refers to

assets:
  - id: web-api
    name: Web API
    kind: service                 # service · datastore · external · identity · network · pipeline · queue · endpoint
    owner: platform-team
    exposure: internet            # internet · partner · internal · isolated
    criticality: high             # critical · high · medium · low
    data: [personal]
    dependsOn:
      - { id: main-db, critical: true }
      - payment-provider
    dependencyMap: partial        # complete · partial · unknown
    aspects:
      configuration: { state: verified, source: config-review, date: ${'{{today}}'} }
      authentication: { state: verified, source: pentest }
      authorization: { state: verified, coverage: 40%, note: only admin and user roles tested }
      logging: observed
      recovery: not-evaluated
      # Aspects you do not mention are "silent": NULL VECTOR reports them too.

  - id: main-db
    name: Main database
    kind: datastore
    owner: platform-team
    exposure: internal
    criticality: critical
    data: [personal]
    aspects:
      encryption: verified
      recovery: { state: inferred, note: backups exist but were never restored }

  - id: payment-provider
    kind: external
    owner: finance
    exposure: internet
    criticality: high
    aspects:
      vendor: unknown

telemetry:
  - id: app-logs
    covers: [web-api]
    aspects: [authentication]
    retention: 30

detections:
  - id: brute-force
    source: app-logs
    covers: [web-api]
    tested: never
    routesTo: on-call

controls:
  - id: daily-backup
    protects: [main-db]
    aspect: recovery
    tested: never

conclusions:
  - claim: The web API is low risk
    about: web-api
    level: low-risk
`;

export const TEMPLATE_ES = `# Modelo de evaluación de NULL VECTOR.
# Describe qué evaluaste y CÓMO lo sabes. NULL VECTOR traza un mapa de lo que se sabe y lo que no,
# y ordena lo desconocido según lo que podría costar.  Documentación: docs/MODEL-FORMAT.md
#
# Estados: verificada · observada · inferida · desconocida · no evaluada · contradictoria
# (también en inglés: verified · observed · inferred · unknown · not-evaluated · contradictory)

system: Mi sistema
assessed: ${'{{today}}'}            # fecha a la que se refiere la evaluación

assets:
  - id: api-web
    name: API web
    kind: servicio                # servicio · base-de-datos · externo · identidad · red · pipeline · cola · equipo
    owner: equipo-plataforma
    exposure: publico             # publico · socios · interno · aislado
    criticality: alta             # critica · alta · media · baja
    data: [personal]
    dependsOn:
      - { id: base-principal, critical: true }
      - pasarela-pagos
    dependencyMap: parcial        # completo · parcial · desconocido
    aspects:
      configuración: { state: verificada, source: revision-config, date: ${'{{today}}'} }
      autenticación: { state: verificada, source: pentest }
      autorización: { state: comprobada parcialmente, coverage: 40%, note: solo se probaron los roles admin y usuario }
      registros: observada
      recuperación: no evaluada
      # Los aspectos que no menciones son "silenciosos": NULL VECTOR también los reporta.

  - id: base-principal
    name: Base de datos principal
    kind: base-de-datos
    owner: equipo-plataforma
    exposure: interno
    criticality: critica
    data: [personal]
    aspects:
      cifrado: verificada
      recuperación: { state: inferida, note: hay respaldos pero nunca se restauraron }

  - id: pasarela-pagos
    name: Pasarela de pagos
    kind: externo
    owner: finanzas
    exposure: publico
    criticality: alta
    aspects:
      proveedor: desconocida

telemetry:
  - id: registros-app
    covers: [api-web]
    aspects: [autenticación]
    retention: 30

detections:
  - id: fuerza-bruta
    source: registros-app
    covers: [api-web]
    tested: nunca
    routesTo: guardia

controls:
  - id: respaldo-diario
    protects: [base-principal]
    aspect: recuperación
    tested: nunca

conclusions:
  - claim: La API web es de bajo riesgo
    about: api-web
    level: bajo riesgo
`;
