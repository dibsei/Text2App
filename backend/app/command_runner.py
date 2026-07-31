"""
Runs whitelisted npm commands inside a generated project's directory.
Security-sensitive: only ever executes commands from config.ALLOWED_COMMAND_PREFIXES,
never a raw shell string, and never outside the project's own folder.
"""
import asyncio
import shutil
from pathlib import Path
from typing import List, Optional

from . import config


class CommandNotAllowedError(ValueError):
    pass


def _assert_allowed(command: List[str]) -> None:
    for prefix in config.ALLOWED_COMMAND_PREFIXES:
        if command[: len(prefix)] == prefix:
            return
    raise CommandNotAllowedError(f"Command not allowed: {' '.join(command)}")


def _resolve_command(command: List[str]) -> List[str]:
    resolved = shutil.which(command[0])
    if resolved is None:
        raise FileNotFoundError(f"Executable not found on PATH: {command[0]}")
    return [resolved, *command[1:]]


async def run_and_wait(command: List[str], cwd: Path, log_sink: List[str]) -> int:
    """
    Runs a command to completion, streaming output into log_sink. Returns the exit code.
    Used for commands that must finish before continuing, e.g. npm install.
    """
    _assert_allowed(command)
    log_sink.append(f"$ {' '.join(command)}")

    process = await asyncio.create_subprocess_exec(
        *_resolve_command(command),
        cwd=str(cwd),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    assert process.stdout is not None
    async for line in process.stdout:
        log_sink.append(line.decode(errors="replace").rstrip())

    return await process.wait()


async def start_background(command: List[str], cwd: Path, log_sink: List[str]):
    """
    Starts a long-running command (e.g. npm run dev) without waiting for it to exit.
    Streams its output into log_sink in a background task. Returns the process handle
    so the caller can terminate it later (e.g. on modify/restart).
    """
    _assert_allowed(command)
    log_sink.append(f"$ {' '.join(command)}")

    process = await asyncio.create_subprocess_exec(
        *_resolve_command(command),
        cwd=str(cwd),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    async def _pump():
        assert process.stdout is not None
        async for line in process.stdout:
            log_sink.append(line.decode(errors="replace").rstrip())

    asyncio.create_task(_pump())
    return process


async def stop_process(process: Optional[asyncio.subprocess.Process]) -> None:
    if process is None or process.returncode is not None:
        return
    process.terminate()
    try:
        await asyncio.wait_for(process.wait(), timeout=5)
    except asyncio.TimeoutError:
        process.kill()
