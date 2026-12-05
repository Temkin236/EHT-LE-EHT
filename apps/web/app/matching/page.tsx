"use client";

import React, { useState } from "react";
import { Alert, Button, Card, Input, Space, Switch, Tag, Typography, message } from "antd";
import { CompassOutlined, PlusOutlined, SafetyCertificateOutlined, SendOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface SuggestedCircle {
  id: string;
  slug: string;
  topic: string;
  title: string;
  description: string;
  is_helper_hosted: boolean;
  is_joined: boolean;
  reason: string;
}

interface MatchResult {
  language: string;
  categories: string[];
  crisis_signals: string[];
  severity: string;
  model_used: string;
  suggested_circles: SuggestedCircle[];
  safe_suggestions: string[];
  pii_warnings: string[];
}

export default function MatchingPage() {
  const { lang, member } = useEhitApp();
  const [optedIn, setOptedIn] = useState(true);
  const [situation, setSituation] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const findMatches = async () => {
    if (!situation.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MatchResult>("/circles/match", {
        method: "POST",
        auth: true,
        body: JSON.stringify({ situation: situation.trim(), language: lang }),
      });
      setResult(data);
    } catch (err) {
      const text = getErrorMessage(err, "Could not match circles right now.");
      setError(text);
      msgApi.error(text);
    } finally {
      setLoading(false);
    }
  };

  const joinCircle = async (circleId: string) => {
    try {
      await apiFetch(`/circles/${circleId}/join`, { method: "POST", auth: true });
      setResult((prev) =>
        prev
          ? {
              ...prev,
              suggested_circles: prev.suggested_circles.map((c) =>
                c.id === circleId ? { ...c, is_joined: true } : c
              ),
            }
          : prev
      );
      msgApi.success("Joined circle.");
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not join circle."));
    }
  };

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <Space wrap size={8}>
            <span className="ehit-eyebrow">Opt-in matching</span>
            <Tag color="purple" style={{ margin: 0 }}>AI-Assisted (PII-Scrubbed)</Tag>
          </Space>
          <h1 className="ehit-display ehit-display--page">
            <CompassOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--sage)" }} />
            Circle Matching & Suggestions
          </h1>
          <Typography.Text type="secondary">
            Describe what you are dealing with anonymously; personal identifiers are scrubbed before matching.
          </Typography.Text>
        </div>
      </div>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <Typography.Text strong>Enable Anonymous Circle Suggestions</Typography.Text>
          <Switch checked={optedIn} onChange={setOptedIn} />
        </div>
      </Card>

      {!optedIn ? (
        <Card><Typography.Text type="secondary">You have opted out of matching suggestions.</Typography.Text></Card>
      ) : !member ? (
        <Card>
          <Space orientation="vertical" size={12}>
            <Typography.Text>Join anonymously first to get personalized circle matching and join topic spaces.</Typography.Text>
            <Link href="/onboarding"><Button type="primary" size="large">Join Anonymously</Button></Link>
          </Space>
        </Card>
      ) : (
        <>
          <Card title="Tell us briefly what support you are looking for">
            <Space orientation="vertical" size={12} style={{ width: "100%" }}>
              <Input.TextArea
                rows={3}
                value={situation}
                onChange={(e) => setSituation(e.target.value)}
                placeholder="e.g. Someone on Telegram is threatening to share my photos, or I need legal guidance on workplace harassment..."
              />
              <Button type="primary" size="large" icon={<SendOutlined />} loading={loading} onClick={() => void findMatches()}>
                Analyze & Match Circles
              </Button>
              {error && (
                <Alert
                  type="error"
                  showIcon
                  closable
                  onClose={() => setError(null)}
                  title="Matching unavailable"
                  description={error}
                />
              )}
            </Space>
          </Card>

          {result && (
            <div className="ehit-stack">
              {result.pii_warnings.length > 0 && (
                <Alert type="warning" showIcon title="Personal details detected and stripped before analysis" description={result.pii_warnings.join(" ")} />
              )}

              <Card title="Matched Support Circles" extra={<Tag style={{ margin: 0 }}>{result.model_used}</Tag>}>
                <div className="ehit-card-grid">
                  {result.suggested_circles.map((c) => (
                    <div key={c.id} className="ehit-surface" style={{ padding: 18, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
                      <div style={{ display: "grid", gap: 6 }}>
                        <Space wrap size={6}>
                          <Typography.Text strong style={{ fontSize: 15.5 }}>{c.title}</Typography.Text>
                          {c.is_helper_hosted && (
                            <Tag color="green" icon={<SafetyCertificateOutlined />} style={{ margin: 0 }}>Helper Hosted</Tag>
                          )}
                        </Space>
                        <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>{c.description}</Typography.Text>
                        {c.reason && <Typography.Text style={{ fontSize: 13, color: "var(--plum-deep)" }}>Why it matches: {c.reason}</Typography.Text>}
                      </div>
                      <div>
                        {c.is_joined ? (
                          <Link href={`/circles/${c.id}`}><Button type="primary" size="small">Open Circle</Button></Link>
                        ) : (
                          <Button type="primary" ghost size="small" icon={<PlusOutlined />} onClick={() => void joinCircle(c.id)}>
                            Join Circle
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {result.safe_suggestions.length > 0 && (
                <Card title="Suggested Next Safe Steps">
                  <div className="ehit-ledger">
                    {result.safe_suggestions.map((step, i) => (
                      <div key={i} className="ehit-ledger-row">
                        <span className="ehit-ledger-num">0{i + 1}</span>
                        <Typography.Text style={{ fontSize: 14.5 }}>{step}</Typography.Text>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
