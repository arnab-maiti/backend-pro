
import { createHash } from 'node:crypto';

/**
 * Computes SHA-256 over the exact bytes provided.
 *
 * No JSON parsing, canonicalization, whitespace normalization,
 * or re-serialization is performed.
 */
export function sha256FileBytes(bytes: Uint8Array): string {
  return createHash('sha256')
    .update(bytes)
    .digest('hex');
}

/**
 * Validates a lowercase SHA-256 hexadecimal digest.
 * A SHA-256 digest must contain exactly 64 hex characters.
 */
export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/**
 * Converts a lowercase SHA-256 hex digest into 32 raw bytes.
 * Useful for future W4 Merkle Tree integration.
 */
export function sha256HexToBytes(hash: string): Uint8Array {
  if (!isSha256Hex(hash)) {
    throw new Error('Invalid SHA-256 hexadecimal digest');
  }

  return Buffer.from(hash, 'hex');
}
