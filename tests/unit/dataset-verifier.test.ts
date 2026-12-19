import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { generateDatasetManifest } from '../../src/modules/datasets/dataset-manifest-generator';
import { verifyDatasetManifest } from '../../src/modules/datasets/dataset-verifier';

describe('Dataset verifier', () => {
  let datasetDirectory: string;

  beforeEach(async () => {
    datasetDirectory = await mkdtemp(path.join(os.tmpdir(), 'agronavis-verify-'));
  });

  afterEach(async () => {
    await rm(datasetDirectory, { recursive: true, force: true });
  });

  async function createManifest() {
    await writeFile(path.join(datasetDirectory, 'records.jsonl'), '{"id":1}\n{"id":2}\n', 'utf8');

    return generateDatasetManifest({
      datasetDirectory,
      datasetVersion: 'v1',
      schemaVersion: '1.0.0',
      files: ['records.jsonl'],
    });
  }

  it('verifies an unchanged dataset successfully', async () => {
    const manifest = await createManifest();

    const report = await verifyDatasetManifest(datasetDirectory, manifest, { strict: true });

    expect(report.valid).toBe(true);
    expect(report.totalFiles).toBe(1);
    expect(report.verifiedFiles).toBe(1);
    expect(report.failedFiles).toBe(0);
    expect(report.unexpectedFiles).toEqual([]);
  });

  it('detects modified dataset content', async () => {
    const manifest = await createManifest();

    await writeFile(path.join(datasetDirectory, 'records.jsonl'), '{"id":999}\n', 'utf8');

    const report = await verifyDatasetManifest(datasetDirectory, manifest, { strict: true });

    expect(report.valid).toBe(false);
    expect(report.failedFiles).toBe(1);
    expect(report.results[0].error).toMatch(/Checksum|size mismatch/);
  });

  it('detects a missing dataset file', async () => {
    const manifest = await createManifest();

    await rm(path.join(datasetDirectory, 'records.jsonl'));

    const report = await verifyDatasetManifest(datasetDirectory, manifest, { strict: true });

    expect(report.valid).toBe(false);
    expect(report.failedFiles).toBe(1);
    expect(report.results[0].error).toBeDefined();
  });

  it('detects unexpected extra files in strict mode', async () => {
    const manifest = await createManifest();
    await writeFile(path.join(datasetDirectory, 'extra.txt'), 'unexpected', 'utf8');

    const report = await verifyDatasetManifest(datasetDirectory, manifest, { strict: true });
    expect(report.valid).toBe(false);
    expect(report.unexpectedFiles).toEqual(['extra.txt']);
  });

  it('ignores the manifest file when requested', async () => {
    const manifest = await createManifest();
    await writeFile(path.join(datasetDirectory, 'manifest.json'), JSON.stringify(manifest), 'utf8');

    const report = await verifyDatasetManifest(datasetDirectory, manifest, {
      strict: true,
      ignoreFiles: ['manifest.json'],
    });
    expect(report.valid).toBe(true);
    expect(report.unexpectedFiles).toEqual([]);
  });

  it('rejects an invalid manifest', async () => {
    await expect(
      verifyDatasetManifest(datasetDirectory, { manifestVersion: 'invalid' }),
    ).rejects.toThrow('Invalid dataset manifest');
  });

  it('reports the correct dataset version', async () => {
    const manifest = await createManifest();

    const report = await verifyDatasetManifest(datasetDirectory, manifest);

    expect(report.datasetVersion).toBe('v1');
  });

  it('rejects symlinked dataset files during verification', async () => {
    const manifest = await createManifest();
    const real = path.join(datasetDirectory, 'records.jsonl');
    const moved = path.join(datasetDirectory, 'real.jsonl');
    await rm(real);
    await writeFile(moved, '{"id":1}\n{"id":2}\n', 'utf8');

    try {
      await symlink(moved, real, 'file');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') return;
      throw error;
    }

    const stat = await (await import('node:fs/promises')).lstat(real);
    if (!stat.isSymbolicLink()) return;

    const report = await verifyDatasetManifest(datasetDirectory, manifest, { strict: true });
    expect(report.valid).toBe(false);
    expect(report.results[0].error).toMatch(/symbolic link/i);
  });
});