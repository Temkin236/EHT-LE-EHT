"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Checkbox, Input, Select, Space, Typography } from "antd";
import Link from "next/link";
import { API_BASE_URL, SESSION_EXPIRED_EVENT, apiFetch, getErrorMessage, refreshAccessToken } from "@/src/lib/api";
import type { EvidenceEntry } from "@/src/lib/evidence-vault";
import type { LanguageCode } from "@/src/lib/i18n";
import { clearSessionOnly, getStoredToken } from "@/src/lib/storage";

type CaseCategory = "blackmail" | "stalking" | "ncii" | "rights_and_privacy";
type HelperCategory = "blackmail" | "stalking" | "ncii" | "legal_aid" | "counseling" | "workplace";

interface ConsultationResult { id: string; status: string; shared_note: string }

function displayTime(value: string): string { return new Date(value).toLocaleString(); }

function complaintTemplate(summary: string, actions: string): string {
  return [
    "To whom it may concern,",
    "I am asking for guidance about the online incidents summarized below. I have preserved the original messages or screenshots separately and can decide what to share after discussing confidentiality.",
    `My account: ${summary.trim() || "[Describe what happened in your own words.]"}`,
    actions.trim() ? `Steps I have already taken: ${actions.trim()}` : "Steps I have already taken: [Add if relevant.]",
    "Please review this account, advise me on safe next steps, and tell me what information you need. I would like to discuss how my privacy will be protected before sharing more evidence.",
    "This is a draft for my review. It has not been submitted.",
  ].join("\n\n");
}

export function IncidentExport({ entries, lang }: { entries: EvidenceEntry[]; lang: LanguageCode }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [summary, setSummary] = useState("");
  const [actions, setActions] = useState("");
  const [category, setCategory] = useState<CaseCategory>("rights_and_privacy");
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const [includeComplaint, setIncludeComplaint] = useState(false);
  const [complaint, setComplaint] = useState("");
  const [exportConsent, setExportConsent] = useState(false);
  const [helperCategory, setHelperCategory] = useState<HelperCategory>("legal_aid");
  const [helperConsent, setHelperConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selected = entries.filter((entry) => selectedIds.includes(entry.id)).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const helperPreview = selected.map((entry) => `${displayTime(entry.occurred_at)} on ${entry.platform}: ${entry.redacted_text}`).join("\n\n").slice(0, 1500);
  const guide = selected.find((entry) => entry.guidance)?.guidance;

  const toggleEntry = (id: string, checked: boolean) => {
    setSelectedIds((current) => checked ? [...current, id] : current.filter((item) => item !== id));
    setExportConsent(false);
    setHelperConsent(false);
  };

  const exportPdf = async () => {
    if (!selected.length || !summary.trim() || !exportConsent) {
      setError("Select at least one entry, write a summary, and confirm the PDF disclosure.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const token = getStoredToken();
      if (!token) throw new Error("Sign in again before exporting.");
      const sendReportRequest = (bearer: string) =>
        fetch(`${API_BASE_URL}/evidence/report.pdf`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
          body: JSON.stringify({
            summary: summary.trim(),
            actions_taken: actions.trim(),
            case_category: category,
            transcript_mode: includeOriginal ? "original" : "redacted",
            complaint_draft: includeComplaint ? complaint.trim() : "",
            entries: selected.map((entry) => ({
              platform: entry.platform,
              occurred_at: entry.occurred_at,
              captured_at: entry.captured_at,
              note: entry.note,
              file_name: entry.file_name || "",
              file_sha256: entry.file_sha256,
              hash_source: entry.hash_source,
              transcript: includeOriginal ? entry.extracted_text : entry.redacted_text,
              categories: entry.assessment.categories,
              crisis_signals: entry.assessment.crisis_signals,
              severity: entry.assessment.severity,
            })),
          }),
        });
      let response: Response;
      try {
        response = await sendReportRequest(token);
        if (response.status === 401) {
          const renewed = await refreshAccessToken();
          if (renewed) {
            response = await sendReportRequest(renewed);
          }
        }
      } catch {
        throw new Error("Cannot reach the server right now. Check your connection and try again.");
      }
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        const msg =
          typeof detail.detail === "string" && detail.detail.trim()
            ? detail.detail
            : `PDF export failed (${response.status}).`;
        if (response.status === 401 && typeof window !== "undefined") {
          clearSessionOnly();
          window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: msg }));
        }
        throw new Error(msg);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "ehit-incident-report.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setSuccess("Report downloaded. Review it before sharing.");
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not export the report."));
    } finally {
      setBusy(false);
    }
  };

  const requestHelper = async () => {
    if (!selected.length || !helperConsent) {
      setError("Select an entry and explicitly agree to share the redacted preview.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await apiFetch<ConsultationResult>("/consultations", {
        method: "POST", auth: true,
        body: JSON.stringify({ category: helperCategory, preferred_language: lang, shared_note: helperPreview, opt_in_confirmed: true }),
      });
      setHelperConsent(false);
      setSuccess(`Helper request ${result.id} created. Only the preview shown below was shared.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request a helper.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Card title="Prepare a report from your timeline">
        <Space orientation="vertical" size={12} style={{ width: "100%" }}>
          <Typography.Text>Choose exactly which incidents to include. The report lists dates, notes, selected transcripts, and hashes. Original screenshots stay in your device vault.</Typography.Text>
          {entries.map((entry) => <Checkbox key={entry.id} checked={selectedIds.includes(entry.id)} onChange={(event) => toggleEntry(entry.id, event.target.checked)}>{entry.platform} - {displayTime(entry.occurred_at)}</Checkbox>)}
          <Typography.Text strong>Incident summary in your own words</Typography.Text>
          <Input.TextArea rows={3} maxLength={2000} value={summary} onChange={(event) => { setSummary(event.target.value); setExportConsent(false); }} placeholder="What happened across these incidents? Review this before exporting." />
          <Typography.Text strong>Actions you took (optional)</Typography.Text>
          <Input.TextArea rows={2} maxLength={2000} value={actions} onChange={(event) => { setActions(event.target.value); setExportConsent(false); }} placeholder="For example: saved messages, changed a password, contacted a service." />
          <Typography.Text>Guidance topic for the report</Typography.Text>
          <Select value={category} onChange={(value) => { setCategory(value); setExportConsent(false); }} options={[
            { value: "rights_and_privacy", label: "Rights and privacy" },
            { value: "blackmail", label: "Blackmail" },
            { value: "stalking", label: "Stalking" },
            { value: "ncii", label: "Non-consensual content sharing" },
          ]} style={{ width: "100%" }} />
          <Checkbox checked={includeOriginal} onChange={(event) => { setIncludeOriginal(event.target.checked); setExportConsent(false); }}>Include original transcripts instead of redacted versions</Checkbox>
          {includeOriginal && <Alert type="warning" showIcon title="Original text may identify people" description="Only select this if you intend to share the resulting PDF privately with a trusted recipient." />}
          <Checkbox checked={includeComplaint} onChange={(event) => { setIncludeComplaint(event.target.checked); setExportConsent(false); if (event.target.checked && !complaint) setComplaint(complaintTemplate(summary, actions)); }}>Include an editable complaint draft</Checkbox>
          {includeComplaint && <Input.TextArea rows={9} maxLength={4000} value={complaint} onChange={(event) => { setComplaint(event.target.value); setExportConsent(false); }} aria-label="Editable complaint draft" />}
          <Alert type="info" showIcon title="Private export disclosure" description="Selected text, dates, hashes, notes, and your report wording are sent temporarily to Ehit's API to create the PDF. The API does not save them or your PDF. This does not file a complaint or prove that evidence is authentic." />
          <Checkbox checked={exportConsent} onChange={(event) => setExportConsent(event.target.checked)}>I reviewed the selected details and want to generate this PDF.</Checkbox>
          <Button type="primary" loading={busy} onClick={() => void exportPdf()}>Download incident-report PDF</Button>
        </Space>
      </Card>

      <Card title="Guidance and a human helper">
        <Space orientation="vertical" size={12} style={{ width: "100%" }}>
          {guide && <><Typography.Text strong>{guide.title}</Typography.Text>{guide.steps.slice(0, 3).map((step, index) => <Typography.Text key={index}>{index + 1}. {step}</Typography.Text>)}</>}
          <Link href="/resources"><Button>Online safety steps and support contacts</Button></Link>
          <Typography.Text>Choose a helper request category. A helper receives only the preview below after you opt in. Original screenshots and full transcripts remain in your vault.</Typography.Text>
          <Select value={helperCategory} onChange={setHelperCategory} options={[
            { value: "legal_aid", label: "Legal aid" }, { value: "counseling", label: "Counseling" },
            { value: "blackmail", label: "Blackmail" }, { value: "stalking", label: "Stalking" },
            { value: "ncii", label: "Non-consensual content sharing" }, { value: "workplace", label: "Workplace" },
          ]} style={{ width: "100%" }} />
          <Typography.Text strong>Exactly what will be shared</Typography.Text>
          <Input.TextArea rows={5} value={helperPreview} readOnly aria-label="Redacted helper sharing preview" />
          <Checkbox checked={helperConsent} onChange={(event) => setHelperConsent(event.target.checked)}>I choose to share this redacted preview with a helper.</Checkbox>
          <Button loading={busy} onClick={() => void requestHelper()}>Request a helper</Button>
        </Space>
      </Card>
      {error && <Alert type="error" showIcon title={error} />}
      {success && <Alert type="success" showIcon title={success} />}
    </Space>
  );
}
