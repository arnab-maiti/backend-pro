export const DATASET_MANIFEST_VERSION = 'agronavis.dataset-manifest.v1' as const;

export const DATASET_CHECKSUM_ALGORITHM = 'sha256' as const;

export interface DatasetFileEntry {
  fileName: string;
  fileSizeBytes: number;
  recordCount?: number;
  checksum: string;
}

export interface DatasetManifest {
  manifestVersion: typeof DATASET_MANIFEST_VERSION;
  datasetVersion: string;
  schemaVersion: string;
  checksumAlgorithm: typeof DATASET_CHECKSUM_ALGORITHM;
  generatedAt: string;
  totalRecordCount: number;
  files: DatasetFileEntry[];
}