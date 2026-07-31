const API_BASE = 'http://localhost:8001'

export interface UserSession {
  user_id: string
  username: string
}

export interface GenerateResponse {
  project_id: string
  status: string
  files: string[]
  preview_url: string | null
  error?: string | null
}

export interface LogsResponse {
  project_id: string
  logs: string[]
}

export interface StatusResponse {
  project_id: string
  status: string
  preview_url: string | null
}

export interface ProjectSummary {
  project_id: string
  user_id?: string | null
  prompt: string
  status: string
  preview_url: string | null
  created_at: string
}

function userQuery(userId: string): string {
  return `user_id=${encodeURIComponent(userId)}`
}

export interface FileContent {
  path: string
  content: string
}

// --- Chat-based iteration + diff-based changes ---

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export interface DiffEntry {
  path: string
  status: 'added' | 'modified' | 'deleted'
  additions: number
  deletions: number
  diff: string
  old_content: string
  new_content: string
}

export interface ChatResponse {
  project_id: string
  status: string
  files: string[]
  preview_url: string | null
  error?: string | null
  summary: string
  diffs: DiffEntry[]
}

export async function login(username: string): Promise<UserSession> {
  const res = await fetch(`${API_BASE}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  })
  if (!res.ok) throw new Error(`Login failed: ${res.status}`)
  return res.json()
}

export async function generateApp(prompt: string, userId: string): Promise<GenerateResponse> {
  const res = await fetch(`${API_BASE}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, user_id: userId }),
  })
  if (!res.ok) throw new Error(`Generate failed: ${res.status}`)
  return res.json()
}

export async function sendChatMessage(projectId: string, message: string, userId: string): Promise<ChatResponse> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, user_id: userId, message }),
  })
  if (!res.ok) throw new Error(`Chat failed: ${res.status}`)
  return res.json()
}

export async function getChatHistory(projectId: string, userId: string): Promise<ChatMessage[]> {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/chat?${userQuery(userId)}`)
  if (!res.ok) throw new Error(`Fetch chat history failed: ${res.status}`)
  return res.json()
}

export async function fetchLogs(projectId: string, userId: string): Promise<LogsResponse> {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/logs?${userQuery(userId)}`)
  if (!res.ok) throw new Error(`Fetch logs failed: ${res.status}`)
  return res.json()
}

export async function fetchStatus(projectId: string, userId: string): Promise<StatusResponse> {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/status?${userQuery(userId)}`)
  if (!res.ok) throw new Error(`Fetch status failed: ${res.status}`)
  return res.json()
}

// --- Persistent project history ---

export async function listProjects(userId: string): Promise<ProjectSummary[]> {
  const res = await fetch(`${API_BASE}/api/projects?${userQuery(userId)}`)
  if (!res.ok) throw new Error(`List projects failed: ${res.status}`)
  return res.json()
}

export async function startProject(projectId: string, userId: string): Promise<GenerateResponse> {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/start?${userQuery(userId)}`, { method: 'POST' })
  if (!res.ok) throw new Error(`Start project failed: ${res.status}`)
  return res.json()
}

// --- In-app code editor ---
// Note: file paths (e.g. "src/App.tsx") are sent as-is in the URL, relying on the
// backend's {file_path:path} route converter to accept the embedded slash.

export async function getFileContent(projectId: string, path: string, userId: string): Promise<FileContent> {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/files/${path}?${userQuery(userId)}`)
  if (!res.ok) throw new Error(`Fetch file failed: ${res.status}`)
  return res.json()
}

export async function saveFileContent(projectId: string, path: string, content: string, userId: string): Promise<FileContent> {
  const res = await fetch(`${API_BASE}/api/projects/${projectId}/files?${userQuery(userId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content }),
  })
  if (!res.ok) throw new Error(`Save file failed: ${res.status}`)
  return res.json()
}
