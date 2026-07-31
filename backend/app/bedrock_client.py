"""
Thin wrapper around AWS Bedrock's Claude model.
Uses boto3's bedrock-runtime client with the Anthropic "Messages API" body format.
"""
import json
import boto3

from . import config


def _get_client():
    session = boto3.Session(profile_name=config.AWS_PROFILE, region_name=config.AWS_REGION)
    return session.client("bedrock-runtime", region_name=config.AWS_REGION)


def invoke_claude(prompt: str, max_tokens: int = 8000, temperature: float = 0.2) -> str:
    """
    Sends a single-turn prompt to Claude via Bedrock and returns the raw text response.
    Raises RuntimeError on any Bedrock/network failure so the caller can surface a clean error.
    """
    client = _get_client()

    body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": max_tokens,
        "temperature": temperature,
        "messages": [
            {"role": "user", "content": prompt}
        ],
    }

    try:
        response = client.invoke_model(
            modelId=config.BEDROCK_MODEL_ID,
            body=json.dumps(body),
            contentType="application/json",
            accept="application/json",
        )
    except Exception as exc:  # noqa: BLE001 - surface a clean error to the API layer
        raise RuntimeError(f"Bedrock invocation failed: {exc}") from exc

    payload = json.loads(response["body"].read())

    # Claude's Messages API returns a list of content blocks; we expect text block(s).
    content_blocks = payload.get("content", [])
    text_parts = [block.get("text", "") for block in content_blocks if block.get("type") == "text"]

    if not text_parts:
        raise RuntimeError(f"Unexpected Bedrock response shape: {payload}")

    return "".join(text_parts)
