# W3 — Dataset Provenance and Integrity

W3 adds independent, offline dataset integrity verification and Base Sepolia EAS
provenance metadata for **approved** dataset releases. It does not change W1
field data ingestion or the W2 field-record hashing contract.

## Architecture

```
src/modules/datasets/
├── checksum.ts                  # exact-byte SHA-256 + digest validation
├── dataset-manifest.schema.ts   # versioned manifest types/constants
├── dataset-manifest.ts          # manifest structural validation
├── dataset-manifest-generator.ts# deterministic manifest generation
├── dataset-verifier.ts          # independent verification, strict extra-file checks
└── eas-provenance.ts            # Base Sepolia EAS payload construction/mocks
src/jobs/dataset-manifest.cli.ts # standalone generator
src/jobs/dataset-verify.cli.ts   # standalone verifier + release digest output
tests/fixtures/crypto/v1/        # shared synthetic vectors
tools/python/field_record_hash.py# minimal Python W2 reference
```

The CLI modules import only Node.js built-ins and the local dataset modules.
They have no Express, Supabase, database, or secret dependencies.

## Two distinct cryptographic operations

| Operation | Scope | Input bytes | Salt |
|---|---|---|---|
| W2 `agronavis.field-record.salted-sha256.v1` | one field record | `utf8(salt + canonicalFieldRecordV1(payload))` | per-record CSPRNG salt; included in submission |
| W3 `sha256` file checksum | complete dataset file | exact on-disk bytes, unchanged | none |

Dataset checksums are deliberately **not salted**. Adding a salt would prevent
independent verification from the published manifest.

W2 canonicalization is the internal, versioned contract
`agronavis.canonical-json.v1`. RFC 8785 compatibility is **not claimed**; no
official RFC 8785 vectors have been run in this repository.

Python reference limitation: `tools/python/field_record_hash.py` uses Python's
`json.dumps` for string escaping and float formatting. JavaScript and Python can
format some float edge cases differently, so cross-language compatibility is
claimed only for the shared synthetic vectors that pass, not for arbitrary
numbers.

Checksums are lowercase 64-character hexadecimal strings (32 bytes). A digest
can be converted to raw bytes with `sha256HexToBytes()` for future blockchain
use; W3 does not implement W4 weekly Merkle trees.

## Shared vectors

`tests/fixtures/crypto/v1/vectors.json` contains synthetic-only vectors for
fixed/modified input, key order, whitespace, Unicode, Bengali, decimals, null
vs missing properties, salts, timestamps, coordinates, photo checksums, invalid
digests, and dataset checksum mismatch. Each vector records its input, expected
output, algorithm version and `shouldPass`.

Regenerate expected digests only with the production implementations:

```powershell
npx tsx scripts/generate-crypto-vectors.ts
npm test -- --runInBand tests/unit/shared-crypto-vectors.test.ts
python tools/python/field_record_hash.py check-vectors tests/fixtures/crypto/v1/vectors.json
```

Independent digest validation for a fixed vector can be done with Python's
standard library:

```powershell
python -c "import hashlib; print(hashlib.sha256(b'abc').hexdigest())"
```

## Release procedure

1. Freeze the dataset files in a release directory. Only synthetic fixtures are
   used in this repository's tests.
2. Generate the manifest with `npm run dataset:manifest` (see
   `W3_VERIFICATION_CLI.md`).
3. Verify strictly: `npm run dataset:verify -- <dir> <manifest>`. Confirm
   `Overall result: VERIFIED`, zero unexpected files, and record the printed
   `Release digest (SHA-256)`.
4. Obtain documented human approval for the specific release digest. No
   on-chain transaction is sent by the verification CLI.
5. Configure `EAS_BASE_SEPOLIA_RPC_URL` and `EAS_DATASET_SCHEMA_UID` from
   environment variables. Register the EAS schema on Base Sepolia if it does
   not already exist; the schema UID must be recorded, never invented.
6. Build an `AttestationPayload` with `buildAttestationPayload()` and use
   `executeAttestation(..., enableAttestation=true)` only with an injected
   signer and gateway after approval. Unit tests mock these interfaces.
7. Record the real transaction hash and attestation UID returned by the chain
   in the release notes. If unavailable, write `pending` — never fabricate.

## Privacy

The manifest lists file names, sizes, record counts and checksums only. The EAS
payload contains the dataset version, schema version, manifest version, digest,
record count and a document reference supplied by the operator. Never include
farmer identifiers, consent details, salts, photographs, raw records or private
keys. The verification CLI prints only hashes and file metadata.
