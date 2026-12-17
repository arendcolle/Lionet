"""One model call for the evaluation: a prompt file, a JSON question and a checked answer, on the Claude subscription."""
import json
import subprocess
import tempfile
from pathlib import Path

from pydantic import BaseModel

from lionet.config import Settings
from lionet.llm import ClaudeCli, schema_json

PROMPTS = Path(__file__).parent / "prompts"
WEB = "WebSearch,WebFetch"


def ask[T: BaseModel](prompt: str, data: object, schema: type[T], model: str, tools: str = "",
                      timeout_s: int = 900) -> tuple[T, float]:
    """The answer and its list price. Raises RuntimeError when the call failed, TimeoutExpired when it took too long.

    Every call is a session of its own in an empty folder, so it has its own web search budget and sees no project file.
    """
    cli = ClaudeCli(Settings())
    argv = cli.argv((PROMPTS / f"{prompt}.md").read_text(), schema_json(schema), tools, model)
    with tempfile.TemporaryDirectory() as folder:
        done = subprocess.run(argv, input=json.dumps(data, ensure_ascii=False), capture_output=True, text=True,
                              timeout=timeout_s, env=cli.child_env(), cwd=folder, check=False)
    try:
        answer = json.loads(done.stdout)
    except ValueError:
        answer = {}
    if done.returncode or answer.get("is_error") or answer.get("structured_output") is None:
        raise RuntimeError(f"{prompt} on {model} failed: {answer.get('result') or done.stderr}"[:400])
    return schema.model_validate(answer["structured_output"]), answer.get("total_cost_usd", 0.0)
