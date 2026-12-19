# W3 Manifest Format — `agronavis.dataset-manifest.v1`

The manifest is UTF-8 JSON. Files are listed in deterministic lexicographic
order by `fileName`.

```json
{
  "manifestVersion": "agronavis.dataset-manifest.v1",
  "datasetVersion": "v1",
  "schemaVersion": "1.0.0",
  "checksumAlgorithm": "sha256",
  "generatedAt": "2026-12-19T06:31:06.463Z",
  "totalRecordCount": 3,
  "files": [
    {
      "fileName": "records.jsonl",
      "fileSizeBytes": 341,
      "recordCount": 3,
      "checksum": "93a40d764af11825c766c9d50a39e511e31ba315cb1e6a705389fb87aa45ddbb"
    }
  ]
}
```

## Field rules

- `manifestVersion`: must equal `agronavis.dataset-manifest.v1`.
- `datasetVersion`, `schemaVersion`: non-empty strings identifying the release.
- `checksumAlgorithm`: must equal `sha256`.
- `generatedAt`: ISO-8601/parseable timestamp.
- `totalRecordCount`: non-negative safe integer, exactly the sum of all
  `recordCount` values.
- `files`: non-empty array. Each `fileName` must be a safe basename: no `/`,
  no `\`, no `.`/`..`, no control characters, no duplicates.
- `fileSizeBytes`: exact on-disk byte length, not character count.
- `recordCount`: optional non-negative integer. Generated for `.jsonl` files by
  counting non-empty lines.
- `checksum`: lowercase 64-character SHA-256 hex of the exact file bytes.

The manifest file itself is never included in its own `files` array. The
verifier's strict mode ignores the manifest path when it lives inside the
dataset directory.

## Verification detection matrix

| Condition | Result |
|---|---|
| File bytes changed | checksum mismatch (or checksum + size mismatch) |
| File size changed only | size mismatch |
| File removed | failed file with filesystem error |
| Extra file in directory | `unexpectedFiles` failure in strict mode |
| Symlink or directory where file expected | failed file |
| Unsafe path or duplicate file name | invalid manifest / unsafe path |
| Invalid JSON or version | invalid manifest / CLI exit code 1 |
| `totalRecordCount` inconsistent | invalid manifest |
