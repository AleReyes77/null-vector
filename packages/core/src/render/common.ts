// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

import { NOT_EXPECTED_SYMBOL, STATE_SYMBOL, WEAKNESS_SYMBOL } from '../catalog.js';
import type { Cell, Priority, Report } from '../types.js';

/** `████░░░░` for a value between 0 and 1. */
export function bar(value: number, width = 20): string {
  const full = Math.round(Math.max(0, Math.min(1, value)) * width);
  return '█'.repeat(full) + '░'.repeat(width - full);
}

/** Wraps prose to a width, indenting every line. */
export function wrap(text: string, width: number, indent = ''): string {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line && indent.length + line.length + 1 + word.length > width) {
        out.push(indent + line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    out.push(indent + line);
  }
  return out.join('\n');
}

export const pad = (s: string, n: number): string => (s.length >= n ? s : s + ' '.repeat(n - s.length));
export const padStart = (s: string, n: number): string => (s.length >= n ? s : ' '.repeat(n - s.length) + s);

/** Escapes text for HTML (content and attribute values). */
export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Escapes Markdown control characters so model text can never inject links, images or HTML. */
export function escMd(text: string): string {
  return text.replace(/[\\`*_[\]<>|~!#]/g, (c) => `\\${c}`).replace(/\r?\n/g, ' ');
}

/** Symbol of a cell in the knowledge map. */
export function cellSymbol(cell: Cell | undefined): string {
  if (!cell) return NOT_EXPECTED_SYMBOL;
  if ((cell.state === 'verified' || cell.state === 'observed') && cell.result === 'fail') return WEAKNESS_SYMBOL;
  return STATE_SYMBOL[cell.state];
}

export const PRIORITY_ORDER: Priority[] = ['critical', 'high', 'medium', 'low'];

/** Findings that do not explain a listed null vector (asset-level and rule-level findings). */
export function looseFindings(report: Report): Report['findings'] {
  const zones = new Set(report.nullVectors.map((v) => v.id));
  return report.findings.filter((f) => !f.zone || !zones.has(f.zone));
}

export function location(ref: { file: string; line?: number } | undefined): string {
  if (!ref) return '';
  return ref.line ? `${ref.file}:${ref.line}` : ref.file;
}

/** Display name of an asset in a report. */
export function assetName(report: Report, id: string): string {
  return report.map.find((m) => m.asset.id === id)?.asset.name ?? id;
}
