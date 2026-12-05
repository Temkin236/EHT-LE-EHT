"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Progress, Space, Statistic, Tag, Typography, message } from "antd";
import { BarChartOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface TrendCell {
  event_date: string;
  abuse_type: string;
  language: string;
  region_band: string;
  event_count: number;
  distinct_members: number;
}

interface TrendsResponse {
  min_group_size: number;
  suppressed_cells: number;
  cells: TrendCell[];
}

export default function PartnerDashboardPage() {
  const { member } = useEhitApp();
  const [trends, setTrends] = useState<TrendsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const loadTrends = useCallback(async () => {
    if (!member) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<TrendsResponse>("/analytics/trends", { auth: true });
      setTrends(data);
    } catch (err) {
      const text = getErrorMessage(err, "Could not load partner analytics.");
      setLoadError(text);
      msgApi.error(text);
    } finally {
      setLoading(false);
    }
  }, [member, msgApi]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadTrends();
    });
    return () => {
      active = false;
    };
  }, [loadTrends]);

  if (!member || !["partner_analyst", "admin"].includes(member.role)) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 540 }}>
        <h1 className="ehit-display ehit-display--page">Partner Anonymized Dashboard</h1>
        <Typography.Text type="secondary">Sign in as a Partner Analyst (e.g. Partner-UNW) to view aggregated trends.</Typography.Text>
        <div>
          <Link href="/staff"><Button type="primary" size="large">Staff Sign-In</Button></Link>
        </div>
      </div>
    );
  }

  const maxEvents = Math.max(1, ...(trends?.cells.map((c) => c.event_count) || [1]));

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Aggregated reporting</span>
          <h1 className="ehit-display ehit-display--page">
            <BarChartOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Partner Anonymized Insights
          </h1>
        </div>
        <Tag color="purple" style={{ margin: 0 }}>K-Anonymity Minimum: {trends?.min_group_size ?? 10} members</Tag>
      </div>

      <div className="ehit-callout ehit-callout--sage">
        <Typography.Text strong style={{ fontSize: 13.5, color: "var(--sage)" }}>
          Privacy Guarantee (FR-8.1–8.3, FR-11.8)
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>
          This dashboard exposes aggregated counts by abuse type, language, and region band only. Cells with fewer than 10 distinct members are suppressed, and handles or posts are never shown.
        </Typography.Text>
      </div>

      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Could not load partner analytics"
          description={loadError}
          action={
            <Button size="small" type="primary" loading={loading} onClick={() => void loadTrends()}>
              Try again
            </Button>
          }
        />
      )}

      {trends && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <Card><Statistic title="Published Trend Cells" value={trends.cells.length} /></Card>
          <Card><Statistic title="Suppressed Small Cells (<10)" value={trends.suppressed_cells} /></Card>
          <Card>
            <Statistic
              title="Total Aggregated Events"
              value={trends.cells.reduce((acc, c) => acc + c.event_count, 0)}
            />
          </Card>
        </div>
      )}

      <Card title="Trend Breakdown (Abuse Type · Language · Region Band)">
        <div style={{ display: "grid", gap: 16 }}>
          {trends?.cells.map((cell, idx) => (
            <div key={idx}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                <Space wrap size={6}>
                  <Tag color="purple" style={{ margin: 0 }}>{cell.abuse_type}</Tag>
                  <Tag style={{ margin: 0 }}>{cell.language}</Tag>
                  <Tag color="green" style={{ margin: 0 }}>{cell.region_band}</Tag>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>{cell.event_date}</Typography.Text>
                </Space>
                <Typography.Text strong>
                  {cell.event_count} events ({cell.distinct_members} members)
                </Typography.Text>
              </div>
              <Progress percent={Math.round((cell.event_count / maxEvents) * 100)} showInfo={false} strokeColor="var(--plum)" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
