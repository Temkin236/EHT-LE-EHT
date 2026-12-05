"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Space, Spin, Tag, Typography, message } from "antd";
import { PlusOutlined, ReloadOutlined, SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const loadCircles = useCallback(async () => {
    if (!member) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<CircleItem[]>("/circles", { auth: true });
      setCircles(data);
    } catch (err) {
      const text = getErrorMessage(err, "Could not load circles.");
      setLoadError(text);
      msgApi.error(text);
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
    setJoiningId(id);
    try {
      await apiFetch(`/circles/${id}/join`, { method: "POST", auth: true });
      msgApi.success("Joined circle.");
      await loadCircles();
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not join circle."));
    } finally {
      setJoiningId(null);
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
        <Button icon={<ReloadOutlined />} onClick={() => void loadCircles()} loading={loading}>
          Refresh
        </Button>
      </div>

      <Alert
        type="info"
        showIcon
        description="Circle posts are checked server-side after stripping personal identifiers. Images are disabled in circles to prevent non-consensual imagery risk."
      />

      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Could not load topic circles"
          description={loadError}
          action={
            <Button size="small" type="primary" onClick={() => void loadCircles()} loading={loading}>
              Try again
            </Button>
          }
        />
      )}

      {loading && circles.length === 0 && !loadError && (
        <Card>
          <Space>
            <Spin size="small" />
            <Typography.Text type="secondary">Loading topic circles...</Typography.Text>
          </Space>
        </Card>
      )}

      {!loading && !loadError && circles.length === 0 && (
        <Card>
          <Typography.Text type="secondary">No topic circles are available right now.</Typography.Text>
        </Card>
      )}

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
                  <Button
                    type="primary"
                    ghost
                    icon={<PlusOutlined />}
                    loading={joiningId === c.id}
                    onClick={() => void joinCircle(c.id)}
                  >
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
