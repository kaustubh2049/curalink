# CuraLink clinician Research Assistant

This private FastAPI service indexes clinician-owned PDFs in ChromaDB and answers questions with Ollama. The Next.js API is the only trusted caller. Every endpoint that reads or changes documents, vectors, or research requires the shared bearer token. Keep the service bound to loopback or a private network; do not expose it publicly.

## Local setup (Windows PowerShell)

1. Copy `rag-service/.env.example` to `rag-service/.env`. Generate a long random `RAG_SERVICE_TOKEN` and put the same value in the root `.env.local` as `RAG_SERVICE_TOKEN`. Set `RAG_SERVICE_URL=http://127.0.0.1:8000` in `.env.local`. Never use a `NEXT_PUBLIC_` prefix.
2. Install Python dependencies and prepare Ollama models:

   ```powershell
   py -m venv rag-service/.venv
   .\rag-service\.venv\Scripts\Activate.ps1
   pip install -r rag-service/requirements.txt
   ollama pull qwen3-embedding:0.6b
   ollama pull gemma3:4b
   ```

3. Start CuraLink and its existing assessment worker (which also creates appointment reminders):

   ```powershell
   npm run dev
   ```

4. In a second terminal, start the private RAG API:

   ```powershell
   .\rag-service\.venv\Scripts\Activate.ps1
   npm run rag:dev
   ```

Ollama must be running at the URL configured by `OLLAMA_BASE_URL`. PDFs and Chroma data are stored under `RAG_STORAGE_DIR`, outside Next.js public directories. Back up that private directory along with MongoDB metadata. In production, use a private service network, persistent storage, HTTPS between hosts, and the same bearer-token configuration on both services.
