import { lstat, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { generateDatasetManifest } from '../../src/modules/datasets/dataset-manifest-generator';
import { sha256FileBytes } from '../../src/modules/datasets/checksum';

describe('Dataset manifest generator', () => {
  let datasetDirectory: string;

  beforeEach(async () => {
    datasetDirectory = await mkdtemp(path.join(os.tmpdir(), 'agronavis-dataset-'));
  });

  afterEach(async () => {
    await rm(datasetDirectory, { recursive: true, force: true });
  });

  it('generates a manifest with the correct file checksum and size', async () => {
    const content = '{"id":1}\n{"id":2}\n';

    await writeFile(path.join(datasetDirectory, 'records.jsonl'), content, 'utf8');

    const manifest = await generateDatasetManifest({
      datasetDirectory,
      datasetVersion: 'v1',
      schemaVersion: '1.0.0',
      files: ['records.jsonl'],
    });

    const expectedChecksum = sha256FileBytes(Buffer.from(content, 'utf8'));

    expect(manifest.datasetVersion).toBe('v1');
    expect(manifest.schemaVersion).toBe('1.0.0');
    expect(manifest.totalRecordCount).toBe(2);
    expect(manifest.files[0]).toEqual({
      fileName: 'records.jsonl',
      fileSizeBytes: Buffer.byteLength(content, 'utf8'),
      recordCount: 2,
      checksum: expectedChecksum,
    });
  });

  it('counts only non-empty JSONL lines', async () => {
    await writeFile(path.join(datasetDirectory, 'records.jsonl'), '{"id":1}\n\n{"id":2}\n', 'utf8');

    const manifest = await generateDatasetManifest({
      datasetDirectory,
      datasetVersion: 'v1',
      schemaVersion: '1.0.0',
      files: ['records.jsonl'],
    });

    expect(manifest.totalRecordCount).toBe(2);
  });

  it('supports non-JSONL files without a record count', async () => {
    await writeFile(path.join(datasetDirectory, 'metadata.txt'), 'Synthetic dataset', 'utf8');

    const manifest = await generateDatasetManifest({
      datasetDirectory,
      datasetVersion: 'v1',
      schemaVersion: '1.0.0',
      files: ['metadata.txt'],
    });

    expect(manifest.files[0].recordCount).toBeUndefined();
    expect(manifest.totalRecordCount).toBe(0);
  });

  it('sorts files deterministically by filename', async () => {
    await writeFile(path.join(datasetDirectory, 'b.jsonl'), '{"id":2}\n', 'utf8');
    await writeFile(path.join(datasetDirectory, 'a.jsonl'), '{"id":1}\n', 'utf8');

    const manifest = await generateDatasetManifest({
      datasetDirectory,
      datasetVersion: 'v1',
      schemaVersion: '1.0.0',
      files: ['b.jsonl', 'a.jsonl'],
    });

    expect(manifest.files.map((f) => f.fileName)).toEqual(['a.jsonl', 'b.jsonl']);
    expect(manifest.totalRecordCount).toBe(2);
  });

  it('rejects an empty file list', async () => {
    await expect(
      generateDatasetManifest({
        datasetDirectory,
        datasetVersion: 'v1',
        schemaVersion: '1.0.0',
        files: [],
      }),
    ).rejects.toThrow('At least one dataset file is required');
  });

  it('rejects invalid filenames', async () => {
    await expect(
      generateDatasetManifest({
        datasetDirectory,
        datasetVersion: 'v1',
        schemaVersion: '1.0.0',
        files: ['../outside.jsonl'],
      }),
    ).rejects.toThrow('Invalid dataset filename');
  });

  it('rejects duplicate filenames', async () => {
    await writeFile(path.join(datasetDirectory, 'records.jsonl'), '{"id":1}\n', 'utf8');
    await expect(
      generateDatasetManifest({
        datasetDirectory,
        datasetVersion: 'v1',
        schemaVersion: '1.0.0',
        files: ['records.jsonl', 'records.jsonl'],
      }),
    ).rejects.toThrow('Duplicate dataset filename');
  });

  it('rejects missing dataset files', async () => {
    await expect(
      generateDatasetManifest({
        datasetDirectory,
        datasetVersion: 'v1',
        schemaVersion: '1.0.0',
        files: ['missing.jsonl'],
      }),
    ).rejects.toThrow();
  });

  it('rejects symlinked dataset files', async () => {
    const target = path.join(datasetDirectory, 'target.jsonl');
    const link = path.join(datasetDirectory, 'records.jsonl');
    await writeFile(target, '{"id":1}\n', 'utf8');

    try {
      await symlink(target, link, 'file');
    } catch (error) {
      // Windows may require developer mode or elevated privileges for symlinks.
      // The production lstat guard remains; skip only the OS-specific setup.
      if ((error as NodeJS.ErrnoException).code === 'EPERM') return;
      throw error;
    }

    const stat = await lstat(link);
    if (!stat.isSymbolicLink()) return;

    await expect(
      generateDatasetManifest({
        datasetDirectory,
        datasetVersion: 'v1',
        schemaVersion: '1.0.0',
        files: ['records.jsonl'],
      }),
    ).rejects.toThrow('must not be a symlink');
  });
});