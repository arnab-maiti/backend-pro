/**
 * Regenerates the versioned synthetic crypto vectors using the production
 * implementations. Run with: npx tsx scripts/generate-crypto-vectors.ts
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { sha256FileBytes } from '../src/modules/datasets/checksum';
import {
  FIELD_RECORD_CANONICAL_FORMAT,
  FIELD_RECORD_INTEGRITY_VERSION,
  hashFieldRecordV1,
} from '../src/modules/field-records/integrity';

const SALTs = {
  baseline: 'abcdefghijklmnopabcdefghijklmnop',
  modified: 'abcdefghijklmnopabcdefghijklmnoq',
};

function baseCore(overrides: Record<string, unknown> = {}) {
  return {
    clientRecordId: 'vector-1',
    fieldId: 'TEST-FIELD-001',
    consent: {
      obtained: true,
      capturedAt: '2026-12-19T10:00:00.000Z',
      method: 'verbal_in_person',
    },
    readings: [{ readingType: 'soil_ph', value: 6.5, unit: 'pH' }],
    photos: [],
    capturedAt: '2026-12-19T10:01:00.000Z',
    location: {
      latitude: 22.5726,
      longitude: 88.3639,
      accuracyMeters: 5,
      capturedAt: '2026-12-19T10:00:30.000Z',
    },
    ...overrides,
  };
}

const vectors: Array<Record<string, unknown>> = [];

function addDatasetVector(input: Record<string, unknown>, shouldPass: boolean, note: string) {
  const text = (input.text as string) ?? '';
  vectors.push({
    id: `dataset-${vectors.length + 1}`,
    category: 'dataset-file-checksum',
    input,
    expected: {
      algorithm: 'SHA-256',
      digest: sha256FileBytes(Buffer.from(text, 'utf8')),
      bytes: Buffer.byteLength(text, 'utf8'),
    },
    algorithmVersion: 'agronavis.dataset-checksum.sha256.v1',
    shouldPass,
    note,
  });
}

addDatasetVector({ text: 'agronavis-synthetic-v1\n' }, true, 'Fixed input and expected SHA-256');
addDatasetVector({ text: 'agronavis-synthetic-v2\n' }, false, 'Modified input must change digest');
addDatasetVector({ text: '{"b":2,"a":1}\n' }, true, 'Reordered JSON object keys');
addDatasetVector({ text: '{"a": 1, "b": 2}\n' }, false, 'Whitespace differences change byte digest');
addDatasetVector({ text: '🌾 कृषि नavigates\n' }, true, 'Unicode text');
addDatasetVector({ text: 'কৃষি ক্ষেত্রের তথ্য\n' }, true, 'Bengali text');
addDatasetVector({ text: '{"value":12.340}\n' }, true, 'Decimal value as exact bytes');
addDatasetVector({ text: '{"value":null}\n' }, true, 'Explicit null property');
addDatasetVector({ text: '{"other":1}\n' }, false, 'Null versus missing property');

function addFieldVector(input: Record<string, unknown>, shouldPass: boolean, note: string) {
  const payload = input.payload as Record<string, unknown>;
  vectors.push({
    id: `field-record-${vectors.length + 1}`,
    category: 'field-record-salted-sha256',
    input,
    expected: {
      algorithm: 'SHA-256',
      digest: hashFieldRecordV1(payload, (input.salt as string) ?? SALTs.baseline),
      canonicalFormat: FIELD_RECORD_CANONICAL_FORMAT,
      integrityVersion: FIELD_RECORD_INTEGRITY_VERSION,
    },
    algorithmVersion: FIELD_RECORD_INTEGRITY_VERSION,
    shouldPass,
    note,
  });
}

addFieldVector({ payload: baseCore(), salt: SALTs.baseline }, true, 'Fixed field record input');
addFieldVector(
  { payload: baseCore({ capturedAt: '2026-12-19T10:05:00.000Z' }), salt: SALTs.baseline },
  false,
  'Modified timestamp must change hash',
);
addFieldVector(
  {
    payload: baseCore({
      location: { latitude: 22.5727, longitude: 88.3639, accuracyMeters: 5, capturedAt: '2026-12-19T10:00:30.000Z' },
    }),
    salt: SALTs.baseline,
  },
  false,
  'Modified coordinate must change hash',
);
addFieldVector(
  {
    payload: baseCore({
      photos: [{ localPhotoId: 'p1', checksum: 'a'.repeat(64) }],
    }),
    salt: SALTs.baseline,
  },
  true,
  'Synthetic photo checksum',
);
addFieldVector(
  {
    payload: baseCore({
      photos: [{ localPhotoId: 'p1', checksum: 'b'.repeat(64) }],
    }),
    salt: SALTs.baseline,
  },
  false,
  'Modified photo checksum must change hash',
);
addFieldVector({ payload: baseCore(), salt: SALTs.modified }, false, 'Modified salt must change hash');
addFieldVector(
  { payload: baseCore(), salt: SALTs.baseline, expectedDigestOverride: 'invalid' },
  false,
  'Invalid digest must fail verification',
);
addFieldVector(
  {
    payload: baseCore({
      readings: [{ readingType: 'soil_ph', value: 6.6, unit: 'pH' }],
    }),
    salt: SALTs.baseline,
    expectedDigestOverride: sha256FileBytes(Buffer.from('wrong-dataset-checksum', 'utf8')),
  },
  false,
  'Dataset checksum mismatch must fail verification',
);

vectors.push({
  id: 'dataset-mismatch-14',
  category: 'dataset-verification',
  input: {
    datasetVersion: 'v1',
    expectedChecksum: sha256FileBytes(Buffer.from('agronavis-synthetic-v1\n', 'utf8')),
    actualChecksum: sha256FileBytes(Buffer.from('agronavis-synthetic-v2\n', 'utf8')),
  },
  expected: { shouldPass: false },
  algorithmVersion: 'agronavis.dataset-checksum.sha256.v1',
  shouldPass: false,
  note: 'Dataset checksum mismatch is detected by the verifier',
});

const output = {
  vectorVersion: 'v1',
  generatedBy: 'scripts/generate-crypto-vectors.ts',
  dataClassification: 'synthetic-only',
  hashesIndependentlyValidatedBy: [
    'Node.js crypto.createHash("sha256")',
    'OpenSSL sha256sum (manual verification command in docs)',
    'Python hashlib.sha256 (tools/python/field_record_hash.py check-vectors)',
  ],
  vectors,
};

async function main(): Promise<void> {
  const outputPath = path.join(process.cwd(), 'tests/fixtures/crypto/v1/vectors.json');
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(
    outputPath,
    `${JSON.stringify(output, null, 2)}\n`,
    'utf8',
  );

  console.log(`Generated ${vectors.length} synthetic crypto vectors`);
}

void main();
