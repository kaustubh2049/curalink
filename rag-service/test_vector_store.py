import os
import tempfile
import unittest
from unittest.mock import patch

os.environ["RAG_SERVICE_TOKEN"] = "synthetic-test-token-with-more-than-thirty-two-characters"
os.environ["RAG_STORAGE_DIR"] = tempfile.mkdtemp(prefix="curalink-rag-test-")

from app.retrieval import vector_store


class FakeCollection:
    def __init__(self):
        self.calls = []

    def upsert(self, **kwargs):
        self.calls.append(("upsert", kwargs))

    def count(self):
        return 3

    def query(self, **kwargs):
        self.calls.append(("query", kwargs))
        return {"documents": [["synthetic excerpt"]], "metadatas": [[{"owner_id": "clinician-a", "document_id": "doc-a"}]], "distances": [[0.1]]}

    def delete(self, **kwargs):
        self.calls.append(("delete", kwargs))


class VectorOwnershipTests(unittest.TestCase):
    def setUp(self):
        self.collection = FakeCollection()
        self.collection_patch = patch.object(vector_store, "collection", self.collection)
        self.collection_patch.start()

    def tearDown(self):
        self.collection_patch.stop()

    def test_index_writes_owner_metadata(self):
        count = vector_store.store_chunks([{"chunk_id": "c1", "document_id": "doc-a", "filename": "a.pdf", "page_number": 1, "chunk_index": 1, "text": "synthetic excerpt"}], [[0.1, 0.2]], "clinician-a")
        self.assertEqual(count, 1)
        metadata = self.collection.calls[0][1]["metadatas"][0]
        self.assertEqual(metadata["owner_id"], "clinician-a")

    def test_search_always_filters_by_owner_and_selected_documents(self):
        vector_store.search_chunks([0.1, 0.2], "clinician-a", ["doc-a", "doc-b"], top_k=4)
        query = self.collection.calls[0][1]
        self.assertEqual(query["where"], {"$and": [{"owner_id": "clinician-a"}, {"document_id": {"$in": ["doc-a", "doc-b"]}}]})
        self.assertEqual(query["n_results"], 3)

    def test_delete_is_scoped_to_the_owner(self):
        vector_store.delete_document_chunks("doc-a", "clinician-a")
        self.assertEqual(self.collection.calls[0][1]["where"], {"$and": [{"document_id": "doc-a"}, {"owner_id": "clinician-a"}]})

    def test_zero_vector_count_returns_empty_search_results(self):
        self.collection.count = lambda: 0
        result = vector_store.search_chunks([0.1], "clinician-a")
        self.assertEqual(result["documents"], [[]])


if __name__ == "__main__":
    unittest.main()
