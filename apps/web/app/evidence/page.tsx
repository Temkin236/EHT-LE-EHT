"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Checkbox, Input, Select, Space, Tag, Typography } from "antd";
import { LockOutlined, SafetyOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useEhitApp } from "@/src/components/AppShell";
import { IncidentExport } from "@/src/components/IncidentExport";
import { apiFetch } from "@/src/lib/api";
import {
  type EvidenceAnalysis,
  type EvidenceEntry,
  type VaultSession,
  saveEvidenceVault,
  unlockEvidenceVault,
} from "@/src/lib/evidence-vault";

const PLATFORMS = ["Telegram", "WhatsApp", "Facebook", "Instagram", "TikTok", "SMS", "Other"];
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface PendingReview {
  entry: EvidenceEntry;
}

function asLocalDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the screenshot."));
    reader.readAsDataURL(file);
  });
}

function resetIntakeForm(
  setNote: (v: string) => void,
  setTranscript: (v: string) => void,
  setFile: (v: File | null) => void,
  setOccurredAt: (v: string) => void,
  setConsent: (v: boolean) => void,
) {
  setNote("");
  setTranscript("");
  setFile(null);
  setOccurredAt("");
  setConsent(false);
  const fileInput = document.getElementById("evidence-file") as HTMLInputElement | null;
  if (fileInput) fileInput.value = "";
}

export default function EvidencePage() {
  const { member, lang } = useEhitApp();
  const [passphrase, setPassphrase] = useState("");
  const [vault, setVault] = useState<VaultSession | null>(null);
  const [platform, setPlatform] = useState("Telegram");
  const [occurredAt, setOccurredAt] = useState("");
  const [note, setNote] = useState("");
  const [transcript, setTranscript] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [latestAdvice, setLatestAdvice] = useState<{ advice: string; steps: string[] } | null>(null);

  if (!member || member.role !== "member") {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Private evidence timeline</h1>
        <Typography.Text type="secondary" style={{ fontSize: 15 }}>
          Join the community to create a private timeline for screenshots and messages.
        </Typography.Text>
        <Link href="/community"><Button type="primary" size="large">Join the community</Button></Link>
      </div>
    );
  }

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      setVault(await unlockEvidenceVault(member.id, passphrase));
      setPassphrase("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open the vault.");
    } finally {
      setBusy(false);
    }
  };

  const analyzeEvidence = async () => {
    if (!vault) return;
    if (!consent) { setError("Read and accept the analysis disclosure first."); return; }
    if (!file && !transcript.trim()) { setError("Add a screenshot or message text."); return; }
    if (!occurredAt) { setError("Add the incident date and time."); return; }
    if (file && (file.size > MAX_FILE_BYTES || !["image/png", "image/jpeg", "image/webp"].includes(file.type))) {
      setError("Use a PNG, JPEG, or WebP screenshot up to 5 MB.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    setPendingReview(null);
    setLatestAdvice(null);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      form.append("text", transcript.trim());
      form.append("note", note.trim());
      form.append("language", lang);
      const analysis = await apiFetch<EvidenceAnalysis>("/evidence/analyze", { method: "POST", body: form, auth: true });
      const entry: EvidenceEntry = {
        ...analysis,
        id: crypto.randomUUID(),
        platform,
        occurred_at: new Date(occurredAt).toISOString(),
        captured_at: new Date().toISOString(),
        note: note.trim(),
        file_name: file?.name,
        file_type: file?.type,
        original_data_url: file ? await fileToDataUrl(file) : undefined,
      };

      const shouldSave = analysis.assessment.document_worthy !== false;
      if (!shouldSave) {
        setPendingReview({ entry });
        return;
      }

      const updated = { ...vault, entries: [entry, ...vault.entries] };
      await saveEvidenceVault(updated);
      setVault(updated);
      resetIntakeForm(setNote, setTranscript, setFile, setOccurredAt, setConsent);
      if (analysis.assessment.advice) {
        setLatestAdvice({
          advice: analysis.assessment.advice,
          steps: analysis.assessment.action_steps || [],
        });
      }
      setSuccess(
        analysis.ocr_status === "unavailable"
          ? "Saved using your transcription. OCR was unavailable."
          : "Evidence analyzed and saved in your device vault."
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not analyze or save this evidence.");
    } finally {
      setBusy(false);
    }
  };

  const savePendingAnyway = async () => {
    if (!vault || !pendingReview) return;
    setBusy(true);
    setError(null);
    try {
      const updated = { ...vault, entries: [pendingReview.entry, ...vault.entries] };
      await saveEvidenceVault(updated);
      setVault(updated);
      setPendingReview(null);
      resetIntakeForm(setNote, setTranscript, setFile, setOccurredAt, setConsent);
      setSuccess("Saved to your personal timeline log (excluded from incident reports unless harm indicators are present).");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this entry.");
    } finally {
      setBusy(false);
    }
  };

  const discardPending = () => {
    setPendingReview(null);
    resetIntakeForm(setNote, setTranscript, setFile, setOccurredAt, setConsent);
  };

  const deleteEntry = async (id: string) => {
    if (!vault || !window.confirm("Permanently remove this entry from this device?")) return;
    setBusy(true);
    try {
      const updated = { ...vault, entries: vault.entries.filter((item) => item.id !== id) };
      await saveEvidenceVault(updated);
      setVault(updated);
      setSuccess("Entry removed from this device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove the entry.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ehit-stack">
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Encrypted on this device</span>
          <h1 className="ehit-display ehit-display--page">
            <LockOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--clay)" }} />
            Private evidence timeline
          </h1>
          <Typography.Text type="secondary">
            Keep a dated local record of screenshots and messages.
          </Typography.Text>
        </div>
        <Space wrap size={8}>
          <Link href="/awareness"><Button>Safety guide</Button></Link>
          <Link href="/resources"><Button icon={<SafetyOutlined />}>Resources</Button></Link>
          {vault && <Button icon={<LockOutlined />} onClick={() => setVault(null)}>Lock vault</Button>}
        </Space>
      </div>

      {error && <Alert type="error" showIcon title={error} />}
      {success && <Alert type="success" showIcon title={success} />}

      {latestAdvice && (
        <div className="ehit-callout ehit-callout--sage" style={{ gap: 8 }}>
          <Typography.Text strong style={{ color: "var(--sage)", fontSize: 14.5 }}>
            Guidance for this entry
          </Typography.Text>
          <Typography.Text style={{ fontSize: 14.5 }}>{latestAdvice.advice}</Typography.Text>
          {latestAdvice.steps.length > 0 && (
            <ul style={{ paddingLeft: 18, display: "grid", gap: 4, margin: 0 }}>
              {latestAdvice.steps.map((step, i) => (
                <li key={i}><Typography.Text style={{ fontSize: 13.5 }}>{step}</Typography.Text></li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!vault ? (
        <Card title="Unlock or create your device vault">
          <Space orientation="vertical" size={12} style={{ width: "100%" }}>
            <Typography.Text type="secondary">
              Encrypted in this browser only — we cannot recover a forgotten passphrase, so keep a separate backup of originals.
            </Typography.Text>
            <Input.Password
              size="large"
              aria-label="Vault passphrase"
              placeholder="At least 8 characters"
              autoComplete="new-password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              onPressEnter={() => void unlock()}
            />
            <Button type="primary" size="large" loading={busy} onClick={() => void unlock()}>Unlock vault</Button>
          </Space>
        </Card>
      ) : (
        <>
          <Card title="Add an incident">
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                <div style={{ display: "grid", gap: 6 }}>
                  <Typography.Text strong>Platform</Typography.Text>
                  <Select value={platform} options={PLATFORMS.map((value) => ({ label: value, value }))} onChange={setPlatform} style={{ width: "100%" }} />
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  <label htmlFor="incident-time" style={{ fontWeight: 600, fontSize: 14 }}>When did it happen?</label>
                  <input
                    id="incident-time"
                    type="datetime-local"
                    value={occurredAt}
                    onChange={(event) => setOccurredAt(event.target.value)}
                    className="evidence-input-native"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <Typography.Text strong>Private note: what happened, who sent it, or pattern context</Typography.Text>
                <Input.TextArea rows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional context — e.g. if a polite greeting came from a fake account after blocking someone" />
              </div>

              <div className="evidence-file-wrap">
                <label htmlFor="evidence-file" style={{ fontWeight: 600, fontSize: 14 }}>
                  Screenshot (PNG, JPEG, WebP; 5 MB max)
                </label>
                <input id="evidence-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0] || null)} />
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <Typography.Text strong>Message text or corrected screenshot transcription</Typography.Text>
                <Input.TextArea rows={4} maxLength={10000} value={transcript} onChange={(event) => setTranscript(event.target.value)} placeholder="Paste the message or correct OCR text here. If OCR fails, enter a manual transcription." />
              </div>

              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                Analysis disclosure: screenshots/text go temporarily to Ehit&apos;s API for OCR and safety labels and are never stored on the server (Gemini receives redacted text only).
              </Typography.Text>

              <Checkbox checked={consent} onChange={(event) => setConsent(event.target.checked)}>
                I understand and want to analyze this evidence.
              </Checkbox>
              <Button type="primary" size="large" block loading={busy} onClick={() => void analyzeEvidence()}>
                Analyze and save to timeline
              </Button>
            </div>
          </Card>

          {pendingReview && (
            <Card
              style={{ borderColor: "var(--sage-border)", background: "var(--bg-sage)" }}
              title={
                pendingReview.entry.assessment.verdict === "needs_context"
                  ? "Needs more context — not saved yet"
                  : "No abuse detected — does not need to be documented"
              }
              extra={<Tag style={{ margin: 0 }}>{pendingReview.entry.assessment.model_used}</Tag>}
            >
              <div style={{ display: "grid", gap: 12 }}>
                <Typography.Text strong style={{ fontSize: 14.5 }}>
                  {pendingReview.entry.assessment.reason}
                </Typography.Text>
                {pendingReview.entry.assessment.advice && (
                  <Typography.Text style={{ fontSize: 14.5, lineHeight: 1.6 }}>
                    {pendingReview.entry.assessment.advice}
                  </Typography.Text>
                )}
                {pendingReview.entry.assessment.action_steps && pendingReview.entry.assessment.action_steps.length > 0 && (
                  <ul style={{ paddingLeft: 18, display: "grid", gap: 4, margin: 0 }}>
                    {pendingReview.entry.assessment.action_steps.map((step, idx) => (
                      <li key={idx}><Typography.Text style={{ fontSize: 13.5 }}>{step}</Typography.Text></li>
                    ))}
                  </ul>
                )}
                <Space wrap size={10}>
                  <Button type="primary" onClick={discardPending}>
                    Clear draft (skip saving)
                  </Button>
                  <Button loading={busy} onClick={() => void savePendingAnyway()}>
                    Save to log anyway (not for report)
                  </Button>
                </Space>
              </div>
            </Card>
          )}

          <div className="ehit-section-head">
            <h2 className="ehit-display ehit-display--section">Timeline ({vault.entries.length})</h2>
          </div>

          {vault.entries.length === 0 ? (
            <Card><Typography.Text type="secondary">No incidents saved yet. Add one above to start a dated timeline.</Typography.Text></Card>
          ) : (
            <div className="evidence-timeline">
              {[...vault.entries].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map((entry) => {
                const isNonAbusive =
                  entry.assessment.document_worthy === false ||
                  (entry.assessment.categories.includes("non_abusive") && entry.assessment.categories.length === 1);
                return (
                  <div key={entry.id} className="evidence-item">
                    <Card title={`${entry.platform} · ${asLocalDateTime(entry.occurred_at)}`}>
                      <div style={{ display: "grid", gap: 12 }}>
                        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                          Recorded {asLocalDateTime(entry.captured_at)} · SHA-256 of {entry.hash_source === "original_file" ? "original screenshot" : "submitted text"}:{" "}
                          <code className="evidence-hash">{entry.file_sha256}</code>
                        </Typography.Text>
                        {entry.note && <Typography.Text style={{ fontSize: 15 }}>{entry.note}</Typography.Text>}
                        <Space wrap size={6}>
                          {isNonAbusive ? (
                            <Tag style={{ margin: 0 }}>Non-abusive log · Excluded from reports</Tag>
                          ) : (
                            <Tag color="purple" style={{ margin: 0 }}>{entry.assessment.severity} severity</Tag>
                          )}
                          {entry.assessment.crisis_signals.map((signal) => <Tag key={signal} style={{ margin: 0 }}>{signal}</Tag>)}
                          {entry.assessment.categories.filter((c) => c !== "non_abusive").map((category) => (
                            <Tag key={category} style={{ margin: 0 }}>{category}</Tag>
                          ))}
                        </Space>
                        {entry.assessment.advice && (
                          <div className="ehit-callout ehit-callout--sage">
                            <Typography.Text strong style={{ fontSize: 13, color: "var(--sage)" }}>AI Advice</Typography.Text>
                            <Typography.Text style={{ fontSize: 13.5 }}>{entry.assessment.advice}</Typography.Text>
                          </div>
                        )}
                        {entry.pii_types.length > 0 && (
                          <Alert type="warning" showIcon title="Identifying details found" description={`Keep these private before sharing: ${entry.pii_types.join(", ")}.`} />
                        )}
                        <details className="evidence-details">
                          <summary>Show redacted transcript and guidance</summary>
                          <Typography.Paragraph style={{ whiteSpace: "pre-wrap", marginTop: 10 }}>{entry.redacted_text}</Typography.Paragraph>
                          {entry.guidance && (
                            <div style={{ display: "grid", gap: 6 }}>
                              <Typography.Text strong>{entry.guidance.title}</Typography.Text>
                              <ol style={{ paddingLeft: 18, display: "grid", gap: 4 }}>
                                {entry.guidance.steps.map((step, index) => <li key={index}>{step}</li>)}
                              </ol>
                            </div>
                          )}
                        </details>
                        <details className="evidence-details">
                          <summary>Show original transcript (private)</summary>
                          <Typography.Paragraph style={{ whiteSpace: "pre-wrap", marginTop: 10 }}>{entry.extracted_text}</Typography.Paragraph>
                        </details>
                        {entry.ocr_status !== "not_requested" && (
                          <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                            OCR: {entry.ocr_status}; text used: {entry.transcript_source}
                          </Typography.Text>
                        )}
                        <Space wrap size={10}>
                          {entry.original_data_url && (
                            <a href={entry.original_data_url} download={entry.file_name || "evidence-image"}>
                              <Button>Download original screenshot</Button>
                            </a>
                          )}
                          <Button danger size="small" disabled={busy} onClick={() => void deleteEntry(entry.id)}>
                            Delete entry
                          </Button>
                        </Space>
                      </div>
                    </Card>
                  </div>
                );
              })}
            </div>
          )}

          {vault.entries.length > 0 && <IncidentExport entries={vault.entries} lang={lang} />}
        </>
      )}
    </div>
  );
}
