// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

import { closeSync, fstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import {
  analyze,
  ASPECTS,
  atOrAbove,
  auditToText,
  BUILT_IN_DETECTORS,
  categoryLabel,
  compareReports,
  compareToMarkdown,
  compareToText,
  DEPENDENCY_SHARE,
  loadModel,
  mapToText,
  ModelError,
  nextToText,
  parseCategories,
  parseLang,
  parsePriority,
  PRIORITY_THRESHOLDS,
  STATE_VALUE,
  toHtml,
  toMarkdown,
  toSarif,
  toText,
  VERSION,
  YAML_LIMITS,
  type AssessmentModel,
  type Lang,
  type NullVectorPlugin,
  type Report,
} from '@null-vector/core';
import { type ParsedArgs, parseArgs, UsageError, value, values } from './args.js';
import { loadPlugins } from './plugins.js';
import { TEMPLATE_EN, TEMPLATE_ES } from './templates.js';

export interface CliIO {
  stdout(text: string): void;
  stderr(text: string): void;
  env: Record<string, string | undefined>;
  cwd: string;
  isTTY: boolean;
  columns: number;
}

const FORMATS = ['text', 'md', 'json', 'html', 'sarif'] as const;
type Format = (typeof FORMATS)[number];

export function usage(): string {
  return `NULL VECTOR ${VERSION} — finds the zones where a security assessment does not know enough,
and ranks them by what not knowing could cost.

Usage: null-vector <command> [options]

Commands:
  analyze <model>                     Full report: knowledge map, conclusions, null vectors, what to verify next
  map <model>                         Only the knowledge map (verified · observed · inferred · unknown · …)
  audit <model>                       Check every conclusion against its evidence (exit 1 if one is not backed)
  next <model>                        What to verify next: most uncertainty removed per unit of effort
  compare <before> <after>            Knowledge gained and lost, null vectors closed and opened
  validate <model>                    Check the model only
  init [file]                         Write a commented starter model (default null-vector.yaml)
  explain [detector|states|scoring]   What each detector looks for and how scores are computed

Options:
  -f, --format <text|md|json|html|sarif>
  -o, --out <file>                    Write the report to a file (format from the extension)
  -l, --lang <en|es>                  Report language (also NULL_VECTOR_LANG)
  --as-of <YYYY-MM-DD>                Reference date for freshness (default: the model's "assessed", else today)
  --fail-on <critical|high|medium|low>  Exit 1 when a null vector or finding reaches this priority
  --only <categories>                 Run only these detector categories (comma separated)
  --plugin <path|package>             Load extra detectors (also NULL_VECTOR_PLUGINS)
  --limit <n> | --all                 How many entries to list
  --strict                            (audit) weakly supported conclusions also fail
  --verbose                           Show every finding and the drivers of each conclusion
  --force                             Allow overwriting files
  --no-color                          No colors

Exit codes: 0 ok · 1 threshold reached or conclusion not backed · 2 usage or model error
`;
}

const errorCode = (error: unknown): string | undefined => (error as NodeJS.ErrnoException | undefined)?.code;

/** Reads a file through one descriptor: the size check and the read see the same file (no check-then-use race). */
function readModelFile(path: string, io: CliIO): { model: AssessmentModel; warnings: string[]; display: string } {
  const full = resolve(io.cwd, path);
  let fd: number;
  try {
    fd = openSync(full, 'r');
  } catch (error) {
    throw new UsageError(errorCode(error) === 'ENOENT' ? `File not found: ${path}` : `Cannot read ${path}: ${(error as Error).message}`);
  }
  let text: string;
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new UsageError(`Not a file: ${path}`);
    if (stat.size > YAML_LIMITS.chars * 4) throw new UsageError(`File too large: ${path}`);
    text = readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
  const display = relative(io.cwd, full).replace(/\\/g, '/') || path;
  const { model, warnings } = loadModel(text, display);
  return { model, warnings, display };
}

/** Writes a file. Without `overwrite` the file must not exist; the check is atomic (`wx`). */
function writeNew(full: string, display: string, content: string, overwrite: boolean): void {
  try {
    writeFileSync(full, content, { flag: overwrite ? 'w' : 'wx' });
  } catch (error) {
    if (errorCode(error) === 'EEXIST') throw new UsageError(`${display} already exists (use --force to overwrite)`);
    throw error;
  }
}

function writeOut(path: string, content: string, io: CliIO, force: boolean, protect: string[] = []): string {
  const full = resolve(io.cwd, path);
  if (protect.some((p) => resolve(io.cwd, p) === full)) throw new UsageError(`Refusing to overwrite the model file ${path}`);
  // Reports may be regenerated in place; anything else (a model) needs --force.
  writeNew(full, path, content, force || /\.(html|md|json|sarif|txt)$/i.test(full));
  return full;
}

function formatOf(args: ParsedArgs, allowed: readonly string[] = FORMATS): Format {
  const f = (value(args, 'format') ?? (value(args, 'out')?.match(/\.(html|md|json|sarif)$/i)?.[1]?.toLowerCase() ?? 'text')) as Format;
  if (!allowed.includes(f)) throw new UsageError(`Unknown format "${f}". Use ${allowed.join(', ')}`);
  return f;
}

function langOf(args: ParsedArgs, io: CliIO): Lang {
  try {
    return parseLang(value(args, 'lang') ?? io.env['NULL_VECTOR_LANG']);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

function limitOf(args: ParsedArgs): number | undefined {
  if (args.flags.has('all')) return Number.POSITIVE_INFINITY;
  const text = value(args, 'limit');
  if (text === undefined) return undefined;
  const n = Number(text);
  if (!Number.isInteger(n) || n < 0) throw new UsageError('--limit needs a whole number');
  return n;
}

function asOfOf(args: ParsedArgs): string | undefined {
  const v = value(args, 'as-of');
  if (v !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new UsageError('--as-of needs a date as YYYY-MM-DD');
  return v;
}

function textOptions(args: ParsedArgs, io: CliIO): { color: boolean; width: number; limit?: number; verbose: boolean } {
  const color = !args.flags.has('no-color') && !value(args, 'out') && (args.flags.has('color') || (io.isTTY && !io.env['NO_COLOR']));
  const widthText = value(args, 'width');
  const width = widthText ? Number(widthText) : Math.max(60, Math.min(120, io.columns || 100));
  if (!Number.isFinite(width) || width < 40) throw new UsageError('--width needs a number of at least 40');
  const limit = limitOf(args);
  return { color, width, verbose: args.flags.has('verbose'), ...(limit !== undefined ? { limit } : {}) };
}

async function pluginsOf(args: ParsedArgs, io: CliIO): Promise<NullVectorPlugin[]> {
  const specs = [...values(args, 'plugin'), ...(io.env['NULL_VECTOR_PLUGINS'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)];
  if (specs.length === 0) return [];
  try {
    return await loadPlugins(specs, io.cwd);
  } catch (error) {
    throw new UsageError(`Cannot load plugin: ${(error as Error).message}`);
  }
}

async function runAnalysis(args: ParsedArgs, io: CliIO, nextSteps?: number): Promise<{ report: Report; display: string; plugins: NullVectorPlugin[] }> {
  const file = args.positional[0];
  if (!file) throw new UsageError(`Missing model file. Example: null-vector ${args.command} examples/payments.yaml`);
  const { model, warnings, display } = readModelFile(file, io);
  const plugins = await pluginsOf(args, io);
  const only = values(args, 'only');
  let categories;
  try {
    categories = only.length ? parseCategories(only) : undefined;
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const asOf = asOfOf(args);
  const report = analyze(model, {
    lang: langOf(args, io),
    plugins,
    warnings,
    ...(asOf ? { asOf } : {}),
    ...(categories ? { categories } : {}),
    ...(nextSteps !== undefined ? { nextSteps } : {}),
  });
  return { report, display, plugins };
}

function emit(content: string, args: ParsedArgs, io: CliIO, protect: string[]): void {
  const out = value(args, 'out');
  if (out) {
    writeOut(out, content, io, args.flags.has('force'), protect);
    if (!args.flags.has('quiet')) io.stderr(`Report written to ${out}\n`);
  } else io.stdout(content);
}

function failOn(report: Report, args: ParsedArgs, io: CliIO): number {
  const threshold = value(args, 'fail-on');
  if (!threshold) return 0;
  let p;
  try {
    p = parsePriority(threshold);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const hit = atOrAbove(report, p);
  if (hit.vectors + hit.findings > 0) {
    io.stderr(`null-vector: ${hit.vectors} null vector(s) and ${hit.findings} finding(s) at or above "${p}"\n`);
    return 1;
  }
  return 0;
}

async function cmdAnalyze(args: ParsedArgs, io: CliIO): Promise<number> {
  const format = formatOf(args);
  const { report, display, plugins } = await runAnalysis(args, io);
  const opts = textOptions(args, io);
  let content: string;
  switch (format) {
    case 'json':
      content = `${JSON.stringify(report, null, 2)}\n`;
      break;
    case 'sarif':
      content = `${JSON.stringify(toSarif(report, plugins.flatMap((p) => p.detectors ?? [])), null, 2)}\n`;
      break;
    case 'md':
      content = toMarkdown(report, opts.limit !== undefined ? { limit: opts.limit } : {});
      break;
    case 'html':
      content = toHtml(report);
      break;
    default:
      content = toText(report, opts);
  }
  emit(content, args, io, [display]);
  return failOn(report, args, io);
}

async function cmdMap(args: ParsedArgs, io: CliIO): Promise<number> {
  const format = formatOf(args, ['text', 'json']);
  const { report, display } = await runAnalysis(args, io, 0);
  const content =
    format === 'json'
      ? `${JSON.stringify({ system: report.system, asOf: report.asOf, aspects: report.aspects, summary: report.summary, map: report.map }, null, 2)}\n`
      : mapToText(report, textOptions(args, io));
  emit(content, args, io, [display]);
  return 0;
}

async function cmdAudit(args: ParsedArgs, io: CliIO): Promise<number> {
  const format = formatOf(args, ['text', 'json', 'md']);
  const { report, display } = await runAnalysis(args, io, 0);
  const content =
    format === 'json'
      ? `${JSON.stringify({ system: report.system, asOf: report.asOf, conclusions: report.conclusions }, null, 2)}\n`
      : format === 'md'
        ? toMarkdown({ ...report, nullVectors: [], nextSteps: [], findings: [], knownWeaknesses: [] }, { limit: 0 })
        : auditToText(report, textOptions(args, io));
  emit(content, args, io, [display]);
  const strict = args.flags.has('strict');
  const failing = report.conclusions.filter((c) => c.verdict === 'unsupported' || c.verdict === 'contradicted' || (strict && c.verdict === 'weak'));
  return failing.length > 0 ? 1 : 0;
}

async function cmdNext(args: ParsedArgs, io: CliIO): Promise<number> {
  const format = formatOf(args, ['text', 'json']);
  const limit = limitOf(args);
  const { report, display } = await runAnalysis(args, io, limit === undefined ? 10 : Math.min(limit, 500));
  const content = format === 'json' ? `${JSON.stringify({ system: report.system, asOf: report.asOf, nextSteps: report.nextSteps }, null, 2)}\n` : nextToText(report, textOptions(args, io));
  emit(content, args, io, [display]);
  return 0;
}

async function cmdCompare(args: ParsedArgs, io: CliIO): Promise<number> {
  const [a, b] = args.positional;
  if (!a || !b) throw new UsageError('Usage: null-vector compare <before.yaml> <after.yaml>');
  const lang = langOf(args, io);
  const before = readModelFile(a, io);
  const after = readModelFile(b, io);
  const plugins = await pluginsOf(args, io);
  const asOf = asOfOf(args);
  const opts = { lang, plugins, nextSteps: 0, ...(asOf ? { asOf } : {}) };
  const cmp = compareReports(analyze(before.model, { ...opts, warnings: before.warnings }), analyze(after.model, { ...opts, warnings: after.warnings }));
  const format = formatOf(args, ['text', 'md', 'json']);
  const content = format === 'json' ? `${JSON.stringify(cmp, null, 2)}\n` : format === 'md' ? compareToMarkdown(cmp, lang) : compareToText(cmp, lang, textOptions(args, io));
  emit(content, args, io, [before.display, after.display]);
  return 0;
}

function cmdValidate(args: ParsedArgs, io: CliIO): number {
  const file = args.positional[0];
  if (!file) throw new UsageError('Missing model file');
  const { model, warnings } = readModelFile(file, io);
  const lang = langOf(args, io);
  const unidentified = model.assets.filter((a) => a.unidentified).map((a) => a.id);
  const listed = model.assets.length - unidentified.length;
  io.stdout(
    lang === 'es'
      ? `✓ ${file}: ${listed} activos, ${model.telemetry.length} fuentes de telemetría, ${model.detections.length} reglas, ${model.controls.length} controles, ${model.behaviors.length} comportamientos, ${model.conclusions.length} conclusiones.\n`
      : `✓ ${file}: ${listed} assets, ${model.telemetry.length} telemetry sources, ${model.detections.length} detection rules, ${model.controls.length} controls, ${model.behaviors.length} behaviors, ${model.conclusions.length} conclusions.\n`,
  );
  if (unidentified.length) io.stdout(`${lang === 'es' ? 'Referenciados pero no inventariados' : 'Referenced but not inventoried'}: ${unidentified.join(', ')}\n`);
  for (const w of warnings) io.stdout(`! ${w}\n`);
  return 0;
}

function cmdInit(args: ParsedArgs, io: CliIO): number {
  const file = args.positional[0] ?? 'null-vector.yaml';
  const lang = langOf(args, io);
  const today = new Date().toISOString().slice(0, 10);
  const content = (lang === 'es' ? TEMPLATE_ES : TEMPLATE_EN).replace(/\{\{today\}\}/g, today);
  writeNew(resolve(io.cwd, file), file, content, args.flags.has('force'));
  io.stdout(lang === 'es' ? `Modelo inicial creado: ${file}\nSiguiente paso: null-vector analyze ${file} --lang es\n` : `Starter model written: ${file}\nNext: null-vector analyze ${file}\n`);
  return 0;
}

function cmdExplain(args: ParsedArgs, io: CliIO): number {
  const lang = langOf(args, io);
  const topic = args.positional[0];
  const es = lang === 'es';
  if (topic === 'states') {
    const rows = Object.entries(STATE_VALUE).map(([s, v]) => `  ${s.padEnd(15)} ${String(Math.round(v * 100)).padStart(3)}%`);
    io.stdout(`${es ? 'Cuánto cuenta cada estado como conocimiento (antes de la cobertura):' : 'How much each state counts as knowledge (before coverage):'}\n${rows.join('\n')}\n`);
    return 0;
  }
  if (topic === 'scoring') {
    io.stdout(
      [
        es ? 'Puntuación de un vector nulo (0–100):' : 'Score of a null vector (0–100):',
        '  100 × impact(asset) × importance(aspect)/3 × uncertainty × modifiers',
        es ? '  modificadores: ×1.2 una conclusión no respaldada depende de la zona · ×1.2 evidencia contradictoria · ×1.1 zona silenciosa' : '  modifiers: ×1.2 an unbacked conclusion rests on the zone · ×1.2 contradictory evidence · ×1.1 silent zone',
        `  ${es ? 'prioridad' : 'priority'}: ${PRIORITY_THRESHOLDS.map(([p, n]) => `${p} ≥ ${n}`).join(' · ')}`,
        es ? `Dependencias: valor = propio × ((1 − ${DEPENDENCY_SHARE}) + ${DEPENDENCY_SHARE} × heredado)` : `Dependencies: value = own × ((1 − ${DEPENDENCY_SHARE}) + ${DEPENDENCY_SHARE} × inherited)`,
        es ? 'Más detalle: docs/SCORING.md' : 'More: docs/SCORING.md',
      ].join('\n') + '\n',
    );
    return 0;
  }
  if (topic) {
    const d = BUILT_IN_DETECTORS.find((x) => x.id === topic);
    const aspect = ASPECTS[topic];
    if (!d && !aspect) throw new UsageError(`Unknown detector or topic "${topic}". Run "null-vector explain" for the list.`);
    if (d) io.stdout(`${d.id} (${categoryLabel(lang, d.category)})\n  ${d.summary[lang]}\n`);
    if (aspect) io.stdout(`${aspect.label[lang]}\n  ${es ? 'Cómo verificarlo' : 'How to verify it'}: ${aspect.verify[lang]}\n`);
    return 0;
  }
  const lines = [es ? `${BUILT_IN_DETECTORS.length} detectores:` : `${BUILT_IN_DETECTORS.length} detectors:`];
  let last = '';
  for (const d of BUILT_IN_DETECTORS) {
    if (d.category !== last) {
      lines.push(`\n${categoryLabel(lang, d.category)}`);
      last = d.category;
    }
    lines.push(`  ${d.id.padEnd(28)} ${d.summary[lang]}`);
  }
  lines.push('', es ? 'También: null-vector explain states · null-vector explain scoring' : 'Also: null-vector explain states · null-vector explain scoring');
  io.stdout(`${lines.join('\n')}\n`);
  return 0;
}

export async function run(argv: string[], io: CliIO): Promise<number> {
  let args: ParsedArgs;
  try {
    args = parseArgs(argv);
    if (args.flags.has('version')) {
      io.stdout(`${VERSION}\n`);
      return 0;
    }
    if (args.flags.has('help') || !args.command || args.command === 'help') {
      io.stdout(usage());
      return args.command || args.flags.has('help') ? 0 : 2;
    }
    switch (args.command) {
      case 'analyze':
        return await cmdAnalyze(args, io);
      case 'map':
        return await cmdMap(args, io);
      case 'audit':
        return await cmdAudit(args, io);
      case 'next':
        return await cmdNext(args, io);
      case 'compare':
        return await cmdCompare(args, io);
      case 'validate':
        return cmdValidate(args, io);
      case 'init':
        return cmdInit(args, io);
      case 'explain':
        return cmdExplain(args, io);
      default:
        throw new UsageError(`Unknown command "${args.command}". Run null-vector --help`);
    }
  } catch (error) {
    if (error instanceof ModelError) {
      io.stderr(`null-vector: the model has ${error.issues.length} problem(s):\n${error.message.split('\n').map((l) => `  ${l}`).join('\n')}\n`);
      return 2;
    }
    if (error instanceof UsageError) {
      io.stderr(`null-vector: ${error.message}\n`);
      return 2;
    }
    io.stderr(`null-vector: ${(error as Error)?.message ?? String(error)}\n`);
    return 2;
  }
}

export { parseArgs, UsageError };
