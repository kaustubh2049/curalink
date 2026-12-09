import os
import tempfile
import unittest
from unittest.mock import patch

os.environ.setdefault("RAG_SERVICE_TOKEN", "synthetic-test-token-with-more-than-thirty-two-characters")
os.environ.setdefault("RAG_STORAGE_DIR", tempfile.mkdtemp(prefix="curalink-embed-test-"))

from app.ingestion.embedder import generate_embeddings


class EmbeddingTests(unittest.TestCase):
    @patch("app.ingestion.embedder.requests.post")
    def test_batches_texts_through_configured_ollama_embedding_api(self, post):
        post.return_value.raise_for_status.return_value = None
        post.return_value.json.return_value = {"embeddings": [[0.1, 0.2], [0.3, 0.4]]}
        vectors = generate_embeddings(["synthetic text one", "synthetic text two"])
        self.assertEqual(len(vectors), 2)
        post.assert_called_once()
        self.assertIn("/api/embed", post.call_args.args[0])

    def test_empty_input_does_not_call_ollama(self):
        with patch("app.ingestion.embedder.requests.post") as post:
            self.assertEqual(generate_embeddings([]), [])
            post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
