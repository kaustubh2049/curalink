"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { requestJson } from "@/lib/client-request-cache";

interface Conversation { id: string; otherParty: { name: string; image?: string }; lastMessage?: string; lastMessageAt?: string; appointmentId: string; }
interface Message { id: string; sender_id: string; content: string; is_read: boolean; created_at: string; }
interface Envelope<T> { success: boolean; data: T; message?: string; }

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await requestJson<Envelope<T>>(url, { ...init, headers: { "content-type": "application/json", ...init?.headers }, cache: "no-store" });
  const payload = response.body;
  if (!response.ok || !payload.success) throw new Error(payload.message ?? "The request could not be completed.");
  return payload.data;
}

export function MessagingPanel({ heading = "Messages", searchable = false }: { heading?: string; searchable?: boolean }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [realtimeWarning, setRealtimeWarning] = useState("");
  const [userId, setUserId] = useState("");
  const [conversationQuery, setConversationQuery] = useState("");
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const loadedAppointment = useRef(false);
  const messagesRef = useRef<HTMLOListElement>(null);
  const activeConversation = conversations.find((conversation) => conversation.id === selected);
  const visibleConversations = conversations.filter((conversation) =>
    conversation.otherParty.name.toLowerCase().includes(conversationQuery.toLowerCase()) ||
    (conversation.lastMessage ?? "").toLowerCase().includes(conversationQuery.toLowerCase()),
  );

  const loadConversations = useCallback(async () => {
    const data = await api<Conversation[]>("/api/v1/conversations");
    setConversations(data);
    setSelected((previous) => previous && data.some((c) => c.id === previous) ? previous : data[0]?.id ?? "");
    return data;
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    const data = await api<Message[]>(`/api/v1/conversations/${conversationId}/messages`);
    setMessages(data);
    await api(`/api/v1/conversations/${conversationId}/messages`, { method: "PATCH" });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let authRefreshTimer: number | undefined;
    void (async () => {
      try {
        setLoading(true);
        if (cancelled) return;
        const appointmentId = new URLSearchParams(window.location.search).get("appointmentId");
        let requestedConversationId = "";
        if (appointmentId && !loadedAppointment.current) {
          loadedAppointment.current = true;
          const conversation = await api<{ id: string }>("/api/v1/conversations", { method: "POST", body: JSON.stringify({ appointmentId }) });
          requestedConversationId = conversation.id;
        }
        await loadConversations();
        if (requestedConversationId && !cancelled) setSelected(requestedConversationId);
        if (cancelled) return;
        try {
          const token = await api<{ token: string; supabaseUserId: string; url: string; publishableKey: string }>("/api/v1/messaging/token");
          const supabase = createClient(token.url, token.publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
          await supabase.realtime.setAuth(token.token);
          if (cancelled) return;
          setUserId(token.supabaseUserId);
          setClient(supabase);
          setRealtimeWarning("");
          authRefreshTimer = window.setInterval(() => {
            void api<{ token: string }>("/api/v1/messaging/token")
              .then((value) => supabase.realtime.setAuth(value.token))
              .catch(() => { if (!cancelled) setRealtimeWarning("Live updates are unavailable. You can still send messages; use Refresh to check for replies."); });
          }, 240_000);
        } catch {
          setRealtimeWarning("Live updates are not configured yet. You can send messages; use Refresh to check for replies.");
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Messaging is unavailable.");
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; if (authRefreshTimer !== undefined) window.clearInterval(authRefreshTimer); };
  }, [loadConversations]);

  useEffect(() => {
    if (!client || !selected) { setMessages([]); return; }
    let active = true;
    const refresh = () => { if (active) void loadMessages(selected).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load messages.")); };
    refresh();
    const channel = client.channel(`conversation:${selected}`, { config: { private: true } })
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${selected}` }, refresh)
      .subscribe((status, err) => {
        if (status === "SUBSCRIBED") setRealtimeWarning("");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeWarning("Live updates are disconnected. Use Refresh to check for new messages.");
          if (process.env.NODE_ENV !== "production") {
            console.error("[CuraLink Realtime] Conversation subscription failed", {
              status,
              message: err?.message ?? "No channel error detail was provided.",
            });
          }
        }
      });
    return () => { active = false; void client.removeChannel(channel); };
  }, [client, selected, loadMessages]);

  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!selected || !draft.trim() || sending) return;
    setSending(true); setError("");
    try {
      await api(`/api/v1/conversations/${selected}/messages`, { method: "POST", body: JSON.stringify({ content: draft.trim() }) });
      setDraft("");
      await loadMessages(selected);
      await loadConversations();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Message could not be sent."); }
    finally { setSending(false); }
  }

  async function refreshSelected() {
    if (!selected || refreshing) return;
    setRefreshing(true); setError("");
    try { await loadMessages(selected); await loadConversations(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Messages could not refresh."); }
    finally { setRefreshing(false); }
  }

  return <section className="messaging-panel" aria-label={heading}>
    <header className="messaging-heading">
      <div><p className="messaging-eyebrow">CuraLink care team</p><h2>{heading}</h2><p>Private messages between you and your care partner.</p></div>
      <span className={`messaging-connection${realtimeWarning ? " is-offline" : client ? " is-live" : " is-connecting"}`}><i aria-hidden="true" />{realtimeWarning ? "Reconnect needed" : client ? "Secure chat" : "Connecting"}</span>
    </header>
    {error ? <p role="alert" className="messaging-error">{error}</p> : null}
    {realtimeWarning && !loading ? <p role="status" className="messaging-warning">{realtimeWarning}</p> : null}
    <div className="messaging-layout">
      <aside className="conversation-sidebar">
        <div className="conversation-sidebar-heading"><div><span>INBOX</span><h3>Conversations</h3></div><span className="conversation-count">{conversations.length}</span></div>
        {searchable && conversations.length ? <label className="conversation-search"><span className="sr-only">Search patient conversations</span><span aria-hidden="true">⌕</span><input type="search" placeholder="Search patients…" value={conversationQuery} onChange={(event) => setConversationQuery(event.target.value)} /></label> : null}
        {loading ? <p className="conversation-empty-note" role="status">Loading chats…</p> : visibleConversations.length ? <nav className="conversation-list" aria-label="Conversations">{visibleConversations.map((conversation) => <button type="button" key={conversation.id} aria-pressed={selected === conversation.id} onClick={() => setSelected(conversation.id)}>
          <span className="conversation-avatar">{conversation.otherParty.name.trim().slice(0, 1).toUpperCase() || "C"}</span>
          <span className="conversation-preview"><strong>{conversation.otherParty.name}</strong><span>{conversation.lastMessage || "Start a conversation"}</span></span>
          {conversation.lastMessageAt ? <time>{new Date(conversation.lastMessageAt).toLocaleDateString([], { month: "short", day: "numeric" })}</time> : null}
        </button>)}</nav> : conversations.length ? <div className="conversation-empty-note"><strong>No matching conversations</strong><p>Try a different patient name or message.</p></div> : <div className="conversation-empty-note"><span aria-hidden="true">✉</span><strong>No conversations yet</strong><p>Messages appear after an appointment is accepted.</p></div>}
      </aside>
      {activeConversation ? <main className="conversation-thread">
        <header className="conversation-thread-heading"><span className="conversation-avatar conversation-avatar-large">{activeConversation.otherParty.name.trim().slice(0, 1).toUpperCase() || "C"}</span><div><strong>{activeConversation.otherParty.name}</strong><span>Appointment conversation</span></div><button type="button" className="conversation-refresh" onClick={() => void refreshSelected()} disabled={refreshing} aria-label="Refresh messages">{refreshing ? "Checking…" : "↻ Refresh"}</button></header>
        <ol className="conversation-messages" aria-live="polite" ref={messagesRef}>{messages.length ? messages.map((message) => {
          const own = message.sender_id === userId;
          return <li key={message.id} className={`message-row ${own ? "message-own" : "message-other"}`}><div className="message-bubble"><p>{message.content}</p><time dateTime={message.created_at}>{new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></div></li>;
        }) : <li className="conversation-start-note"><span aria-hidden="true">✦</span><strong>This is the start of your conversation</strong><p>Send a message to continue with {activeConversation.otherParty.name}.</p></li>}</ol>
        <form className="message-composer" onSubmit={send}><label className="sr-only" htmlFor="message-draft">Write a message</label><textarea id="message-draft" maxLength={8000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message…" required /><button disabled={sending || !draft.trim()} aria-label="Send message">{sending ? "Sending…" : <><span>Send</span><span aria-hidden="true">↑</span></>}</button><small>Messages are private to you and your care partner.</small></form>
      </main> : <main className="conversation-thread conversation-thread-empty"><span className="conversation-empty-icon" aria-hidden="true">✉</span><h3>{loading ? "Loading your messages" : "Your care conversations"}</h3><p>{loading ? "Your conversations will appear here." : "Choose an appointment conversation, or start messaging once an appointment is accepted."}</p></main>}
    </div>
  </section>;
}
