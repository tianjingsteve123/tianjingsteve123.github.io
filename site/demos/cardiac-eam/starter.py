"""Read the ARGO 1.0.0 left ventricular example using the Python 3.9+ standard library.

Run python3 starter.py to read Pt1/ next to this script. Missing files are
downloaded from PhysioNet. Run python3 starter.py --export pt1.json to save
the data for the viewer. Data from Orrù et al. (2026), CC BY-NC-SA 4.0,
https://physionet.org/content/argo/1.0.0/
For education and research only.
This example reads the specific Pt1 files. It is unsuitable for general
WFDB decoding or clinical use.
"""
import argparse
import csv
import hashlib
import heapq
import io
import json
import math
import struct
import time
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent / 'Pt1'
BASE = 'https://physionet.org/files/argo/1.0.0/ARGODataset_Folder/Pt1/'
# Checksums from https://physionet.org/files/argo/1.0.0/SHA256SUMS.txt
SHA256 = {
    'P1011.hea': '0ebb33d16adec0af99fc1d5fb006600676744a4ccf9aa6e0721d2fb3bf8baeb5',
    'P1011.dat': 'acbb7e851cf81e47616fd2ec1a87f76997fe29ef6372c663c0e2865c6202fd6d',
    'P1011.annotation_consensus': 'ccb816149769a30d16091059baff5f0e212d9a7c400d2a489ef468e667ddc2c1',
    'P1011.annotation_ann3': 'a2ab35708a756050a259036e809f678fecce7f8c48bfe142a56d5cc52bd21198',
    'P1011.annotation_ann2': '1de02d26e3db9718b9116faa41ee1d44cb34002b49f72a866604c0e1884b0e95',
    'P1011.annotation_ann1': '2823a6cdc4afa8f25e206e3118afb9fd1c667f6966453209443b15e3f9b3ad66',
    'P1007.hea': '914864f7b06a2c5f471d136c716609b5da64ee63aea51621922001bf86171322',
    'P1007.dat': 'def8110d3c9078ff0a6bc0f16042538886908b4fa927973d20a35c1c8fc98a08',
    'P1007.annotation_consensus': '16b331286033cda580289eb5b7ecccf0fe05a07ff4f65e55f15868bd9f6fe52b',
    'P1007.annotation_ann3': '557ea17e334d289b2ec7a37cd8d503caf2e9d28bcc11b7795441a421190fc6d6',
    'P1007.annotation_ann2': 'f482d8917f593bb39ae9e7094b04d87813a45d78c4dce4c4be474f70a5f1de0f',
    'P1007.annotation_ann1': '2823a6cdc4afa8f25e206e3118afb9fd1c667f6966453209443b15e3f9b3ad66',
    'AblationPoints.txt': 'a7dfe174f948c768808c6964c438a2733632da2955bbe25d81c480e73ab1ba9f',
    'ConnectivityList.txt': '08907bbd178703cbf457ed1e9f123eea3659d12c2436f4d4c9ce363000507f7d',
    'MESHcoloring.txt': '95b72d358abedab19b2361294f73801d6f8c187d2e3b82db62f7ccb56cda9fae',
    'P1003.annotation_consensus': '78809df62d32e34a76004fee6b96888edcb43a565f2250b4de147eefc5d925ab',
    'P1003.dat': 'af530a22c85212b25acfb059a4ff7a0a56fad96117dbc8abba499773e3c6417e',
    'P1003.hea': 'b621e747aa3781fea08c5dd3a9678f8840377b2e7ad5e348e839220fb45c0ddd',
    'P71.annotation_consensus': '8087b05df260a07e9e290b581164c876d737538cbca8a22b6b1d1592dc96e937',
    'P71.dat': '1a946c0dd2e033479b666a455bf4cdd73b6d0159129dd40070e61d29b9e81385',
    'P71.hea': 'f70e08d1cbdd6253f744bc207da3b60faa8114d1e21c52267b740b0d4caa0f4a',
    'POS_POINTS.txt': 'd107d0d12f4e7c57a47ea50775dc656611eb237d32d87684837c77af81bfb674',
    'XYZmesh.txt': '116987c5c25b8f85f479fb372ed0d641288f39264d584f9d71573377cc489f12',
}


def read(name):
    """Cache verified data. Read only the public files listed above."""
    path = DATA / name
    if path.exists():
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != SHA256[name]:
            raise ValueError(f'Checksum mismatch for {path}. Check the local file.')
        return data
    DATA.mkdir(exist_ok=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(BASE + name, timeout=25) as response:
                data = response.read()
            if hashlib.sha256(data).hexdigest() != SHA256[name]:
                raise ValueError(f'Downloaded file {name} does not match the checksum manifest.')
            path.write_bytes(data)
            return data
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def table(stem, expected_header, convert=float):
    rows = csv.reader(io.StringIO(read(stem + '.txt').decode('utf-8-sig')))
    if next(rows) != expected_header.split(','):
        raise ValueError('Unexpected column names in ' + stem)
    return [tuple(map(convert, row)) for row in rows if row]


def waveform(pid):
    """Read the WFDB header and little-endian 32-bit samples.

    Verify all 15 channels and extract a window around the last beat.
    """
    name = 'P' + str(pid)
    lines = read(name + '.hea').decode().splitlines()
    assert lines[0].split() == [name, '15', '1000', '2500']
    header = [row.split() for row in lines[1:16]]
    rows = list(struct.iter_unpack('<15i', read(name + '.dat')))
    assert len(rows) == 2500
    for h, channel in zip(header, zip(*rows)):
        assert h[1] == '32' and h[2].endswith('(0)/mV')
        assert channel[0] == int(h[5]) and (sum(channel) - int(h[6])) % 65536 == 0
    gain = float(header[0][2].split('(')[0])
    # Column 0 is the bipolar electrogram. At 1 kHz, samples are 1 ms apart.
    # Use the .hea gain to convert to mV.
    trace = [round(row[0] / gain, 6) for row in rows[1900:2201]]
    # This handles the SKIP + AUX layout of these four annotation files only.
    # For other files, use wfdb.rdann.
    ann = read(name + '.annotation_consensus')
    assert ann[:4] == bytes.fromhex('00ec0000') and ann[8:10] == b'\x01\xfc'
    start = int.from_bytes(ann[4:6], 'little')
    label = chr(ann[10])
    bounds = None
    if label == 'A':
        assert ann[7] == 0x9c and ann[13] == 0xa0
        bounds = [start, start + (int.from_bytes(ann[12:14], 'little') & 1023)]
    else:
        assert label == 'P' and start >= 2500  # Out-of-range marker, with no associated event time.
    return dict(pid=pid, trace=trace, pp=round(max(trace)-min(trace), 3),
                label=label, bounds=bounds, channel=header[0][-1])


def interpolate(xyz, faces, seeds, values):
    """Use inverse squared distance to weight the four nearest distinct seeds along mesh edges.

    This teaching example uses only map values at vertices that coincide
    with recording sites. The original system has already processed these
    values. Keep the four closest sources per vertex. Count recordings at
    the same vertex as a single seed.
    """
    graph = [dict() for _ in xyz]
    for a, b, c in faces:
        for i, j in ((a, b), (b, c), (c, a)):
            graph[i][j] = graph[j][i] = math.dist(xyz[i], xyz[j])
    # Multi-source Dijkstra. Each queue entry holds (distance along edges, current vertex, seed vertex).
    queue = [(0.0, i, i) for i in sorted(seeds)]
    nearest = [dict() for _ in xyz]
    while queue:
        d, i, seed = heapq.heappop(queue)
        if seed in nearest[i] or len(nearest[i]) == 4:
            continue
        nearest[i][seed] = d
        for j, length in graph[i].items():
            if seed not in nearest[j] and len(nearest[j]) < 4:
                heapq.heappush(queue, (d + length, j, seed))
    out, distances = [], []
    for i, neighbors in enumerate(nearest):
        distances.append(round(min(neighbors.values()), 3) if neighbors else None)
        if i in seeds:
            out.append(values[i])
        elif len(neighbors) < 4:
            out.append((None, None))
        else:
            weights = {k: 1 / d**2 for k, d in neighbors.items()}
            out.append(tuple(round(sum(w * values[k][col] for k, w in weights.items())
                                   / sum(weights.values()), 5) for col in (0, 1)))
    return out, distances


def build():
    xyz = table('XYZmesh', 'X,Y,Z')
    # Vertex indices start at 1 in the file and at 0 in Python.
    faces = table('ConnectivityList', 'node1,node2,node3', lambda s: int(s) - 1)
    assert all(0 <= j < len(xyz) for f in faces for j in f)
    values = table('MESHcoloring', 'Voltage,LAT',
                   lambda x: float(x) if math.isfinite(float(x)) else None)
    assert len(xyz) == len(values)
    assert all((v is None) == (t is None) for v, t in values)
    # Each Pt1 recording site matches a mesh vertex exactly.
    # Join by XYZ coordinates because row numbers do not correspond.
    points = table('POS_POINTS', 'Point,X,Y,Z')
    by_xyz = {point: i for i, point in enumerate(xyz)}
    assert len(by_xyz) == len(xyz)
    records = {int(pid): by_xyz[x, y, z] for pid, x, y, z in points}
    seeds = set(records.values())
    assert len(points) == len(records) and all(values[i][0] is not None for i in seeds)
    valid = sum(v is not None for v, _ in values)
    print(f'{len(records)} records -> {len(seeds)} unique vertices')
    print(f'{len(xyz)} vertices, {len(faces)} triangles, {valid} valid, {len(xyz)-valid} missing')
    signals = [waveform(pid) for pid in [71, 1003, 1007, 1011]]
    for s in signals:
        idx = records[s['pid']]
        s['vertex'] = idx
        print(f"P{s['pid']} {s['label']}, window p-p {s['pp']} mV, "
              f"map (Voltage, LAT) = {values[idx]}, AVP interval {s['bounds']}")
    demo, distances = interpolate(xyz, faces, seeds, values)
    assert all(demo[i] == values[i] and distances[i] == 0 for i in seeds)
    print('demo vertices within distance 10 =',
          sum(d is not None and d <= 10 and val[0] is not None for d, val in zip(distances, demo)))
    return dict(xyz=xyz, faces=faces, values=values, points=records, signals=signals,
                ablation=table('AblationPoints', 'X,Y,Z'), demo=demo, distances=distances)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--export', type=Path, help='Write the JSON data used by the viewer.')
    args = parser.parse_args()
    data = build()
    if args.export:
        with args.export.open('x', encoding='utf-8') as fp:
            json.dump(data, fp, allow_nan=False, separators=(',', ':'))
