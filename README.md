# mini-text-to-app-builder

A small "Text-to-App" MVP, inspired by Bolt.new. Type a prompt like
*"Build a todo app with add, delete, and completed status"*, and the backend asks
Claude (via AWS Bedrock) to generate a React + Vite + Tailwind project, writes the
files to disk, runs `npm install`, starts the Vite dev server, and gives you a
live embedded preview. From there you **chat** with the builder to iterate — each
message gets applied as a **diff** (only the files that actually changed), not a
full regeneration, and the conversation is remembered so later messages can refer
back to earlier ones.

## 1. Project overview

```
mini-text-to-app-builder/
  backend/            FastAPI server that talks to Bedrock and runs npm commands
    app/
      main.py          FastAPI routes
      config.py        Environment variable config
      bedrock_client.py  boto3 wrapper for AWS Bedrock
      prompt_builder.py  Builds the prompts sent to Claude (generate + chat/diff)
      project_generator.py  Orchestrates generate + chat-based diff iteration
      file_writer.py     Safe file writing/deleting (path traversal protection)
      command_runner.py  Runs whitelisted npm commands
      db.py               SQLite: project metadata + chat history persistence
      schemas.py         Pydantic request/response models
    requirements.txt
    .env.example
  frontend/            React + Vite + TS + Tailwind dashboard UI
    src/
      App.tsx
      api.ts
      components/
  generated-apps/      Where generated projects are written (gitignored contents)
```

**How it works, end to end:**

1. You type a prompt in the frontend and click **Generate App**.
2. The backend builds a strict prompt (see `prompt_builder.py`) and calls Claude
   through AWS Bedrock, asking for a JSON object containing the full file set for
   a brand new project, plus a short plain-English `summary`.
3. The backend validates every file path (no `..`, no absolute paths, only
   text/code file extensions) and writes the files into
   `generated-apps/<project_id>/`.
4. The backend runs `npm install`, then starts `npm run dev` in the background on
   a unique port (starting at 5174) and streams the logs.
5. The frontend polls status/logs until the app is `ready`, then shows a **live
   embedded preview** (an `<iframe>` of the real dev server) right in the dashboard.
6. From here, you **chat** instead of filling out a single "modify" box. Each
   message you send goes to Claude along with the *entire conversation so far* and
   the project's current files, and Claude replies with only the files that are
   **new or changed** (and any that should be **deleted**) — never the whole
   project again. The backend writes/deletes exactly those files and leaves
   everything else untouched.
7. Because it's a real diff, the backend can usually skip reinstalling and
   restarting entirely — if `package.json` wasn't touched, it just writes the
   files and lets Vite's own file-watcher hot-reload them into the already-running
   embedded preview. A restart only happens if dependencies changed.
8. Every chat turn shows up as a **Last change** tab with a real Monaco diff view
   (old vs. new, side by side) for each file that changed, plus `+added/-removed`
   line counts — so you can see exactly what Claude touched, not just trust it.
9. You can also click any generated file to open it in an in-app **Monaco code
   editor** (the same editor VS Code uses), edit it directly, and save — Vite
   hot-reloads the embedded preview automatically.
10. Every project's prompt/status/port *and* full chat history are saved to a
    small SQLite database (`backend/projects.db`), so both survive a backend
    restart. A **Past projects** list lets you resume any of them (restarting
    just the dev server, without asking Claude for anything new), and its chat
    history reloads right along with it.

**Feature additions in this version:**
- **Chat-based iteration** — the old single "modify" text box is now a real chat
  thread (`frontend/src/components/ChatPanel.tsx`, `backend` table
  `chat_messages` in `db.py`). Every message is sent to Claude alongside the full
  prior conversation (`prompt_builder.build_chat_prompt`), so "make it bigger"
  after "add a button" resolves correctly instead of each request being isolated.
- **Diff-based changes** — `project_generator.chat_modify_project` no longer asks
  Claude to regenerate every file. It asks for only what's new, changed, or
  deleted, computes a real `difflib` unified diff against what's on disk for each
  touched file, and writes/deletes exactly that — visible in the new **Last
  change** tab (`frontend/src/components/DiffViewer.tsx`, Monaco's `DiffEditor`).
  This is both faster (fewer tokens, often no reinstall/restart) and safer
  (unrelated files can't be silently rewritten by an unlucky generation).
- **Persistent projects** — `backend/app/db.py` stores project metadata in SQLite.
  On startup the backend reloads it (`project_generator.load_persisted_projects`)
  and marks any project that was mid-flight as `stopped`, since the actual OS
  process can't survive a restart even though the files and DB row do.
  `POST /api/projects/{id}/start` resumes a stopped project.
- **Embedded preview** — `frontend/src/components/PreviewPanel.tsx` renders the
  generated app's dev server directly in an `<iframe>`, alongside an "open in new
  tab" link and a manual refresh button.
- **In-app code editor** — `frontend/src/components/CodeEditor.tsx` uses
  `@monaco-editor/react` (Monaco, the editor behind VS Code) so you can view and
  edit generated files without leaving the dashboard. Saved edits go through
  `PUT /api/projects/{id}/files`, validated by the same `file_writer.py` security
  checks used for AI-generated files.

## 2. AWS Bedrock configuration

You said you already have AWS Bedrock Claude access from your terminal — that
means your AWS credentials (via `aws configure`, an SSO profile, or environment
variables) already work for `boto3`. This app just needs to know:

- **`AWS_PROFILE`** — which AWS CLI profile to use (defaults to `default`)
- **`AWS_REGION`** — the Bedrock region, e.g. `us-east-1`
- **`BEDROCK_MODEL_ID`** — the Bedrock model ID for Claude, e.g.
  `anthropic.claude-3-5-sonnet-20241022-v2:0`

Make sure that:
- You have model access enabled for that Claude model in the Bedrock console
  ("Model access" page) for the region you're using.
- Your IAM identity has `bedrock:InvokeModel` permission.

Verify your existing setup works before running the app:

```bash
aws sts get-caller-identity --profile default
aws bedrock list-foundation-models --region us-east-1 --profile default | grep -i claude
```

## 3. How to run the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # on Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# edit .env if your profile/region/model differ from the defaults

uvicorn app.main:app --reload --port 8000
```

The backend will be running at `http://localhost:8000`. You can sanity-check it
with:

```bash
curl http://localhost:8000/api/health
```

Generated projects are written to `generated-apps/<project_id>/` at the repo
root (configurable via `WORKSPACE_DIR` in `.env`).

## 4. How to run the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The frontend talks to the backend at
`http://localhost:8000` (hardcoded in `src/api.ts` — change `API_BASE` there if
you run the backend elsewhere).

**You need both the backend (port 8000) and frontend (port 5173) running at the
same time.** Generated apps will run on their own ports starting at 5174.

## 5. Example prompts

- "Build a todo app with add, delete, and completed status"
- "Build a notes app with search and categories"
- "Build a simple pomodoro timer with start, pause, and reset"
- "Build a habit tracker with a weekly grid"

Follow-up chat examples (each applies as a diff, not a full regenerate):

- "Make the design dark mode"
- "Actually, use purple instead of blue for the accent color" (refers back to the
  previous message — the chat remembers context)
- "Add a counter of how many todos are completed"
- "Remove the footer, we don't need it" (a deletion, not just an edit)

## 6. How to test generation

1. Start the backend and frontend as described above.
2. Open `http://localhost:5173`.
3. Type an example prompt and click **Generate App**.
4. Watch the **Status** badge move through `generating` → `installing` →
   `starting` → `ready`, and watch the **Terminal logs** panel for `npm install`
   / `npm run dev` output.
5. Once `ready`, the **Preview** tab shows the app running live, embedded right
   in the dashboard.
6. Type a follow-up message in the **Chat with the builder** box (e.g. "make it
   dark mode") and send it. Watch the **Last change** tab automatically open,
   showing a real diff (old vs. new, side by side) of exactly which file(s)
   changed — usually just one or two, not the whole project.
7. Send a second, related follow-up (e.g. "actually make it purple instead") and
   confirm it correctly refers back to the first change rather than starting over.
8. Click any file in **Generated files** and open the **Code editor** tab to view
   or hand-edit it directly; save and watch the embedded preview hot-reload.

If generation fails, the **Status** badge will show `error` and the error
message (e.g. a JSON parsing failure or `npm install` failure) will be shown in
the left panel and in the logs.

## 7. What files are most important

- `backend/app/prompt_builder.py` — this is where you tune what Claude is told
  to generate, including the diff contract (`files` / `deleted` / `summary`) used
  for chat follow-ups. If output quality needs improving, start here.
- `backend/app/project_generator.py` — the orchestration logic: `generate_project`
  (new projects) and `chat_modify_project` (diff-based iteration, including the
  `difflib` diff computation and the "skip reinstall if package.json untouched"
  logic). This is the core control flow.
- `backend/app/file_writer.py` — the security boundary preventing path
  traversal / unsafe file writes or deletes. Don't loosen this without
  understanding why it's there.
- `backend/app/command_runner.py` — the security boundary preventing arbitrary
  command execution. Only `npm install`, `npm run dev`, and `npm run build` are
  ever allowed to run, and always inside the project's own folder.
- `backend/app/db.py` — SQLite persistence for project metadata *and* chat
  history across restarts.
- `frontend/src/App.tsx` — the dashboard UI, polling logic, tabs, chat state, and
  file editor state.
- `frontend/src/components/ChatPanel.tsx` — the chat thread UI.
- `frontend/src/components/DiffViewer.tsx` — the Monaco-based diff view for the
  most recent change.
- `frontend/src/components/CodeEditor.tsx` — the Monaco-based in-app editor.

## 8. Limitations (MVP)

- Only React + Vite + Tailwind (TypeScript) is supported — no other frameworks.
- No database generation.
- No authentication.
- No deployment (runs locally only).
- No WebContainers — this runs real `npm`/`node` processes on your machine.
- Project *runtime* state (the live `npm run dev` process) is in-memory only;
  restarting the backend loses the running process (though the files, project
  metadata, and full chat history all survive via SQLite — use **Past
  projects** → resume to bring the dev server back).
- Designed for one user / one session at a time.
- The diff-based chat flow trusts Claude to correctly scope which files changed.
  If it under-reports (misses a file it actually needed to touch), that change
  simply won't apply — there's no automatic detection of an incomplete diff.
- Chat context is the full transcript with no trimming, so very long iteration
  sessions on one project will use more tokens per turn over time.

## 9. Future improvements

- WebContainer support (run generated apps in-browser, no local Node needed).
- Database generation (SQLite or Supabase).
- Export generated projects to a new GitHub repo.
- One-click deploy to Vercel/Netlify.
- Automatic error-repair loop (feed `npm install`/build errors back to Claude).
- Trim/summarize old chat turns instead of sending the full transcript forever.
- Authentication / multi-user support.
