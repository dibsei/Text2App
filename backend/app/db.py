"""
Lightweight persistence for project history so previously generated apps survive
a backend restart. Uses SQLite from Python's standard library - no extra
dependency needed. The generated project *files* were already persisted on disk
in generated-apps/<id>/ even before this module existed; this just remembers
the project's metadata (prompt, status, port) so the frontend can list and
resume past projects.
"""
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

DB_PATH = Path(__file__).resolve().parent.parent / "projects.db"


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS projects (
                project_id TEXT PRIMARY KEY,
                user_id TEXT,
                prompt TEXT NOT NULL,
                status TEXT NOT NULL,
                port INTEGER,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
        if "user_id" not in columns:
            conn.execute("ALTER TABLE projects ADD COLUMN user_id TEXT")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_chat_messages_project ON chat_messages(project_id, id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at)"
        )


def login_user(username: str) -> Dict:
    clean = username.strip()
    if len(clean) < 2:
        raise ValueError("Username must be at least 2 characters")

    now = _now()
    with _connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (clean,)).fetchone()
        if row:
            user = dict(row)
            _claim_legacy_projects(conn, user["user_id"])
            return user

        user_id = uuid.uuid4().hex[:12]
        conn.execute(
            "INSERT INTO users (user_id, username, created_at) VALUES (?, ?, ?)",
            (user_id, clean, now),
        )
        _claim_legacy_projects(conn, user_id)
        return {"user_id": user_id, "username": clean, "created_at": now}


def _claim_legacy_projects(conn: sqlite3.Connection, user_id: str) -> None:
    owned_count = conn.execute(
        "SELECT COUNT(*) AS count FROM projects WHERE user_id = ?",
        (user_id,),
    ).fetchone()["count"]
    if owned_count:
        return

    conn.execute(
        "UPDATE projects SET user_id = ? WHERE user_id IS NULL OR user_id = ''",
        (user_id,),
    )


def upsert_project(project_id: str, user_id: str, prompt: str, status: str, port: Optional[int]) -> None:
    now = _now()
    with _connect() as conn:
        existing = conn.execute(
            "SELECT created_at, user_id FROM projects WHERE project_id = ?", (project_id,)
        ).fetchone()
        created_at = existing["created_at"] if existing else now
        owner_id = existing["user_id"] if existing and existing["user_id"] else user_id
        conn.execute(
            """
            INSERT INTO projects (project_id, user_id, prompt, status, port, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
                user_id = excluded.user_id,
                status = excluded.status,
                port = excluded.port,
                updated_at = excluded.updated_at
            """,
            (project_id, owner_id, prompt, status, port, created_at, now),
        )


def list_projects(user_id: str) -> List[Dict]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC",
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]


def list_all_projects() -> List[Dict]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM projects ORDER BY updated_at DESC").fetchall()
        return [dict(row) for row in rows]


def get_project(project_id: str) -> Optional[Dict]:
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE project_id = ?", (project_id,)
        ).fetchone()
        return dict(row) if row else None


def add_message(project_id: str, role: str, content: str) -> None:
    """role is 'user' or 'assistant'. This is the chat-iteration history that gets
    replayed back to Claude as context on every follow-up message."""
    with _connect() as conn:
        conn.execute(
            "INSERT INTO chat_messages (project_id, role, content, created_at) VALUES (?, ?, ?, ?)",
            (project_id, role, content, _now()),
        )


def list_messages(project_id: str) -> List[Dict]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT role, content, created_at FROM chat_messages WHERE project_id = ? ORDER BY id ASC",
            (project_id,),
        ).fetchall()
        return [dict(row) for row in rows]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()
