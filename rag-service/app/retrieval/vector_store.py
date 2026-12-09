
import chromadb
from app.config import get_settings

COLLECTION_NAME = "clinician_documents"

client = chromadb.PersistentClient(path=str(get_settings().rag_storage_dir / "chroma"))

collection = client.get_or_create_collection(
    name=COLLECTION_NAME,
    metadata={"hnsw:space": "cosine"}
)


def store_chunks(
    chunks: list[dict],
    embeddings: list[list[float]],
    owner_id: str
) -> int:
    """Store chunks with document and clinician ownership metadata."""

    if len(chunks) != len(embeddings):
        raise ValueError("Chunks and embeddings count do not match")

    if not chunks:
        return 0

    if not owner_id:
        raise ValueError("Owner ID is required")

    collection.upsert(
        ids=[chunk["chunk_id"] for chunk in chunks],
        embeddings=embeddings,
        documents=[chunk["text"] for chunk in chunks],
        metadatas=[
            {
                "document_id": chunk["document_id"],
                "filename": chunk["filename"],
                "page_number": chunk["page_number"],
                "chunk_index": chunk["chunk_index"],
                "owner_id": owner_id
            }
            for chunk in chunks
        ]
    )

    return len(chunks)


def search_chunks(
    query_embedding: list[float],
    owner_id: str,
    document_ids: list[str] | None = None,
    top_k: int = 5
) -> dict:
    """Search only documents owned by the specified clinician."""

    if not owner_id:
        raise ValueError("Owner ID is required")

    filters = [{"owner_id": owner_id}]

    if document_ids:
        filters.append(
            {"document_id": {"$in": document_ids}}
        )

    where_filter = (
        filters[0] if len(filters) == 1
        else {"$and": filters}
    )

    count = collection.count()
    if count == 0:
        return {"documents": [[]], "metadatas": [[]], "distances": [[]]}

    return collection.query(
    query_embeddings=[query_embedding],
    n_results=min(top_k, count),
    where=where_filter,
    include=["documents", "metadatas", "distances"]
)


def delete_document_chunks(document_id: str, owner_id: str) -> None:
    """Delete a document's chunks only for its owner."""

    collection.delete(
        where={
            "$and": [
                {"document_id": document_id},
                {"owner_id": owner_id}
            ]
        }
    )
