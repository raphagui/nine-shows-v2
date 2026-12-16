#!/usr/bin/env python3
"""Gera e verifica o ZIP privado V25 sem usar a árvore de trabalho inteira."""
import argparse
import hashlib
import json
from pathlib import Path
import stat
import zipfile

ROOT = Path(__file__).resolve().parents[1]
FILES = sorted("""
README.md
.npmrc
package.json
package-lock.json
next.config.ts
tsconfig.json
prisma.config.ts
app/layout.tsx
app/page.tsx
app/prova/route.ts
cli/config.mjs
cli/provisioning.mjs
cli/database.mjs
cli/lab.mjs
cli/migrations.mjs
cli/objects.mjs
cli/probes.mjs
cli/recovery.mjs
prisma/schema.prisma
prisma/expanded.prisma
prisma/migrations/migration_lock.toml
prisma/migrations/202612160001_initial/migration.sql
prisma/migrations/202612160002_expand/migration.sql
scripts/engine.sh
scripts/smoke.mjs
scripts/test-provisioning.mjs
scripts/package.py
""".split())
EXECUTABLES = {"scripts/engine.sh", "scripts/package.py"}
BASE = "5e9cc40b12aadf8a1a34e603ca8903d17af6c02e"
PLAN = "76d7009049dd4ff05e2d05a09e8460c88e84b4e2"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def payload():
    data = {}
    for name in FILES:
        path = ROOT / name
        if path.resolve() != path or not path.is_file():
            raise ValueError(f"Arquivo de origem não regular: {name}")
        data[name] = path.read_bytes()
    manifest = {
        "format": "nine-shows-v25-private-cli-1",
        "base": BASE,
        "plan": PLAN,
        "branch": "lab/e6-hostinger-cli-compat",
        "deployment": "private-cli-only",
        "entrypoints": {"install": "npm ci --ignore-scripts --include=dev", "test": "node scripts/test-provisioning.mjs", "cli": "npm run lab -- <operation>"},
        "http": [],
        "files": [
            {"path": name, "bytes": len(blob), "sha256": digest(blob)}
            for name, blob in data.items()
        ],
    }
    data["MANIFEST.json"] = (json.dumps(manifest, indent=2) + "\n").encode()
    data["SHA256SUMS"] = "".join(f"{digest(data[name])}  {name}\n" for name in sorted(data)).encode()
    return data


def verify(path, expected):
    with zipfile.ZipFile(path) as archive:
        if archive.testzip() or archive.namelist() != sorted(expected):
            raise ValueError("Integridade ou inventário do ZIP divergente")
        for item in archive.infolist():
            expected_mode = 0o755 if item.filename in EXECUTABLES else 0o644
            if item.external_attr >> 16 != stat.S_IFREG | expected_mode:
                raise ValueError(f"Modo divergente em {item.filename}")
            if archive.read(item) != expected[item.filename]:
                raise ValueError(f"Bytes divergentes em {item.filename}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    archive_path = args.zip.resolve()
    checksum = archive_path.with_suffix(archive_path.suffix + ".sha256")
    if archive_path.suffix != ".zip" or ROOT in archive_path.parents:
        parser.error("Informe um caminho .zip fora da raiz do pacote.")
    expected = payload()
    if not args.verify:
        if checksum.exists():
            parser.error("O checksum de destino já existe.")
        with zipfile.ZipFile(archive_path, "x", compression=zipfile.ZIP_STORED) as archive:
            for name in sorted(expected):
                info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                mode = 0o755 if name in EXECUTABLES else 0o644
                info.external_attr = (stat.S_IFREG | mode) << 16
                archive.writestr(info, expected[name])
    verify(archive_path, expected)
    line = f"{digest(archive_path.read_bytes())}  {archive_path.name}\n"
    if args.verify:
        if checksum.read_text() != line:
            raise ValueError("SHA-256 externo divergente")
    else:
        with checksum.open("x") as stream:
            stream.write(line)
    print(line, end="")
    print(f"{len(expected)} arquivos, {archive_path.stat().st_size} bytes, inventário conferido.")


if __name__ == "__main__":
    main()
