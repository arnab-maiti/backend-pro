import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { isSha256Hex, sha256FileBytes } from '../../src/modules/datasets/checksum';
import {
  FIELD_RECORD_INTEGRITY_VERSION,
  hashFieldRecordV1,
  verifyFieldRecordV1,
} from '../../src/modules/field-records/integrity';

interface SharedVector {
  id: string;
  category: 'dataset-file-checksum' | 'field-record-salted-sha256' | 'dataset-verification';
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
  algorithmVersion: string;
  shouldPass: boolean;
  note: string;
}

interface SharedVectorDocument {
  vectorVersion: string;
  dataClassification: string;
  vectors: SharedVector[];
}

const vectorPath = path.join(
  process.cwd(),
  'tests/fixtures/crypto/v1/vectors.json',
);

describe('Shared synthetic crypto vectors', () => {
  let document: SharedVectorDocument;

  beforeAll(async () => {
    document = JSON.parse(await readFile(vectorPath, 'utf8')) as SharedVectorDocument;
  });

  it('uses only synthetic data and a supported vector version', () => {
    expect(document.vectorVersion).toBe('v1');
    expect(document.dataClassification).toBe('synthetic-only');
    expect(document.vectors.length).toBeGreaterThanOrEqual(14);
  });

  it('matches all dataset file checksum vectors', () => {
    const vectors = document.vectors.filter((v) => v.category === 'dataset-file-checksum');
    expect(vectors.length).toBeGreaterThan(0);

    for (const vector of vectors) {
      const digest = sha256FileBytes(Buffer.from(vector.input.text as string, 'utf8'));
      expect(digest).toBe(vector.expected.digest);
      expect(isSha256Hex(digest)).toBe(true);
    }
  });

  it('matches all field-record salted SHA-256 vectors', () => {
    const vectors = document.vectors.filter((v) => v.category === 'field-record-salted-sha256');
    expect(vectors.length).toBeGreaterThan(0);

    for (const vector of vectors) {
      const payload = vector.input.payload as Record<string, unknown>;
      const salt = vector.input.salt as string;
      const actual = hashFieldRecordV1(payload, salt);

      expect(vector.algorithmVersion).toBe(FIELD_RECORD_INTEGRITY_VERSION);
      expect(actual).toBe(vector.expected.digest);

      if (vector.input.expectedDigestOverride) {
        const override = vector.input.expectedDigestOverride as string;
        expect(override).not.toBe(actual);
        expect(verifyFieldRecordV1(payload, salt, override)).toBe(false);
      } else {
        expect(verifyFieldRecordV1(payload, salt, actual)).toBe(true);
      }
    }
  });

  it('detects the dataset checksum mismatch vector', () => {
    const vector = document.vectors.find((v) => v.category === 'dataset-verification');
    expect(vector).toBeDefined();
    expect(vector!.shouldPass).toBe(false);
    expect(vector!.input.actualChecksum).not.toBe(vector!.input.expectedChecksum);
  });
});
