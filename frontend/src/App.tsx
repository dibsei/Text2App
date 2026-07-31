import { useCallback, useEffect, useRef, useState } from 'react'
import PromptForm from './components/PromptForm'
import ChatPanel from './components/ChatPanel'
import StatusBadge from './components/StatusBadge'
import FileList from './components/FileList'
import LogsPanel from './components/LogsPanel'
import PreviewPanel from './components/PreviewPanel'
import CodeEditor from './components/CodeEditor'
import DiffViewer from './components/DiffViewer'
import ProjectHistory from './components/ProjectHistory'
import {
  fetchLogs,
  fetchStatus,
  generateApp,
  getChatHistory,
  getFileContent,
  login,
  listProjects,
  saveFileContent,
  sendChatMessage,
  startProject,
  type ChatMessage,
  type DiffEntry,
  type ProjectSummary,
  type UserSession,
} from './api'

const TERMINAL_STATUSES = new Set(['ready', 'error'])
type Tab = 'preview' | 'code' | 'diff'

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserSession | null>(() => {
    const stored = window.localStorage.getItem('unlovable:user')
    if (!stored) return null
    try {
      return JSON.parse(stored) as UserSession
    } catch {
      window.localStorage.removeItem('unlovable:user')
      return null
    }
  })
  const [loginName, setLoginName] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [projectId, setProjectId] = useState<string | null>(null)
  const [status, setStatus] = useState('idle')
  const [files, setFiles] = useState<string[]>([])
  const [logs, setLogs] = useState<string[]>([])
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [workspaceStarted, setWorkspaceStarted] = useState(false)

  const [tab, setTab] = useState<Tab>('preview')
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0)

  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState('')
  const [originalFileContent, setOriginalFileContent] = useState('')
  const [fileLoading, setFileLoading] = useState(false)
  const [fileSaving, setFileSaving] = useState(false)

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatSending, setChatSending] = useState(false)

  const [diffs, setDiffs] = useState<DiffEntry[]>([])
  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null)

  const [history, setHistory] = useState<ProjectSummary[]>([])

  const pollRef = useRef<number | null>(null)

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  const refreshHistory = useCallback(async () => {
    if (!currentUser) return
    try {
      setHistory(await listProjects(currentUser.user_id))
    } catch {
      // history is a nice-to-have; ignore transient failures
    }
  }, [currentUser])

  const refreshChat = useCallback(async (id: string) => {
    if (!currentUser) return
    try {
      setChatMessages(await getChatHistory(id, currentUser.user_id))
    } catch {
      // chat history is a nice-to-have on load; ignore transient failures
    }
  }, [currentUser])

  const refreshLogs = useCallback(async (id: string) => {
    if (!currentUser) return
    try {
      const logsRes = await fetchLogs(id, currentUser.user_id)
      setLogs(logsRes.logs)
    } catch {
      // logs are refreshed opportunistically; polling will try again
    }
  }, [currentUser])

  const startPolling = useCallback(
    (id: string) => {
      if (!currentUser) return
      stopPolling()
      pollRef.current = window.setInterval(async () => {
        try {
          const [statusRes, logsRes] = await Promise.all([
            fetchStatus(id, currentUser.user_id),
            fetchLogs(id, currentUser.user_id),
          ])
          setStatus(statusRes.status)
          setPreviewUrl(statusRes.preview_url)
          setLogs(logsRes.logs)

          if (TERMINAL_STATUSES.has(statusRes.status)) {
            stopPolling()
            setPreviewRefreshKey((k) => k + 1)
            refreshHistory()
          }
        } catch {
          // transient network hiccups while polling are fine to ignore
        }
      }, 1500)
    },
    [currentUser, stopPolling, refreshHistory],
  )

  useEffect(() => stopPolling, [stopPolling])

  useEffect(() => {
    if (currentUser) refreshHistory()
  }, [currentUser, refreshHistory])

  async function handleLogin() {
    if (loginName.trim().length < 2) return
    setLoginLoading(true)
    setLoginError(null)
    try {
      const user = await login(loginName)
      window.localStorage.setItem('unlovable:user', JSON.stringify(user))
      setCurrentUser(user)
      setLoginName('')
      setWorkspaceStarted(false)
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoginLoading(false)
    }
  }

  function handleLogout() {
    stopPolling()
    window.localStorage.removeItem('unlovable:user')
    setCurrentUser(null)
    setWorkspaceStarted(false)
    setProjectId(null)
    setHistory([])
    resetProjectView()
  }

  function resetProjectView() {
    setLogs([])
    setPreviewUrl(null)
    setSelectedFile(null)
    setFileContent('')
    setOriginalFileContent('')
    setChatMessages([])
    setDiffs([])
    setSelectedDiffPath(null)
    setTab('preview')
  }

  async function handleGenerate() {
    if (!currentUser) return
    setWorkspaceStarted(true)
    setGenerating(true)
    setError(null)
    resetProjectView()
    try {
      const res = await generateApp(prompt, currentUser.user_id)
      setProjectId(res.project_id)
      setStatus(res.status)
      setFiles(res.files)
      setPreviewUrl(res.preview_url)
      if (res.error) setError(res.error)
      await refreshLogs(res.project_id)
      if (!TERMINAL_STATUSES.has(res.status)) startPolling(res.project_id)
      refreshHistory()
      refreshChat(res.project_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setGenerating(false)
    }
  }

  async function handleSendChat() {
    if (!currentUser || !projectId || chatInput.trim().length === 0) return
    const message = chatInput
    setChatInput('')
    setChatSending(true)
    setError(null)
    try {
      const res = await sendChatMessage(projectId, message, currentUser.user_id)
      setStatus(res.status)
      setFiles(res.files)
      setPreviewUrl(res.preview_url)
      if (res.error) setError(res.error)

      setDiffs(res.diffs)
      setSelectedDiffPath(res.diffs.length > 0 ? res.diffs[0].path : null)
      if (res.diffs.length > 0) setTab('diff')

      await refreshLogs(projectId)
      await refreshChat(projectId)
      if (!TERMINAL_STATUSES.has(res.status)) startPolling(projectId)
      refreshHistory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setChatInput(message) // give it back so the user doesn't lose what they typed
    } finally {
      setChatSending(false)
    }
  }

  async function handleResume(id: string) {
    if (!currentUser) return
    setWorkspaceStarted(true)
    setError(null)
    resetProjectView()
    setProjectId(id)
    setStatus('installing')
    setGenerating(true)
    try {
      const res = await startProject(id, currentUser.user_id)
      setStatus(res.status)
      setFiles(res.files)
      setPreviewUrl(res.preview_url)
      if (res.error) setError(res.error)
      await refreshLogs(id)
      if (!TERMINAL_STATUSES.has(res.status)) startPolling(id)
      refreshHistory()
      refreshChat(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setGenerating(false)
    }
  }

  async function handleSelectFile(path: string) {
    if (!currentUser || !projectId) return
    setSelectedFile(path)
    setFileLoading(true)
    try {
      const res = await getFileContent(projectId, path, currentUser.user_id)
      setFileContent(res.content)
      setOriginalFileContent(res.content)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load file')
    } finally {
      setFileLoading(false)
    }
  }

  async function handleSaveFile() {
    if (!currentUser || !projectId || !selectedFile) return
    setFileSaving(true)
    try {
      await saveFileContent(projectId, selectedFile, fileContent, currentUser.user_id)
      setOriginalFileContent(fileContent)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save file')
    } finally {
      setFileSaving(false)
    }
  }

  const fileDirty = fileContent !== originalFileContent

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#0d0d0f] text-neutral-100">
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-4 py-10">
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-pink-500 text-sm font-black shadow-[0_0_40px_rgba(168,85,247,0.35)]">
              U
            </div>
            <h1 className="text-4xl font-semibold tracking-tight text-white">unlovable</h1>
            <p className="mt-3 text-sm leading-6 text-neutral-400">
              Log in to build apps and reopen your previous sessions.
            </p>
          </div>

          <div className="w-full rounded-2xl border border-[#29292d] bg-[#151516] p-3 shadow-2xl shadow-black/40">
            <div className="space-y-3 rounded-lg border border-[#29292d] bg-[#1b1b1f] p-3">
              <label className="block text-xs font-medium text-neutral-300">Username</label>
              <input
                className="h-10 w-full rounded-md border border-[#2a2a2f] bg-[#101012] px-3 text-sm text-neutral-100 placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-violet-500/70"
                placeholder="dibya"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleLogin()
                }}
              />
              {loginError && <p className="text-xs text-red-300">{loginError}</p>}
              <button
                onClick={handleLogin}
                disabled={loginLoading || loginName.trim().length < 2}
                className="h-10 w-full rounded-md bg-violet-600 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
              >
                {loginLoading ? 'Logging in...' : 'Log in'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!workspaceStarted) {
    return (
      <div className="min-h-screen bg-[#0d0d0f] text-neutral-100">
        <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center px-4 py-10">
          <div className="absolute right-4 top-4 flex items-center gap-2">
            <span className="text-xs text-neutral-500">{currentUser.username}</span>
            <button
              onClick={handleLogout}
              className="h-8 rounded-md border border-[#2a2a2e] bg-[#1a1a1d] px-3 text-xs text-neutral-300 hover:bg-[#242428]"
            >
              Log out
            </button>
          </div>
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-pink-500 text-sm font-black shadow-[0_0_40px_rgba(168,85,247,0.35)]">
              U
            </div>
            <p className="mb-2 text-sm font-medium text-neutral-500">unlovable</p>
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-5xl">
              What do you want to build?
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-neutral-400">
              Describe your app, then the builder will open the workspace with chat, files,
              preview, code, and terminal output.
            </p>
          </div>

          <div className="w-full rounded-2xl border border-[#29292d] bg-[#151516] p-2 shadow-2xl shadow-black/40">
            <PromptForm prompt={prompt} onChange={setPrompt} onSubmit={handleGenerate} loading={generating} />
          </div>

          {history.length > 0 && (
            <div className="mt-6 w-full">
              <ProjectHistory
                projects={history}
                activeId={projectId}
                loading={generating}
                onResume={handleResume}
              />
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen overflow-hidden bg-[#0d0d0f] text-neutral-100">
      <header className="h-12 border-b border-[#27272a] bg-[#111113] px-3 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-violet-500 via-fuchsia-500 to-pink-500 grid place-items-center text-xs font-black">
            U
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold leading-tight truncate">unlovable</h1>
            <p className="text-[11px] text-neutral-500 leading-tight truncate">
              {projectId ? `Project ${projectId}` : `Signed in as ${currentUser.username}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleLogout}
            className="h-8 rounded-md border border-[#2a2a2e] bg-[#1a1a1d] px-3 text-xs text-neutral-300 hover:bg-[#242428]"
          >
            Log out
          </button>
          <StatusBadge status={status} />
          <button
            onClick={() => setPreviewRefreshKey((k) => k + 1)}
            className="h-8 rounded-md border border-[#2a2a2e] bg-[#1a1a1d] px-3 text-xs text-neutral-300 hover:bg-[#242428]"
          >
            Refresh
          </button>
          {previewUrl && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="h-8 rounded-md border border-[#2a2a2e] bg-[#1a1a1d] px-3 text-xs text-neutral-300 hover:bg-[#242428] inline-flex items-center"
            >
              Open
            </a>
          )}
        </div>
      </header>

      <main className="h-[calc(100vh-48px)] grid grid-cols-1 lg:grid-cols-[390px_minmax(0,1fr)]">
        <aside className="min-h-0 border-r border-[#27272a] bg-[#151516] flex flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
            <section className="rounded-lg border border-[#29292d] bg-[#1b1b1f] overflow-hidden">
              <div className="h-10 px-3 border-b border-[#29292d] flex items-center justify-between">
                <h2 className="text-xs font-medium text-neutral-300">Chat</h2>
                <span className="text-[10px] text-neutral-500">Agent mode</span>
              </div>
              <ChatPanel
                messages={chatMessages}
                input={chatInput}
                onInputChange={setChatInput}
                onSend={handleSendChat}
                sending={chatSending}
                disabled={!projectId || generating}
              />
            </section>

            <section className="rounded-lg border border-[#29292d] bg-[#1b1b1f]">
              <div className="h-10 px-3 border-b border-[#29292d] flex items-center justify-between">
                <h2 className="text-xs font-medium text-neutral-300">Files</h2>
                <span className="text-[10px] text-neutral-500">{files.length}</span>
              </div>
              <div className="p-2">
                <FileList files={files} selected={selectedFile} onSelect={handleSelectFile} />
              </div>
            </section>

            {error && (
              <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
                {error}
              </p>
            )}

            <ProjectHistory
              projects={history}
              activeId={projectId}
              loading={generating}
              onResume={handleResume}
            />
          </div>
        </aside>

        <section className="min-h-0 bg-[#f7f6f3] text-neutral-950 flex flex-col">
          <div className="h-12 border-b border-[#e7e3dc] bg-[#fffefc] px-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-md bg-[#f0eeea] p-1">
              <button
                onClick={() => setTab('preview')}
                className={`h-7 px-3 rounded text-xs font-medium ${
                  tab === 'preview' ? 'bg-white shadow-sm text-neutral-950' : 'text-neutral-500 hover:text-neutral-800'
                }`}
              >
                Preview
              </button>
              <button
                onClick={() => setTab('code')}
                className={`h-7 px-3 rounded text-xs font-medium ${
                  tab === 'code' ? 'bg-white shadow-sm text-neutral-950' : 'text-neutral-500 hover:text-neutral-800'
                }`}
              >
                Code
              </button>
              <button
                onClick={() => setTab('diff')}
                className={`h-7 px-3 rounded text-xs font-medium inline-flex items-center gap-1.5 ${
                  tab === 'diff' ? 'bg-white shadow-sm text-neutral-950' : 'text-neutral-500 hover:text-neutral-800'
                }`}
              >
                Diff
                {diffs.length > 0 && (
                  <span className="rounded bg-violet-600 px-1.5 py-0.5 text-[10px] leading-none text-white">
                    {diffs.length}
                  </span>
                )}
              </button>
            </div>

            <div className="min-w-0 flex items-center gap-2 text-xs text-neutral-500">
              <span className="hidden sm:inline">Previewing</span>
              <span className="truncate font-mono">{previewUrl ?? 'no active preview'}</span>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
            <div className="min-h-[520px] rounded-lg border border-[#e7e3dc] bg-[#fffefc] shadow-sm overflow-hidden">
              <div className="h-9 border-b border-[#e7e3dc] bg-[#fbfaf8] px-3 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="ml-2 text-[11px] text-neutral-500">
                  {tab === 'preview' ? 'Live preview' : tab === 'code' ? 'Code editor' : 'Last change'}
                </span>
              </div>

              <div className="p-3">
                {tab === 'preview' && (
                  <PreviewPanel
                    url={previewUrl}
                    refreshKey={previewRefreshKey}
                    onRefresh={() => setPreviewRefreshKey((k) => k + 1)}
                  />
                )}
                {tab === 'code' && (
                  <CodeEditor
                    filePath={selectedFile}
                    content={fileContent}
                    loading={fileLoading}
                    dirty={fileDirty}
                    saving={fileSaving}
                    onChange={setFileContent}
                    onSave={handleSaveFile}
                  />
                )}
                {tab === 'diff' && (
                  <DiffViewer diffs={diffs} selectedPath={selectedDiffPath} onSelectPath={setSelectedDiffPath} />
                )}
              </div>
            </div>

            <section className="rounded-lg border border-[#e7e3dc] bg-[#fffefc] shadow-sm">
              <div className="h-9 px-3 border-b border-[#e7e3dc] flex items-center justify-between">
                <h3 className="text-xs font-medium text-neutral-600">Terminal logs</h3>
                <span className="text-[10px] text-neutral-400">{logs.length} lines</span>
              </div>
              <LogsPanel logs={logs} />
            </section>
          </div>
        </section>
      </main>
    </div>
  )
}
