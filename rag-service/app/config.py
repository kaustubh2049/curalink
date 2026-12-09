from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[1] / ".env", extra="ignore")
    rag_service_token: str = Field(min_length=32)
    rag_storage_dir: Path = Path(__file__).resolve().parents[1] / "storage"
    ollama_base_url: str = "http://127.0.0.1:11434"
    embedding_model: str = "qwen3-embedding:0.6b"
    generation_model: str = "gemma3:4b"
    max_pdf_bytes: int = 25 * 1024 * 1024
    max_pdf_pages: int = 500


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.rag_storage_dir.mkdir(parents=True, exist_ok=True)
    return settings
