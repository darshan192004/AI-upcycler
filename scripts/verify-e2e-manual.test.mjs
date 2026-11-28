import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EVIDENCE_ROOT_DEFAULT,
  REQUIRED_EVIDENCE,
  collectEvidence,
  formatEvidenceReport,
  isUnderDriveD,
  missingEvidence,
} from './e2e-evidence.mjs';

test('required evidence covers QR, OTP, split plan, chat, cloud image and unpair', () => {
  const ids = REQUIRED_EVIDENCE.map((item) => item.id);
  for (const id of ['qr', 'otp', 'split-plan', 'chat-stream', 'cloud-image', 'unpair']) {
    assert.ok(ids.includes(id), `missing evidence item: ${id}`);
  }
  for (const item of REQUIRED_EVIDENCE) {
    assert.match(item.file, /^0[1-6]-.*\.png$/, `bad evidence file: ${item.file}`);
  }
});

test('isUnderDriveD accepts both separators and rejects other roots', () => {
  assert.equal(isUnderDriveD('D:\\ai-upcycler-target\\evidence'), true);
  assert.equal(isUnderDriveD('d:/ai-upcycler-target/evidence'), true);
  assert.equal(isUnderDriveD('C:\\evidence'), false);
  assert.equal(isUnderDriveD('evidence'), false);
  assert.equal(isUnderDriveD(''), false);
  assert.equal(isUnderDriveD(null), false);
});

test('collectEvidence checks each required file under the configured D: root', () => {
  const present = new Set([
    'D:\\ai-upcycler-target\\evidence\\01-qr-pairing.png',
    'D:\\ai-upcycler-target\\evidence\\05-cloud-image.png',
  ]);
  const queried = [];
  const report = collectEvidence('D:\\ai-upcycler-target\\evidence', (path) => {
    queried.push(path);
    return present.has(path);
  });

  assert.equal(report.onDriveD, true);
  assert.equal(report.items.length, REQUIRED_EVIDENCE.length);
  assert.deepEqual(
    report.items.map((item) => item.present),
    [true, false, false, false, true, false],
  );
  assert.equal(queried.length, REQUIRED_EVIDENCE.length);
  assert.deepEqual(missingEvidence(report).map((item) => item.id), [
    'otp',
    'split-plan',
    'chat-stream',
    'unpair',
  ]);
});

test('collectEvidence never probes the filesystem when the root is off D:', () => {
  let calls = 0;
  const report = collectEvidence('C:\\evidence', () => {
    calls += 1;
    return true;
  });

  assert.equal(report.onDriveD, false);
  assert.equal(calls, 0);
  assert.equal(missingEvidence(report).length, REQUIRED_EVIDENCE.length);
});

test('dry-run format names the dry run and lists each missing id and full path', () => {
  const report = collectEvidence(EVIDENCE_ROOT_DEFAULT, () => false);
  const output = formatEvidenceReport(report, { dryRun: true });

  assert.match(output, /DRY RUN/);
  assert.match(output, /MISSING EVIDENCE \(6\)/);
  assert.match(output, /otp/);
  assert.match(output, /D:\\ai-upcycler-target\\evidence\\02-otp-pairing\.png/);
  assert.match(output, /docs\/runbooks\/two-device-e2e\.md/);
});

test('normal format confirms a complete evidence set', () => {
  const report = collectEvidence(EVIDENCE_ROOT_DEFAULT, () => true);
  const output = formatEvidenceReport(report, { dryRun: false });

  assert.doesNotMatch(output, /DRY RUN/);
  assert.match(output, /All required evidence found/);
  assert.doesNotMatch(output, /MISSING EVIDENCE/);
});

test('format flags an invalid root even if every file would exist', () => {
  const report = collectEvidence('C:\\evidence', () => true);
  const output = formatEvidenceReport(report, { dryRun: false });

  assert.match(output, /must be on D:/);
  assert.match(output, /MISSING EVIDENCE/);
});
