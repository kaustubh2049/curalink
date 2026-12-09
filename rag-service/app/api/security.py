import hmac

from fastapi import Header, HTTPException

from app.config import get_settings


def require_backend_service(authorization: str | None = Header(default=None)) -> None:
    expected = f"Bearer {get_settings().rag_service_token}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
