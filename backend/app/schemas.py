from pydantic import BaseModel, Field
from typing import List, Optional


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2)


class LoginResponse(BaseModel):
    user_id: str
    username: str


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=3, description="Natural language description of the app to build")
    user_id: str


class GenerateResponse(BaseModel):
    project_id: str
    status: str
    files: List[str]
    preview_url: Optional[str] = None
    error: Optional[str] = None


class FilesResponse(BaseModel):
    project_id: str
    files: List[str]


class LogsResponse(BaseModel):
    project_id: str
    logs: List[str]


class ProjectStatusResponse(BaseModel):
    project_id: str
    status: str
    preview_url: Optional[str] = None


class ProjectSummary(BaseModel):
    project_id: str
    user_id: Optional[str] = None
    prompt: str
    status: str
    preview_url: Optional[str] = None
    created_at: str


class FileContentResponse(BaseModel):
    path: str
    content: str


class FileContentRequest(BaseModel):
    path: str
    content: str


# --- Chat-based iteration + diff-based changes ---


class ChatRequest(BaseModel):
    project_id: str
    user_id: str
    message: str = Field(..., min_length=1, description="A follow-up instruction or question")


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str
    created_at: str


class DiffEntry(BaseModel):
    path: str
    status: str  # "added" | "modified" | "deleted"
    additions: int
    deletions: int
    diff: str
    old_content: str
    new_content: str


class ChatResponse(BaseModel):
    project_id: str
    status: str
    files: List[str]
    preview_url: Optional[str] = None
    error: Optional[str] = None
    summary: str
    diffs: List[DiffEntry] = []
