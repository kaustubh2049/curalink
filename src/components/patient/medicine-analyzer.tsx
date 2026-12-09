"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, ReactNode } from "react";

import {
  acquireMedicineAnalysisSubmission,
  MAX_MEDICINE_IMAGE_BYTES,
  medicineAnalysisSchema,
  type MedicineAnalysis,
} from "@/lib/medicine-analysis";

const ACCEPTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ReportSection({
  title,
  icon,
  children,
  tone = "",
}: {
  title: string;
  icon: string;
  children: ReactNode;
  tone?: string;
}) {
  return (
    <section className={`stitch-card medicine-report-section ${tone}`}>
      <div className="medicine-report-heading">
        <span aria-hidden="true">{icon}</span>
        <h3>{title}</h3>
      </div>
      {children}
    </section>
  );
}

function ReportList({
  items,
  emptyMessage,
}: {
  items: string[];
  emptyMessage: string;
}) {
  if (!items.length) {
    return <p className="stitch-caption">{emptyMessage}</p>;
  }

  return (
    <ul className="medicine-report-list">
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>{item}</li>
      ))}
    </ul>
  );
}

function MedicineReport({ analysis }: { analysis: MedicineAnalysis }) {
  const { identification } = analysis;
  const identified =
    analysis.identificationSuccessful &&
    identification.confidence !== "low" &&
    Boolean(identification.medicineName);

  return (
    <div className="medicine-report" aria-live="polite">
      {!analysis.identificationSuccessful ? (
        <div className="medicine-analysis-notice medicine-notice-warning" role="status">
          <strong>We couldn’t confidently identify this medicine.</strong>
          <span>
            Try another clear photo with the medicine name, strength, and composition in focus.
          </span>
        </div>
      ) : identification.confidence === "low" ? (
        <div className="medicine-analysis-notice medicine-notice-warning" role="status">
          <strong>This identification has low confidence.</strong>
          <span>
            Medicine-specific information is hidden to avoid showing details for the wrong product.
          </span>
        </div>
      ) : null}

      <ReportSection title="Medicine overview" icon="✚">
        <div className="medicine-overview-title">
          <div>
            <p className="stitch-kicker">Identified medicine</p>
            <h2>{identification.medicineName ?? "Medicine not identified"}</h2>
          </div>
          <span className={`medicine-confidence confidence-${identification.confidence}`}>
            {identification.confidence} confidence
          </span>
        </div>
        <dl className="medicine-facts">
          {identification.brandName ? (
            <div><dt>Brand</dt><dd>{identification.brandName}</dd></div>
          ) : null}
          {identification.genericName ? (
            <div><dt>Generic name</dt><dd>{identification.genericName}</dd></div>
          ) : null}
          {identification.activeIngredients.length ? (
            <div><dt>Active ingredients</dt><dd>{identification.activeIngredients.join(", ")}</dd></div>
          ) : null}
          {identification.strength ? (
            <div><dt>Strength</dt><dd>{identification.strength}</dd></div>
          ) : null}
          {identification.formulation ? (
            <div><dt>Formulation</dt><dd>{identification.formulation}</dd></div>
          ) : null}
        </dl>
        {identification.identifiedInformation.length ? (
          <div className="medicine-fact-group">
            <h4>Visible and identified</h4>
            <ReportList items={identification.identifiedInformation} emptyMessage="No clear details were identified." />
          </div>
        ) : null}
        {identification.uncertainInformation.length || identification.uncertainties.length ? (
          <div className="medicine-fact-group medicine-uncertain-copy">
            <h4>Uncertain or unreadable</h4>
            <ReportList
              items={[...identification.uncertainInformation, ...identification.uncertainties]}
              emptyMessage="No uncertainty was reported."
            />
          </div>
        ) : null}
      </ReportSection>

      {identified ? (
        <>
          <ReportSection title="Common uses" icon="⌕">
            <ReportList items={analysis.uses} emptyMessage="General uses could not be established from this analysis." />
            <p className="stitch-caption">General AI-generated information; not independently verified.</p>
          </ReportSection>

          <ReportSection title="Dosage and administration" icon="◷" tone="medicine-dosage-card">
            <div className="medicine-dosage-grid">
              <div>
                <h4>Visible label or prescription instructions</h4>
                <p>{analysis.dosageInformation.labelInstructions ?? "No dosage instructions could be confirmed from this image. Follow your doctor’s prescription or ask a pharmacist."}</p>
              </div>
              <div>
                <h4>Food, timing, and frequency</h4>
                <p>{[analysis.dosageInformation.foodTiming, analysis.dosageInformation.timingAndFrequency].filter(Boolean).join(" · ") || "Not established from the visible information."}</p>
              </div>
            </div>
            {analysis.dosageInformation.notes.length ? (
              <ReportList items={analysis.dosageInformation.notes} emptyMessage="" />
            ) : null}
            <p className="medicine-no-prescription">
              Do not use this image analysis to choose or change a dose.
            </p>
          </ReportSection>

          <ReportSection title="Side effects" icon="⚠" tone="medicine-warning-card">
            <div className="medicine-report-columns">
              <div><h4>Common</h4><ReportList items={analysis.sideEffects.common} emptyMessage="No common effects were identified in this analysis." /></div>
              <div className="medicine-serious-effects"><h4>Serious warning signs</h4><ReportList items={analysis.sideEffects.serious} emptyMessage="No serious effects were identified in this analysis. This is not confirmation that none exist." /></div>
            </div>
          </ReportSection>

          <ReportSection title="Precautions" icon="♡">
            <ReportList items={analysis.precautions} emptyMessage="This image alone cannot establish personal precautions. Ask a doctor or pharmacist." />
          </ReportSection>

          <ReportSection title="Possible interactions" icon="⇄">
            <ReportList items={analysis.interactions} emptyMessage="No interactions could be determined from this image alone. This does not mean there are none." />
          </ReportSection>

          <ReportSection title="Storage instructions" icon="⌂">
            <ReportList items={analysis.storageInstructions} emptyMessage="Storage conditions were not readable in the image." />
          </ReportSection>

          <ReportSection title="When to seek medical help" icon="✚" tone="medicine-warning-card">
            <ReportList items={analysis.medicalWarnings} emptyMessage="If you feel unwell or notice a serious reaction, contact a healthcare professional." />
          </ReportSection>
        </>
      ) : null}

      <section className="stitch-card medicine-disclaimer-card">
        <p className="stitch-kicker">Medical disclaimer</p>
        <p>{analysis.disclaimer}</p>
        <p>
          This AI-generated information is educational and has not been independently verified. It is not a diagnosis or a replacement for a doctor or pharmacist.
        </p>
      </section>
    </div>
  );
}

export function MedicineAnalyzer() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submissionInFlight = useRef(false);
  const requestIdRef = useRef<string | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [analysis, setAnalysis] = useState<MedicineAnalysis | null>(null);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<{ id: string; createdAt: string; identification: MedicineAnalysis["identification"]; identificationSuccessful: boolean }[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [selectedHistory, setSelectedHistory] = useState<{ id: string; createdAt: string; analysis: MedicineAnalysis } | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryError("");
    try {
      const response = await fetch("/api/v1/medicine-analyzer/history", { cache: "no-store", credentials: "same-origin" });
      const payload = await response.json() as { success?: boolean; data?: typeof history; message?: string };
      if (!response.ok || !payload.success || !payload.data) throw new Error(payload.message ?? "Medicine history could not load.");
      setHistory(payload.data);
    } catch (loadError) {
      setHistoryError(loadError instanceof Error ? loadError.message : "Medicine history could not load.");
    } finally { setHistoryLoading(false); }
  }, []);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function setSelectedFile(file?: File) {
    if (!file) return;
    setError("");
    setAnalysis(null);

    if (!ACCEPTED_EXTENSIONS.test(file.name) || (file.type && !ACCEPTED_MIME_TYPES.has(file.type))) {
      setImage(null);
      setPreviewUrl("");
      setError("Choose a JPG, JPEG, PNG, or WEBP image.");
      return;
    }
    if (file.size === 0) {
      setImage(null);
      setPreviewUrl("");
      setError("This image is empty. Choose another file.");
      return;
    }
    if (file.size > MAX_MEDICINE_IMAGE_BYTES) {
      setImage(null);
      setPreviewUrl("");
      setError("Choose an image smaller than 8 MB.");
      return;
    }

    setImage(file);
    requestIdRef.current = null;
    setSelectedHistory(null);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setSelectedFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (pending) return;
    setSelectedFile(event.dataTransfer.files[0]);
  }

  async function analyzeImage() {
    if (!image || !acquireMedicineAnalysisSubmission(submissionInFlight)) return;
    setPending(true);
    setError("");
    setAnalysis(null);

    try {
      const formData = new FormData();
      formData.append("image", image);
      const response = await fetch("/api/v1/medicine-analyzer/analyze", {
        method: "POST",
        body: formData,
        headers: { "x-analysis-request-id": requestIdRef.current ??= crypto.randomUUID() },
        credentials: "same-origin",
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof payload === "object" && payload !== null &&
          "message" in payload && typeof payload.message === "string"
            ? payload.message
            : "Medicine analysis failed. Please try again.";
        throw new Error(message);
      }

      const data =
        typeof payload === "object" && payload !== null && "data" in payload
          ? payload.data
          : undefined;
      const parsed = medicineAnalysisSchema.safeParse(data);
      if (!parsed.success) {
        throw new Error("The analysis response was incomplete. Please retry.");
      }
      setAnalysis(parsed.data);
      requestIdRef.current = null;
      await loadHistory();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Medicine analysis failed. Please try again.",
      );
    } finally {
      submissionInFlight.current = false;
      setPending(false);
    }
  }

  function removeImage() {
    setImage(null);
    setPreviewUrl("");
    setAnalysis(null);
    requestIdRef.current = null;
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function analyzeAnother() {
    removeImage();
  }

  async function openHistory(recordId: string) {
    setHistoryError("");
    try {
      const response = await fetch(`/api/v1/medicine-analyzer/history/${encodeURIComponent(recordId)}`, { cache: "no-store", credentials: "same-origin" });
      const payload = await response.json() as { success?: boolean; data?: { id: string; createdAt: string; analysis: unknown }; message?: string };
      if (!response.ok || !payload.success || !payload.data) throw new Error(payload.message ?? "Medicine analysis could not load.");
      const parsed = medicineAnalysisSchema.safeParse(payload.data.analysis);
      if (!parsed.success) throw new Error("This saved report could not be validated.");
      setSelectedHistory({ id: payload.data.id, createdAt: payload.data.createdAt, analysis: parsed.data });
    } catch (loadError) { setHistoryError(loadError instanceof Error ? loadError.message : "Medicine analysis could not load."); }
  }

  async function deleteHistory(recordId: string) {
    setHistoryError("");
    try {
      const response = await fetch(`/api/v1/medicine-analyzer/history/${encodeURIComponent(recordId)}`, { method: "DELETE", credentials: "same-origin" });
      const payload = await response.json() as { success?: boolean; message?: string };
      if (!response.ok || !payload.success) throw new Error(payload.message ?? "Medicine history could not be deleted.");
      if (selectedHistory?.id === recordId) setSelectedHistory(null);
      await loadHistory();
    } catch (deleteError) { setHistoryError(deleteError instanceof Error ? deleteError.message : "Medicine history could not be deleted."); }
  }

  return (
    <div className="stitch-page-stack medicine-analyzer-page">
      <section className="medicine-analyzer-hero">
        <div>
          <p className="stitch-kicker">CuraLink patient workspace</p>
          <h2>Understand your medicine</h2>
          <p className="stitch-body">
            Add a clear photo of a medicine strip, bottle, package, label, or prescription to get an AI-generated overview.
          </p>
        </div>
        <div className="medicine-hero-icon" aria-hidden="true">✚</div>
      </section>

      <section className="stitch-card medicine-upload-card" aria-labelledby="medicine-upload-heading">
        <div className="medicine-upload-copy">
          <div>
            <p className="stitch-kicker">Image-based medicine information</p>
            <h2 id="medicine-upload-heading">Upload a medicine image</h2>
            <p className="stitch-body">
              For the clearest results, include the medicine name, composition, and strength in focus. Avoid glare and crop out unrelated personal information.
            </p>
          </div>
          <div className="medicine-upload-note">
            <span aria-hidden="true">ⓘ</span>
            <span>Your image is sent securely to Gemini for this analysis and is not saved by CuraLink.</span>
          </div>
        </div>

        <input
          ref={fileInputRef}
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="medicine-file-input"
          onChange={onFileChange}
          type="file"
        />

        <div
          className={`medicine-dropzone${dragging ? " medicine-dropzone-active" : ""}${image ? " medicine-dropzone-selected" : ""}`}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={(event) => { event.preventDefault(); setDragging(false); }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={onDrop}
        >
          {image && previewUrl ? (
            <div className="medicine-image-preview">
              <Image alt="Preview of selected medicine image" height={280} src={previewUrl} unoptimized width={360} />
              <div className="medicine-image-details">
                <strong>{image.name}</strong>
                <span>{formatBytes(image.size)}</span>
              </div>
              <div className="medicine-upload-actions">
                <button className="stitch-button stitch-button-secondary" disabled={pending} onClick={() => fileInputRef.current?.click()} type="button">Replace image</button>
                <button className="text-button" disabled={pending} onClick={removeImage} type="button">Remove</button>
              </div>
            </div>
          ) : (
            <div className="medicine-dropzone-empty">
              <span className="medicine-upload-icon" aria-hidden="true">⇧</span>
              <h3>Drop your medicine image here</h3>
              <p className="stitch-caption">or choose an image from your device</p>
              <button className="stitch-button stitch-button-secondary" disabled={pending} onClick={() => fileInputRef.current?.click()} type="button">Browse files</button>
              <span className="medicine-file-hint">JPG, JPEG, PNG, or WEBP · up to 8 MB</span>
            </div>
          )}
        </div>

        {error ? <div className="patient-inline-error" role="alert">{error}</div> : null}

        {pending ? (
          <div className="medicine-analysis-loading" role="status" aria-live="polite">
            <span className="stitch-spinner" aria-hidden="true" />
            <div>
              <strong>Analyzing your medicine...</strong>
              <p>Gemini is reading visible details and preparing general medicine information.</p>
            </div>
          </div>
        ) : null}

        <div className="medicine-submit-row">
          <p className="stitch-caption">This tool cannot confirm whether a medicine is right for you.</p>
          <button
            className="stitch-button stitch-button-primary"
            disabled={!image || pending}
            onClick={() => void analyzeImage()}
            type="button"
          >
            {pending ? "Analyzing…" : error && image ? "Retry analysis" : "Analyze medicine"}
          </button>
        </div>
      </section>

      {analysis ? (
        <section className="medicine-results-section" aria-labelledby="medicine-results-heading">
          <div className="medicine-results-header">
            <div>
              <p className="stitch-kicker">Analysis report</p>
              <h2 id="medicine-results-heading">Medicine information</h2>
            </div>
            <button className="stitch-button stitch-button-secondary" onClick={analyzeAnother} type="button">Analyze another medicine</button>
          </div>
          <MedicineReport analysis={analysis} />
        </section>
      ) : null}
      <section className="stitch-card medicine-history-card" aria-labelledby="medicine-history-heading">
        <div className="medicine-results-header"><div><p className="stitch-kicker">Saved to your account</p><h2 id="medicine-history-heading">Medicine Analyzer history</h2></div></div>
        {historyError ? <p className="portal-error" role="alert">{historyError}</p> : null}
        {historyLoading ? <p role="status">Loading medicine history…</p> : history.length ? <div className="medicine-history-list">{history.map((item) => <article className="medicine-history-row" key={item.id}><div><strong>{item.identification.medicineName ?? item.identification.brandName ?? "Unidentified medicine"}</strong><p>{new Date(item.createdAt).toLocaleString()} · {item.identification.confidence} confidence</p></div><button className="stitch-button stitch-button-outline" onClick={() => void openHistory(item.id)} type="button">View report</button><button className="text-button" onClick={() => void deleteHistory(item.id)} type="button">Delete</button></article>)}</div> : <p>No saved medicine analyses yet. Successful analyses will appear here.</p>}
      </section>
      {selectedHistory ? <section className="medicine-results-section" aria-label="Saved medicine analysis"><div className="medicine-results-header"><div><p className="stitch-kicker">Saved report · {new Date(selectedHistory.createdAt).toLocaleString()}</p><h2>{selectedHistory.analysis.identification.medicineName ?? "Medicine information"}</h2></div><button className="stitch-button stitch-button-secondary" onClick={() => setSelectedHistory(null)} type="button">Close saved report</button></div><MedicineReport analysis={selectedHistory.analysis} /></section> : null}
    </div>
  );
}
