import { existsSync } from 'node:fs';
import process from 'node:process';
import {
  EVIDENCE_ROOT_DEFAULT,
  EVIDENCE_ROOT_ENV,
  collectEvidence,
  formatEvidenceReport,
  missingEvidence,
} from './e2e-evidence.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const rootIndex = args.indexOf('--root');
const root =
  (rootIndex >= 0 ? args[rootIndex + 1] : undefined) ??
  process.env[EVIDENCE_ROOT_ENV] ??
  EVIDENCE_ROOT_DEFAULT;

const report = collectEvidence(root, (path) => existsSync(path));
console.log(formatEvidenceReport(report, { dryRun }));

// A dry run is a preview: it reports missing evidence but is never a gate.
// A normal run fails when evidence is absent or the root is not on D:.
if (!dryRun && (!report.onDriveD || missingEvidence(report).length > 0)) {
  process.exitCode = 1;
}
