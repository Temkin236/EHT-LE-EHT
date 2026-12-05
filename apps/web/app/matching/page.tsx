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
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      {contextHolder}
      <Space wrap>
        <Typography.Title level={3} style={{ margin: 0 }}>
          <CompassOutlined /> Circle Matching & Suggestions
        </Typography.Title>
        <Tag color="purple">AI-Assisted (PII-Scrubbed)</Tag>
      </Space>

      <Alert
        type="info"
        showIcon
        title="Opt-In Private Matching (FR-7.1, FR-7.2)"
        description="Describe what you are dealing with without naming yourself or anyone else. Our classifier strips identifying details first and matches you with relevant support circles and safe steps."
      />

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography.Text strong>Enable Anonymous Circle Suggestions</Typography.Text>
          <Switch checked={optedIn} onChange={setOptedIn} />
        </div>
      </Card>

      {!optedIn ? (
        <Card><Typography.Text type="secondary">You have opted out of matching suggestions.</Typography.Text></Card>
      ) : !member ? (
        <Card>
          <Space orientation="vertical" size={10}>
            <Typography.Text>Join anonymously first to get personalized circle matching and join topic spaces.</Typography.Text>
            <Link href="/onboarding"><Button type="primary">Join Anonymously</Button></Link>
          </Space>
        </Card>
      ) : (
        <>
          <Card title="Tell us briefly what support you are looking for">
            <Space orientation="vertical" size={10} style={{ width: "100%" }}>
              <Input.TextArea
                rows={3}
                value={situation}
                onChange={(e) => setSituation(e.target.value)}
                placeholder="e.g. Someone on Telegram is threatening to share my photos, or I need legal guidance on workplace harassment..."
              />
              <Button type="primary" icon={<SendOutlined />} loading={loading} onClick={() => void findMatches()}>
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
            <Space orientation="vertical" size={12} style={{ width: "100%" }}>
              {result.pii_warnings.length > 0 && (
                <Alert type="warning" showIcon title="Personal details detected and stripped before analysis" description={result.pii_warnings.join(" ")} />
              )}

              <Card title="Matched Support Circles" extra={<Tag>{result.model_used}</Tag>}>
                <Space orientation="vertical" size={12} style={{ width: "100%" }}>
                  {result.suggested_circles.map((c) => (
                    <Card key={c.id} size="small" style={{ borderRadius: 12 }}>
                      <Space orientation="vertical" size={6} style={{ width: "100%" }}>
                        <Space wrap>
                          <Typography.Text strong>{c.title}</Typography.Text>
                          {c.is_helper_hosted && (
                            <Tag color="green" icon={<SafetyCertificateOutlined />}>Helper Hosted</Tag>
                          )}
                        </Space>
                        <Typography.Text type="secondary">{c.description}</Typography.Text>
                        {c.reason && <Typography.Text style={{ fontSize: 13 }}>Why it matches: {c.reason}</Typography.Text>}
                        <Space wrap>
                          {c.is_joined ? (
                            <Link href={`/circles/${c.id}`}><Button type="primary" size="small">Open Circle</Button></Link>
                          ) : (
                            <Button type="primary" ghost size="small" icon={<PlusOutlined />} onClick={() => void joinCircle(c.id)}>
                              Join Circle
                            </Button>
                          )}
                        </Space>
                      </Space>
                    </Card>
                  ))}
                </Space>
              </Card>

              {result.safe_suggestions.length > 0 && (
                <Card title="Suggested Next Safe Steps">
                  <Space orientation="vertical" size={6} style={{ width: "100%" }}>
                    {result.safe_suggestions.map((step, i) => (
                      <Typography.Text key={i}>{i + 1}. {step}</Typography.Text>
                    ))}
                  </Space>
                </Card>
              )}
            </Space>
          )}
        </>
      )}
    </Space>
  );
}
