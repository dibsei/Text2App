"""
Builds the prompts sent to Claude for project generation and chat-based, diff-style
iteration. The JSON contract is shared by both: a "summary" for the chat log, a
"files" list, and (for iteration) a "deleted" list, so the backend only ever has
to write/delete what actually changed instead of rewriting the whole project.
"""
import json

SYSTEM_RULES = """You are a code generator. You must respond with ONLY valid JSON — no markdown
code fences, no explanations, no preamble, no trailing commentary. If you include anything
other than a single JSON object, the response will be rejected by the system parsing it.

The JSON object must have exactly this shape:
{
  "summary": "one or two plain-English sentences describing what you built or changed, written for the end user, no code",
  "files": [
    { "path": "relative/file/path.ext", "content": "full file content as a string" }
  ],
  "deleted": [ "relative/file/path/to/remove.ext" ],
  "commands": ["npm install", "npm run dev"]
}

Rules for the generated project:
- Stack: React + Vite + TypeScript + Tailwind CSS. Do not use any other framework.
- package.json must include valid "dev", "build", and "preview" scripts (standard Vite scripts).
- Keep the app simple, functional, and visually clean using Tailwind utility classes.
- Do not call any external paid APIs.
- Do not reference external image URLs; use CSS, emoji, or simple shapes instead.
- Do not include explanations or comments about what you're doing outside of code comments.
- File paths must be relative (e.g. "src/App.tsx"), must not start with "/", and must not
  contain "..".
"""


def build_generate_prompt(user_prompt: str) -> str:
    return f"""{SYSTEM_RULES}

This is a brand new project, so include ALL files needed to run it: package.json,
vite.config.ts, tsconfig.json, tailwind.config.js, postcss.config.js, index.html,
src/main.tsx, src/App.tsx, src/index.css (with @tailwind directives), and any additional
components needed. Leave "deleted" as an empty array.

The user wants the following app:
\"\"\"{user_prompt}\"\"\"

Generate the complete project now. Respond with ONLY the JSON object described above."""


def build_chat_prompt(existing_files: list, chat_history: list, latest_message: str) -> str:
    """Used for every follow-up message. Unlike build_generate_prompt, this asks Claude
    to return only what changed - a diff-style patch, not the whole project - and gives
    it the full chat transcript so it has context for things like "no, make it bigger"
    that only make sense next to earlier turns."""
    files_json = json.dumps(existing_files, indent=2)

    if chat_history:
        history_lines = [
            f"{'User' if m['role'] == 'user' else 'You (assistant)'}: {m['content']}"
            for m in chat_history
        ]
        history_text = "\n".join(history_lines)
    else:
        history_text = "(this is the first follow-up message - no earlier turns yet)"

    return f"""{SYSTEM_RULES}

This project already exists. Here is its CURRENT state - every file currently on disk:
{files_json}

Conversation so far, oldest first (use this for context - the latest message may refer
back to something discussed earlier, like "make it bigger" or "no, the other button"):
{history_text}

The user's latest message is:
\"\"\"{latest_message}\"\"\"

IMPORTANT — this is a DIFF, not a full regeneration:
- In "files", include ONLY files that are NEW or that you are CHANGING. Do NOT include
  files whose content is unchanged - omit them entirely.
- If a file should be removed, put its path in "deleted" (and do NOT also list it in "files").
- Everything not mentioned in "files" or "deleted" stays exactly as it is on disk.
- If the message is a question or doesn't require any file changes, return empty "files"
  and "deleted" arrays and just answer in "summary".

Respond with ONLY the JSON object described above."""
