from types import SimpleNamespace

import pytest
from fastapi import HTTPException

import main


def make_request(client_ip: str):
    return SimpleNamespace(client=SimpleNamespace(host=client_ip))


def test_ai_chat_uses_backend_generator(monkeypatch):
    prompts = []
    monkeypatch.setattr(main, "generate_google_ai_text", lambda prompt, **kwargs: prompts.append(prompt) or "পরামর্শ")

    result = main.ai_chat(
        main.AITextRequest(question="ধানের পাতায় দাগ", language="bn"),
        make_request("ai-chat-test-client"),
    )

    assert result == {"text": "পরামর্শ"}
    assert "Answer in simple Bengali." in prompts[0]
    assert "ধানের পাতায় দাগ" in prompts[0]


def test_google_ai_requires_backend_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    with pytest.raises(HTTPException) as error:
        main.generate_google_ai_text("hello")

    assert error.value.status_code == 503
    assert "GEMINI_API_KEY" in error.value.detail
