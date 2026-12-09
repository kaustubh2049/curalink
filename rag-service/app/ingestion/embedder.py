
import requests

from app.config import get_settings

BATCH_SIZE = 16


def generate_embeddings(texts: list[str]) -> list[list[float]]:
    """Generate embeddings for a list of text chunks using Ollama."""
    if not texts:
        return []

    all_embeddings = []

    for start in range(0, len(texts), BATCH_SIZE):
        batch = texts[start:start + BATCH_SIZE]

        try:
            settings = get_settings()
            response = requests.post(
                f"{settings.ollama_base_url.rstrip('/')}/api/embed",
                json={
                    "model": settings.embedding_model,
                    "input": batch
                },
                timeout=120
            )
            response.raise_for_status()
            data = response.json()

            embeddings = data.get("embeddings")
            if not embeddings or len(embeddings) != len(batch):
                raise RuntimeError("Ollama returned an unexpected embedding response")

            all_embeddings.extend(embeddings)

        except requests.RequestException as exc:
            raise RuntimeError("Failed to generate embeddings through Ollama") from exc

    return all_embeddings
