from pydantic_settings import BaseSettings
from pathlib import Path


class Settings(BaseSettings):
    google_service_account_key: str = "./credentials/service_account.json"
    google_sheet_id: str = ""
    google_drive_folder_id: str = ""

    cv_storage_path: str = "./data/cvs"
    chroma_db_path: str = "./data/chromadb"
    sqlite_db_path: str = "./data/screener.db"

    embedding_model: str = "all-MiniLM-L6-v2"

    source_tag_llm: str = "none"          # "ollama" | "none"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "deepseek-r1:1.5b"

    app_host: str = "0.0.0.0"
    app_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://localhost:4173"

    class Config:
        env_file = ".env"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",")]


settings = Settings()

# Ensure data directories exist
for path in [settings.cv_storage_path, settings.chroma_db_path, Path(settings.sqlite_db_path).parent]:
    Path(path).mkdir(parents=True, exist_ok=True)
