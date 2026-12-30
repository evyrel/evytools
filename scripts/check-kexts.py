"""Verify local RELEASE archives against the embedded allowlist without extracting files."""

import hashlib
import io
from pathlib import Path
import plistlib
import struct
import sys
import zipfile


def has_intel(data):
    header = bytes.fromhex("cffaedfe07000001")
    if data.startswith(header):
        return True
    if len(data) < 8 or not data.startswith(bytes.fromhex("cafebabe")):
        return False
    count = struct.unpack_from(">I", data, 4)[0]
    if count > (len(data) - 8) // 20:
        return False
    for index in range(count):
        cpu, _, offset, size, _ = struct.unpack_from(">5I", data, 8 + index * 20)
        if (cpu == 0x01000007 and offset >= 8 + count * 20
                and size >= 32 and offset + size <= len(data)
                and data.startswith(header, offset)):
            return True
    return False


def verify(folder):
    pins = Path(__file__).resolve().parents[1] / "resources/kexts.txt"
    archives = {}
    ids = set()
    for row in pins.read_text().splitlines():
        path, identifier, version, digest, url = row.split()
        if identifier in ids or not url.startswith("https://github.com/acidanthera/"):
            raise ValueError(identifier)
        ids.add(identifier)
        archives.setdefault(url, []).append((path, identifier, version, digest))
    for url, bundles in archives.items():
        file = folder / url.split("/")[-1]
        with file.open("rb") as stream:
            raw = stream.read(64 * 1024 * 1024 + 1)
        actual = hashlib.sha256(raw).hexdigest()
        if len(raw) > 64 * 1024 * 1024 or any(pin != actual for *_, pin in bundles):
            raise ValueError(file.name)
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            for path, identifier, version, _ in bundles:
                meta = plistlib.loads(archive.read(path))
                if (meta["CFBundleIdentifier"], meta["CFBundleVersion"]) != (identifier, version):
                    raise ValueError(identifier)
                binary = path[:-len("Info.plist")] + "MacOS/" + meta["CFBundleExecutable"]
                if not has_intel(archive.read(binary)):
                    raise ValueError(binary)
    print(len(archives), "archives,", len(ids), "Intel bundles verified")


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
