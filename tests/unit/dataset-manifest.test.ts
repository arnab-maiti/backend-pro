import { validateDatasetManifest } from '../../src/modules/datasets/dataset-manifest';
import {
  DATASET_CHECKSUM_ALGORITHM,
  DATASET_MANIFEST_VERSION,
} from '../../src/modules/datasets/dataset-manifest.schema';

describe('Dataset manifest validation', () => {
  const validManifest = {
    manifestVersion: DATASET_MANIFEST_VERSION,
    datasetVersion: 'v1',
    schemaVersion: '1.0.0',
    checksumAlgorithm: DATASET_CHECKSUM_ALGORITHM,
    generatedAt: '2026-12-19T06:00:00.000Z',
    totalRecordCount: 10,
    files: [
      {
        fileName: 'records.jsonl',
        fileSizeBytes: 1024,
        recordCount: 10,
        checksum: 'a'.repeat(64),
      },
    ],
  };

  it('accepts a valid manifest', () => {
    expect(validateDatasetManifest(validManifest)).toBe(true);
  });

  it('rejects null, arrays and non-object values', () => {
    expect(validateDatasetManifest(null)).toBe(false);
    expect(validateDatasetManifest([])).toBe(false);
    expect(validateDatasetManifest('manifest')).toBe(false);
  });

  it('rejects an unsupported manifest version', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        manifestVersion: 'unknown',
      }),
    ).toBe(false);
  });

  it('rejects an unsupported checksum algorithm', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        checksumAlgorithm: 'md5',
      }),
    ).toBe(false);
  });

  it('rejects invalid timestamps', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        generatedAt: 'not-a-date',
      }),
    ).toBe(false);
  });

  it('rejects negative record counts', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        totalRecordCount: -1,
      }),
    ).toBe(false);
  });

  it('rejects empty file lists', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [],
      }),
    ).toBe(false);
  });

  it('rejects invalid checksums', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [{ ...validManifest.files[0], checksum: 'invalid' }],
      }),
    ).toBe(false);
  });

  it('rejects duplicate filenames', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [
          validManifest.files[0],
          validManifest.files[0],
        ],
      }),
    ).toBe(false);
  });

  it('rejects filenames containing path separators', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [
          {
            ...validManifest.files[0],
            fileName: '../records.jsonl',
          },
        ],
      }),
    ).toBe(false);
  });

  it('rejects negative file sizes', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [
          {
            ...validManifest.files[0],
            fileSizeBytes: -10,
          },
        ],
      }),
    ).toBe(false);
  });

  it('rejects invalid optional record counts', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [
          {
            ...validManifest.files[0],
            recordCount: -5,
          },
        ],
      }),
    ).toBe(false);
  });

  it('rejects mismatched totalRecordCount', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        totalRecordCount: 999,
      }),
    ).toBe(false);
  });

  it('rejects filenames with control characters or dot segments', () => {
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [{ ...validManifest.files[0], fileName: '.' }],
      }),
    ).toBe(false);
    expect(
      validateDatasetManifest({
        ...validManifest,
        files: [{ ...validManifest.files[0], fileName: 'bad\nname.jsonl' }],
      }),
    ).toBe(false);
  });
});