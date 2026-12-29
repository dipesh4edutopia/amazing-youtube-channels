"""Inspect 64-bit ELF load segments in an AAB for 16 KB page compatibility."""
import json
import struct
import sys
import zipfile
from pathlib import Path

bundle = Path(sys.argv[1])
results = []
with zipfile.ZipFile(bundle) as archive:
    for name in archive.namelist():
        if not name.endswith('.so') or not any(f'/lib/{abi}/' in name for abi in ('arm64-v8a', 'x86_64')):
            continue
        data = archive.read(name)
        if data[:5] != b'\x7fELF\x02':
            raise ValueError(f'Expected a 64-bit ELF library: {name}')
        endian = '<' if data[5] == 1 else '>'
        offset = struct.unpack_from(endian + 'Q', data, 32)[0]
        size, count = struct.unpack_from(endian + 'HH', data, 54)
        alignments = []
        for index in range(count):
            start = offset + index * size
            if struct.unpack_from(endian + 'I', data, start)[0] == 1:
                alignment = struct.unpack_from(endian + 'Q', data, start + 48)[0]
                alignments.append(alignment)
        compatible = bool(alignments) and all(a >= 16384 and a % 16384 == 0 for a in alignments)
        results.append({'library': name, 'load_segment_alignments': alignments, 'compatible_16kb': compatible})
report = {'bundle': bundle.name, 'checked_64_bit_libraries': len(results), 'all_compatible': bool(results) and all(r['compatible_16kb'] for r in results), 'libraries': results}
output = bundle.with_name('native-page-alignment.json')
output.write_text(json.dumps(report, indent=2), encoding='utf-8')
print(f"64-bit native libraries: {len(results)}; all 16 KB aligned: {report['all_compatible']}")
if not report['all_compatible']:
    for result in results:
        if not result['compatible_16kb']:
            print(result['library'], result['load_segment_alignments'])
    sys.exit(1)
