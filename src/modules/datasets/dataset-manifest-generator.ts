import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';

import { sha256FileBytes } from './checksum';
import {
  DATASET_CHECKSUM_ALGORITHM,
  DATASET_MANIFEST_VERSION,
  type DatasetManifest,
} from './dataset-manifest.schema';

export interface GenerateDatasetManifestOptions {
  datasetDirectory: string;
  datasetVersion: string;
  schemaVersion: string;
  files: string[];
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
}

function assertSafeFileName(fileName: string): void {
  if (
    !fileName ||
    fileName.trim().length === 0 ||
    fileName === '.' ||
    fileName === '..' ||
    path.basename(fileName) !== fileName ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    hasControlCharacter(fileName)
  ) {
    throw new Error(`Invalid dataset filename: ${fileName}`);
  }
}

function countJsonlRecords(content: string): number {
  // Count non-empty lines. This treats any non-empty line as a record; the
  // dataset format is JSONL and callers should supply valid JSONL files.
  return content.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
}

export async function generateDatasetManifest(
  options: GenerateDatasetManifestOptions,
): Promise<DatasetManifest> {
  const { datasetDirectory, datasetVersion, schemaVersion, files } = options;

  if (typeof datasetVersion !== 'string' || datasetVersion.trim().length === 0) {
    throw new Error('datasetVersion is required');
  }

  if (typeof schemaVersion !== 'string' || schemaVersion.trim().length === 0) {
    throw new Error('schemaVersion is required');
  }

  if (files.length === 0) {
    throw new Error('At least one dataset file is required');
  }

  const uniqueFiles = new Set<string>();
  for (const fileName of files) {
    assertSafeFileName(fileName);
    if (uniqueFiles.has(fileName)) {
      throw new Error(`Duplicate dataset filename: ${fileName}`);
    }
    uniqueFiles.add(fileName);
  }

  // Deterministic ordering regardless of caller input order.
  const orderedFiles = [...files].sort((a, b) => a.localeCompare(b));
  const fileEntries = [];

  for (const fileName of orderedFiles) {
    const filePath = path.join(datasetDirectory, fileName);
    const fileStats = await lstat(filePath);

    if (fileStats.isSymbolicLink()) {
      throw new Error(`Dataset path must not be a symlink: ${fileName}`);
    }

    if (!fileStats.isFile()) {
      throw new Error(`Dataset path is not a file: ${fileName}`);
    }

    const bytes = await readFile(filePath);
    const checksum = sha256FileBytes(bytes);

    const recordCount = fileName.endsWith('.jsonl')
      ? countJsonlRecords(bytes.toString('utf8'))
      : undefined;

    fileEntries.push({
      fileName,
      fileSizeBytes: bytes.length,
      ...(recordCount !== undefined ? { recordCount } : {}),
      checksum,
    });
  }

  const totalRecordCount = fileEntries.reduce(
    (total, file) => total + (file.recordCount ?? 0),
    0,
  );

  return {
    manifestVersion: DATASET_MANIFEST_VERSION,
    datasetVersion,
    schemaVersion,
    checksumAlgorithm: DATASET_CHECKSUM_ALGORITHM,
    generatedAt: new Date().toISOString(),
    totalRecordCount,
    files: fileEntries,
  };
}