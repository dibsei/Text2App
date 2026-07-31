"""
Orchestrates the end-to-end flow: prompt -> Claude -> files on disk -> npm install -> npm run dev.

Two ways to get files onto disk:
- generate_project(): brand new project, Claude returns the full file set.
- chat_modify_project(): follow-up messages in an ongoing conversation. Claude returns
  only the files that changed (a diff-style patch, not the whole project again), and the
  conversation history is replayed back to it each time so later messages can refer to
  earlier ones ("make it bigger", "no, the other one").

Keeps an in-memory registry of projects for fast access during a session, backed by
SQLite (db.py) so both project history AND chat history survive a backend restart.
"""
import asyncio
import difflib
import json
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional

from . import bedrock_client, command_runner, config, db, file_writer, prompt_builder

# Statuses that mean "a dev server process was expected to be running" - these can
# never be trusted after a backend restart, since the OS process is gone even though
# the files and DB row survive.
_RUNNING_STATUSES = {"generating", "installing", "starting", "ready"}


@dataclass
class Project:
    project_id: str
    user_id: str = ""
    status: str = "pending"  # pending | generating | installing | starting | ready | stopped | error
    files: List[str] = field(default_factory=list)
    logs: List[str] = field(default_factory=list)
    port: Optional[int] = None
    dev_process: object = None
    error: Optional[str] = None
    prompt: str = ""
    created_at: str = ""


@dataclass
class ChatResult:
    project: Project
    summary: str
    diffs: List[dict]


_PROJECTS: Dict[str, Project] = {}
_next_port = config.BASE_DEV_SERVER_PORT
_port_lock = asyncio.Lock()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _allocate_port() -> int:
    global _next_port
    async with _port_lock:
        port = _next_port
        _next_port += 1
        return port


def _persist(project: Project) -> None:
    db.upsert_project(project.project_id, project.user_id, project.prompt, project.status, project.port)


def get_project(project_id: str) -> Optional[Project]:
    return _PROJECTS.get(project_id)


def list_project_summaries(user_id: str) -> List[dict]:
    summaries = [
        {
            "project_id": p.project_id,
            "user_id": p.user_id,
            "prompt": p.prompt,
            "status": p.status,
            "preview_url": preview_url(p),
            "created_at": p.created_at,
        }
        for p in _PROJECTS.values()
        if p.user_id == user_id
    ]
    summaries.sort(key=lambda s: s["created_at"], reverse=True)
    return summaries


def list_chat_messages(project_id: str) -> List[dict]:
    return db.list_messages(project_id)


def load_persisted_projects() -> None:
    """Called once on backend startup. Rebuilds the in-memory registry from SQLite
    plus whatever files still exist on disk, so past projects (and their chat
    history) show up in the frontend even after a restart."""
    db.init_db()
    rows = db.list_all_projects()

    max_port_seen = config.BASE_DEV_SERVER_PORT - 1
    for row in rows:
        project_id = row["project_id"]
        status = row["status"]

        # The actual npm/vite process never survives a backend restart, only the
        # files and metadata do. Anything that claimed to be running is now "stopped"
        # until the user explicitly resumes it.
        if status in _RUNNING_STATUSES:
            status = "stopped"

        _PROJECTS[project_id] = Project(
            project_id=project_id,
            user_id=row["user_id"] or "",
            status=status,
            files=file_writer.list_files(project_id),
            logs=[],
            port=row["port"],
            dev_process=None,
            error=None,
            prompt=row["prompt"],
            created_at=row["created_at"],
        )

        if row["port"]:
            max_port_seen = max(max_port_seen, row["port"])

    global _next_port
    _next_port = max_port_seen + 1


def _extract_json(raw_text: str) -> dict:
    """Claude is instructed to return only JSON, but strip markdown fences defensively anyway."""
    text = raw_text.strip()
    text = re.sub(r"^```(?:json)?", "", text).strip()
    text = re.sub(r"```$", "", text).strip()

    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("Claude response did not contain a JSON object")

    return json.loads(text[start : end + 1])


def _diff_entry(path: str, old_content: str, new_content: str) -> dict:
    """Computes a unified diff plus add/remove line counts for one changed file, so the
    frontend can render a real diff view (Monaco's DiffEditor) instead of a plain overwrite."""
    if old_content and not new_content:
        status = "deleted"
    elif not old_content and new_content:
        status = "added"
    else:
        status = "modified"

    old_lines = old_content.splitlines(keepends=True)
    new_lines = new_content.splitlines(keepends=True)
    diff_lines = list(
        difflib.unified_diff(old_lines, new_lines, fromfile=f"a/{path}", tofile=f"b/{path}")
    )
    additions = sum(1 for l in diff_lines if l.startswith("+") and not l.startswith("+++"))
    deletions = sum(1 for l in diff_lines if l.startswith("-") and not l.startswith("---"))

    return {
        "path": path,
        "status": status,
        "additions": additions,
        "deletions": deletions,
        "diff": "".join(diff_lines),
        "old_content": old_content,
        "new_content": new_content,
    }


def _default_summary(diffs: List[dict]) -> str:
    added = sum(1 for d in diffs if d["status"] == "added")
    modified = sum(1 for d in diffs if d["status"] == "modified")
    deleted = sum(1 for d in diffs if d["status"] == "deleted")

    parts = []
    if added:
        parts.append(f"added {added} file{'s' if added != 1 else ''}")
    if modified:
        parts.append(f"changed {modified} file{'s' if modified != 1 else ''}")
    if deleted:
        parts.append(f"removed {deleted} file{'s' if deleted != 1 else ''}")

    return ("Done — " + ", ".join(parts) + ".") if parts else "No file changes were needed for that."


async def generate_project(user_prompt: str, user_id: str) -> Project:
    project_id = uuid.uuid4().hex[:12]
    project = Project(project_id=project_id, user_id=user_id, status="generating", prompt=user_prompt, created_at=_now())
    _PROJECTS[project_id] = project
    _persist(project)
    db.add_message(project_id, "user", user_prompt)

    try:
        prompt = prompt_builder.build_generate_prompt(user_prompt)
        raw = await asyncio.to_thread(bedrock_client.invoke_claude, prompt)
        parsed = _extract_json(raw)

        files = parsed.get("files", [])
        if not files:
            raise ValueError("Claude did not return any files")

        written = file_writer.write_files(project_id, files)
        project.files = written
        project.status = "installing"

        summary = parsed.get("summary") or f'Created your app from: "{user_prompt}"'
        db.add_message(project_id, "assistant", summary)
        _persist(project)

        await _install_and_start(project)
    except Exception as exc:  # noqa: BLE001
        project.status = "error"
        project.error = str(exc)
        project.logs.append(f"ERROR: {exc}")
        db.add_message(project_id, "assistant", f"Something went wrong while generating: {exc}")
        _persist(project)

    return project


async def chat_modify_project(project_id: str, message: str) -> ChatResult:
    """Applies one follow-up chat message as a diff-style patch: only the files Claude
    says changed get written, only the files it says to remove get deleted, and
    everything else on disk is left untouched."""
    project = _PROJECTS.get(project_id)
    if project is None:
        raise KeyError(f"Unknown project_id: {project_id}")

    prior_history = db.list_messages(project_id)
    db.add_message(project_id, "user", message)

    project.status = "generating"
    _persist(project)

    diffs: List[dict] = []
    try:
        existing_files = file_writer.read_files_for_context(project_id)
        prompt = prompt_builder.build_chat_prompt(existing_files, prior_history, message)
        raw = await asyncio.to_thread(bedrock_client.invoke_claude, prompt)
        parsed = _extract_json(raw)

        changed_files = parsed.get("files", [])
        deleted_paths = parsed.get("deleted", [])

        if not changed_files and not deleted_paths:
            summary = parsed.get("summary") or "No file changes were needed for that."
            project.status = "ready" if _dev_server_running(project) else "stopped"
            _persist(project)
            db.add_message(project_id, "assistant", summary)
            return ChatResult(project=project, summary=summary, diffs=[])

        # Snapshot old content BEFORE writing, so we can compute real diffs afterwards.
        for entry in changed_files:
            path = entry["path"]
            try:
                old_content = file_writer.read_file_content(project_id, path)
            except FileNotFoundError:
                old_content = ""
            diffs.append(_diff_entry(path, old_content, entry.get("content", "")))

        file_writer.write_files(project_id, changed_files)

        for path in deleted_paths:
            try:
                old_content = file_writer.read_file_content(project_id, path)
            except FileNotFoundError:
                continue  # already gone / never existed - nothing to delete or diff
            file_writer.delete_file(project_id, path)
            diffs.append(_diff_entry(path, old_content, ""))

        project.files = file_writer.list_files(project_id)
        summary = parsed.get("summary") or _default_summary(diffs)

        # Only reinstall + restart if dependencies might have changed, or if the dev
        # server isn't actually running. Otherwise Vite's own file watcher hot-reloads
        # the edits we just wrote - no restart needed, which is the whole point of a
        # diff-based patch instead of a full regenerate.
        needs_reinstall = any(d["path"] == "package.json" for d in diffs)

        if needs_reinstall:
            await command_runner.stop_process(project.dev_process)
            project.dev_process = None
            project.status = "installing"
            _persist(project)
            await _install_and_start(project)
        elif not _dev_server_running(project):
            project.status = "installing"
            _persist(project)
            skip_install = (file_writer.get_project_dir(project_id) / "node_modules").exists()
            await _install_and_start(project, skip_install=skip_install)
        else:
            project.status = "ready"
            project.logs.append("Applied changes without a restart — Vite hot-reloaded them")
            _persist(project)

        db.add_message(project_id, "assistant", summary)
    except Exception as exc:  # noqa: BLE001
        project.status = "error"
        project.error = str(exc)
        project.logs.append(f"ERROR: {exc}")
        summary = f"Something went wrong: {exc}"
        db.add_message(project_id, "assistant", summary)
        _persist(project)
        return ChatResult(project=project, summary=summary, diffs=diffs)

    return ChatResult(project=project, summary=summary, diffs=diffs)


def _dev_server_running(project: Project) -> bool:
    return project.dev_process is not None and project.dev_process.returncode is None


async def start_existing_project(project_id: str) -> Project:
    """Resumes a previously generated project (e.g. after a backend restart) by
    restarting its dev server, without asking Claude for anything new."""
    project = _PROJECTS.get(project_id)
    if project is None:
        raise KeyError(f"Unknown project_id: {project_id}")

    project_dir = file_writer.get_project_dir(project_id)
    if not project_dir.exists():
        project.status = "error"
        project.error = "Project files no longer exist on disk"
        _persist(project)
        return project

    await command_runner.stop_process(project.dev_process)
    project.dev_process = None
    project.logs = []
    project.status = "installing"
    project.error = None
    _persist(project)

    # If node_modules is already there from a previous run, skip the (slow) reinstall.
    skip_install = (project_dir / "node_modules").exists()
    await _install_and_start(project, skip_install=skip_install)
    return project


async def _install_and_start(project: Project, skip_install: bool = False) -> None:
    project_dir = file_writer.get_project_dir(project.project_id)

    if not skip_install:
        install_code = await command_runner.run_and_wait(
            ["npm", "install"], cwd=project_dir, log_sink=project.logs
        )
        if install_code != 0:
            project.status = "error"
            project.error = "npm install failed"
            _persist(project)
            return
    else:
        project.logs.append("$ (skipped) npm install — node_modules already present")

    port = await _allocate_port()
    project.port = port
    project.status = "starting"
    _persist(project)

    dev_command = ["npm", "run", "dev", "--", "--port", str(port), "--strictPort", "--host"]
    project.dev_process = await command_runner.start_background(
        dev_command, cwd=project_dir, log_sink=project.logs
    )

    # Give the dev server a moment to boot, then check it didn't crash immediately.
    await asyncio.sleep(2.5)
    if project.dev_process.returncode is not None and project.dev_process.returncode != 0:
        project.status = "error"
        project.error = "npm run dev exited unexpectedly, check logs"
        _persist(project)
        return

    project.status = "ready"
    _persist(project)


def preview_url(project: Project) -> Optional[str]:
    if project.status != "ready" or project.port is None:
        return None
    return f"http://localhost:{project.port}"
