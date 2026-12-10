"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type Vapi from "@vapi-ai/web";

import type { AssessmentSubmission } from "@/lib/api";
import { createAssessment } from "@/lib/api";
import { PATIENT_ACTION_TOOLS, PATIENT_NAVIGATION_TOOL } from "@/lib/vapi/client-tools";
import { PATIENT_VOICE_ROUTES, VAPI_ASSISTANT_ID, VAPI_PUBLIC_KEY } from "@/lib/vapi/config";

type VoiceState = "idle" | "connecting" | "listening" | "processing" | "speaking" | "tool" | "error" | "ended";
type TranscriptEntry = { id: string; role: "user" | "assistant"; text: string; final: boolean };
type DraftAssessment = { submission: AssessmentSubmission; summary: string };
type AppointmentBookingDraft = { clinicianId: string; type: "online" | "offline"; startAt: string; endAt: string; timezone: string; reason: string; clinicianName?: string };
type PendingAppointmentAction = { appointmentId: string; action: "cancel" | "accept_reschedule"; startAt?: string; clinician?: string };

const stateText: Record<VoiceState, string> = {
  idle: "Ready when you are",
  connecting: "Connecting securely…",
  listening: "Listening",
  processing: "Working on that",
  speaking: "CuraLink is speaking",
  tool: "Checking CuraLink…",
  error: "Connection needs attention",
  ended: "Conversation ended",
};

function getFriendlyVoiceError(error: unknown): string {
  const candidate = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const stage = `${String(candidate.stage ?? "")} ${String(candidate.type ?? "")}`.toLowerCase();
  const detail = candidate.error && typeof candidate.error === "object" ? candidate.error as Record<string, unknown> : {};
  const name = String(detail.name ?? "").toLowerCase();
  if (stage.includes("microphone") || stage.includes("preflight") || name.includes("notallowed") || name.includes("permission")) {
    return "Microphone access is needed. Allow it in your browser settings, then try again.";
  }
  return "We couldn’t connect to the voice assistant. Check your connection and try again.";
}

function parseDraft(value: unknown): DraftAssessment | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const symptoms = raw.symptoms;
  if (!symptoms || typeof symptoms !== "object") return null;
  const fields = symptoms as Record<string, unknown>;
  const languages = ["Bengali", "English", "Gujarati", "Hindi", "Kannada", "Malayalam", "Marathi", "Punjabi", "Tamil", "Telugu", "Urdu"];
  if (typeof fields.primary !== "string" || typeof fields.duration !== "string" || typeof fields.severity !== "number" || !["sudden", "gradual", "unknown"].includes(String(fields.onset)) || !Array.isArray(fields.additional) || !fields.additional.every((item) => typeof item === "string") || typeof raw.inputLanguage !== "string" || !languages.includes(raw.inputLanguage) || typeof raw.preferredLanguage !== "string" || !languages.includes(raw.preferredLanguage)) return null;
  if (fields.bodyLocation !== undefined && typeof fields.bodyLocation !== "string") return null;
  if (fields.notes !== undefined && typeof fields.notes !== "string") return null;
  const submission = value as AssessmentSubmission;
  const extras = submission.symptoms.additional.length ? ` Also noted: ${submission.symptoms.additional.join(", ")}.` : "";
  const location = submission.symptoms.bodyLocation ? ` Location: ${submission.symptoms.bodyLocation}.` : "";
  const notes = submission.symptoms.notes ? ` Additional details: ${submission.symptoms.notes}.` : "";
  return {
    submission,
    summary: `${submission.symptoms.primary}.${extras} Duration: ${submission.symptoms.duration}. Severity: ${submission.symptoms.severity} out of 10. Onset: ${submission.symptoms.onset}.${location}${notes}`,
  };
}

function parseToolArguments(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
    } catch { return null; }
  }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init });
  const body = await response.json().catch(() => null) as { success?: boolean; data?: T; message?: string } | null;
  if (!response.ok || !body?.success || body.data === undefined) throw new Error(body?.message ?? "The request could not be completed.");
  return body.data;
}

export function VapiAssistant({ preferredLocale }: { preferredLocale?: string }) {
  const router = useRouter();
  const sdkRef = useRef<Vapi | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const listenersCleanupRef = useRef<(() => void) | null>(null);
  const busyRef = useRef(false);
  const pendingUserTranscriptRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [draft, setDraft] = useState<DraftAssessment | null>(null);
  const [submittingAssessment, setSubmittingAssessment] = useState(false);
  const [assessmentNotice, setAssessmentNotice] = useState("");
  const [appointmentBooking, setAppointmentBooking] = useState<AppointmentBookingDraft | null>(null);
  const [appointmentAction, setAppointmentAction] = useState<PendingAppointmentAction | null>(null);
  const [appointmentNotice, setAppointmentNotice] = useState("");
  const [submittingAppointment, setSubmittingAppointment] = useState(false);

  useEffect(() => {
    if (!open || enabled !== null) return;
    let mounted = true;
    void fetchJson<{ enabled: boolean }>("/api/v1/vapi/session")
      .then((result) => { if (mounted) setEnabled(result.enabled); })
      .catch(() => { if (mounted) setEnabled(false); });
    return () => { mounted = false; };
  }, [enabled, open]);

  useEffect(() => {
    if (!startedAt) return;
    const update = () => setDurationSeconds(Math.floor((Date.now() - startedAt) / 1000));
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [startedAt]);

  const revokeSession = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    sessionIdRef.current = null;
    if (!sessionId) return;
    try {
      await fetch("/api/v1/vapi/session", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
    } catch { /* the server-side expiry still bounds the session */ }
  }, []);

  const removeListeners = useCallback(() => {
    listenersCleanupRef.current?.();
    listenersCleanupRef.current = null;
  }, []);

  const cleanUpCall = useCallback(async (revoke = true) => {
    const sdk = sdkRef.current;
    sdkRef.current = null;
    removeListeners();
    if (sdk) {
      try { await sdk.stop(); } catch { /* stop is best-effort after SDK failures */ }
    }
    setStartedAt(null);
    setVolume(0);
    setMuted(false);
    busyRef.current = false;
    if (revoke) await revokeSession();
  }, [removeListeners, revokeSession]);

  useEffect(() => () => { void cleanUpCall(); }, [cleanUpCall]);

  const handlePreparedTool = useCallback(async (toolName: "start_assessment" | "prepare_appointment_booking" | "prepare_appointment_action", args: Record<string, unknown>) => {
    try {
      const result = await fetchJson<Record<string, unknown>>("/api/v1/vapi/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toolName, arguments: args }),
      });
      if (result.ready !== true) {
        const message = typeof result.message === "string" ? result.message : "Please clarify the details and try again.";
        if (toolName === "start_assessment") setAssessmentNotice(message);
        else setAppointmentNotice(message);
        return;
      }
      if (toolName === "start_assessment") {
        const nextDraft = parseDraft(result.submission);
        setDraft(nextDraft);
        setAssessmentNotice(nextDraft ? "Review these details before you submit. Nothing has been sent to the assessment system yet." : "The details need clarification. Please ask the assistant to review them again.");
      } else if (toolName === "prepare_appointment_booking") {
        const booking = result.booking;
        if (!booking || typeof booking !== "object") throw new Error("Appointment details could not be prepared.");
        setAppointmentBooking(booking as AppointmentBookingDraft);
        setAppointmentAction(null);
        setAppointmentNotice("Review the appointment details. No request has been sent yet.");
      } else {
        const appointment = result.appointment && typeof result.appointment === "object" ? result.appointment as Record<string, unknown> : {};
        setAppointmentAction({ appointmentId: String(appointment.id ?? args.appointmentId ?? ""), action: args.action as PendingAppointmentAction["action"], startAt: typeof appointment.startAt === "string" ? appointment.startAt : undefined, clinician: typeof appointment.clinician === "string" ? appointment.clinician : undefined });
        setAppointmentBooking(null);
        setAppointmentNotice("Review this appointment change. Nothing has changed yet.");
      }
      const sdk = sdkRef.current;
      if (sdk) sdk.send({ type: "add-message", message: { role: "system", content: "CuraLink has prepared a review card in the patient interface. No assessment or appointment change has been submitted. Ask the patient to review the card and use its confirmation button if they want to continue." } });
    } catch (prepareError) {
      const message = prepareError instanceof Error ? prepareError.message : "CuraLink could not prepare that action. Please try again.";
      if (toolName === "start_assessment") setAssessmentNotice(message);
      else setAppointmentNotice(message);
    }
  }, []);

  const startCall = useCallback(async () => {
    if (busyRef.current) return;
    if (!VAPI_PUBLIC_KEY || !VAPI_ASSISTANT_ID) {
      setVoiceState("error");
      setError("The voice assistant needs its public Vapi key and assistant ID configured.");
      return;
    }
    if (!privacyConfirmed) {
      setError("Please review and acknowledge the voice privacy notice before starting.");
      return;
    }
    busyRef.current = true;
    setError("");
    setAssessmentNotice("");
    setAppointmentNotice("");
    setVoiceState("connecting");
    try {
      const session = await fetchJson<{ sessionId: string; expiresAt: string }>("/api/v1/vapi/session", { method: "POST" });
      sessionIdRef.current = session.sessionId;
      const { default: VapiClient } = await import("@vapi-ai/web");
      const sdk = new VapiClient(VAPI_PUBLIC_KEY);
      sdkRef.current = sdk;

      const onCallStart = () => {
        setVoiceState("listening");
        setStartedAt(Date.now());
      };
      const onCallEnd = () => {
        setVoiceState("ended");
        setVolume(0);
        void revokeSession();
        sessionIdRef.current = null;
        busyRef.current = false;
      };
      const onSpeechStart = () => { setVoiceState("speaking"); };
      const onSpeechEnd = () => { setVolume(0); setVoiceState("listening"); };
      const onVolume = (nextVolume: number) => setVolume(Math.max(0, Math.min(1, nextVolume)));
      const onCallFailure = (event: unknown) => {
        setVoiceState("error");
        setError(getFriendlyVoiceError(event));
        busyRef.current = false;
        void revokeSession();
      };
      const onError = (event: unknown) => {
        setVoiceState("error");
        setError(getFriendlyVoiceError(event));
      };
      const onMessage = (message: unknown) => {
        if (!message || typeof message !== "object") return;
        const event = message as Record<string, unknown>;
        if (event.type === "transcript" && typeof event.transcript === "string" && (event.role === "user" || event.role === "assistant")) {
          const role = event.role;
          const final = event.transcriptType === "final";
          const text = event.transcript.trim();
          if (!text) return;
          const id = `${role}-${String(event.transcriptId ?? "current")}`;
          setTranscript((current) => {
            const existing = current.findIndex((entry) => entry.id === id || (!entry.final && entry.role === role && !final));
            const next = [...current];
            if (existing >= 0) next[existing] = { id, role, text, final };
            else next.push({ id, role, text, final });
            return next.slice(-80);
          });
          if (role === "user" && final) {
            pendingUserTranscriptRef.current = true;
            setVoiceState("processing");
          } else if (role === "assistant") {
            setVoiceState("speaking");
          }
        }
        if (event.type === "tool-calls" && Array.isArray(event.toolCallList)) {
          setVoiceState("tool");
          for (const rawCall of event.toolCallList) {
            if (!rawCall || typeof rawCall !== "object") continue;
            const toolCall = rawCall as Record<string, unknown>;
            const func = toolCall.function && typeof toolCall.function === "object" ? toolCall.function as Record<string, unknown> : {};
            const args = parseToolArguments(func.arguments);
            if (args && (func.name === "start_assessment" || func.name === "prepare_appointment_booking" || func.name === "prepare_appointment_action")) void handlePreparedTool(func.name, args);
            if (func.name === "navigate_patient" && args && typeof args.destination === "string" && args.destination in PATIENT_VOICE_ROUTES) {
              const destination = args.destination as keyof typeof PATIENT_VOICE_ROUTES;
              router.push(PATIENT_VOICE_ROUTES[destination]);
              sdk.send({ type: "add-message", message: { role: "system", content: "The requested CuraLink patient page is now open. Continue helping the patient there." } });
            }
          }
        }
        if (event.type === "tool-calls-result" || (event.type === "status-update" && event.status === "in-progress")) {
          setVoiceState("listening");
        }
        if (event.type === "status-update" && event.status === "ended") {
          setVoiceState("ended");
          void revokeSession();
        }
      };

      sdk.on("call-start", onCallStart);
      sdk.on("call-end", onCallEnd);
      sdk.on("speech-start", onSpeechStart);
      sdk.on("speech-end", onSpeechEnd);
      sdk.on("volume-level", onVolume);
      sdk.on("call-start-failed", onCallFailure);
      sdk.on("error", onError);
      sdk.on("message", onMessage);
      listenersCleanupRef.current = () => {
        sdk.removeListener("call-start", onCallStart);
        sdk.removeListener("call-end", onCallEnd);
        sdk.removeListener("speech-start", onSpeechStart);
        sdk.removeListener("speech-end", onSpeechEnd);
        sdk.removeListener("volume-level", onVolume);
        sdk.removeListener("call-start-failed", onCallFailure);
        sdk.removeListener("error", onError);
        sdk.removeListener("message", onMessage);
      };

      const language = preferredLocale?.toLowerCase().startsWith("hi") ? "Hindi" : preferredLocale?.toLowerCase().startsWith("mr") ? "Marathi" : "English";
      const call = await sdk.start(VAPI_ASSISTANT_ID, {
        variableValues: { curalinkVoiceSessionId: session.sessionId, patientPreferredLanguage: language },
        "tools:append": [PATIENT_NAVIGATION_TOOL, ...PATIENT_ACTION_TOOLS],
      });
      if (!call) {
        setVoiceState("error");
        setError((current) => current || "The voice call could not start. Check microphone access and try again.");
        await cleanUpCall();
      }
    } catch (startError) {
      setVoiceState("error");
      setError(getFriendlyVoiceError(startError));
      await cleanUpCall();
    } finally {
      if (!sdkRef.current) busyRef.current = false;
    }
  }, [cleanUpCall, handlePreparedTool, privacyConfirmed, preferredLocale, revokeSession, router]);

  const endCall = useCallback(async () => {
    await cleanUpCall();
    setVoiceState("ended");
  }, [cleanUpCall]);

  const toggleMute = useCallback(() => {
    const sdk = sdkRef.current;
    if (!sdk) return;
    const next = !sdk.isMuted();
    sdk.setMuted(next);
    setMuted(next);
  }, []);

  const submitAssessment = useCallback(async () => {
    if (!draft || submittingAssessment) return;
    setSubmittingAssessment(true);
    setAssessmentNotice("");
    try {
      const result = await createAssessment(draft.submission);
      setAssessmentNotice(`Assessment submitted. Current status: ${result.status}.`);
      setDraft(null);
      router.push(`/assessments/${encodeURIComponent(result.assessmentId)}`);
    } catch (submissionError) {
      setAssessmentNotice(submissionError instanceof Error ? submissionError.message : "Assessment could not be submitted. Please try again.");
    } finally {
      setSubmittingAssessment(false);
    }
  }, [draft, router, submittingAssessment]);

  const submitAppointmentConfirmation = useCallback(async () => {
    if (submittingAppointment || (!appointmentBooking && !appointmentAction)) return;
    setSubmittingAppointment(true);
    setAppointmentNotice("");
    try {
      if (appointmentBooking) {
        const result = await fetchJson<{ appointmentId: string; status: string }>("/api/v1/appointments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(appointmentBooking) });
        setAppointmentNotice(`Appointment request sent. Status: ${result.status}.`);
      } else if (appointmentAction) {
        const result = await fetchJson<{ status: string }>(`/api/v1/appointments/${encodeURIComponent(appointmentAction.appointmentId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: appointmentAction.action }) });
        setAppointmentNotice(appointmentAction.action === "cancel" ? `Appointment cancelled. Status: ${result.status}.` : `Proposed appointment time accepted. Status: ${result.status}.`);
      }
      setAppointmentBooking(null);
      setAppointmentAction(null);
      router.refresh();
    } catch (actionError) {
      setAppointmentNotice(actionError instanceof Error ? actionError.message : "The appointment request could not be completed. Please try again.");
    } finally { setSubmittingAppointment(false); }
  }, [appointmentAction, appointmentBooking, router, submittingAppointment]);

  const active = voiceState === "connecting" || voiceState === "listening" || voiceState === "processing" || voiceState === "speaking" || voiceState === "tool";
  const minutes = Math.floor(durationSeconds / 60).toString().padStart(2, "0");
  const seconds = (durationSeconds % 60).toString().padStart(2, "0");

  return (
    <div className="vapi-assistant-root">
      <button
        aria-label={open ? "Close CuraLink AI Assistant" : "Open CuraLink AI Assistant"}
        aria-expanded={open}
        className={`vapi-launcher${active ? " vapi-launcher-active" : ""}`}
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <span aria-hidden="true">{open ? "×" : "✦"}</span>
        {!open ? <span className="vapi-launcher-label">Ask CuraLink</span> : null}
      </button>

      {open ? (
        <section className={`vapi-panel${expanded ? " vapi-panel-expanded" : " vapi-panel-collapsed"}`} aria-label="CuraLink AI Assistant" aria-live="polite">
          <header className="vapi-panel-header">
            <div className="vapi-assistant-identity">
              <span className={`vapi-assistant-mark${active ? " is-active" : ""}`} aria-hidden="true">✚</span>
              <div><strong>CuraLink AI Assistant</strong><span>{stateText[voiceState]}{active && startedAt ? ` · ${minutes}:${seconds}` : ""}</span></div>
            </div>
            <div className="vapi-panel-header-actions">
              <button aria-label={expanded ? "Minimize assistant" : "Expand assistant"} onClick={() => setExpanded((value) => !value)} type="button">{expanded ? "−" : "□"}</button>
              <button aria-label="Close assistant" onClick={() => { void endCall(); setOpen(false); }} type="button">×</button>
            </div>
          </header>

          {expanded ? <>
            <div className="vapi-panel-intro">
              <p className="vapi-eyebrow">YOUR PATIENT SUPPORT</p>
              <h2>Hello, how can I help?</h2>
              <p>Ask about CuraLink, your assessments, doctors, appointments, or records. I can guide you to the right page.</p>
            </div>

            <div className={`vapi-voice-activity vapi-state-${voiceState}`} aria-hidden="true">
              {Array.from({ length: 25 }, (_, index) => <span key={index} style={{ "--voice-level": `${Math.max(0.12, volume * (0.55 + ((index * 7) % 13) / 15))}`, animationDelay: `${index * -35}ms` } as React.CSSProperties} />)}
            </div>
            <div className="vapi-state-label"><span className={`vapi-status-dot vapi-status-${voiceState}`} />{stateText[voiceState]}</div>

            {enabled === false ? <div className="vapi-notice" role="status">Voice support is not enabled yet. CuraLink must finish reviewing its Vapi privacy and data-processing settings first.</div> : null}
            {enabled === true && !active ? <label className="vapi-privacy-check">
              <input checked={privacyConfirmed} onChange={(event) => setPrivacyConfirmed(event.target.checked)} type="checkbox" />
              <span>I understand that my voice and anything I share may be processed by Vapi to provide this conversation. I will avoid sharing details I do not need help with.</span>
            </label> : null}
            {error ? <div className="vapi-error" role="alert">{error}</div> : null}

            {transcript.length ? <div className="vapi-transcript" aria-label="Conversation transcript">
              <div className="vapi-transcript-heading"><span>Conversation</span><button onClick={() => setTranscript([])} type="button">Clear</button></div>
              {transcript.map((entry) => <p className={`vapi-message vapi-message-${entry.role}`} key={entry.id}><span>{entry.role === "user" ? "You" : "CuraLink"}</span>{entry.text}</p>)}
            </div> : <div className="vapi-suggestions"><span>Try asking</span><p>“Can you help me start an assessment?”</p><p>“Do I have an upcoming appointment?”</p></div>}

            {assessmentNotice ? <div className="vapi-assessment-confirmation" role="status">
              <strong>Review before submitting</strong>
              {draft ? <><p>{draft.summary}</p><p className="vapi-assessment-language">Assessment and report language: {draft.submission.inputLanguage} / {draft.submission.preferredLanguage}</p><button className="vapi-primary-action" disabled={submittingAssessment} onClick={() => void submitAssessment()} type="button">{submittingAssessment ? "Submitting…" : "Confirm and submit assessment"}</button></> : <p>{assessmentNotice}</p>}
              {draft ? <button className="vapi-text-action" onClick={() => { setDraft(null); setAssessmentNotice("No assessment was submitted. You can continue talking or ask the assistant to change a detail."); }} type="button">Cancel submission</button> : null}
            </div> : null}

            {appointmentNotice ? <div className="vapi-assessment-confirmation" role="status">
              <strong>Appointment confirmation</strong>
              {appointmentBooking ? <p>{appointmentBooking.clinicianName ? `${appointmentBooking.clinicianName} · ` : ""}{appointmentBooking.type} · {new Date(appointmentBooking.startAt).toLocaleString()} ({appointmentBooking.timezone})<br />Reason: {appointmentBooking.reason}</p> : null}
              {appointmentAction ? <p>{appointmentAction.action === "cancel" ? "Cancel" : "Accept the proposed time for"} {appointmentAction.clinician ?? "your appointment"}{appointmentAction.startAt ? ` · ${new Date(appointmentAction.startAt).toLocaleString()}` : ""}?</p> : null}
              {(appointmentBooking || appointmentAction) ? <><button className="vapi-primary-action" disabled={submittingAppointment} onClick={() => void submitAppointmentConfirmation()} type="button">{submittingAppointment ? "Saving…" : appointmentAction?.action === "cancel" ? "Confirm cancellation" : appointmentAction ? "Confirm new time" : "Send appointment request"}</button><button className="vapi-text-action" onClick={() => { setAppointmentBooking(null); setAppointmentAction(null); setAppointmentNotice("No appointment change was made."); }} type="button">Cancel</button></> : <p>{appointmentNotice}</p>}
            </div> : null}

            <footer className="vapi-panel-footer">
              {active ? <>
                <button aria-label={muted ? "Unmute microphone" : "Mute microphone"} className={`vapi-mute-button${muted ? " is-muted" : ""}`} onClick={toggleMute} type="button">{muted ? "Unmute" : "Mute"}</button>
                <button className="vapi-end-button" onClick={() => void endCall()} type="button">End conversation</button>
              </> : <button className="vapi-start-button" disabled={enabled !== true || !privacyConfirmed} onClick={() => void startCall()} type="button">{voiceState === "error" || voiceState === "ended" ? "Try again" : "Start conversation"}</button>}
              <small>For urgent symptoms, seek emergency medical care. CuraLink AI is not a diagnosis.</small>
            </footer>
          </> : <div className="vapi-minimized-summary"><span className={`vapi-status-dot vapi-status-${voiceState}`} />{stateText[voiceState]}{active ? <button className="vapi-end-button" onClick={() => void endCall()} type="button">End</button> : null}</div>}
        </section>
      ) : null}
    </div>
  );
}
