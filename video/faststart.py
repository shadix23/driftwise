# Переносит moov в начало MP4 (как ffmpeg -movflags +faststart), чтобы браузер начал играть и скрабить сразу.
# python3 faststart.py in.mp4 out.mp4
import struct, sys

def atoms(buf, start, end):
    i = start
    while i < end:
        size, typ = struct.unpack('>I4s', buf[i:i + 8]); hdr = 8
        if size == 1: size = struct.unpack('>Q', buf[i + 8:i + 16])[0]; hdr = 16
        elif size == 0: size = end - i
        yield typ.decode('latin1'), i, size, hdr
        i += size

def patch(moov, delta):
    moov = bytearray(moov)
    def walk(s, e):
        for typ, i, size, hdr in atoms(moov, s, e):
            if typ in ('trak', 'mdia', 'minf', 'stbl', 'moov', 'edts'):
                walk(i + hdr, i + size)
            elif typ == 'stco':
                n = struct.unpack('>I', moov[i + 12:i + 16])[0]
                for k in range(n):
                    o = i + 16 + 4 * k; moov[o:o + 4] = struct.pack('>I', struct.unpack('>I', moov[o:o + 4])[0] + delta)
            elif typ == 'co64':
                n = struct.unpack('>I', moov[i + 12:i + 16])[0]
                for k in range(n):
                    o = i + 16 + 8 * k; moov[o:o + 8] = struct.pack('>Q', struct.unpack('>Q', moov[o:o + 8])[0] + delta)
    walk(0, len(moov))
    return bytes(moov)

src, dst = sys.argv[1], sys.argv[2]
buf = open(src, 'rb').read()
top = list(atoms(buf, 0, len(buf)))
names = [t[0] for t in top]
mi = names.index('moov'); di = names.index('mdat')
if mi < di:
    open(dst, 'wb').write(buf); print('already faststart'); sys.exit()
_, mo, msz, _ = top[mi]
moov = patch(buf[mo:mo + msz], msz)
out = bytearray()
for typ, i, size, hdr in top:
    if typ == 'moov': continue
    if typ == 'mdat': out += moov
    out += buf[i:i + size]
open(dst, 'wb').write(out); print('faststart ok', names)
