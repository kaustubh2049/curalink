
from fastapi import Depends, FastAPI

from app.api.documents import router as documents_router
from app.api.research import router as research_router
from app.api.security import require_backend_service


app = FastAPI(
    title="CuraLink RAG Service",
    description="Clinician PDF Research Assistant",
    version="1.0.0"
)

app.include_router(documents_router, prefix="/api/v1")
app.include_router(research_router, prefix="/api/v1")


@app.get("/")
def root():
    return {"service": "CuraLink Research Assistant"}


@app.get("/api/v1/health", dependencies=[Depends(require_backend_service)])
def health():
    return {"status": "available"}
