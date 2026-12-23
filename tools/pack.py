"""T6PK writer/reader for numpy (see src/core/pack.ts for the format)."""

import gzip, json, struct
import numpy as np

_T = {
    'float32': 'f32',
    'uint32': 'u32',
    'int32': 'i32',
    'uint16': 'u16',
    'int16': 'i16',
    'uint8': 'u8',
    'int8': 'i8',
    'float64': 'f64',
}
_R = {v: k for k, v in _T.items()}


def write(path, meta, arrays, compress=True):
    head, blobs, off = {'meta': meta, 'arrays': {}}, [], 0
    for k, a in arrays.items():
        a = np.ascontiguousarray(a)
        b = a.tobytes()
        head['arrays'][k] = {'type': _T[a.dtype.name], 'shape': list(a.shape), 'offset': off, 'bytes': len(b)}
        pad = (-len(b)) % 8
        blobs.append(b + b'\0' * pad)
        off += len(b) + pad
    h = json.dumps(head, separators=(',', ':')).encode()
    data = b'T6PK' + struct.pack('<I', len(h)) + h + b'\0' * ((-(8 + len(h))) % 8) + b''.join(blobs)
    if compress:
        data = gzip.compress(data, 6, mtime=0)
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)


def read(path):
    data = open(path, 'rb').read()
    if data[:2] == b'\x1f\x8b':
        data = gzip.decompress(data)
    n = struct.unpack('<I', data[4:8])[0]
    head = json.loads(data[8 : 8 + n])
    base = (8 + n + 7) & ~7
    return head['meta'], {
        k: np.frombuffer(
            data, _R[a['type']], count=int(np.prod(a['shape'])) if a['shape'] else 1, offset=base + a['offset']
        ).reshape(a['shape'])
        for k, a in head['arrays'].items()
    }
