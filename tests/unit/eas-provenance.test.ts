import {
  BASE_SEPOLIA_CHAIN_ID,
  BASE_SEPOLIA_EAS_CONTRACT,
  EAS_PROVENANCE_SCHEMA,
  EAS_PROVENANCE_SCHEMA_VERSION,
  buildAttestationPayload,
  encodeDatasetProvenanceData,
  executeAttestation,
  simulateAttestation,
  type DatasetProvenancePayload,
  type EASConfig,
  type EASSigner,
  type EASGateway,
} from '../../src/modules/datasets/eas-provenance';

describe('Base Sepolia EAS provenance', () => {
  const payload: DatasetProvenancePayload = {
    datasetVersion: 'v1',
    schemaVersion: '1.0.0',
    manifestVersion: 'agronavis.dataset-manifest.v1',
    datasetDigest: 'a'.repeat(64),
    totalRecordCount: 3,
    documentReference: 'ipfs://synthetic-v1-manifest',
  };

  const config: EASConfig = {
    rpcUrl: 'https://sepolia.base.org',
    schemaUid: `0x${'1'.repeat(64)}`,
    signerAddress: '0x0000000000000000000000000000000000000001',
  };

  it('uses only Base Sepolia configuration', () => {
    const built = buildAttestationPayload(payload, config);
    expect(built.chainId).toBe(BASE_SEPOLIA_CHAIN_ID);
    expect(built.chainId).toBe(84532);
    expect(built.contract).toBe(BASE_SEPOLIA_EAS_CONTRACT);
    expect(built.schema).toBe(EAS_PROVENANCE_SCHEMA);
    expect(built.schemaVersion).toBe(EAS_PROVENANCE_SCHEMA_VERSION);
  });

  it('builds deterministic ABI-encoded attestation data', () => {
    const first = encodeDatasetProvenanceData(payload);
    const second = encodeDatasetProvenanceData(payload);

    expect(first).toBe(second);
    expect(first.startsWith(payload.datasetDigest)).toBe(true);
    expect(first.length % 64).toBe(0);
  });

  it('does not include salts, photographs or raw records in the payload', () => {
    const built = buildAttestationPayload(payload, config);
    const concrete = { ...payload, documentReference: 'salt-SECRET photo:base64 record:PII' };
    const encoded = encodeDatasetProvenanceData(concrete);

    expect(encoded).not.toContain('SECRET');
    expect(encoded).not.toContain('photo:base64');
    expect(encoded).not.toContain('record:PII');
    expect(built.plain).toEqual(payload);
  });

  it('rejects an invalid dataset digest', () => {
    expect(() => encodeDatasetProvenanceData({ ...payload, datasetDigest: 'invalid' })).toThrow(
      'Invalid dataset digest',
    );
  });

  it('rejects a missing schema UID', () => {
    expect(() => buildAttestationPayload(payload, { ...config, schemaUid: '' })).toThrow(
      'schema UID',
    );
  });

  it('simulates attestations without submitting a transaction', async () => {
    const signer: EASSigner = {
      signTransaction: jest.fn(async () => '0xsigned'),
    };
    const gateway: EASGateway = {
      sendRawTransaction: jest.fn(async () => '0xhash'),
    };

    const receipt = await executeAttestation(payload, config, signer, gateway, false);

    expect(receipt.mode).toBe('dry-run');
    expect(receipt.transactionHash.startsWith('SIMULATED:')).toBe(true);
    expect(receipt.attestationUid).toBeNull();
    expect(signer.signTransaction).not.toHaveBeenCalled();
    expect(gateway.sendRawTransaction).not.toHaveBeenCalled();
  });

  it('submits through injected mocks only with explicit approval', async () => {
    const signer: EASSigner = {
      signTransaction: jest.fn(async () => '0xsigned'),
    };
    const gateway: EASGateway = {
      sendRawTransaction: jest.fn(async () => '0xactualtxhash'),
    };

    const receipt = await executeAttestation(payload, config, signer, gateway, true);

    expect(receipt.mode).toBe('submitted');
    expect(receipt.transactionHash).toBe('0xactualtxhash');
    expect(receipt.attestationUid).toBeNull();
    expect(signer.signTransaction).toHaveBeenCalledTimes(1);
    expect(gateway.sendRawTransaction).toHaveBeenCalledWith('0xsigned');
  });

  it('produces a deterministic simulated hash for identical payloads', () => {
    const first = simulateAttestation(payload, config);
    const second = simulateAttestation(payload, config);
    expect(first.transactionHash).toBe(second.transactionHash);
  });
});
