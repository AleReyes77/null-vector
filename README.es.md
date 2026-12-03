<p align="center"><img src="docs/assets/logo.svg" width="72" height="72" alt="Logotipo de NULL VECTOR"></p>

# NULL VECTOR

[![CI](https://github.com/AleReyes77/null-vector/actions/workflows/ci.yml/badge.svg)](https://github.com/AleReyes77/null-vector/actions/workflows/ci.yml)
[![CodeQL](https://github.com/AleReyes77/null-vector/actions/workflows/codeql.yml/badge.svg)](https://github.com/AleReyes77/null-vector/actions/workflows/codeql.yml)
[![Secret scan](https://github.com/AleReyes77/null-vector/actions/workflows/secret-scan.yml/badge.svg)](https://github.com/AleReyes77/null-vector/actions/workflows/secret-scan.yml)
[![Licencia: AGPL v3](https://img.shields.io/badge/licencia-AGPL--3.0--or--later-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A522.18-0b8a62)
![Dependencias en ejecución](https://img.shields.io/badge/dependencias-0-6250d6)

🇬🇧 [Read in English](README.md)

**Descubre las zonas donde el sistema de seguridad no sabe qué hacer, y las ordena según lo que podría costar no
saberlo.**

Los sistemas de seguridad producen alertas y resultados. Pero un servicio puede tener una calificación favorable
mientras nadie probó nunca su recuperación, la mitad de sus roles nunca se revisaron, sus registros no guardan los
eventos que importan y depende de un proveedor que nadie evaluó. Nada está en rojo, así que parece seguro.

**La ausencia de una alerta no es ausencia de riesgo.** NULL VECTOR no busca vulnerabilidades conocidas: busca lo
que la evaluación no sabe.

- No existe telemetría.
- Un activo no está identificado.
- Una regla de detección nunca fue evaluada.
- Un comportamiento no está cubierto por pruebas.
- Una relación de dependencia es desconocida.
- No se sabe si un control funciona.
- Una conclusión depende de información incompleta.

Describes qué se evaluó y **cómo se sabe**. NULL VECTOR construye un mapa de conocimiento e incertidumbre, audita
cada conclusión contra su evidencia y te dice qué incógnitas importan más y qué verificar primero.

```text
$ null-vector analyze examples/payments.yaml --lang es

Conocimiento de seguridad  47/100  █████████░░░░░░░░░░░  cuánto de lo que importa se sabe de verdad
Respaldo de seguridad      47/100  █████████░░░░░░░░░░░  cuánto se sabe que es seguro

CONCLUSIONES
✗ SIN RESPALDO  “Checkout API is low risk”  (calificación “A”, External security scorecard, Q4)
   Respaldo 60% de 80% requerido · conocimiento de seguridad 60%
   La evaluación de seguridad es insuficiente para respaldar una conclusión de bajo riesgo. La
   principal incertidumbre es la recuperación y la dependencia del servicio externo “Fraud scoring”.

MAPA DE CONOCIMIENTO
                      cfg authn authz secr encr deps patch net logs detect recov vendor conoc.
Checkout API     crit ●   ●     ●     ●    ●    ◐    ●     ●   ◐    ●      ·     ─       60%
Card vault       crit ●   ●     ◐     ●    ●    ─    ●     ●   ◐    ○      ○     ─       81%
Fraud scoring    high ─   ◐     ─     ─    ◐    ─    ─     ─   ·    ─      ·     ?       29%
legacy-ledger ⊘  high ·   ·     ·     ─    ─    ─    ─     ─   ·    ─      ·     ─        0%

VECTORES NULOS — donde no saber puede hacer más daño
  1  CRÍTICA  100  Checkout API › Recuperación  no evaluada
      Nunca se evaluó. Nota: no restore has ever been attempted.
      → Restaura desde el respaldo en un entorno limpio, mide el tiempo y compáralo con el objetivo
      de recuperación.
  …
```

## Cómo funciona

1. **Mapa de conocimiento**: cada aspecto de seguridad de cada activo recibe un estado —**verificada**,
   **observada**, **inferida**, **desconocida**, **no evaluada** o **contradictoria**— con su cobertura («6 de 10
   roles probados»). También cuenta la evidencia implícita: un control probado es evidencia verificada y uno sin
   probar, solo una inferencia; la telemetría es evidencia de registros; las pruebas de comportamientos de
   seguridad cubren una parte del aspecto. La evidencia vieja pierde un nivel. Los aspectos que importan para ese
   tipo de activo pero que nadie menciona son **silenciosos**: las incógnitas más peligrosas, porque ningún informe
   las mostrará.
2. **Propagación**: un activo es tan confiable como aquello de lo que depende. Los proveedores sin evaluar, los
   mapas de dependencias incompletos y los activos que se mencionan pero no están inventariados transmiten su
   incertidumbre a todo lo que depende de ellos.
3. **Auditoría de conclusiones**: «bajo riesgo», «calificación A», «cumple»: cada afirmación se compara con el
   respaldo que da su evidencia, y el veredicto nombra las incertidumbres que explican lo que falta.
4. **Vectores nulos**: cada zona se ordena por `impacto × importancia × incertidumbre`, y sube cuando una conclusión
   sin respaldo depende de ella, cuando la evidencia se contradice o cuando la zona es silenciosa.
   ([puntuación](docs/SCORING.md))
5. **Verificar a continuación**: el motor simula cada verificación y las ordena según cuánta incertidumbre de todo el
   sistema eliminan y cuánto acercan las conclusiones a estar respaldadas, por unidad de esfuerzo.

Las fallas conocidas se reportan aparte como **debilidades conocidas**: son riesgo, no incertidumbre.

<p align="center"><img src="docs/assets/report.png" width="860" alt="Informe HTML: dos indicadores de conocimiento y respaldo, una conclusión sin respaldo con sus causas, y el mapa de conocimiento donde lo sabido es sólido y lo desconocido es un vacío"></p>

## Inicio rápido

Requiere Node.js 22.18 o superior. Sin dependencias en ejecución.

```bash
git clone https://github.com/AleReyes77/null-vector.git
cd null-vector
npm ci && npm run build

node packages/cli/dist/main.js init mi-evaluacion.yaml --lang es   # modelo inicial comentado
node packages/cli/dist/main.js analyze mi-evaluacion.yaml --lang es
node packages/cli/dist/main.js analyze mi-evaluacion.yaml --lang es --out informe.html
```

Un modelo en pocas líneas (los valores pueden ir en español o en inglés):

```yaml
assessed: 2026-11-20
assets:
  - id: api-cobros
    kind: servicio
    exposure: publico
    criticality: critica
    dependsOn: [{ id: antifraude, critical: true }]
    aspects:
      autenticación: { state: verificada, source: pentest-2026, date: 2026-09-15 }
      autorización: { state: comprobada parcialmente, coverage: 6/10 }
      registros: { state: observada, coverage: 50% }
      recuperación: no evaluada
  - id: antifraude
    kind: externo
    aspects:
      proveedor: desconocida
conclusions:
  - claim: La API de cobros es de bajo riesgo
    about: api-cobros
    level: bajo riesgo
```

Referencia completa: [formato del modelo](docs/MODEL-FORMAT.md) (en inglés).

## Comandos

| Comando | Qué hace |
| --- | --- |
| `analyze <modelo>` | Informe completo (`--format text\|md\|json\|html\|sarif`, `--out`, `--lang en\|es`, `--as-of`, `--fail-on <prioridad>`, `--only <categorías>`, `--all`, `--verbose`). |
| `map <modelo>` | Solo el mapa de conocimiento. |
| `audit <modelo>` | Cada conclusión contra su evidencia; sale con 1 si alguna no tiene respaldo o está contradicha (`--strict`: también las débiles). |
| `next <modelo>` | Qué verificar a continuación: más incertidumbre eliminada por unidad de esfuerzo. |
| `compare <antes> <después>` | Conocimiento ganado y perdido, vectores nulos cerrados y nuevos, cambios de veredicto. |
| `validate <modelo>` | Solo revisa el modelo, con número de línea y sugerencias «¿quisiste decir…?». |
| `init [archivo]` | Escribe un modelo inicial comentado (`--lang es` en español). |
| `explain [detector\|states\|scoring]` | Qué busca cada uno de los 28 detectores y cómo se calculan las puntuaciones. |

Códigos de salida: `0` bien · `1` se alcanzó el umbral o una conclusión no tiene respaldo · `2` error de uso o del
modelo.

## En CI

Guarda el modelo junto al código (en un repositorio **privado**: describe lo que no sabes de tu propia seguridad) y
deja que el pipeline te avise cuando una conclusión pierde respaldo o la evidencia vence:

```bash
null-vector audit seguridad/evaluacion.yaml --lang es
null-vector analyze seguridad/evaluacion.yaml --fail-on critical --as-of "$(date -u +%F)"
null-vector analyze seguridad/evaluacion.yaml --format sarif --out null-vector.sarif
```

Hay un flujo completo en [examples/ci/null-vector.yml](examples/ci/null-vector.yml).

## Ejemplos

| Archivo | Qué muestra |
| --- | --- |
| [`examples/payments.yaml`](examples/payments.yaml) | Una API de cobros con calificación «A» cuya recuperación nunca se probó y que depende de un proveedor sin evaluar: la calificación no tiene respaldo. |
| [`examples/payments-verified.yaml`](examples/payments-verified.yaml) | La misma plataforma un mes después: la conclusión queda respaldada (`npm run demo:compare`). |
| [`examples/clinica.yaml`](examples/clinica.yaml) | Un expediente clínico digital en español: evidencia contradictoria y vencida, un respaldo que falla, un activo silencioso que nadie puede oír e incertidumbre aceptada (`npm run demo:es`). |
| [`examples/plugins/regulated-data.mjs`](examples/plugins/regulated-data.mjs) | Un plugin: los datos regulados necesitan cifrado y registros verificados. |

## Lo que NULL VECTOR no es

No escanea sistemas, no busca vulnerabilidades y no demuestra que algo sea seguro. Mide **qué tan bien sabe una
evaluación lo que afirma**. Un veredicto «respaldada» significa que la evidencia escrita en el modelo respalda la
conclusión, no que esa evidencia sea cierta.

## Proyecto

- [Formato del modelo](docs/MODEL-FORMAT.md) · [Puntuación](docs/SCORING.md) · [Detectores](docs/DETECTORS.md) ·
  [Arquitectura](docs/ARCHITECTURE.md) · [Open core y plugins](docs/OPEN-CORE.md) ·
  [Guía de protección](docs/legal/PROTECCION.es.md)
- [Cómo contribuir](CONTRIBUTING.md) (CLA y commits firmados) · [Seguridad](SECURITY.md) ·
  [Código de conducta](CODE_OF_CONDUCT.md) · [Cambios](CHANGELOG.md)

## Licencia

NULL VECTOR es **open core**: este repositorio usa la licencia
[GNU Affero General Public License v3.0 o posterior](LICENSE). Los plugins premium (importadores de evidencia,
seguimiento continuo de vigencia, correlación con rutas de ataque, historial de equipo, servicio alojado) son
comerciales. Hay licencia comercial para los usos que la AGPL no permite: ver [LICENSING.md](LICENSING.md).

«NULL VECTOR» y su logotipo son marcas de Alejandro Reyes y no están cubiertos por la licencia del código: ver
[TRADEMARKS.md](TRADEMARKS.md).

Copyright © 2026 Alejandro Reyes.
