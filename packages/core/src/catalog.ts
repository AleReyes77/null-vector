// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

/**
 * The vocabulary of NULL VECTOR: knowledge states, security aspects, what each kind of asset is expected to have
 * evaluated, and the words (English and Spanish) the model reader accepts for each of them.
 */
import type { AssetKind, ConclusionLevel, Criticality, Exposure, KnowledgeState, Result, Text } from './types.js';

// ─── Knowledge states ─────────────────────────────────────────────────────────────────────────────────────

/** How much each state counts as knowledge (before coverage). Unknown, unevaluated and contradictory count 0. */
export const STATE_VALUE: Record<KnowledgeState, number> = {
  verified: 1,
  observed: 0.7,
  inferred: 0.35,
  unknown: 0,
  'not-evaluated': 0,
  contradictory: 0,
};

/** Order used to pick the strongest evidence and to downgrade stale evidence. */
export const STATE_RANK: KnowledgeState[] = ['verified', 'observed', 'inferred', 'unknown', 'not-evaluated'];

export const STATE_LABEL: Record<KnowledgeState, Text> = {
  verified: { en: 'verified', es: 'verificada' },
  observed: { en: 'observed', es: 'observada' },
  inferred: { en: 'inferred', es: 'inferida' },
  unknown: { en: 'unknown', es: 'desconocida' },
  'not-evaluated': { en: 'not evaluated', es: 'no evaluada' },
  contradictory: { en: 'contradictory', es: 'contradictoria' },
};

export const STATE_SYMBOL: Record<KnowledgeState, string> = {
  verified: '●',
  observed: '◐',
  inferred: '○',
  unknown: '?',
  'not-evaluated': '·',
  contradictory: '✕',
};

/** Symbol of a zone whose evidence says it fails: that is known risk, not uncertainty. */
export const WEAKNESS_SYMBOL = '▲';
export const NOT_EXPECTED_SYMBOL = '─';

// ─── Aspects ──────────────────────────────────────────────────────────────────────────────────────────────

export interface AspectInfo {
  label: Text;
  /** Noun phrase with article, used inside sentences ("the recovery" / "la recuperación"). */
  the: Text;
  /** Short column header for the terminal map. */
  short: string;
  /** What to do to know more. */
  verify: Text;
  /** Default effort to verify: 1 small · 2 medium · 3 large. */
  effort: number;
}

export const ASPECTS: Record<string, AspectInfo> = {
  configuration: {
    label: { en: 'Configuration', es: 'Configuración' },
    the: { en: 'configuration', es: 'la configuración' },
    short: 'cfg',
    verify: {
      en: 'Review the configuration against a hardened baseline (CIS or your own) and record the result and the date.',
      es: 'Revisa la configuración contra una línea base endurecida (CIS o la tuya) y registra el resultado y la fecha.',
    },
    effort: 1,
  },
  authentication: {
    label: { en: 'Authentication', es: 'Autenticación' },
    the: { en: 'authentication', es: 'la autenticación' },
    short: 'authn',
    verify: {
      en: 'Test login, sessions and tokens (MFA, lockout, expiry, reset) and record what was covered.',
      es: 'Prueba el inicio de sesión, las sesiones y los tokens (MFA, bloqueo, caducidad, recuperación) y registra lo cubierto.',
    },
    effort: 2,
  },
  authorization: {
    label: { en: 'Authorization', es: 'Autorización' },
    the: { en: 'authorization', es: 'la autorización' },
    short: 'authz',
    verify: {
      en: 'Test every role against every sensitive action — not a sample — and record which combinations were covered.',
      es: 'Prueba cada rol contra cada acción sensible —no una muestra— y registra qué combinaciones se cubrieron.',
    },
    effort: 3,
  },
  secrets: {
    label: { en: 'Secrets', es: 'Secretos' },
    the: { en: 'secrets management', es: 'la gestión de secretos' },
    short: 'secr',
    verify: {
      en: 'List where credentials live, who can read them and when they were last rotated.',
      es: 'Lista dónde viven las credenciales, quién puede leerlas y cuándo se rotaron por última vez.',
    },
    effort: 1,
  },
  encryption: {
    label: { en: 'Encryption', es: 'Cifrado' },
    the: { en: 'encryption', es: 'el cifrado' },
    short: 'encr',
    verify: {
      en: 'Confirm encryption in transit and at rest, and who controls the keys.',
      es: 'Confirma el cifrado en tránsito y en reposo, y quién controla las llaves.',
    },
    effort: 1,
  },
  dependencies: {
    label: { en: 'Dependencies', es: 'Dependencias' },
    the: { en: 'dependencies', es: 'las dependencias' },
    short: 'deps',
    verify: {
      en: 'Produce an SBOM, scan it, and list every external service the asset calls.',
      es: 'Genera un SBOM, analízalo y lista cada servicio externo al que llama el activo.',
    },
    effort: 1,
  },
  patching: {
    label: { en: 'Patching', es: 'Parches' },
    the: { en: 'patching', es: 'los parches' },
    short: 'patch',
    verify: {
      en: 'Compare running versions with vendor advisories and record the patch level.',
      es: 'Compara las versiones en ejecución con los boletines del fabricante y registra el nivel de parches.',
    },
    effort: 1,
  },
  network: {
    label: { en: 'Network exposure', es: 'Exposición de red' },
    the: { en: 'network exposure', es: 'la exposición de red' },
    short: 'net',
    verify: {
      en: 'Scan what is reachable from each zone (internet, partners, internal) and compare it with what should be.',
      es: 'Escanea qué es alcanzable desde cada zona (internet, socios, red interna) y compáralo con lo que debería serlo.',
    },
    effort: 2,
  },
  logging: {
    label: { en: 'Logging', es: 'Registros' },
    the: { en: 'logging', es: 'los registros' },
    short: 'logs',
    verify: {
      en: 'Confirm that security events (logins, permission changes, admin actions, errors) reach a log you can search, and for how long.',
      es: 'Confirma que los eventos de seguridad (inicios de sesión, cambios de permisos, acciones de administración, errores) llegan a un registro consultable, y por cuánto tiempo.',
    },
    effort: 1,
  },
  detection: {
    label: { en: 'Detection', es: 'Detección' },
    the: { en: 'detection', es: 'la detección' },
    short: 'detect',
    verify: {
      en: 'Trigger a harmless test event and confirm that an alert reaches a person.',
      es: 'Provoca un evento de prueba inofensivo y confirma que una alerta llega a una persona.',
    },
    effort: 2,
  },
  recovery: {
    label: { en: 'Recovery', es: 'Recuperación' },
    the: { en: 'recovery', es: 'la recuperación' },
    short: 'recov',
    verify: {
      en: 'Restore from backup into a clean environment, time it, and compare the result with the recovery objective.',
      es: 'Restaura desde el respaldo en un entorno limpio, mide el tiempo y compáralo con el objetivo de recuperación.',
    },
    effort: 3,
  },
  vendor: {
    label: { en: 'Vendor assurance', es: 'Garantía del proveedor' },
    the: { en: 'vendor assurance', es: 'la garantía del proveedor' },
    short: 'vendor',
    verify: {
      en: 'Obtain current evidence from the provider (SOC 2 / ISO 27001 report, penetration test summary) and review it.',
      es: 'Obtén evidencia vigente del proveedor (informe SOC 2 / ISO 27001, resumen de pruebas de penetración) y revísala.',
    },
    effort: 2,
  },
};

export const ASPECT_ORDER = Object.keys(ASPECTS);

/** For an external provider some aspects mean something else: you cannot restore their backups. */
export const EXTERNAL_VERIFY: Record<string, Text> = {
  recovery: {
    en: 'Define and test what happens when the provider is unavailable or compromised: timeout, fallback, manual procedure, contractual recovery time.',
    es: 'Define y prueba qué pasa cuando el proveedor no está disponible o es comprometido: tiempo de espera, alternativa, procedimiento manual, tiempo de recuperación contractual.',
  },
  logging: {
    en: 'Confirm which security events the provider exposes to you (audit logs, API access logs) and that you actually collect them.',
    es: 'Confirma qué eventos de seguridad te expone el proveedor (registros de auditoría, de acceso a la API) y que de verdad los recolectas.',
  },
  authentication: {
    en: 'Review how you authenticate to the provider: where the key lives, its scope, its rotation and who can use it.',
    es: 'Revisa cómo te autenticas ante el proveedor: dónde vive la llave, su alcance, su rotación y quién puede usarla.',
  },
  detection: {
    en: 'Confirm that the provider notifies you of incidents affecting your data, and that the notice reaches a person.',
    es: 'Confirma que el proveedor te notifica los incidentes que afectan tus datos y que el aviso llega a una persona.',
  },
};

/**
 * What each kind of asset is expected to have evaluated, and how much each aspect matters (1..3).
 * An expected aspect the model never mentions is a *silent* gap: it appears in no report.
 */
export const EXPECTED: Record<AssetKind, Record<string, number>> = {
  service: { configuration: 2, authentication: 3, authorization: 3, secrets: 2, encryption: 2, dependencies: 2, patching: 2, network: 2, logging: 2, detection: 2, recovery: 2 },
  datastore: { configuration: 2, authentication: 2, authorization: 3, secrets: 1, encryption: 3, patching: 2, network: 2, logging: 2, detection: 1, recovery: 3 },
  external: { vendor: 3, authentication: 2, encryption: 2, logging: 1, recovery: 3 },
  identity: { configuration: 3, authentication: 3, authorization: 3, secrets: 2, patching: 1, logging: 3, detection: 3, recovery: 2 },
  network: { configuration: 3, network: 3, patching: 2, logging: 2, detection: 2 },
  pipeline: { configuration: 2, authentication: 2, authorization: 3, secrets: 3, dependencies: 3, logging: 2 },
  queue: { configuration: 2, authorization: 2, encryption: 2, logging: 1, recovery: 2 },
  endpoint: { configuration: 2, encryption: 2, patching: 3, logging: 1, detection: 3 },
  other: { configuration: 2, authentication: 2, authorization: 2, logging: 2, recovery: 2 },
};

/** Weight of an aspect that is not in the expected set but the model mentions. */
export const DEFAULT_WEIGHT = 2;
export const DEFAULT_EFFORT = 2;

/** Data classes whose exposure is serious on its own. */
export const SENSITIVE_DATA = /card|pci|pan|health|salud|medic|clinic|patient|paciente|personal|pii|privad|credential|credencial|password|contrase|secret|secreto|financ|bank|banc|ssn|identity|identidad|biometr/i;

// ─── Impact ───────────────────────────────────────────────────────────────────────────────────────────────

export const CRITICALITY_VALUE: Record<Criticality, number> = { critical: 0.8, high: 0.6, medium: 0.4, low: 0.2 };
export const EXPOSURE_VALUE: Record<Exposure, number> = { internet: 1, partner: 0.75, internal: 0.45, isolated: 0.15 };

/** Share of an asset's knowledge and assurance that comes from what it depends on. */
export const DEPENDENCY_SHARE = 0.25;
export const MAP_VALUE: Record<'complete' | 'partial' | 'unknown', number> = { complete: 1, partial: 0.8, unknown: 0.5 };
export const RELATION_VALUE: Record<'yes' | 'partial' | 'no', number> = { yes: 1, partial: 0.7, no: 0.4 };

// ─── Conclusions ──────────────────────────────────────────────────────────────────────────────────────────

export const LEVEL_REQUIRED: Record<ConclusionLevel, number> = {
  'low-risk': 0.8,
  secure: 0.85,
  acceptable: 0.6,
  compliant: 0.8,
  rating: 0.75,
  claim: 0.7,
};

// ─── Labels ───────────────────────────────────────────────────────────────────────────────────────────────

export const KIND_LABEL: Record<AssetKind, Text> = {
  service: { en: 'service', es: 'servicio' },
  datastore: { en: 'data store', es: 'almacén de datos' },
  external: { en: 'external service', es: 'servicio externo' },
  identity: { en: 'identity provider', es: 'proveedor de identidad' },
  network: { en: 'network', es: 'red' },
  pipeline: { en: 'pipeline', es: 'pipeline' },
  queue: { en: 'queue', es: 'cola' },
  endpoint: { en: 'endpoint', es: 'equipo' },
  other: { en: 'asset', es: 'activo' },
};

/** "a service" / "un servicio": the kind with its indefinite article. */
export const KIND_WITH_ARTICLE: Record<AssetKind, Text> = {
  service: { en: 'a service', es: 'un servicio' },
  datastore: { en: 'a data store', es: 'un almacén de datos' },
  external: { en: 'an external service', es: 'un servicio externo' },
  identity: { en: 'an identity provider', es: 'un proveedor de identidad' },
  network: { en: 'a network', es: 'una red' },
  pipeline: { en: 'a pipeline', es: 'un pipeline' },
  queue: { en: 'a queue', es: 'una cola' },
  endpoint: { en: 'an endpoint', es: 'un equipo' },
  other: { en: 'an asset', es: 'un activo' },
};

export const EXPOSURE_LABEL: Record<Exposure, Text> = {
  internet: { en: 'internet-facing', es: 'expuesto a internet' },
  partner: { en: 'reachable by partners', es: 'accesible para socios' },
  internal: { en: 'internal', es: 'interno' },
  isolated: { en: 'isolated', es: 'aislado' },
};

export const CRITICALITY_LABEL: Record<Criticality, Text> = {
  critical: { en: 'critical', es: 'crítico' },
  high: { en: 'high', es: 'alto' },
  medium: { en: 'medium', es: 'medio' },
  low: { en: 'low', es: 'bajo' },
};

// ─── Words the model reader accepts ───────────────────────────────────────────────────────────────────────

/** Keys are folded (lowercase, no accents). */
export const STATE_WORDS: Record<string, KnowledgeState | 'partial'> = {
  verified: 'verified', verify: 'verified', tested: 'verified', confirmed: 'verified', checked: 'verified', reviewed: 'verified', proven: 'verified',
  verificado: 'verified', verificada: 'verified', comprobado: 'verified', comprobada: 'verified', probado: 'verified', probada: 'verified', revisado: 'verified', revisada: 'verified', confirmado: 'verified', confirmada: 'verified',
  observed: 'observed', seen: 'observed', monitored: 'observed', observado: 'observed', observada: 'observed', visto: 'observed', vista: 'observed',
  inferred: 'inferred', assumed: 'inferred', believed: 'inferred', claimed: 'inferred', documented: 'inferred', declared: 'inferred',
  inferido: 'inferred', inferida: 'inferred', supuesto: 'inferred', supuesta: 'inferred', asumido: 'inferred', asumida: 'inferred', documentado: 'inferred', documentada: 'inferred', declarado: 'inferred', declarada: 'inferred',
  unknown: 'unknown', '?': 'unknown', unclear: 'unknown', incomplete: 'unknown', desconocido: 'unknown', desconocida: 'unknown', incompleto: 'unknown', incompleta: 'unknown', 'no se sabe': 'unknown',
  'not-evaluated': 'not-evaluated', 'not evaluated': 'not-evaluated', 'not_evaluated': 'not-evaluated', unevaluated: 'not-evaluated', never: 'not-evaluated', untested: 'not-evaluated', 'never tested': 'not-evaluated', none: 'not-evaluated',
  'no evaluado': 'not-evaluated', 'no evaluada': 'not-evaluated', 'no-evaluado': 'not-evaluated', 'no-evaluada': 'not-evaluated', nunca: 'not-evaluated', 'nunca probada': 'not-evaluated', 'nunca probado': 'not-evaluated', 'sin evaluar': 'not-evaluated', ninguno: 'not-evaluated',
  contradictory: 'contradictory', conflict: 'contradictory', conflicting: 'contradictory', contradictorio: 'contradictory', contradictoria: 'contradictory', 'en conflicto': 'contradictory',
  partial: 'partial', partially: 'partial', 'partially verified': 'partial', parcial: 'partial', parcialmente: 'partial', 'comprobada parcialmente': 'partial', 'comprobado parcialmente': 'partial', 'verificada parcialmente': 'partial', 'verificado parcialmente': 'partial',
};

export const RESULT_WORDS: Record<string, Result> = {
  pass: 'pass', passed: 'pass', ok: 'pass', good: 'pass', secure: 'pass', success: 'pass', pasa: 'pass', paso: 'pass', bien: 'pass', correcto: 'pass', correcta: 'pass', seguro: 'pass', segura: 'pass',
  fail: 'fail', failed: 'fail', failing: 'fail', bad: 'fail', vulnerable: 'fail', insecure: 'fail', insufficient: 'fail', falla: 'fail', fallo: 'fail', fallida: 'fail', fallido: 'fail', mal: 'fail', inseguro: 'fail', insegura: 'fail', insuficiente: 'fail',
  mixed: 'mixed', partial: 'mixed', mixto: 'mixed', mixta: 'mixed', parcial: 'mixed',
};

export const ASPECT_WORDS: Record<string, string> = {
  configuration: 'configuration', config: 'configuration', cfg: 'configuration', hardening: 'configuration', configuracion: 'configuration',
  authentication: 'authentication', authn: 'authentication', auth: 'authentication', login: 'authentication', mfa: 'authentication', autenticacion: 'authentication',
  authorization: 'authorization', authz: 'authorization', permissions: 'authorization', access: 'authorization', 'access-control': 'authorization', autorizacion: 'authorization', permisos: 'authorization', acceso: 'authorization',
  secrets: 'secrets', secret: 'secrets', credentials: 'secrets', keys: 'secrets', secretos: 'secrets', credenciales: 'secrets', llaves: 'secrets',
  encryption: 'encryption', crypto: 'encryption', tls: 'encryption', 'data-protection': 'encryption', cifrado: 'encryption', encriptacion: 'encryption',
  dependencies: 'dependencies', dependency: 'dependencies', 'supply-chain': 'dependencies', sbom: 'dependencies', libraries: 'dependencies', dependencias: 'dependencies', librerias: 'dependencies', bibliotecas: 'dependencies',
  patching: 'patching', patches: 'patching', vulnerabilities: 'patching', updates: 'patching', parches: 'patching', actualizaciones: 'patching', vulnerabilidades: 'patching',
  network: 'network', exposure: 'network', firewall: 'network', segmentation: 'network', red: 'network', exposicion: 'network', segmentacion: 'network',
  logging: 'logging', logs: 'logging', audit: 'logging', 'audit-log': 'logging', registros: 'logging', bitacora: 'logging', bitacoras: 'logging', auditoria: 'logging',
  detection: 'detection', monitoring: 'detection', alerting: 'detection', alerts: 'detection', siem: 'detection', deteccion: 'detection', monitoreo: 'detection', alertas: 'detection',
  recovery: 'recovery', backup: 'recovery', backups: 'recovery', restore: 'recovery', dr: 'recovery', continuity: 'recovery', recuperacion: 'recovery', respaldo: 'recovery', respaldos: 'recovery', continuidad: 'recovery',
  vendor: 'vendor', provider: 'vendor', 'third-party': 'vendor', supplier: 'vendor', proveedor: 'vendor', tercero: 'vendor',
};

export const KIND_WORDS: Record<string, AssetKind> = {
  service: 'service', api: 'service', app: 'service', application: 'service', web: 'service', backend: 'service', microservice: 'service', server: 'service', servicio: 'service', aplicacion: 'service', servidor: 'service',
  datastore: 'datastore', 'data-store': 'datastore', database: 'datastore', db: 'datastore', storage: 'datastore', bucket: 'datastore', vault: 'datastore', cache: 'datastore', 'base-de-datos': 'datastore', 'base de datos': 'datastore', almacen: 'datastore', almacenamiento: 'datastore',
  external: 'external', 'third-party': 'external', saas: 'external', provider: 'external', vendor: 'external', externo: 'external', externa: 'external', proveedor: 'external', tercero: 'external',
  identity: 'identity', idp: 'identity', sso: 'identity', iam: 'identity', directory: 'identity', identidad: 'identity', directorio: 'identity',
  network: 'network', firewall: 'network', vpn: 'network', gateway: 'network', 'load-balancer': 'network', red: 'network',
  pipeline: 'pipeline', ci: 'pipeline', cd: 'pipeline', 'ci/cd': 'pipeline', build: 'pipeline', deploy: 'pipeline', despliegue: 'pipeline',
  queue: 'queue', broker: 'queue', topic: 'queue', bus: 'queue', stream: 'queue', cola: 'queue',
  endpoint: 'endpoint', laptop: 'endpoint', device: 'endpoint', workstation: 'endpoint', mobile: 'endpoint', equipo: 'endpoint', dispositivo: 'endpoint', computadora: 'endpoint',
  other: 'other', otro: 'other', otra: 'other',
};

export const EXPOSURE_WORDS: Record<string, Exposure> = {
  internet: 'internet', public: 'internet', 'internet-facing': 'internet', external: 'internet', publico: 'internet', publica: 'internet', expuesto: 'internet', expuesta: 'internet',
  partner: 'partner', partners: 'partner', b2b: 'partner', socio: 'partner', socios: 'partner',
  internal: 'internal', private: 'internal', intranet: 'internal', interno: 'internal', interna: 'internal', privado: 'internal', privada: 'internal',
  isolated: 'isolated', offline: 'isolated', 'air-gapped': 'isolated', aislado: 'isolated', aislada: 'isolated',
};

export const CRITICALITY_WORDS: Record<string, Criticality> = {
  critical: 'critical', crown: 'critical', 'crown-jewel': 'critical', critico: 'critical', critica: 'critical',
  high: 'high', alto: 'high', alta: 'high',
  medium: 'medium', moderate: 'medium', medio: 'medium', media: 'medium', moderado: 'medium', moderada: 'medium',
  low: 'low', bajo: 'low', baja: 'low',
};

export const LEVEL_WORDS: Record<string, ConclusionLevel> = {
  'low-risk': 'low-risk', low: 'low-risk', 'bajo-riesgo': 'low-risk', 'riesgo-bajo': 'low-risk', 'bajo riesgo': 'low-risk', 'riesgo bajo': 'low-risk',
  secure: 'secure', safe: 'secure', seguro: 'secure', segura: 'secure',
  acceptable: 'acceptable', 'acceptable-risk': 'acceptable', moderate: 'acceptable', aceptable: 'acceptable', 'riesgo-aceptable': 'acceptable', 'riesgo aceptable': 'acceptable',
  compliant: 'compliant', compliance: 'compliant', cumple: 'compliant', conforme: 'compliant', cumplimiento: 'compliant',
  rating: 'rating', score: 'rating', grade: 'rating', calificacion: 'rating', puntuacion: 'rating', nota: 'rating',
  claim: 'claim', other: 'claim', afirmacion: 'claim', otra: 'claim',
};

export const MAP_WORDS: Record<string, 'complete' | 'partial' | 'unknown'> = {
  complete: 'complete', full: 'complete', known: 'complete', completo: 'complete', completa: 'complete', conocido: 'complete', conocida: 'complete',
  partial: 'partial', incomplete: 'partial', parcial: 'partial', incompleto: 'partial', incompleta: 'partial',
  unknown: 'unknown', '?': 'unknown', desconocido: 'unknown', desconocida: 'unknown',
};

export const RELATION_WORDS: Record<string, 'yes' | 'partial' | 'no'> = {
  yes: 'yes', true: 'yes', known: 'yes', confirmed: 'yes', si: 'yes', conocida: 'yes', confirmada: 'yes',
  partial: 'partial', partially: 'partial', unclear: 'partial', parcial: 'partial', parcialmente: 'partial',
  no: 'no', false: 'no', unknown: 'no', suspected: 'no', desconocida: 'no', sospechada: 'no',
};
