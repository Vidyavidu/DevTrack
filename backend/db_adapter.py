
import os
import sqlite3
import psycopg


class HybridRow(dict):
    """Supports both row['id'] and row[0] access."""

    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


def hybrid_row_factory(cursor):
    if cursor.description is None:
        return lambda values: HybridRow()

    columns = [column.name for column in cursor.description]

    def make_row(values):
        return HybridRow(zip(columns, values))

    return make_row


class PostgresCursor:

    def __init__(self, cursor):
        self.cursor = cursor
        self._inserted_id = None

    def execute(self, query, params=()):
        self._inserted_id = None

        query = query.replace("?", "%s")
        stripped = query.strip()
        upper_query = stripped.upper()

        # Retrieve generated IDs for normal INSERT statements.
        if (
            upper_query.startswith("INSERT")
            and "RETURNING" not in upper_query
            and "ON CONFLICT" not in upper_query
        ):
            query = query.rstrip().rstrip(";") + " RETURNING id"

        self.cursor.execute(query, params)

        if upper_query.startswith("INSERT") and "ON CONFLICT" not in upper_query:
            row = self.cursor.fetchone()

            if row:
                self._inserted_id = row["id"]

        return self

    @property
    def lastrowid(self):
        return self._inserted_id

    @property
    def rowcount(self):
        return self.cursor.rowcount

    def fetchone(self):
        return self.cursor.fetchone()

    def fetchall(self):
        return self.cursor.fetchall()


class PostgresConnection:

    def __init__(self, connection):
        self.connection = connection

    def execute(self, query, params=()):
        cursor = self.connection.cursor()
        return PostgresCursor(cursor).execute(query, params)

    def commit(self):
        self.connection.commit()

    def rollback(self):
        self.connection.rollback()

    def close(self):
        self.connection.close()


def get_database_connection():

    database_url = os.environ.get("DATABASE_URL")

    if database_url:
        connection = psycopg.connect(
            database_url,
            row_factory=hybrid_row_factory
        )

        return PostgresConnection(connection)

    connection = sqlite3.connect(
        os.path.join(os.path.dirname(__file__), "database.db")
    )

    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")

    return connection
