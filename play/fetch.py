#!/usr/bin/env python3
"""Downloads the pinned version of every game in games.json from IPFS into public/<id>/ and checks it.

  python3 -I fetch.py            fetch the games that are missing or changed
The digest is a SHA-256 over every path and file hash. A download that differs is refused. All games are MIT: their
license text comes from the game's repository and is served as /<id>/LICENSE.txt.
"""
import hashlib, io, json, pathlib, shutil, sys, tarfile, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "public"
GATEWAYS = ["https://ipfs.io", "https://dweb.link", "https://ipfs.filebase.io"]


def get(url, limit=30_000_000):
    request = urllib.request.Request(url, headers={"user-agent": "curl/8.5.0"})
    with urllib.request.urlopen(request, timeout=40) as r:
        return r.read(limit + 1)[:limit]


def digest(files):
    h = hashlib.sha256()
    for path in sorted(files):
        h.update(path.encode() + b"\0" + hashlib.sha256(files[path]).digest())
    return h.hexdigest()


def on_disk(folder):
    return {str(p.relative_to(folder)): p.read_bytes() for p in folder.rglob("*") if p.is_file() and p.name != "LICENSE.txt"} if folder.is_dir() else {}


def download(game):
    for gateway in GATEWAYS:
        try:
            tar = tarfile.open(fileobj=io.BytesIO(get(f"{gateway}/ipfs/{game['cid']}?format=tar")))
            files = {m.name.split("/", 1)[1]: tar.extractfile(m).read() for m in tar.getmembers() if m.isfile()}
        except Exception as e:
            print(f"  {gateway}: {e}")
            continue
        if any(p.startswith("/") or ".." in p.split("/") for p in files):
            sys.exit(f"{game['id']}: unsafe path in the archive")
        if digest(files) == game["digest"]:
            return files
        print(f"  {gateway}: the files differ from the pinned digest")
    sys.exit(f"{game['id']}: no gateway served the pinned version")


for game in json.loads((HERE / "games.json").read_text())["games"]:
    folder = OUT / game["id"]
    if digest(on_disk(folder)) != game["digest"]:
        print("fetch", game["id"])
        files = download(game)
        shutil.rmtree(folder, ignore_errors=True)
        for path, data in files.items():
            target = folder / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    # The notice was checked by hand and is kept beside this script, so a failed download can never replace it.
    # Hamster Friendship and Squeek DJ declare MIT only in package.json: their notice says so and holds the full text.
    notice = (HERE / "licenses" / f"{game['id']}.txt").read_bytes()
    if b"Permission is hereby granted" not in notice:
        sys.exit(f"{game['id']}: licenses/{game['id']}.txt is not the MIT license")
    (folder / "LICENSE.txt").write_bytes(notice)
print("all games are in place")
