"""Écrit le nom des captures à montrer : nouvelles, ou différentes de celles de dev.

    python3 changed-captures.py <captures> <référence>   →   « nouveau connexion » ou « modifié compte », un par ligne

Sans bibliothèque externe. Un écart de quelques pixels (curseur, lissage) ne compte pas. Une image illisible est
montrée : en cas de doute, on affiche.
"""
import struct
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

CHANNEL_GAP = 32
MAX_PIXELS = 150
MAX_SIZE = 40_000_000


def pixels(data: bytes) -> tuple[int, int, int, bytes]:
    """Décode un PNG de 8 bits par canal, non entrelacé : largeur, hauteur, canaux, octets."""
    width, height, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", data[16:29])
    channels = {2: 3, 6: 4}.get(color)
    if data[:8] != b"\x89PNG\r\n\x1a\n" or depth != 8 or channels is None or interlace:
        raise ValueError("format non pris en charge")
    stride = width * channels
    size = (stride + 1) * height
    if size > MAX_SIZE:
        raise ValueError("image trop grande")
    packed, position = b"", 8
    while position + 8 <= len(data):
        length, kind = struct.unpack(">I4s", data[position:position + 8])
        if kind == b"IDAT":
            packed += data[position + 8:position + 8 + length]
        position += length + 12
    raw = zlib.decompressobj().decompress(packed, size)
    if len(raw) != size:
        raise ValueError("image incomplète")

    out, above = bytearray(), bytearray(stride)
    for start in range(0, size, stride + 1):
        kind, line = raw[start], bytearray(raw[start + 1:start + 1 + stride])
        if kind > 4:
            raise ValueError("filtre inconnu")
        if kind == 2:
            line = bytearray((a + b) & 255 for a, b in zip(line, above))
        elif kind:
            for i in range(stride):
                left = line[i - channels] if i >= channels else 0
                up = above[i]
                if kind == 1:
                    guess = left
                elif kind == 3:
                    guess = (left + up) >> 1
                else:
                    corner = above[i - channels] if i >= channels else 0
                    a, b, c = abs(up - corner), abs(left - corner), abs(left + up - 2 * corner)
                    guess = left if a <= b and a <= c else up if b <= c else corner
                line[i] = (line[i] + guess) & 255
        out += line
        above = line
    return width, height, channels, bytes(out)


def differs(new: bytes, old: bytes) -> bool:
    if new == old:
        return False
    try:
        width, height, channels, a = pixels(new)
        if (width, height, channels) != (reference := pixels(old))[:3]:
            return True
    except (ValueError, struct.error, zlib.error):
        return True
    b, stride, count = reference[3], width * channels, 0
    for row in range(0, len(a), stride):
        if a[row:row + stride] == b[row:row + stride]:
            continue
        for i in range(row, row + stride, channels):
            if any(abs(a[i + c] - b[i + c]) > CHANNEL_GAP for c in range(channels)):
                count += 1
        if count > MAX_PIXELS:
            return True
    return False


def status(pair: tuple[Path, Path]) -> str:
    new, old = pair
    if not old.is_file():
        return "nouveau"
    return "modifié" if differs(new.read_bytes(), old.read_bytes()) else ""


def main(captures: Path, reference: Path) -> None:
    pairs = [(file, reference / file.name) for file in sorted(captures.glob("*.png"))]
    with ProcessPoolExecutor() as pool:
        for (file, _), kind in zip(pairs, pool.map(status, pairs)):
            if kind:
                print(kind, file.stem)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
