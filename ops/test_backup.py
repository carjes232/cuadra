from contextlib import closing
from pathlib import Path
import sqlite3
import subprocess
from tempfile import TemporaryDirectory
import unittest

from backup import backup, restore


class Snapshots(unittest.TestCase):
    def test_round_trip(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            key, pub = root / "key", root / "pub"
            source, dest = root / "live", root / "restored"
            subprocess.run(["age-keygen", "-o", key], stderr=subprocess.DEVNULL, check=True)
            pub.write_bytes(subprocess.check_output(["age-keygen", "-y", key]))
            with closing(sqlite3.connect(source)) as live:
                live.executescript("""
                    CREATE TABLE users(id INTEGER PRIMARY KEY, journal TEXT, revision INTEGER);
                    INSERT INTO users VALUES(1,'synthetic journal',2);
                    CREATE TABLE sessions(owner INTEGER);
                    INSERT INTO sessions VALUES(1);
                """)
                first = backup(source, root, pub)
                restore(first, key)
                live.executescript("CREATE TABLE invitations(owner INTEGER); INSERT INTO invitations VALUES(1); CREATE TABLE recovery(owner INTEGER); INSERT INTO recovery VALUES(1);")
                for _ in range(7):
                    archive = backup(source, root, pub)
                self.assertFalse(first.exists())
                self.assertEqual(len(list(root.glob("*.age"))), 7)
                self.assertNotIn(b"synthetic journal", archive.read_bytes())
                restore(archive, key, dest)
                self.assertEqual(dest.stat().st_mode & 0o777, 0o600)
                with closing(sqlite3.connect(dest)) as copy:
                    self.assertEqual(copy.execute("SELECT * FROM users").fetchall(), [(1, "synthetic journal", 2)])
                    for table in ("sessions", "recovery", "invitations"):
                        self.assertEqual(copy.execute("SELECT * FROM " + table).fetchall(), [])
                        self.assertEqual(live.execute("SELECT * FROM " + table).fetchall(), [(1,)])
                with self.assertRaises(FileExistsError):
                    restore(archive, key, source)
                archive.write_bytes(archive.read_bytes()[:-1])
                with self.assertRaises(subprocess.CalledProcessError):
                    restore(archive, key, root / "bad")
                self.assertFalse((root / "bad").exists())


if __name__ == "__main__":
    unittest.main()
