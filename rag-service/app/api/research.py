
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.retrieval.retriever import retrieve_relevant_chunks
from app.generation.answer_generator import generate_answer
from app.api.security import require_backend_service


router = APIRouter(prefix="/research", tags=["Research"], dependencies=[Depends(require_backend_service)])


class SearchRequest(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
    owner_id: str = Field(min_length=1)
    document_ids: list[str] | None = None
    top_k: int = Field(default=5, ge=1, le=10)


class AskRequest(SearchRequest):
    pass


@router.post("/search")
def search_documents(request: SearchRequest):
    try:
        results = retrieve_relevant_chunks(
            question=request.question,
            owner_id=request.owner_id,
            document_ids=request.document_ids,
            top_k=request.top_k
        )

        return {
            "question": request.question,
            "total_results": len(results),
            "results": results
        }

    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Document search failed"
        ) from exc


@router.post("/ask")
def ask_documents(request: AskRequest):
    try:
        # Step 1: Retrieve relevant PDF chunks
        retrieved_chunks = retrieve_relevant_chunks(
            question=request.question,
            owner_id=request.owner_id,
            document_ids=request.document_ids,
            top_k=request.top_k
        )

        # Step 2: Generate an answer using Qwen3
        result = generate_answer(
            question=request.question,
            retrieved_chunks=retrieved_chunks
        )

        return {
            "question": request.question,
            "answer": result["answer"],
            "sources": result["sources"],
            "retrieved_chunks": len(retrieved_chunks)
        }

    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    except RuntimeError as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc)
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Research answer generation failed"
        ) from exc
