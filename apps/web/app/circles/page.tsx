"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button, Space, Tag, Typography, message } from "antd";
import { ArrowRightOutlined, PlusOutlined, ReloadOutlined, SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface CircleItem {
  id: string;
  slug: string;
  topic: string;
  titles: Record<string, string>;
  descriptions: Record<string, string>;
  is_helper_hosted: boolean;
  is_joined: boolean;
  post_count: number;
}

export default function CirclesPage() {
  const { lang, member } = useEhitApp();
  const [circles, setCircles] = useState<CircleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [msgApi, contextHolder] = message.useMessage();

  const loadCircles = useCallback(async () => {
    if (!member) return;
    setLoading(true);
    try {
      const data = await apiFetch<CircleItem[]>("/circles", { auth: true });
      setCircles(data);
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Could not load circles.");
    } finally {
      setLoading(false);
    }
  }, [member, msgApi]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadCircles();
    });
    return () => {
      active = false;
    };
  }, [loadCircles]);

  const joinCircle = async (id: string) => {
    try {
      await apiFetch(`/circles/${id}/join`, { method: "POST", auth: true });
      msgApi.success("Joined circle.");
      loadCircles();
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Could not join circle.");
    }
  };

  if (!member) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Anonymous Circles</h1>
        <Typography.Text type="secondary" style={{ fontSize: 15 }}>
          To keep circles women-only and safe from harassment, please complete quick sandbox or partner-vouch verification first.
        </Typography.Text>
        <Space wrap size={10}>
          <Link href="/onboarding">
            <Button type="primary" size="large">Verify & Join Anonymously</Button>
          </Link>
          <Link href="/resources">
            <Button size="large">Support resources (no sign-up)</Button>
          </Link>
        </Space>
      </div>
    );
  }

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Women-only spaces</span>
          <h1 className="ehit-display ehit-display--page">
            <TeamOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--plum)" }} />
            Topic Circles
          </h1>
          <Typography.Text type="secondary">
            Text-only discussions checked after removing personal identifiers.
          </Typography.Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={loadCircles} loading={loading}>
          Refresh
        </Button>
      </div>

      <div className="ehit-card-grid">
        {circles.map((c) => {
          const title = c.titles[lang] || c.titles.en || c.slug;
          const desc = c.descriptions[lang] || c.descriptions.en || "";
          return (
            <div key={c.id} className="ehit-surface" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
              <div style={{ display: "grid", gap: 10 }}>
                <Space wrap size={6}>
                  {c.is_helper_hosted && (
                    <Tag color="green" icon={<SafetyCertificateOutlined />} style={{ margin: 0 }}>
                      Helper Hosted
                    </Tag>
                  )}
                  <Tag style={{ margin: 0 }}>{c.post_count} posts</Tag>
                </Space>
                <Typography.Title level={5} style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 500 }}>
                  {title}
                </Typography.Title>
                <Typography.Text type="secondary" style={{ fontSize: 14 }}>
                  {desc}
                </Typography.Text>
              </div>
              <div>
                {c.is_joined ? (
                  <Link href={`/circles/${c.id}`}>
                    <Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end">
                      Open Circle
                    </Button>
                  </Link>
                ) : (
                  <Button type="primary" ghost icon={<PlusOutlined />} onClick={() => joinCircle(c.id)}>
                    Join Circle
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
