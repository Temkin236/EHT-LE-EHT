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

  if (!member || member.role !== "member") {
    return (
      <Card>
        <Space orientation="vertical" size={12} style={{ width: "100%" }}>
          <Typography.Title level={3}>Private evidence timeline</Typography.Title>
          <Typography.Text>Join the community to create a private timeline for screenshots and messages.</Typography.Text>
          <Link href="/community"><Button type="primary">Join the community</Button></Link>
        </Space>
      </Card>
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

  const analyzeAndSave = async () => {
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
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      form.append("text", transcript.trim());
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
      const updated = { ...vault, entries: [entry, ...vault.entries] };
      await saveEvidenceVault(updated);
      setVault(updated);
      setNote("");
      setTranscript("");
      setFile(null);
      setOccurredAt("");
      setConsent(false);
      const fileInput = document.getElementById("evidence-file") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      setSuccess(analysis.ocr_status === "unavailable" ? "Saved using your transcription. OCR was unavailable." : "Evidence analyzed and saved in your device vault.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not analyze or save this evidence.");
    } finally {
      setBusy(false);
    }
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
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Card>
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Typography.Title level={3} style={{ margin: 0 }}><LockOutlined /> Private evidence timeline</Typography.Title>
          <Typography.Text>Keep a dated record of online harassment, blackmail, stalking, or content sharing. Your saved screenshots and text are encrypted on this device.</Typography.Text>
          <Space wrap>
            <Link href="/awareness"><Button>Safety guide</Button></Link>
            <Link href="/resources"><Button icon={<SafetyOutlined />}>Support resources</Button></Link>
            {vault && <Button onClick={() => setVault(null)}>Lock vault</Button>}
          </Space>
        </Space>
      </Card>

      {error && <Alert type="error" showIcon title={error} />}
      {success && <Alert type="success" showIcon title={success} />}

      {!vault ? (
        <Card title="Unlock or create your device vault">
          <Space orientation="vertical" size={12} style={{ width: "100%" }}>
            <Alert type="info" showIcon title="Choose a passphrase you can remember" description="The vault is encrypted in this browser. If you lose your passphrase, clear browser data, or change devices, we cannot restore these entries. Keep a separate secure backup of original evidence." />
            <Input.Password aria-label="Vault passphrase" placeholder="At least 8 characters" autoComplete="new-password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} onPressEnter={() => void unlock()} />
            <Button type="primary" loading={busy} onClick={() => void unlock()}>Unlock vault</Button>
          </Space>
        </Card>
      ) : (
        <>
          <Card title="Add an incident">
            <Space orientation="vertical" size={12} style={{ width: "100%" }}>
              <Typography.Text>Platform</Typography.Text>
              <Select value={platform} options={PLATFORMS.map((value) => ({ label: value, value }))} onChange={setPlatform} style={{ width: "100%" }} />
              <label htmlFor="incident-time">When did it happen?</label>
              <input id="incident-time" type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} style={{ padding: 10, border: "1px solid #ccc", borderRadius: 6, width: "100%" }} />
              <Typography.Text>Private note: what happened, who saw it, and what you did</Typography.Text>
              <Input.TextArea rows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="A short private account of this incident" />
              <label htmlFor="evidence-file">Screenshot (PNG, JPEG, WebP; 5 MB max)</label>
              <input id="evidence-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0] || null)} />
              <Typography.Text>Message text or corrected screenshot transcription</Typography.Text>
              <Input.TextArea rows={4} maxLength={10000} value={transcript} onChange={(event) => setTranscript(event.target.value)} placeholder="Paste the message or correct OCR text here. If OCR fails, enter a manual transcription." />
              <Alert type="info" showIcon title="Analysis disclosure" description="When you analyze, the screenshot and/or text is sent to Ehit's API for temporary OCR and safety classification. The API does not save it. If Gemini is configured, a redacted version of text may be sent to Gemini. The original and results are saved only in this encrypted browser vault." />
              <Checkbox checked={consent} onChange={(event) => setConsent(event.target.checked)}>I understand and want to analyze this evidence.</Checkbox>
              <Button type="primary" block loading={busy} onClick={() => void analyzeAndSave()}>Analyze and save to timeline</Button>
            </Space>
          </Card>

          <Typography.Title level={4} style={{ margin: 0 }}>Timeline ({vault.entries.length})</Typography.Title>
          {vault.entries.length === 0 && <Card><Typography.Text type="secondary">No incidents saved yet. Add one above to start a dated timeline.</Typography.Text></Card>}
          {[...vault.entries].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map((entry) => (
            <Card key={entry.id} title={`${entry.platform} · ${asLocalDateTime(entry.occurred_at)}`}>
              <Space orientation="vertical" size={8} style={{ width: "100%" }}>
                <Typography.Text type="secondary">Recorded {asLocalDateTime(entry.captured_at)} · SHA-256 of {entry.hash_source === "original_file" ? "original screenshot" : "submitted text"}: <code style={{ overflowWrap: "anywhere" }}>{entry.file_sha256}</code></Typography.Text>
                {entry.note && <Typography.Text>{entry.note}</Typography.Text>}
                <Space wrap><Tag color="purple">{entry.assessment.severity} severity</Tag>{entry.assessment.crisis_signals.map((signal) => <Tag key={signal}>{signal}</Tag>)}{entry.assessment.categories.map((category) => <Tag key={category}>{category}</Tag>)}</Space>
                {entry.pii_types.length > 0 && <Alert type="warning" showIcon title="Identifying details found" description={`Keep these private before sharing: ${entry.pii_types.join(", ")}.`} />}
                <details><summary>Show redacted transcript and guidance</summary><Typography.Paragraph style={{ whiteSpace: "pre-wrap", marginTop: 10 }}>{entry.redacted_text}</Typography.Paragraph>{entry.guidance && <><Typography.Text strong>{entry.guidance.title}</Typography.Text><ol>{entry.guidance.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></>}</details>
                <details><summary>Show original transcript (private)</summary><Typography.Paragraph style={{ whiteSpace: "pre-wrap", marginTop: 10 }}>{entry.extracted_text}</Typography.Paragraph></details>
                {entry.original_data_url && <a href={entry.original_data_url} download={entry.file_name || "evidence-image"}><Button>Download original screenshot</Button></a>}
                {entry.ocr_status !== "not_requested" && <Typography.Text type="secondary">OCR: {entry.ocr_status}; text used: {entry.transcript_source}</Typography.Text>}
                <Button danger size="small" disabled={busy} onClick={() => void deleteEntry(entry.id)}>Delete entry</Button>
              </Space>
            </Card>
          ))}
          {vault.entries.length > 0 && <IncidentExport entries={vault.entries} lang={lang} />}
        </>
      )}
    </Space>
  );
}
