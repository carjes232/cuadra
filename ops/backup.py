"""Encrypted SQLite snapshots for small hosted journals. See HOSTING.md."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import os
from pathlib import Path
import re
import sqlite3
import subprocess
from tempfile import NamedTemporaryFile


def clean(db):
    db.execute("PRAGMA temp_store=MEMORY")
    db.execute("PRAGMA secure_delete=ON")
    db.execute("SELECT id, journal, revision FROM users LIMIT 0")
    db.execute("DELETE FROM sessions")
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recovery'").fetchone():
        db.execute("DELETE FROM recovery")
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='invitations'").fetchone():
        db.execute("DELETE FROM invitations")
    db.commit()
    db.execute("VACUUM")
    if db.execute("PRAGMA quick_check").fetchall() != [("ok",)] or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Database integrity check failed")


def publish(path, write):
    # Link only complete files and never replace an existing database or archive.
    with NamedTemporaryFile(dir=path.parent) as tmp:
        write(tmp)
        tmp.flush()
        os.fsync(tmp.fileno())
        os.link(tmp.name, path)


def backup(source, directory, recipient):
    directory.mkdir(mode=0o700, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    target = directory / f"cuadra-{stamp}.sqlite.age"
    with closing(sqlite3.connect(":memory:")) as db:
        with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as live:
            live.backup(db)
        clean(db)
        def encrypt(out):
            subprocess.run(["age", "-r", recipient.read_text().strip()],
                           input=db.serialize(), stdout=out, check=True)
        publish(target, encrypt)
    archives = sorted(p for p in directory.iterdir() if re.fullmatch(
        r"cuadra-[0-9]{8}T[0-9]{12}Z\.sqlite\.age", p.name))
    for old in archives[:-7]:
        if old != target:
            old.unlink()
    return target


def restore(archive, identity, destination=None):
    raw = subprocess.run(["age", "-d", "-i", identity, archive.resolve()],
                         stdout=subprocess.PIPE, check=True).stdout
    with closing(sqlite3.connect(":memory:")) as db:
        db.deserialize(raw)
        clean(db)
        if destination:
            if any(Path(str(destination) + suffix).exists() for suffix in ("-wal", "-shm", "-journal")):
                raise FileExistsError("SQLite sidecars present")
            publish(destination, lambda out: out.write(db.serialize()))


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    save = commands.add_parser("backup")
    for arg in ("source", "directory", "recipient"):
        save.add_argument(arg, type=Path)
    for action in ("verify", "restore"):
        cmd = commands.add_parser(action)
        cmd.add_argument("archive", type=Path)
        cmd.add_argument("identity", type=Path)
        if action == "restore":
            cmd.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.action == "backup":
        print(backup(args.source, args.directory, args.recipient))
    else:
        restore(args.archive, args.identity, getattr(args, "destination", None))
