export const EVIDENCE_ROOT_DEFAULT = 'D:\\ai-upcycler-target\\evidence';
export const EVIDENCE_ROOT_ENV = 'AI_UPCYCLER_EVIDENCE_ROOT';

/**
 * The six captures the two-device acceptance run requires. IDs are stable so
 * the runbook, the CLI report, and the tests all name the same evidence.
 */
export const REQUIRED_EVIDENCE = [
  {
    id: 'qr',
    label: 'Windows master shows QR and the Android worker joins by scan',
    file: '01-qr-pairing.png',
  },
  {
    id: 'otp',
    label: 'Android master issues OTP and the Windows desktop worker joins',
    file: '02-otp-pairing.png',
  },
  {
    id: 'split-plan',
    label: 'GGUF split plan lists contributing devices',
    file: '03-split-plan.png',
  },
  {
    id: 'chat-stream',
    label: 'Chat/vision reply streams with contributor badges',
    file: '04-chat-stream.png',
  },
  {
    id: 'cloud-image',
    label: 'Master generates one cloud image',
    file: '05-cloud-image.png',
  },
  {
    id: 'unpair',
    label: 'Unpair revokes worker access',
    file: '06-unpair-revoke.png',
  },
];

/** All local artifacts stay on D:. Accept either Windows separator. */
export function isUnderDriveD(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }
  const normalized = value.replace(/\//g, '\\');
  return /^[dD]:\\/.test(normalized);
}

export function evidencePath(root, file) {
  const separator = root.endsWith('\\') || root.endsWith('/') ? '' : '\\';
  return `${root}${separator}${file}`;
}

/**
 * Pure checker: existence is injected so tests never touch the real D: drive.
 * An off-D: root short-circuits to "no evidence" without any filesystem probe.
 */
export function collectEvidence(root, exists) {
  const onDriveD = isUnderDriveD(root);
  return {
    root,
    onDriveD,
    items: REQUIRED_EVIDENCE.map((item) => {
      const path = evidencePath(root, item.file);
      return {
        id: item.id,
        label: item.label,
        file: item.file,
        path,
        present: onDriveD ? exists(path) : false,
      };
    }),
  };
}

export function missingEvidence(report) {
  return report.items.filter((item) => !item.present);
}

export function formatEvidenceReport(report, { dryRun = false } = {}) {
  const missing = missingEvidence(report);
  const lines = [
    dryRun ? 'Two-device E2E evidence — DRY RUN' : 'Two-device E2E evidence',
    `Evidence root: ${report.root}`,
  ];

  if (!report.onDriveD) {
    lines.push('INVALID: the evidence root must be on D: (all local artifacts stay on D:).');
  }

  for (const item of report.items) {
    lines.push(`- [${item.present ? 'x' : ' '}] ${item.id}: ${item.label} — ${item.path}`);
  }

  if (report.onDriveD && missing.length === 0) {
    lines.push('All required evidence found.');
  } else {
    const ids = missing.length > 0 ? missing.map((item) => item.id).join(', ') : 'invalid root';
    lines.push(`MISSING EVIDENCE (${missing.length}): ${ids}`);
  }

  lines.push('Full runbook: docs/runbooks/two-device-e2e.md');
  return lines.join('\n');
}
