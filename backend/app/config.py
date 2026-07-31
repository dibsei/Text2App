"""
Centralized configuration loaded from environment variables.
Copy backend/.env.example to backend/.env and fill in your values.
"""
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

AWS_PROFILE = os.environ.get("AWS_PROFILE", "default")
AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
BEDROCK_MODEL_ID = os.environ.get("BEDROCK_MODEL_ID", "anthropic.claude-3-5-sonnet-20241022-v2:0")

# Where generated projects are stored. Defaults to <repo>/generated-apps
_workspace_env = os.environ.get("WORKSPACE_DIR", "../../generated-apps")
WORKSPACE_DIR = Path(_workspace_env).resolve()
WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)

# Starting port for generated dev servers; each new project gets the next free port.
BASE_DEV_SERVER_PORT = int(os.environ.get("BASE_DEV_SERVER_PORT", "5174"))

# Commands the backend is allowed to execute inside a generated project folder.
# SECURITY BOUNDARY: never add arbitrary shell commands here, and never build commands
# from raw user input elsewhere in the app.
ALLOWED_COMMAND_PREFIXES = [
    ["npm", "install"],
    ["npm", "run", "dev"],
    ["npm", "run", "build"],
]
