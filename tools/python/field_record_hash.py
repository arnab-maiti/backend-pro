#!/usr/bin/env python3
"""Minimal Python reference for the versioned Agronavis W2 hashing contract.

This implementation is intentionally limited to scalar/string/array/object
values representable by JSON. It uses Python's json.dumps with ensure_ascii=False
and separators=(',', ':') as the closest standard-library equivalent to the
TypeScript JSON.stringify-based canonicalization. Number formatting is a known
limitation: JS and Python differ for some float edge cases, so cross-language
compatibility is only claimed for the shared synthetic vectors that pass.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Any

CANONICAL_FORMAT = "agronavis.canonical-json.v1"
INTEGRITY_VERSION = "agronavis.field-record.salted-sha256.v1"
CORE_KEYS = (
    "clientRecordId",
    "fieldId",
    "consent",
    "readings",
    "photos",
    "capturedAt",
    "location",
)


class CanonicalizationError(ValueError):
    pass


def canonical_json(value: Any) -> str:
    if value is None or isinstance(value, (bool, str)):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise CanonicalizationError("Canonical JSON cannot contain non-finite numbers")
        if value == 0:
            return "0"
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(item) for item in value) + "]"
    if isinstance(value, dict):
        entries = []
        for key in sorted(value.keys()):
            if value[key] is None:
                entries.append(json.dumps(key, ensure_ascii=False, separators=(",", ":")) + ":null")
            else:
                entries.append(
                    json.dumps(key, ensure_ascii=False, separators=(",", ":"))
                    + ":"
                    + canonical_json(value[key])
                )
        return "{" + ",".join(entries) + "}"
    raise CanonicalizationError(f"Unsupported canonical JSON value: {type(value).__name__}")


def core_payload(payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise CanonicalizationError("Field record payload must be an object")
    return {
        "clientRecordId": payload.get("clientRecordId"),
        "fieldId": payload.get("fieldId"),
        "consent": payload.get("consent"),
        "readings": payload.get("readings"),
        "photos": payload.get("photos"),
        "capturedAt": payload.get("capturedAt"),
        "location": payload.get("location"),
    }


def canonical_field_record_v1(payload: dict[str, Any]) -> str:
    return canonical_json(core_payload(payload))


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def hash_field_record_v1(payload: dict[str, Any], salt: str) -> str:
    if not salt:
        raise CanonicalizationError("Salt must be a non-empty string")
    return sha256_hex(salt + canonical_field_record_v1(payload))


def check_vectors(path: Path) -> int:
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("vectorVersion") != "v1":
        raise ValueError("Unsupported vector version")

    passed = 0
    failed = 0
    for vector in doc["vectors"]:
        category = vector["category"]
        if category == "dataset-file-checksum":
            actual = sha256_hex(vector["input"]["text"])
            expected = vector["expected"]["digest"]
        elif category == "field-record-salted-sha256":
            salt = vector["input"].get("salt", "abcdefghijklmnopabcdefghijklmnop")
            actual = hash_field_record_v1(vector["input"]["payload"], salt)
            expected = vector["expected"].get("digest")
        elif category == "dataset-verification":
            # Verifier-only negative case: the actual checksum must differ.
            actual = vector["input"]["actualChecksum"]
            expected = vector["input"]["expectedChecksum"]
            print(f"{'PASS' if actual != expected else 'FAIL'} {vector['id']}: mismatch detected")
            if actual != expected:
                passed += 1
            else:
                failed += 1
            continue
        else:
            raise ValueError(f"Unknown vector category: {category}")

        # Every vector records the digest produced by the reference input.
        # `shouldPass` documents whether the scenario is an accepted positive
        # case; the Python checker always verifies digest equality.
        ok = actual == expected
        if ok:
            passed += 1
        else:
            failed += 1
            print(f"FAIL {vector['id']}: expected {expected}, got {actual}")

    print(f"Python vectors: {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    canon = sub.add_parser("canonicalize")
    canon.add_argument("payload_file")
    hash_cmd = sub.add_parser("hash")
    hash_cmd.add_argument("payload_file")
    hash_cmd.add_argument("salt")
    check = sub.add_parser("check-vectors")
    check.add_argument("vectors_file")

    args = parser.parse_args()
    if args.command == "canonicalize":
        payload = json.loads(Path(args.payload_file).read_text(encoding="utf-8"))
        print(canonical_field_record_v1(payload))
        return 0
    if args.command == "hash":
        payload = json.loads(Path(args.payload_file).read_text(encoding="utf-8"))
        print(hash_field_record_v1(payload, args.salt))
        return 0
    return check_vectors(Path(args.vectors_file))


if __name__ == "__main__":
    raise SystemExit(main())
