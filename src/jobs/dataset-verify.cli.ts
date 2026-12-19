import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { verifyDatasetManifest } from '../modules/datasets/dataset-verifier';
import { sha256HexToBytes } from '../modules/datasets/checksum';

async function main(): Promise<void> {
  const datasetDirectory = process.argv[2];
  const manifestPath = process.argv[3];
  const extraArg = process.argv[4];

  if (!datasetDirectory || !manifestPath || extraArg) {
    console.error(
      'Usage: npm run dataset:verify -- <dataset-directory> <manifest-path>',
    );
    process.exitCode = 1;
    return;
  }

  try {
    const resolvedDatasetDirectory = path.resolve(datasetDirectory);
    const resolvedManifestPath = path.resolve(manifestPath);

    const manifestContent = await readFile(resolvedManifestPath, 'utf8');

    let manifest: unknown;

    try {
      manifest = JSON.parse(manifestContent);
    } catch {
      throw new Error('Manifest contains invalid JSON');
    }

    const report = await verifyDatasetManifest(resolvedDatasetDirectory, manifest, {
      strict: true,
      ignoreFiles: [path.basename(resolvedManifestPath)],
    });

    console.log('\nAgronavis Dataset Verification');
    console.log('--------------------------------');
    console.log(`Dataset version: ${report.datasetVersion}`);
    console.log(`Total files:     ${report.totalFiles}`);
    console.log(`Verified files:  ${report.verifiedFiles}`);
    console.log(`Failed files:    ${report.failedFiles}`);
    console.log(`Unexpected:      ${report.unexpectedFiles.length}`);

    for (const result of report.results) {
      console.log(`\n[${result.valid ? 'PASS' : 'FAIL'}] ${result.fileName}`);
      console.log(`  Expected size: ${result.expectedSizeBytes}`);
      if (result.actualSizeBytes !== undefined) {
        console.log(`  Actual size:   ${result.actualSizeBytes}`);
      }
      console.log(`  Expected SHA-256: ${result.expectedChecksum}`);
      if (result.actualChecksum) {
        console.log(`  Actual SHA-256:   ${result.actualChecksum}`);
      }
      if (result.error) {
        console.log(`  Error: ${result.error}`);
      }
    }

    if (report.unexpectedFiles.length > 0) {
      console.log('\nUnexpected files (strict mode):');
      for (const name of report.unexpectedFiles) {
        console.log(`- ${name}`);
      }
    }

    if (report.valid) {
      // Aggregate the exact-byte per-file digests into a deterministic release
      // digest. This is provenance metadata only; it does not replace the
      // individual file checksums in the manifest.
      const ordered = [...report.results].sort((a, b) => a.fileName.localeCompare(b.fileName));
      const releaseDigest = createHash('sha256');
      for (const result of ordered) {
        releaseDigest.update(result.fileName, 'utf8');
        releaseDigest.update('\0', 'utf8');
        releaseDigest.update(sha256HexToBytes(result.expectedChecksum));
      }
      const digestHex = releaseDigest.digest('hex');
      console.log(`\nRelease digest (SHA-256): ${digestHex}`);
      console.log(`Release digest bytes:     ${Buffer.from(digestHex, 'hex').toString('base64url')}`);
      console.log('Use this digest for EAS provenance after strict verification passes.');
    }

    console.log(`\nOverall result: ${report.valid ? 'VERIFIED' : 'VERIFICATION FAILED'}`);

    if (!report.valid) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(
      'Dataset verification error:',
      error instanceof Error ? error.message : String(error),
    );

    process.exitCode = 1;
  }
}

void main();