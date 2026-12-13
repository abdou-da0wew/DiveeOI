#!/usr/bin/env python3
"""Refresh the auditable metadata index for a DiveeOI runtime-supplies collection."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def find_default_root() -> Path:
    current = Path(__file__).resolve()
    for parent in current.parents:
        candidate = parent / "artifacts/runtime-supplies/voice/linux-x64"
        if (candidate / "manifest.json").is_file():
            return candidate
    raise FileNotFoundError("could not locate artifacts/runtime-supplies/voice/linux-x64/manifest.json")


def load_checksums(root: Path) -> dict[str, str]:
    path = root / "checksums.sha256"
    if not path.is_file():
        raise FileNotFoundError(f"missing checksum index: {path}")

    result: dict[str, str] = {}
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            digest, relative = line.split(maxsplit=1)
        except ValueError as error:
            raise ValueError(f"invalid checksum entry at line {line_number}") from error
        relative = relative.lstrip("*")
        if len(digest) != 64 or any(ch not in "0123456789abcdef" for ch in digest):
            raise ValueError(f"invalid SHA-256 at line {line_number}")
        if relative in result:
            raise ValueError(f"duplicate checksum path: {relative}")
        result[relative] = digest
    return result


def object_key(relative: str, digest: str) -> str:
    filename = Path(relative).name
    return (
        "runtime-supplies/voice/linux-x64/sha256/"
        f"{digest[:2]}/{digest}/{filename}"
    )


def tree_metadata(
    relative: str,
    files: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    prefix = relative.rstrip("/") + "/"
    children = [item for path, item in files.items() if path.startswith(prefix)]
    if not children:
        candidate = files.get(relative.rstrip("/"))
        if candidate:
            return {
                "sha256": candidate["sha256"],
                "size_bytes": candidate["size_bytes"],
                "file_count": 1,
            }
        raise FileNotFoundError(f"no checksummed files found under {relative}")

    digest = hashlib.sha256()
    total = 0
    for child in sorted(children, key=lambda item: item["path"]):
        child_relative = child["path"][len(prefix) :]
        digest.update(child_relative.encode("utf-8"))
        digest.update(b"\0")
        digest.update(child["sha256"].encode("ascii"))
        digest.update(b"\n")
        total += child["size_bytes"]
    return {"sha256": digest.hexdigest(), "size_bytes": total, "file_count": len(children)}


def refresh(root: Path) -> dict[str, Any]:
    root = root.resolve()
    manifest_path = root / "manifest.json"
    root.mkdir(parents=True, exist_ok=True)

    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        # Packaged voice-data starts with a static catalog template. The
        # installer fills in verified hashes and exact file inventory after
        # fetching/extracting the assets for this target.
        template_path = Path(__file__).with_name("supply-manifest.template.json")
        if not template_path.is_file():
            raise FileNotFoundError(
                f"missing manifest and packaged template: {manifest_path}, {template_path}"
            )
        manifest = json.loads(template_path.read_text(encoding="utf-8"))

    # Describe actual regular files in the extract inventory. The stable
    # libonnxruntime.so name is a symlink; object storage gets the versioned
    # binary and a separately declared symlink recipe.
    for asset in manifest.get("assets", []):
        if asset.get("id") == "onnxruntime-linux-x64-cpu":
            asset["extracted_paths"] = [
                "extracted/lib/libonnxruntime.so.1.32.0",
                "extracted/lib/libonnxruntime_providers_shared.so",
                "extracted/licenses/onnxruntime/1.32.0",
            ]

    extra_assets = [
        {
            "id": "vosk-api-license-copying",
            "version": "0.3.45",
            "kind": "license-text",
            "upstream": "Alpha Cephei / Vosk API",
            "distribution": "Official Vosk API source repository",
            "source_url": "https://raw.githubusercontent.com/alphacep/vosk-api/v0.3.45/COPYING",
            "filename": "COPYING",
            "download_path": "downloads/licenses/vosk-api/0.3.45/COPYING",
            "license": "Apache-2.0",
            "reason": "The exact upstream COPYING file for the native Vosk API binary release. Retain beside libvosk.so and its original release archive.",
        },
        {
            "id": "vosk-api-release-readme",
            "version": "0.3.45",
            "kind": "source-metadata",
            "upstream": "Alpha Cephei / Vosk API",
            "distribution": "Official Vosk API source repository",
            "source_url": "https://raw.githubusercontent.com/alphacep/vosk-api/v0.3.45/README.md",
            "filename": "README.md",
            "download_path": "downloads/licenses/vosk-api/0.3.45/README.md",
            "license": "Apache-2.0",
            "reason": "Release-source context retained with the binary archive and COPYING file.",
        },
        {
            "id": "vosk-model-catalog-snapshot",
            "version": "2026-12-08",
            "kind": "licence-provenance",
            "upstream": "Alpha Cephei / Vosk",
            "distribution": "Official Vosk model catalogue",
            "source_url": "https://alphacephei.com/vosk/models",
            "filename": "catalog.html",
            "download_path": "downloads/licenses/vosk-models/catalog.html",
            "license": "Per-model; see official catalogue",
            "reason": "Point-in-time catalogue snapshot used to record each model's licence. The MGB-2 Arabic model and small Tunisian Arabic model are Apache-2.0; the large LINTO Arabic model is AGPL and is intentionally not selected.",
        },
    ]
    known_ids = {asset.get("id") for asset in manifest.get("assets", [])}
    manifest.setdefault("assets", []).extend(
        asset for asset in extra_assets if asset["id"] not in known_ids
    )
    manifest["symlinks"] = [
        {
            "path": "extracted/lib/libonnxruntime.so",
            "target": "libonnxruntime.so.1.32.0",
            "reason": "Stable loader name pointing to the versioned ONNX Runtime CPU library.",
            "created_by_installer": True,
        }
    ]

    checksums = load_checksums(root)

    files: dict[str, dict[str, Any]] = {}
    for relative, digest in sorted(checksums.items()):
        path = (root / relative).resolve()
        if root not in path.parents:
            raise ValueError(f"checksum path escapes collection root: {relative}")
        if not path.is_file():
            raise FileNotFoundError(f"checksummed file is missing: {relative}")
        files[relative] = {
            "path": relative,
            "size_bytes": path.stat().st_size,
            "sha256": digest,
            "object_key": object_key(relative, digest),
            "content_type": (
                "application/octet-stream"
                if path.suffix.lower() in {".onnx", ".so", ".zip", ".tgz", ".nupkg"}
                else None
            ),
        }

    # Every source archive is hashed independently from its extracted tree.
    for asset in manifest.get("assets", []):
        download_path = asset.get("download_path")
        if download_path:
            entry = files.get(download_path)
            if entry is None:
                raise FileNotFoundError(f"asset archive missing from checksum index: {download_path}")
            asset["sha256"] = entry["sha256"]
            asset["size_bytes"] = entry["size_bytes"]
            asset["object_key"] = entry["object_key"]
            asset["verification"] = "sha256-indexed"

        extracted_paths = asset.get("extracted_paths", [])
        if extracted_paths:
            tree_entries = [
                tree_metadata(path, files)
                for path in extracted_paths
            ]
            if len(tree_entries) == 1:
                asset["extracted"] = tree_entries[0]
            else:
                asset["extracted"] = {
                    "size_bytes": sum(item["size_bytes"] for item in tree_entries),
                    "file_count": sum(item["file_count"] for item in tree_entries),
                    "trees": tree_entries,
                }

    # Keep Supertonic's individually cacheable model files explicitly addressable.
    for group in manifest.get("groups", []):
        group_id = group.get("id")
        if group_id == "supertonic3-onnx":
            prefix = group.get("download_directory", "downloads/supertonic-3/").rstrip("/") + "/"
            group_files = [
                item for path, item in files.items() if path.startswith(prefix)
            ]
            group["files"] = sorted(group_files, key=lambda item: item["path"])
            group["size_bytes"] = sum(item["size_bytes"] for item in group_files)
            group["file_count"] = len(group_files)
            group["sha256"] = tree_metadata(prefix.rstrip("/"), files)["sha256"]
            continue

        if group_id != "divee-voice-sidecar-linux-x64":
            continue

        artifact_path = group.get("build_output_path", "build-output/divee-voice")
        metadata_path = group.get(
            "build_metadata_path",
            "build-output/divee-voice.build.json",
        )
        artifact = files.get(artifact_path)
        if artifact is None:
            group.update(
                {
                    "sha256": None,
                    "size_bytes": None,
                    "object_key": None,
                    "verification": "pending",
                }
            )
            continue

        group.update(
            {
                "sha256": artifact["sha256"],
                "size_bytes": artifact["size_bytes"],
                "object_key": artifact["object_key"],
                "verification": "sha256-indexed",
            }
        )

        metadata_entry = files.get(metadata_path)
        if metadata_entry is not None:
            group["build_metadata"] = {
                "path": metadata_path,
                "sha256": metadata_entry["sha256"],
                "size_bytes": metadata_entry["size_bytes"],
                "object_key": metadata_entry["object_key"],
            }

        metadata_file = root / metadata_path
        if metadata_file.is_file():
            build_metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
            group["source_revision"] = build_metadata.get("source_revision")
            group["source_worktree_dirty"] = build_metadata.get(
                "source_worktree_dirty"
            )
            group["source_tree_sha256"] = build_metadata.get("source_tree_sha256")
            group["toolchain"] = build_metadata.get("toolchain")
            group["build"] = {
                "built_at": build_metadata.get("built_at"),
                "machine": build_metadata.get("build_machine"),
                "command": build_metadata.get("command"),
                "profile": build_metadata.get("profile"),
                "target": build_metadata.get("target"),
            }
            group["runtime_verification"] = build_metadata.get("verification")

    license_prefixes = (
        "downloads/licenses/",
        "extracted/licenses/",
        "downloads/supertonic-3/LICENSE",
    )
    manifest["license_files"] = sorted(
        path for path in files if path.startswith(license_prefixes)
    )

    total_bytes = sum(item["size_bytes"] for item in files.values())
    manifest["files"] = list(files.values())
    manifest["inventory"] = {
        "file_count": len(files),
        "total_bytes": total_bytes,
        "total_gib": round(total_bytes / (1024**3), 3),
        "downloaded_file_count": sum(path.startswith("downloads/") for path in files),
        "extracted_file_count": sum(path.startswith("extracted/") for path in files),
        "build_output_file_count": sum(path.startswith("build-output/") for path in files),
        "checksum_file": "checksums.sha256",
        "checksum_algorithm": "SHA-256",
        "r3_object_key_strategy": "content-addressed immutable keys",
    }
    manifest["updated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    manifest["rehosting"] = {
        **manifest.get("rehosting", {}),
        "immutable": True,
        "recommended_prefix": "runtime-supplies/voice/linux-x64/",
        "object_key_template": (
            "runtime-supplies/voice/linux-x64/sha256/{sha256_first_2}/"
            "{sha256}/{original_filename}"
        ),
        "preserve_original_filenames": True,
        "verify_sha256_before_publish": True,
        "include_manifest_and_licence_files": True,
        "never_upload_secrets": True,
    }

    temporary = manifest_path.with_suffix(".json.tmp")
    temporary.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    os.replace(temporary, manifest_path)
    return manifest["inventory"]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root",
        type=Path,
        help="collection root (defaults to the repository's Linux x64 supply set)",
    )
    args = parser.parse_args()
    root = args.root if args.root is not None else find_default_root()
    inventory = refresh(root)
    print(json.dumps(inventory, indent=2))
    print(f"Updated {root / 'manifest.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
