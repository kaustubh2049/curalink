import os
import tempfile
import unittest
import uuid
from unittest.mock import patch

TEST_TOKEN = "synthetic-test-token-with-more-than-thirty-two-characters"
TEST_STORAGE = tempfile.mkdtemp(prefix="curalink-rag-api-test-")
os.environ["RAG_SERVICE_TOKEN"] = TEST_TOKEN
os.environ["RAG_STORAGE_DIR"] = TEST_STORAGE

import fitz
from fastapi.testclient import TestClient

from app.config import get_settings
get_settings.cache_clear()
from app.api.documents import _document_path
from app.main import app

client = TestClient(app)
AUTH = {"Authorization": f"Bearer {TEST_TOKEN}"}


def synthetic_pdf() -> bytes:
    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), "Synthetic research document about general clinical evidence.")
    content = document.tobytes()
    document.close()
    return content


class ServiceSecurityAndDocumentTests(unittest.TestCase):
    def test_internal_routes_require_server_token(self):
        self.assertEqual(client.get("/api/v1/health").status_code, 401)
        self.assertEqual(client.get("/api/v1/health", headers=AUTH).json(), {"status": "available"})
        self.assertEqual(client.post("/api/v1/research/search", json={}).status_code, 401)

    @patch("app.api.documents.store_chunks", return_value=1)
    @patch("app.api.documents.generate_embeddings", return_value=[[0.1, 0.2]])
    def test_pdf_upload_indexes_and_page_access_is_owner_scoped(self, _embeddings, _store):
        document_id = str(uuid.uuid4())
        response = client.post(
            "/api/v1/documents/upload",
            headers=AUTH,
            data={"owner_id": "synthetic-clinician-a", "document_id": document_id},
            files={"file": ("reference.pdf", synthetic_pdf(), "application/pdf")},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["page_count"], 1)
        self.assertEqual(response.json()["status"], "indexed")
        self.assertTrue(_document_path("synthetic-clinician-a", document_id).is_file())
        page = client.get(f"/api/v1/documents/{document_id}/pages/1", headers=AUTH, params={"owner_id": "synthetic-clinician-a"})
        self.assertEqual(page.status_code, 200)
        self.assertEqual(page.headers["content-type"], "image/png")
        cross_owner = client.get(f"/api/v1/documents/{document_id}/pages/1", headers=AUTH, params={"owner_id": "synthetic-clinician-b"})
        self.assertEqual(cross_owner.status_code, 404)
        client.delete(f"/api/v1/documents/{document_id}", headers=AUTH, params={"owner_id": "synthetic-clinician-b"})
        self.assertTrue(_document_path("synthetic-clinician-a", document_id).is_file())
        self.assertEqual(client.delete(f"/api/v1/documents/{document_id}", headers=AUTH, params={"owner_id": "synthetic-clinician-a"}).status_code, 204)
        self.assertFalse(_document_path("synthetic-clinician-a", document_id).is_file())

    def test_upload_rejects_fake_pdf_signature(self):
        response = client.post(
            "/api/v1/documents/upload", headers=AUTH,
            data={"owner_id": "synthetic-clinician-a", "document_id": str(uuid.uuid4())},
            files={"file": ("fake.pdf", b"not a PDF", "application/pdf")},
        )
        self.assertEqual(response.status_code, 415)

    @patch("app.api.research.generate_answer", return_value={"answer": "The selected text is insufficient to answer this question.", "sources": []})
    @patch("app.api.research.retrieve_relevant_chunks", return_value=[])
    def test_research_scope_is_forwarded_and_empty_evidence_is_safe(self, retrieve, _answer):
        response = client.post("/api/v1/research/ask", headers=AUTH, json={
            "question": "What does this synthetic guideline say?",
            "owner_id": "synthetic-clinician-a",
            "document_ids": ["synthetic-doc-a"],
            "top_k": 5,
        })
        self.assertEqual(response.status_code, 200)
        self.assertIn("insufficient", response.json()["answer"])
        self.assertEqual(retrieve.call_args.kwargs["owner_id"], "synthetic-clinician-a")
        self.assertEqual(retrieve.call_args.kwargs["document_ids"], ["synthetic-doc-a"])


if __name__ == "__main__":
    unittest.main()
