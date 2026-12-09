"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";

type ResearchDocument = { id: string; documentId: string; filename: string; fileSize: number; pageCount: number; status: "uploading" | "processing" | "indexed" | "failed"; chunkCount: number; uploadedAt: string; indexedAt?: string; processingError?: string };
type Citation = { sourceId: number; documentId: string; filename: string; pageNumber: number };
type Message = { role: "user" | "assistant"; content: string; createdAt: string; citations: Citation[]; retrievedChunks?: number };
type Conversation = { id: string; title: string; searchScope: "library" | "selected"; selectedDocumentIds: string[]; messageCount: number; createdAt: string; updatedAt: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: "same-origin", cache: "no-store", ...(init?.body instanceof FormData ? {} : { headers: { "content-type": "application/json", ...init?.headers } }) });
  const payload = await response.json() as { success?: boolean; data?: T; message?: string };
  if (!response.ok || !payload.success) throw new Error(payload.message ?? "Research Assistant request failed.");
  return payload.data as T;
}

export function ResearchAssistant() {
  const [documents, setDocuments] = useState<ResearchDocument[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<{ id: string; title: string; messages: Message[] } | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [files, setFiles] = useState<FileList | null>(null);
  const [search, setSearch] = useState("");
  const [health, setHealth] = useState<"checking" | "available" | "unavailable">("checking");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState<Citation | null>(null);

  const loadDocuments = useCallback(async () => {
    setDocuments(await request<ResearchDocument[]>(`/api/v1/clinician/research/documents?q=${encodeURIComponent(search)}`));
  }, [search]);
  const loadConversations = useCallback(async () => {
    setConversations(await request<Conversation[]>("/api/v1/clinician/research/conversations"));
  }, []);
  const loadAll = useCallback(async () => {
    setLoading(true); setError("");
    try {
      await Promise.all([loadDocuments(), loadConversations()]);
      await request<{ status: string }>("/api/v1/clinician/research/health");
      setHealth("available");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Research Assistant could not load.");
      setHealth("unavailable");
    } finally { setLoading(false); }
  }, [loadConversations, loadDocuments]);
  useEffect(() => { void loadAll(); }, [loadAll]);

  async function openConversation(id: string) {
    setError(""); setBusy(true);
    try {
      const item = await request<{ id: string; title: string; selectedDocumentIds: string[]; messages: Message[] }>(`/api/v1/clinician/research/conversations/${id}`);
      setActiveConversation(item); setSelectedDocumentIds(item.selectedDocumentIds ?? []);
    } catch (openError) { setError(openError instanceof Error ? openError.message : "Conversation could not load."); }
    finally { setBusy(false); }
  }

  async function newConversation() {
    setError("");
    try {
      const item = await request<{ id: string; title: string; messages: Message[] }>("/api/v1/clinician/research/conversations", { method: "POST", body: JSON.stringify({}) });
      setActiveConversation(item); setSelectedDocumentIds([]); setNotice("New conversation started. Searching your full library."); await loadConversations();
    } catch (createError) { setError(createError instanceof Error ? createError.message : "Conversation could not be created."); }
  }

  async function uploadDocuments(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!files?.length || busy) return;
    setBusy(true); setError(""); setNotice("");
    const progressTimer = window.setInterval(() => { void loadDocuments().catch(() => undefined); }, 1200);
    try {
      const body = new FormData();
      [...files].forEach((file) => body.append("files", file));
      const results = await request<{ status: string; filename: string }[]>("/api/v1/clinician/research/documents", { method: "POST", body });
      setNotice(results.map((result) => `${result.filename}: ${result.status}`).join(" · "));
      setFiles(null); event.currentTarget.reset(); await loadDocuments();
    } catch (uploadError) { setError(uploadError instanceof Error ? uploadError.message : "PDF upload failed."); }
    finally { window.clearInterval(progressTimer); setBusy(false); }
  }

  async function manageDocument(id: string, action: "delete" | "reindex") {
    setBusy(true); setError(""); setNotice("");
    try {
      await request(`/api/v1/clinician/research/documents/${id}`, { method: action === "delete" ? "DELETE" : "POST" });
      setNotice(action === "delete" ? "PDF and its indexed chunks were deleted." : "PDF reindexed successfully.");
      setSelectedDocumentIds((items) => items.filter((item) => item !== id));
      await Promise.all([loadDocuments(), loadConversations()]);
    } catch (manageError) { setError(manageError instanceof Error ? manageError.message : "Document action failed."); }
    finally { setBusy(false); }
  }

  function toggleDocument(id: string) {
    setSelectedDocumentIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(-20));
  }

  async function sendQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim().length < 3 || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      let conversation = activeConversation;
      if (!conversation) {
        conversation = await request<{ id: string; title: string; messages: Message[] }>("/api/v1/clinician/research/conversations", { method: "POST", body: JSON.stringify({}) });
        setActiveConversation(conversation);
      }
      const result = await request<{ userMessage: Message; assistantMessage: Message; searchScope: "library" | "selected"; selectedDocumentIds: string[] }>(`/api/v1/clinician/research/conversations/${conversation.id}/messages`, {
        method: "POST", body: JSON.stringify({ question: question.trim(), documentIds: selectedDocumentIds }),
      });
      setActiveConversation((current) => current?.id === conversation?.id ? { ...current, title: current.messages.length ? current.title : question.trim().slice(0, 72), messages: [...current.messages, result.userMessage, result.assistantMessage] } : current);
      setQuestion(""); await loadConversations();
    } catch (askError) { setError(askError instanceof Error ? askError.message : "The research question could not be answered."); }
    finally { setBusy(false); }
  }

  async function deleteConversation(id: string) {
    setError("");
    try {
      await request(`/api/v1/clinician/research/conversations/${id}`, { method: "DELETE" });
      if (activeConversation?.id === id) setActiveConversation(null);
      await loadConversations(); setNotice("Conversation deleted. Uploaded PDFs remain in your library.");
    } catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : "Conversation could not be deleted."); }
  }

  async function renameConversation(item: Conversation) {
    const title = window.prompt("Rename this research conversation", item.title)?.trim();
    if (!title || title === item.title) return;
    try {
      await request(`/api/v1/clinician/research/conversations/${item.id}`, { method: "PATCH", body: JSON.stringify({ title }) });
      await loadConversations();
      setActiveConversation((current) => current?.id === item.id ? { ...current, title } : current);
    } catch (renameError) { setError(renameError instanceof Error ? renameError.message : "Conversation could not be renamed."); }
  }

  const selectedNames = documents.filter((item) => selectedDocumentIds.includes(item.id)).map((item) => item.filename);
  return <div className="cl-stack cl-research-assistant">
    <section className="cl-card cl-research-hero"><div><p className="cl-eyebrow">Private clinician workspace</p><h2>Research Assistant</h2><p>Ask questions grounded only in your uploaded PDFs. This tool does not use patient records.</p></div><span className={`cl-research-health health-${health}`}>{health === "available" ? "Service connected" : health === "checking" ? "Checking service…" : "Service unavailable"}</span></section>
    {error ? <p className="portal-error" role="alert">{error}</p> : null}{notice ? <p className="cl-inline-success" role="status">{notice}</p> : null}
    {loading ? <p role="status">Loading your research workspace…</p> : <div className="cl-research-layout">
      <aside className="cl-stack cl-research-sidebar">
        <section className="cl-card cl-research-panel"><div className="cl-research-panel-heading"><div><p className="cl-eyebrow">Your library</p><h3>PDF documents</h3></div><span>{documents.length}</span></div>
          <form className="cl-research-upload" onSubmit={(event) => void uploadDocuments(event)}><label className="cl-field">Add PDFs<input type="file" accept="application/pdf,.pdf" multiple onChange={(event) => setFiles(event.currentTarget.files)} /></label><button className="cl-button cl-button-primary" disabled={busy || !files?.length}>{busy ? "Processing…" : "Upload and index"}</button><small>Up to 5 PDFs per upload · 25 MB and 500 pages per PDF.</small></form>
          <label className="cl-field cl-research-search">Search library<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter by filename" /></label>
          {documents.length ? <ul className="cl-research-document-list">{documents.map((document) => <li key={document.id}>
            <label className="cl-research-document"><input type="checkbox" checked={selectedDocumentIds.includes(document.id)} disabled={document.status !== "indexed"} onChange={() => toggleDocument(document.id)} /><span><strong>{document.filename}</strong><small>{document.pageCount} pages · {(document.fileSize / 1024 / 1024).toFixed(1)} MB · {new Date(document.uploadedAt).toLocaleDateString()}</small><em className={`cl-research-status status-${document.status}`}>{document.status}</em>{document.processingError ? <small>{document.processingError}</small> : null}</span></label>
            <div className="cl-research-document-actions">{document.status === "failed" ? <button type="button" disabled={busy} onClick={() => void manageDocument(document.id, "reindex")}>Reindex</button> : null}<button type="button" disabled={busy} onClick={() => void manageDocument(document.id, "delete")}>Delete</button></div>
          </li>)}</ul> : <p className="cl-empty">No PDFs in your library yet. Upload a paper, guideline, or reference document to begin.</p>}
        </section>
        <section className="cl-card cl-research-panel"><div className="cl-research-panel-heading"><div><p className="cl-eyebrow">Saved work</p><h3>Research history</h3></div><button className="cl-button" onClick={() => void newConversation()} type="button">New chat</button></div>
          {conversations.length ? <ul className="cl-research-conversation-list">{conversations.map((item) => <li className={activeConversation?.id === item.id ? "is-active" : ""} key={item.id}><button className="cl-research-conversation-open" disabled={busy} onClick={() => void openConversation(item.id)} type="button"><strong>{item.title}</strong><small>{item.messageCount} messages · {new Date(item.updatedAt).toLocaleDateString()}</small></button><button aria-label={`Rename ${item.title}`} onClick={() => void renameConversation(item)} type="button">Rename</button><button aria-label={`Delete ${item.title}`} onClick={() => void deleteConversation(item.id)} type="button">Delete</button></li>)}</ul> : <p className="cl-empty">Your saved research conversations will appear here.</p>}
        </section>
      </aside>
      <section className="cl-card cl-research-chat"><header className="cl-research-chat-heading"><div><p className="cl-eyebrow">{selectedDocumentIds.length ? "Selected documents" : "Entire library"}</p><h3>{activeConversation?.title ?? "Start a research conversation"}</h3><p>{selectedDocumentIds.length ? selectedNames.join(" · ") || "Selected PDFs" : "Answers search all your indexed PDFs."}</p></div><button className="cl-button" onClick={() => void newConversation()} type="button">New chat</button></header>
        <div className="cl-research-messages" aria-live="polite">{activeConversation?.messages.length ? activeConversation.messages.map((message, index) => <article className={`cl-research-message message-${message.role}`} key={`${message.createdAt}-${index}`}><strong>{message.role === "user" ? "You" : "Research Assistant"}</strong><p>{message.content}</p>{message.citations.length ? <div className="cl-research-citations"><span>Sources</span>{message.citations.map((citation, sourceIndex) => <button key={`${citation.documentId}-${citation.pageNumber}-${sourceIndex}`} onClick={() => setPage(citation)} type="button">{citation.filename} · p. {citation.pageNumber}</button>)}</div> : null}<time>{new Date(message.createdAt).toLocaleString()}</time></article>) : <div className="cl-research-chat-empty"><span aria-hidden="true">⌕</span><h3>Ask your documents</h3><p>Responses are generated with Gemma 3 4B from relevant passages in your PDFs. Citations open the source page.</p></div>}{busy ? <p className="cl-research-thinking" role="status">Searching and preparing an evidence-grounded answer…</p> : null}</div>
        <form className="cl-research-question" onSubmit={(event) => void sendQuestion(event)}><label className="sr-only" htmlFor="research-question">Research question</label><textarea id="research-question" maxLength={1000} minLength={3} required value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about your research PDFs…" /><button className="cl-button cl-button-primary" disabled={busy || question.trim().length < 3 || health !== "available"}>{busy ? "Working…" : "Ask"}</button><small>{selectedDocumentIds.length ? `Restricted to ${selectedDocumentIds.length} selected PDF(s).` : "Searching your entire indexed library."}</small></form>
      </section>
    </div>}
    {page ? <div className="cl-research-page-backdrop" role="presentation" onClick={() => setPage(null)}><section className="cl-card cl-research-page-modal" role="dialog" aria-modal="true" aria-label={`Source page ${page.pageNumber}: ${page.filename}`} onClick={(event) => event.stopPropagation()}><header><div><p className="cl-eyebrow">Cited source</p><h3>{page.filename} · Page {page.pageNumber}</h3></div><button aria-label="Close source page" onClick={() => setPage(null)} type="button">Close</button></header><Image alt={`Page ${page.pageNumber} of ${page.filename}`} src={`/api/v1/clinician/research/documents/${encodeURIComponent(page.documentId)}/pages/${page.pageNumber}`} width={1200} height={1600} unoptimized /><a href={`/api/v1/clinician/research/documents/${encodeURIComponent(page.documentId)}/pages/${page.pageNumber}`} target="_blank" rel="noreferrer">Open source page in new tab</a></section></div> : null}
  </div>;
}
