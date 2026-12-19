# W3 Verification CLI

Both commands are standalone (`tsx`) and require no database, Express server,
production data, or secrets.

## Generate manifest

```powershell
npm run dataset:manifest -- tests/fixtures/datasets/v1-synthetic tests/fixtures/datasets/v1-synthetic/manifest.json v1 1.0.0 records.jsonl
```

For multiple files use a comma-separated list:

```powershell
npm run dataset:manifest -- <dataset-dir> <output-manifest> <dataset-version> <schema-version> "records.jsonl,metadata.txt"
```

## Verify

```powershell
npm run dataset:verify -- tests/fixtures/datasets/v1-synthetic tests/fixtures/datasets/v1-synthetic/manifest.json
```

Output includes a `PASS`/`FAIL` line per file, expected/actual byte sizes and
digests, unexpected files, and `Overall result: VERIFIED` or
`VERIFICATION FAILED`. The process exit code is `0` on success and `1` on any
failure, invalid JSON, missing manifest, or invalid arguments.

On a successful strict verification the CLI prints a deterministic release
digest. It is `SHA-256(fileName \0 expectedFileChecksumBytes)` over files sorted
by name. This digest is provenance metadata for an approved EAS attestation;
individual file checksums remain authoritative for integrity verification.

## Synthetic negative tests

Copy the fixture to a temporary directory, then:

1. Change one byte in `records.jsonl` → verification FAIL (non-zero exit).
2. Delete `records.jsonl` → verification FAIL.
3. Add `extra.txt` → unexpected file FAIL in strict mode.
4. Replace the manifest with invalid JSON → verification error, non-zero exit.

No blockchain transaction is submitted by either CLI command.
