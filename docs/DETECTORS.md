# Detectors

NULL VECTOR has 28 built-in detectors in 8 categories. Each finding has a stable id
`detector:key` that can be used in `accepted:`. Run `null-vector explain <detector>` for the summary in your
language.

## Conclusions

### unsupported-conclusion

A conclusion people rely on is not backed by the evidence.

_Una conclusión en la que se confía no está respaldada por la evidencia._

### contradicted-conclusion

The evidence contradicts a conclusion people rely on.

_La evidencia contradice una conclusión en la que se confía._

## Evidence

### unevaluated-aspect

An aspect that matters for this kind of asset was never evaluated — often without anyone noticing.

_Un aspecto que importa para este tipo de activo nunca se evaluó, a menudo sin que nadie lo note._

### unknown-aspect

Someone looked at an aspect and could not tell.

_Alguien revisó un aspecto y no pudo saberlo._

### inferred-only

An important aspect rests only on inference: a belief, not a check.

_Un aspecto importante solo se apoya en una inferencia: una creencia, no una comprobación._

### partial-coverage

An aspect was checked for only part of the asset.

_Un aspecto se comprobó solo para una parte del activo._

### stale-evidence

The evidence about an aspect is older than the policy accepts.

_La evidencia sobre un aspecto es más vieja de lo que acepta la política._

### contradictory-evidence

The evidence about an aspect disagrees with itself.

_La evidencia sobre un aspecto se contradice._

## Telemetry

### no-telemetry

No log, metric or event source covers an asset: nothing would record an attack.

_Ninguna fuente de registros, métricas o eventos cubre un activo: nada registraría un ataque._

### unlogged-aspect

The logs of an asset do not record the events of an important aspect.

_Los registros de un activo no guardan los eventos de un aspecto importante._

### quiet-but-blind

An asset reports no alerts, but nothing shows that it could raise one.

_Un activo no reporta alertas, pero nada demuestra que pudiera generarlas._

### short-retention

A telemetry source keeps events for less time than an investigation needs.

_Una fuente de telemetría guarda los eventos menos tiempo del que necesita una investigación._

## Inventory

### unidentified-asset

Something is referenced but not in the inventory: nobody assessed it.

_Algo se menciona pero no está en el inventario: nadie lo evaluó._

### asset-without-owner

Nobody owns an asset, so nobody is expected to resolve what is unknown about it.

_Nadie es responsable de un activo, así que nadie debe resolver lo que se desconoce de él._

### unclassified-asset

The kind, exposure or criticality of an asset is not stated; the worst case is assumed.

_No se declara el tipo, la exposición o la criticidad de un activo; se asume el peor caso._

## Detection rules

### untested-detection

A detection rule was never tested: nothing shows it would fire.

_Una regla de detección nunca se probó: nada demuestra que se dispararía._

### detection-without-source

A detection rule reads from a source that does not exist or does not cover what it watches.

_Una regla de detección lee de una fuente que no existe o que no cubre lo que vigila._

### alert-without-destination

A detection rule alerts nobody.

_Una regla de detección no avisa a nadie._

### stale-detection-test

A detection rule was tested too long ago to trust it today.

_Una regla de detección se probó hace demasiado tiempo para confiar en ella hoy._

### failing-detection

A detection rule failed its last test: what it should catch is currently undetected.

_Una regla de detección falló su última prueba: lo que debería detectar hoy pasa sin verse._

## Tests

### untested-behavior

A stated security behavior has no test: whether it holds is unknown.

_Un comportamiento de seguridad declarado no tiene prueba: no se sabe si se cumple._

### failing-behavior

A security behavior fails its test.

_Un comportamiento de seguridad falla su prueba._

## Dependencies

### unknown-dependency-map

Nobody knows (completely) what an asset depends on.

_Nadie sabe (del todo) de qué depende un activo._

### unassessed-dependency

An asset relies on something whose security is mostly unknown.

_Un activo depende de algo cuya seguridad es mayormente desconocida._

### uncertain-relation

It is unclear whether or how an asset depends on another.

_No está claro si un activo depende de otro ni cómo._

## Controls

### untested-control

A control was never tested: nobody knows whether it works.

_Un control nunca se probó: nadie sabe si funciona._

### stale-control-test

A control was tested too long ago to trust it today.

_Un control se probó hace demasiado tiempo para confiar en él hoy._

### failed-control

A control failed its last test but is still relied on.

_Un control falló su última prueba pero se sigue confiando en él._

