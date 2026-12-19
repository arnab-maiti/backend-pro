import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { sha256FileBytes } from './checksum';
import { validateDatasetManifest } from './dataset-manifest';
import type { DatasetManifest } from './dataset-manifest.schema';

export interface DatasetFileVerification {
  fileName: string;
  valid: boolean;
  expectedChecksum: string;
  actualChecksum?: string;
  expectedSizeBytes: number;
  actualSizeBytes?: number;
  error?: string;
}

export interface DatasetVerificationReport {
  valid: boolean;
  datasetVersion: string;
  totalFiles: number;
  verifiedFiles: number;
  failedFiles: number;
  unexpectedFiles: string[];
  results: DatasetFileVerification[];
}

export interface VerifyDatasetManifestOptions {
  /** When true (default), fail if the directory contains files not listed in the manifest. */
  strict?: boolean;
  /** File names to ignore during strict extra-file detection (e.g. the manifest file itself). */
  ignoreFiles?: string[];
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
}

function isSafeFileName(fileName: string): boolean {
  return (
    typeof fileName === 'string' &&
    fileName.trim().length > 0 &&
    fileName !== '.' &&
    fileName !== '..' &&
    path.basename(fileName) === fileName &&
    !fileName.includes('/') &&
    !fileName.includes('\\') &&
    !hasControlCharacter(fileName)
  );
}

export async function verifyDatasetManifest(
  datasetDirectory: string,
  manifest: unknown,
  options: VerifyDatasetManifestOptions = {},
): Promise<DatasetVerificationReport> {
  if (!validateDatasetManifest(manifest)) {
    throw new Error('Invalid dataset manifest');
  }

  const { strict = true, ignoreFiles = [] } = options;
  const validManifest: DatasetManifest = manifest;
  const results: DatasetFileVerification[] = [];
  const manifestFileNames = new Set(validManifest.files.map((f) => f.fileName));

  for (const file of validManifest.files) {
    if (!isSafeFileName(file.fileName)) {
      results.push({
        fileName: String(file.fileName),
        valid: false,
        expectedChecksum: file.checksum,
        expectedSizeBytes: file.fileSizeBytes,
        error: 'Unsafe file path in manifest',
      });
      continue;
    }

    const filePath = path.join(datasetDirectory, file.fileName);

    try {
      const fileStats = await lstat(filePath);

      if (fileStats.isSymbolicLink()) {
        throw new Error('Path is a symbolic link');
      }

      if (!fileStats.isFile()) {
        throw new Error('Path is not a regular file');
      }

      const bytes = await readFile(filePath);
      const actualChecksum = sha256FileBytes(bytes);
      const actualSizeBytes = bytes.length;

      const sizeMatches = actualSizeBytes === file.fileSizeBytes;
      const checksumMatches = actualChecksum === file.checksum;
      const valid = checksumMatches && sizeMatches;

      let error: string | undefined;
      if (!sizeMatches && !checksumMatches) {
        error = 'Checksum and file size mismatch';
      } else if (!sizeMatches) {
        error = 'File size mismatch';
      } else if (!checksumMatches) {
        error = 'Checksum mismatch';
      }

      results.push({
        fileName: file.fileName,
        valid,
        expectedChecksum: file.checksum,
        actualChecksum,
        expectedSizeBytes: file.fileSizeBytes,
        actualSizeBytes,
        ...(error ? { error } : {}),
      });
    } catch (error) {
      results.push({
        fileName: file.fileName,
        valid: false,
        expectedChecksum: file.checksum,
        expectedSizeBytes: file.fileSizeBytes,
        error: error instanceof Error ? error.message : 'Unknown file error',
      });
    }
  }

  let unexpectedFiles: string[] = [];
  if (strict) {
    const ignore = new Set(ignoreFiles.map((name) => path.basename(name)));
    const dirEntries = await readdir(datasetDirectory, { withFileTypes: true });
    unexpectedFiles = dirEntries
      .filter((entry) => entry.isFile() || entry.isSymbolicLink())
      .map((entry) => entry.name)
      .filter((name) => !manifestFileNames.has(name) && !ignore.has(name))
      .sort((a, b) => a.localeCompare(b));
  }

  const verifiedFiles = results.filter((result) => result.valid).length;
  const failedFiles = results.length - verifiedFiles;
  const valid = failedFiles === 0 && unexpectedFiles.length === 0;

  return {
    valid,
    datasetVersion: validManifest.datasetVersion,
    totalFiles: results.length,
    verifiedFiles,
    failedFiles,
    unexpectedFiles,
    results,
  };
}