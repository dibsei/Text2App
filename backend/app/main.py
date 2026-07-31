from typing import List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import db, file_writer, project_generator
from .schemas import (
    ChatMessage,
    ChatRequest,
    ChatResponse,
    DiffEntry,
    FileContentRequest,
    FileContentResponse,
    FilesResponse,
    GenerateRequest,
    GenerateResponse,
    LoginRequest,
    LoginResponse,
    LogsResponse,
    ProjectStatusResponse,
    ProjectSummary,
)

app = FastAPI(title="unlovable")

# Allow the local Vite dev frontend to call this API during development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup() -> None:
    # Rebuilds the in-memory project registry (and, transitively, chat history)
    # from SQLite + disk so past projects show up after a restart.
    project_generator.load_persisted_projects()


@app.get("/api/health")
async def health():
    return {"status": "ok"}


def _require_project_for_user(project_id: str, user_id: str):
    project = project_generator.get_project(project_id)
    if project is None or project.user_id != user_id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


@app.post("/api/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    try:
        user = db.login_user(request.username)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    project_generator.load_persisted_projects()
    return LoginResponse(user_id=user["user_id"], username=user["username"])


@app.get("/api/projects", response_model=List[ProjectSummary])
async def list_projects(user_id: str):
    return project_generator.list_project_summaries(user_id)


@app.post("/api/generate", response_model=GenerateResponse)
async def generate(request: GenerateRequest):
    project = await project_generator.generate_project(request.prompt, request.user_id)

    return GenerateResponse(
        project_id=project.project_id,
        status=project.status,
        files=project.files,
        preview_url=project_generator.preview_url(project),
        error=project.error,
    )


@app.post("/api/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    """Chat-based iteration: sends one follow-up message with the full conversation
    as context, and gets back a diff-style patch (only changed/deleted files) instead
    of a full project regeneration."""
    _require_project_for_user(request.project_id, request.user_id)
    result = await project_generator.chat_modify_project(request.project_id, request.message)

    project = result.project
    return ChatResponse(
        project_id=project.project_id,
        status=project.status,
        files=project.files,
        preview_url=project_generator.preview_url(project),
        error=project.error,
        summary=result.summary,
        diffs=[DiffEntry(**d) for d in result.diffs],
    )


@app.get("/api/projects/{project_id}/chat", response_model=List[ChatMessage])
async def get_chat_history(project_id: str, user_id: str):
    _require_project_for_user(project_id, user_id)
    return project_generator.list_chat_messages(project_id)


@app.post("/api/projects/{project_id}/start", response_model=GenerateResponse)
async def start_project(project_id: str, user_id: str):
    """Resumes a previously generated (now-stopped) project's dev server."""
    _require_project_for_user(project_id, user_id)
    try:
        project = await project_generator.start_existing_project(project_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Project not found")

    return GenerateResponse(
        project_id=project.project_id,
        status=project.status,
        files=project.files,
        preview_url=project_generator.preview_url(project),
        error=project.error,
    )


@app.get("/api/projects/{project_id}/files", response_model=FilesResponse)
async def get_files(project_id: str, user_id: str):
    project = _require_project_for_user(project_id, user_id)
    return FilesResponse(project_id=project_id, files=project.files)


@app.get("/api/projects/{project_id}/files/{file_path:path}", response_model=FileContentResponse)
async def get_file_content(project_id: str, file_path: str, user_id: str):
    """Returns a single file's content for the in-app code editor."""
    _require_project_for_user(project_id, user_id)
    try:
        content = file_writer.read_file_content(project_id, file_path)
    except (file_writer.UnsafeFileError, FileNotFoundError):
        raise HTTPException(status_code=404, detail="File not found")
    return FileContentResponse(path=file_path, content=content)


@app.put("/api/projects/{project_id}/files", response_model=FileContentResponse)
async def save_file_content(project_id: str, body: FileContentRequest, user_id: str):
    """Saves an edit made in the in-app code editor. Vite's dev server watches the
    project folder, so this triggers hot-reload in the embedded preview automatically."""
    project = _require_project_for_user(project_id, user_id)
    try:
        file_writer.write_single_file(project_id, body.path, body.content)
    except file_writer.UnsafeFileError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if body.path not in project.files:
        project.files.append(body.path)

    return FileContentResponse(path=body.path, content=body.content)


@app.get("/api/projects/{project_id}/logs", response_model=LogsResponse)
async def get_logs(project_id: str, user_id: str):
    project = _require_project_for_user(project_id, user_id)
    return LogsResponse(project_id=project_id, logs=project.logs)


@app.get("/api/projects/{project_id}/status", response_model=ProjectStatusResponse)
async def get_status(project_id: str, user_id: str):
    project = _require_project_for_user(project_id, user_id)
    return ProjectStatusResponse(
        project_id=project_id,
        status=project.status,
        preview_url=project_generator.preview_url(project),
    )
