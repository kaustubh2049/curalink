
from app.ingestion.embedder import generate_embeddings
from app.retrieval.vector_store import search_chunks


def retrieve_relevant_chunks(
    question: str,
    owner_id: str,
    document_ids: list[str] | None = None,
    top_k: int = 5
) -> list[dict]:

    if not question.strip():
        raise ValueError("Question cannot be empty")

    if not owner_id:
        raise ValueError("Owner ID is required")

    query_embedding = generate_embeddings([question])[0]

    results = search_chunks(
        query_embedding=query_embedding,
        owner_id=owner_id,
        document_ids=document_ids,
        top_k=top_k
    )

    retrieved_chunks = []

    if not results["documents"] or not results["documents"][0]:
        return retrieved_chunks

    for document, metadata, distance in zip(
        results["documents"][0],
        results["metadatas"][0],
        results["distances"][0]
    ):
        retrieved_chunks.append({
            "text": document,
            "filename": metadata["filename"],
            "document_id": metadata["document_id"],
            "page_number": metadata["page_number"],
            "distance": distance
        })

    return retrieved_chunks
