"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Space, Tag, Typography, message } from "antd";
import { PlusOutlined, SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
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
      <Card>
        <Space orientation="vertical" size={12}>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Anonymous Circles
          </Typography.Title>
          <Typography.Text type="secondary">
            To keep circles women-only and safe from harassment, please complete quick sandbox or partner-vouch verification first.
          </Typography.Text>
          <Space wrap>
            <Link href="/onboarding">
              <Button type="primary" size="large">Verify & Join Anonymously</Button>
            </Link>
            <Link href="/resources">
              <Button size="large">Support resources (no sign-up)</Button>
            </Link>
          </Space>
        </Space>
      </Card>
    );
  }

  return (
    <Space orientation="vertical" size={14} style={{ width: "100%" }}>
      {contextHolder}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          <TeamOutlined /> Topic Circles
        </Typography.Title>
        <Button onClick={loadCircles} loading={loading}>Refresh</Button>
      </div>

      <Alert
        type="info"
        showIcon
        description="Circle posts are checked server-side after stripping personal identifiers. Images are disabled in circles to prevent non-consensual imagery risk."
      />

      {circles.map((c) => {
        const title = c.titles[lang] || c.titles.en || c.slug;
        const desc = c.descriptions[lang] || c.descriptions.en || "";
        return (
          <Card key={c.id} style={{ borderRadius: 14 }}>
            <Space orientation="vertical" size={8} style={{ width: "100%" }}>
              <Space wrap>
                <Typography.Title level={5} style={{ margin: 0 }}>{title}</Typography.Title>
                {c.is_helper_hosted && (
                  <Tag color="green" icon={<SafetyCertificateOutlined />}>
                    Helper Hosted
                  </Tag>
                )}
                <Tag>{c.post_count} posts</Tag>
              </Space>
              <Typography.Text type="secondary">{desc}</Typography.Text>
              <Space wrap>
                {c.is_joined ? (
                  <Link href={`/circles/${c.id}`}>
                    <Button type="primary">Open Circle</Button>
                  </Link>
                ) : (
                  <Button type="primary" ghost icon={<PlusOutlined />} onClick={() => joinCircle(c.id)}>
                    Join Circle
                  </Button>
                )}
              </Space>
            </Space>
          </Card>
        );
      })}
    </Space>
  );
}
