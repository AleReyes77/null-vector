// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Alejandro Reyes. Part of NULL VECTOR.

import type { Detector } from '../types.js';
import { CONCLUSION_DETECTORS } from './conclusion.js';
import { CONTROL_DETECTORS } from './control.js';
import { DEPENDENCY_DETECTORS } from './dependency.js';
import { DETECTION_DETECTORS } from './detection.js';
import { EVIDENCE_DETECTORS } from './evidence.js';
import { INVENTORY_DETECTORS } from './inventory.js';
import { TELEMETRY_DETECTORS } from './telemetry.js';
import { TESTING_DETECTORS } from './testing.js';

/** Every built-in detector, grouped by the kind of uncertainty it looks for. */
export const BUILT_IN_DETECTORS: Detector[] = [
  ...CONCLUSION_DETECTORS,
  ...EVIDENCE_DETECTORS,
  ...TELEMETRY_DETECTORS,
  ...INVENTORY_DETECTORS,
  ...DETECTION_DETECTORS,
  ...TESTING_DETECTORS,
  ...DEPENDENCY_DETECTORS,
  ...CONTROL_DETECTORS,
];
