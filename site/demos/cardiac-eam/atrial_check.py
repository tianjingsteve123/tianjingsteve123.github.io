#!/usr/bin/env python3
"""Inspect one AugmentA left atrial sample in memory. Python 3.9+, standard library."""
# Azzolin et al., https://doi.org/10.1016/j.compmedimag.2023.102265
# KIT-IBT/AugmentA code uses the Academic Public License (commercial use
# requires a separate license). No upstream code or mesh is bundled here.
# https://github.com/KIT-IBT/AugmentA/blob/main/LICENSE.md
import hashlib
import struct
import sys
from contextlib import closing
from http.client import HTTPSConnection, HTTPException
import xml.etree.ElementTree as ET

REV = "54e4abe92a4fa9f1b918479c5f1cc97c31d896e8"
HOST = "raw.githubusercontent.com"
PATH = f"/KIT-IBT/AugmentA/{REV}/mesh/LA_EAM.vtp"
SHA256 = "f205d8eaf3537cf1687bc27b111a44fc81c2e11407ae221071c9a7edb954d32d"


def inspect_mesh(data):
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("SHA-256 mismatch. Refusing any substitute for the pinned LA sample.")
    # Only this file's header is XML. Its appended arrays are raw little-endian bytes.
    header, raw = data.split(b'<AppendedData encoding="raw">', 1)
    payload = raw.split(b"_", 1)[1]
    piece = ET.fromstring(header + b"</VTKFile>").find("PolyData/Piece")
    n = int(piece.get("NumberOfPoints"))
    m = int(piece.get("NumberOfPolys"))
    print("AugmentA LA_EAM.vtp | left atrium (LA) | SHA-256 verified")
    print(f"{n:,} points | {m:,} polygons | point data (native values)")
    for a in piece.findall("PointData/DataArray"):
        offset = int(a.get("offset"))
        size = struct.unpack_from("<Q", payload, offset)[0]
        if a.get("type") != "Float64" or size != n * 8:
            raise ValueError("Unexpected point array layout.")
        values = struct.unpack_from(f"<{n}d", payload, offset + 8)
        limits = min(values), max(values)
        if limits != (float(a.get("RangeMin")), float(a.get("RangeMax"))):
            raise ValueError("Point values disagree with the VTK header.")
        print(f"{a.get('Name'):5}  Float64  {limits[0]:g} to {limits[1]:g}")
    print("ARGO Pt1 is a left ventricle (LV). It cannot replace this atrial input.")


if __name__ == "__main__":
    if len(sys.argv) != 1:
        sys.exit("Run without arguments. ARGO Pt1 (LV) is not an AugmentA atrial input.")
    try:
        with closing(HTTPSConnection(HOST, timeout=30)) as conn:
            conn.request("GET", PATH, headers={"User-Agent": "AugmentA-example-reader/1.0"})
            response = conn.getresponse()
            if response.status != 200:
                sys.exit(f"Sample download returned HTTP {response.status}.")
            inspect_mesh(response.read(2_000_000))
    except (OSError, ValueError, HTTPException) as exc:
        sys.exit(f"Sample check failed: {exc}")
