"""The guest lists users paste, in a database file of their own beside the network: each list, its rows and what the
check found for them."""
import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from lionet import db
from lionet.contracts import GuestList, ListRow, RowResult

FILE = "guest_lists.sqlite3"
SCHEMA = """
CREATE TABLE IF NOT EXISTS guest_lists (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, header_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS guest_rows (
    list_id TEXT NOT NULL REFERENCES guest_lists(id) ON DELETE CASCADE,
    n INTEGER NOT NULL,
    cells_json TEXT NOT NULL,
    result_json TEXT,
    refused INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (list_id, n)
);
"""


class GuestLists:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def add(self, found: GuestList, rows: list[ListRow]) -> None:
        with self.conn:
            self.conn.execute("BEGIN IMMEDIATE")
            self.conn.execute("INSERT INTO guest_lists (id, name, created_at, header_json) VALUES (?, ?, ?, ?)",
                              (found.id, found.name, found.created_at.isoformat(), json.dumps(found.header)))
            self.conn.executemany(
                "INSERT INTO guest_rows (list_id, n, cells_json, result_json) VALUES (?, ?, ?, ?)",
                [(found.id, r.n, json.dumps(r.cells), r.result.model_dump_json() if r.result else None) for r in rows])

    @staticmethod
    def _list(row: sqlite3.Row) -> GuestList:
        return GuestList(id=row["id"], name=row["name"], created_at=row["created_at"], header=json.loads(row["header_json"]))

    def get(self, list_id: str) -> GuestList | None:
        row = self.conn.execute("SELECT * FROM guest_lists WHERE id = ?", (list_id,)).fetchone()
        return self._list(row) if row else None

    def newest(self, limit: int) -> list[tuple[GuestList, int]]:
        """The newest lists, each with its number of rows."""
        rows = self.conn.execute("SELECT l.*, (SELECT count(*) FROM guest_rows WHERE list_id = l.id) AS people "
                                 "FROM guest_lists l ORDER BY created_at DESC LIMIT ?", (limit,))
        return [(self._list(r), r["people"]) for r in rows]

    def rows(self, list_id: str) -> list[ListRow]:
        """The rows of the list in the order they were pasted."""
        rows = self.conn.execute("SELECT * FROM guest_rows WHERE list_id = ? ORDER BY n", (list_id,))
        return [ListRow(n=r["n"], cells=json.loads(r["cells_json"]), refused=bool(r["refused"]),
                        result=RowResult.model_validate_json(r["result_json"]) if r["result_json"] else None) for r in rows]

    def set_result(self, list_id: str, n: int, result: RowResult | None) -> None:
        """Store what the check found, or None to have the row checked again; a refusal was of the result before."""
        self.conn.execute("UPDATE guest_rows SET result_json = ?, refused = 0 WHERE list_id = ? AND n = ?",
                          (result.model_dump_json() if result else None, list_id, n))

    def set_refused(self, list_id: str, n: int, refused: bool) -> None:
        self.conn.execute("UPDATE guest_rows SET refused = ? WHERE list_id = ? AND n = ?", (refused, list_id, n))


@contextmanager
def opened(folder: Path) -> Iterator[GuestLists]:
    """The guest lists of this var folder on a connection of its own, closed afterwards."""
    conn = db.connect(folder / FILE)
    try:
        conn.executescript(SCHEMA)
        yield GuestLists(conn)
    finally:
        conn.close()
