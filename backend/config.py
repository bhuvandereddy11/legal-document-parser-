from pydantic_settings import BaseSettings
from pydantic import Field
from functools import lru_cache


class Settings(BaseSettings):
    # Groq
    groq_api_key: str = Field(..., env="GROQ_API_KEY")
    primary_model: str = Field("llama-3.3-70b-versatile", env="PRIMARY_MODEL")
    fallback_model: str = Field("llama-3.1-8b-instant", env="FALLBACK_MODEL")

    # Upload limits
    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MB

    # Chunking
    chunk_tokens: int = 500
    chunk_overlap_tokens: int = 50
    max_chunks_for_analysis: int = 8

    # Server
    environment: str = Field("development", env="ENVIRONMENT")
    api_port: int = Field(8000, env="API_PORT")
    allowed_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache
def get_settings() -> Settings:
    return Settings()
