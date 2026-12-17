"""Fetch only the pinned single-threaded transcoder, no npm scripts."""
from pathlib import Path
from urllib.request import urlopen
import hashlib
import io
import tarfile

ROOT = Path(__file__).resolve().parent / 'app' / 'ffmpeg'
URL = 'https://registry.npmjs.org/@ffmpeg/core/-/core-0.12.10.tgz'
HASHES = {
    'ffmpeg-core.js': 'b266ab5b952555881dd6310663986994a182acb2b7ff25cf10a25f7a37ac2b21',
    'ffmpeg-core.wasm': '9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7',
}

def prepare():
    ROOT.mkdir(parents=True, exist_ok=True)
    if all((ROOT / f).is_file() and hashlib.sha256((ROOT / f).read_bytes()).hexdigest() == h
           for f, h in HASHES.items()):
        return
    with urlopen(URL, timeout=90) as resp:
        archive = io.BytesIO(resp.read(40 * 1024 * 1024))
    with tarfile.open(fileobj=archive, mode='r:gz') as package:
        for f, digest in HASHES.items():
            data = package.extractfile('package/dist/umd/' + f).read()
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError('Checksum mismatch for ' + f)
            (ROOT / f).write_bytes(data)

if __name__ == '__main__':
    prepare()
