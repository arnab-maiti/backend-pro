import {
  DATASET_CHECKSUM_ALGORITHM,
  DATASET_MANIFEST_VERSION,
  type DatasetManifest,
} from './dataset-manifest.schema';

import { isSha256Hex } from './checksum';

function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
}

function isSafeFileName(fileName: string): boolean {
  if (fileName.trim().length === 0) return false;
  if (fileName === '.' || fileName === '..') return false;
  if (fileName.includes('/') || fileName.includes('\\')) return false;
  // Disallow control characters and null bytes; keep names portable.
  if (hasControlCharacter(fileName)) return false;
  return true;
}

export function validateDatasetManifest(
  value: unknown,
): value is DatasetManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const manifest = value as Record<string, unknown>;

  if (manifest.manifestVersion !== DATASET_MANIFEST_VERSION) {
    return false;
  }

  if (
    typeof manifest.datasetVersion !== 'string' ||
    manifest.datasetVersion.trim().length === 0
  ) {
    return false;
  }

  if (
    typeof manifest.schemaVersion !== 'string' ||
    manifest.schemaVersion.trim().length === 0
  ) {
    return false;
  }

  if (manifest.checksumAlgorithm !== DATASET_CHECKSUM_ALGORITHM) {
    return false;
  }

  if (
    typeof manifest.generatedAt !== 'string' ||
    Number.isNaN(Date.parse(manifest.generatedAt))
  ) {
    return false;
  }

  if (
    !Number.isSafeInteger(manifest.totalRecordCount) ||
    (manifest.totalRecordCount as number) < 0
  ) {
    return false;
  }

  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    return false;
  }

  const fileNames = new Set<string>();
  let computedTotalRecordCount = 0;

  for (const entry of manifest.files) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return false;
    }

    const file = entry as Record<string, unknown>;

    if (typeof file.fileName !== 'string' || !isSafeFileName(file.fileName)) {
      return false;
    }

    if (fileNames.has(file.fileName)) {
      return false;
    }

    fileNames.add(file.fileName);

    if (
      !Number.isSafeInteger(file.fileSizeBytes) ||
      (file.fileSizeBytes as number) < 0
    ) {
      return false;
    }

    if (file.recordCount !== undefined) {
      if (
        !Number.isSafeInteger(file.recordCount) ||
        (file.recordCount as number) < 0
      ) {
        return false;
      }
      computedTotalRecordCount += file.recordCount as number;
    }

    if (!isSha256Hex(file.checksum)) {
      return false;
    }
  }

  if (computedTotalRecordCount !== manifest.totalRecordCount) {
    return false;
  }

  return true;
}