import {
  sha256FileBytes,
  isSha256Hex,
  sha256HexToBytes,
} from '../../src/modules/datasets/checksum';

describe('Dataset checksum utilities', () => {
  describe('sha256FileBytes', () => {
    it('should generate the correct SHA-256 checksum', () => {
      const result = sha256FileBytes(Buffer.from('abc', 'utf8'));

      expect(result).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
    });

    it('should generate deterministic checksums', () => {
      const bytes = Buffer.from('dataset-v1', 'utf8');

      expect(sha256FileBytes(bytes)).toBe(sha256FileBytes(bytes));
    });

    it('should produce different checksums when bytes change', () => {
      expect(sha256FileBytes(Buffer.from('abc'))).not.toBe(
        sha256FileBytes(Buffer.from('abd')),
      );
    });
  });

  describe('isSha256Hex', () => {
    it('should accept a valid lowercase SHA-256 digest', () => {
      expect(
        isSha256Hex(
          'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        ),
      ).toBe(true);
    });

    it('should reject invalid digests', () => {
      expect(isSha256Hex('abc')).toBe(false);
      expect(isSha256Hex('z'.repeat(64))).toBe(false);
      expect(isSha256Hex('A'.repeat(64))).toBe(false);
      expect(isSha256Hex(123)).toBe(false);
    });
  });

  describe('sha256HexToBytes', () => {
    it('should convert a digest into 32 bytes', () => {
      const hash =
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

      const bytes = sha256HexToBytes(hash);

      expect(bytes).toHaveLength(32);
      expect(Buffer.from(bytes).toString('hex')).toBe(hash);
    });

    it('should reject an invalid digest', () => {
      expect(() => sha256HexToBytes('invalid')).toThrow(
        'Invalid SHA-256 hexadecimal digest',
      );
    });
  });
});