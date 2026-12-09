import hashlib
import re
import uuid
from pathlib import Path

import fitz
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from app.api.security import require_backend_service
from app.config import get_settings
from app.ingestion.chunker import chunk_pdf_pages
from app.ingestion.embedder import generate_embeddings
from app.ingestion.pdf_extractor import extract_pdf_text
from app.retrieval.vector_store import delete_document_chunks, store_chunks

router = APIRouter(prefix="/documents", tags=["Documents"], dependencies=[Depends(require_backend_service)])
PDF_SIGNATURE = b"%PDF-"
DOCUMENT_ID_PATTERN = re.compile(r"^[0-9a-f-]{36}$")


def _owner_directory(owner_id: str) -> Path:
    digest = hashlib.sha256(owner_id.encode("utf-8")).hexdigest()
    path = get_settings().rag_storage_dir / "uploads" / digest
    path.mkdir(parents=True, exist_ok=True)
    return path


def _document_path(owner_id: str, document_id: str) -> Path:
    if not DOCUMENT_ID_PATTERN.fullmatch(document_id):
        raise HTTPException(status_code=404, detail="Document not found")
    return _owner_directory(owner_id) / f"{document_id}.pdf"


def _index_file(path: Path, document_id: str, owner_id: str, filename: str) -> dict:
    data = extract_pdf_text(str(path))
    chunks = chunk_pdf_pages(data["pages"], document_id, filename)
    if not chunks:
        raise HTTPException(status_code=422, detail="No readable text was found in this PDF")
    embeddings = generate_embeddings([chunk["text"] for chunk in chunks])
    stored = store_chunks(chunks, embeddings, owner_id)
    return {"document_id": document_id, "page_count": data["total_pages"], "chunk_count": len(chunks), "stored_chunks": stored}


@router.post("/upload")
async def upload_pdf(
    file: UploadFile = File(...),
    owner_id: str = Form(min_length=1, max_length=128),
    document_id: str = Form(min_length=36, max_length=36),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=415, detail="Only PDF files are supported")
    if file.content_type != "application/pdf":
        raise HTTPException(status_code=415, detail="PDF upload must use the application/pdf MIME type")
    content = await file.read(get_settings().max_pdf_bytes + 1)
    if len(content) > get_settings().max_pdf_bytes:
        raise HTTPException(status_code=413, detail="PDF exceeds the 25 MB upload limit")
    if not content.startswith(PDF_SIGNATURE):
        raise HTTPException(status_code=415, detail="The uploaded file is not a valid PDF")
    path = _document_path(owner_id, document_id)
    display_name = Path(file.filename).name[:255]
    try:
        path.write_bytes(content)
        with fitz.open(path) as pdf:
            page_count = len(pdf)
        if page_count < 1 or page_count > get_settings().max_pdf_pages:
            raise HTTPException(status_code=413, detail="PDF must contain between 1 and 500 pages")
        indexed = _index_file(path, document_id, owner_id, display_name)
        return {**indexed, "filename": display_name, "file_size": len(content), "status": "indexed", "embedding_model": get_settings().embedding_model}
    except HTTPException:
        delete_document_chunks(document_id, owner_id)
        raise
    except Exception as exc:
        delete_document_chunks(document_id, owner_id)
        raise HTTPException(status_code=502, detail="PDF processing or indexing failed") from exc
    finally:
        await file.close()


@router.post("/{document_id}/reindex")
def reindex_document(document_id: str, owner_id: str, filename: str):
    path = _document_path(owner_id, document_id)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document file not found")
    delete_document_chunks(document_id, owner_id)
    try:
        return {**_index_file(path, document_id, owner_id, Path(filename).name[:255]), "status": "indexed", "embedding_model": get_settings().embedding_model}
    except Exception as exc:
        delete_document_chunks(document_id, owner_id)
        raise HTTPException(status_code=502, detail="PDF reindexing failed") from exc


@router.get("/{document_id}/pages/{page_number}")
def get_document_page(document_id: str, page_number: int, owner_id: str):
    path = _document_path(owner_id, document_id)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        with fitz.open(path) as pdf:
            if page_number < 1 or page_number > len(pdf):
                raise HTTPException(status_code=404, detail="PDF page not found")
            image = pdf[page_number - 1].get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False).tobytes("png")
        return Response(image, media_type="image/png", headers={"Cache-Control": "private, no-store"})
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail="PDF page could not be rendered") from exc


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: str, owner_id: str):
    path = _document_path(owner_id, document_id)
    delete_document_chunks(document_id, owner_id)
    path.unlink(missing_ok=True)
    return Response(status_code=204)
