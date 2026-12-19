/**
 * Versioned Base Sepolia EAS provenance integration for approved dataset
 * releases.
 *
 * SECURITY CONTRACT
 * - This module never reads, transmits, or stores farmer PII, salts, photos,
 *   or raw field records.
 * - The attestation payload contains only the dataset version, schema version,
 *   digest, manifest version, record count and a document reference.
 * - No transaction is submitted unless executeAttestation is called with an
 *   enableAttestation=true flag AND an injected signer by an explicitly
 *   approved operator. The CLI/default path is dry-run only.
 */
import { createHash } from 'node:crypto';

import { isSha256Hex } from './checksum';

export const BASE_SEPOLIA_CHAIN_ID = 84532;
export const BASE_SEPOLIA_EAS_CONTRACT = '0x4200000000000000000000000000000000000021';
export const EAS_PROVENANCE_SCHEMA_VERSION = 'agronavis.dataset-eas-provenance.v1';

/** EAS schema registration string. The schema UID must be supplied via config; it is not fabricated here. */
export const EAS_PROVENANCE_SCHEMA =
  'bytes32 datasetDigest,string datasetVersion,string schemaVersion,string manifestVersion,uint64 recordCount,string documentReference';

export interface DatasetProvenancePayload {
  datasetVersion: string;
  schemaVersion: string;
  manifestVersion: string;
  datasetDigest: string;
  totalRecordCount: number;
  documentReference: string;
}

export interface AttestationPayload {
  schema: string;
  schemaVersion: string;
  chainId: number;
  contract: string;
  recipient: string;
  data: string;
  plain: DatasetProvenancePayload;
}

export interface EASConfig {
  rpcUrl: string;
  schemaUid: string;
  signerAddress?: string;
}

export interface EASSigner {
  /** Returns a signed eth_sendRawTransaction payload. Never log private material. */
  signTransaction: (input: {
    to: string;
    chainId: number;
    data: string;
  }) => Promise<string>;
}

export interface EASGateway {
  sendRawTransaction: (rawTransaction: string) => Promise<string>;
}

export interface AttestationReceipt {
  transactionHash: string;
  attestationUid: string | null;
  mode: 'dry-run' | 'submitted';
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
}

function encodeUint(value: number | bigint): string {
  return BigInt(value).toString(16).padStart(64, '0');
}

function encodeBytes32(hexDigest: string): string {
  return hexDigest.toLowerCase();
}

function encodeAbiString(value: string): string {
  const bytes = Buffer.from(value, 'utf8');
  const length = encodeUint(bytes.length);
  const hex = bytes.toString('hex');
  return length + hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
}

/** Deterministic ABI encoding of the EAS attestation data field. */
export function encodeDatasetProvenanceData(payload: DatasetProvenancePayload): string {
  if (!isSha256Hex(payload.datasetDigest)) {
    throw new Error('Invalid dataset digest: expected lowercase 64-character SHA-256 hex');
  }
  if (!payload.datasetVersion || !payload.schemaVersion || !payload.manifestVersion) {
    throw new Error('Version fields are required');
  }
  if (!Number.isSafeInteger(payload.totalRecordCount) || payload.totalRecordCount < 0) {
    throw new Error('totalRecordCount must be a non-negative safe integer');
  }
  if (
    !payload.documentReference ||
    hasControlCharacter(payload.documentReference) ||
    payload.documentReference.length > 512
  ) {
    throw new Error('Invalid documentReference');
  }

  const headWords = 6; // 1 digest + 5 dynamic offsets (4 strings + count packed as uint64)
  let offset = headWords * 32;
  const tails: string[] = [];

  const dynamic = (value: string): string => {
    const word = encodeUint(offset);
    const encoded = encodeAbiString(value);
    offset += encoded.length / 2;
    tails.push(encoded);
    return word;
  };

  return (
    encodeBytes32(payload.datasetDigest) +
    dynamic(payload.datasetVersion) +
    dynamic(payload.schemaVersion) +
    dynamic(payload.manifestVersion) +
    encodeUint(payload.totalRecordCount) +
    dynamic(payload.documentReference) +
    tails.join('')
  );
}

export function buildAttestationPayload(
  payload: DatasetProvenancePayload,
  config: EASConfig,
): AttestationPayload {
  if (!config.rpcUrl || !config.schemaUid || !/^0x[a-f0-9]{64}$/i.test(config.schemaUid)) {
    throw new Error('EAS RPC URL and schema UID are required');
  }

  return {
    schema: EAS_PROVENANCE_SCHEMA,
    schemaVersion: EAS_PROVENANCE_SCHEMA_VERSION,
    chainId: BASE_SEPOLIA_CHAIN_ID,
    contract: BASE_SEPOLIA_EAS_CONTRACT,
    recipient: '0x0000000000000000000000000000000000000000',
    data: encodeDatasetProvenanceData(payload),
    plain: payload,
  };
}

export function simulateAttestation(
  payload: DatasetProvenancePayload,
  config: EASConfig,
): AttestationReceipt {
  const built = buildAttestationPayload(payload, config);
  const simulatedHash = `0x${createHash('sha256')
    .update(`${BASE_SEPOLIA_CHAIN_ID}:${built.contract}:${built.data}`)
    .digest('hex')}`;

  // Explicitly NOT a real transaction hash or attestation UID. It is a local
  // deterministic digest of the payload, prefixed to make that unambiguous.
  return {
    transactionHash: `SIMULATED:${simulatedHash}`,
    attestationUid: null,
    mode: 'dry-run',
  };
}

export async function executeAttestation(
  payload: DatasetProvenancePayload,
  config: EASConfig,
  signer: EASSigner,
  gateway: EASGateway,
  enableAttestation: boolean,
): Promise<AttestationReceipt> {
  if (!enableAttestation) {
    return simulateAttestation(payload, config);
  }

  const built = buildAttestationPayload(payload, config);
  const rawTransaction = await signer.signTransaction({
    to: built.contract,
    chainId: built.chainId,
    data: built.data,
  });

  return {
    transactionHash: await gateway.sendRawTransaction(rawTransaction),
    attestationUid: null,
    mode: 'submitted',
  };
}
