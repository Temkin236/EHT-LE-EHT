"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Space, Tag, Typography } from "antd";
import { SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";
import { ProtectedPost } from "@/src/components/ProtectedPost";
import { t } from "@/src/lib/i18n";

interface CircleItem {
  id: string;
  slug: string;
  titles: Record<string, string>;
  is_joined: boolean;
  post_count: number;
}

interface PostItem {
  id: string;
  author_handle: string;
  body: string;
  created_at: string;
}

interface JoinedCircle {
  circle: CircleItem;
  latestPost: PostItem | null;
}

export default function CommunityPage() {
  const { lang, member } = useEhitApp();
  const copy = t(lang);
  const [joined, setJoined] = useState<JoinedCircle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!member || member.role !== "member") return;
    let active = true;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const circles = await apiFetch<CircleItem[]>("/circles", { auth: true });
        const joinedCircles = circles.filter((circle) => circle.is_joined);
        const rows = await Promise.all(
          joinedCircles.map(async (circle): Promise<JoinedCircle> => {
            const posts = await apiFetch<PostItem[]>(`/circles/${circle.id}/posts`, { auth: true });
            return { circle, latestPost: posts[0] ?? null };
          }),
        );
        if (active) setJoined(rows);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load community conversations.");
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [member]);

  if (!member || member.role !== "member") {
    return (
      <Space orientation="vertical" size={16} style={{ width: "100%" }}>
        <Card>
          <Space orientation="vertical" size={14} style={{ width: "100%" }}>
            <Typography.Title level={3} style={{ margin: 0 }}>
              <TeamOutlined /> {copy.community}
            </Typography.Title>
            <Typography.Text>
              Join private topic circles to read conversations, ask questions, and support other women under an anonymous handle.
            </Typography.Text>
            <Typography.Text type="secondary">
              Community conversations require member verification in this hackathon prototype. The safety guide and support resources are public.
            </Typography.Text>
            <Link href="/onboarding">
              <Button type="primary" size="large" block icon={<SafetyCertificateOutlined />}>
                {copy.joinCommunity}
              </Button>
            </Link>
            <Link href="/resources"><Button block>{copy.crisisHelp}</Button></Link>
          </Space>
        </Card>
      </Space>
    );
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      <Card>
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Typography.Title level={3} style={{ margin: 0 }}>
            <TeamOutlined /> {copy.community}
          </Typography.Title>
          <Typography.Text type="secondary">
            Read and join conversations in your circles. Your handle is shown; your real name is not.
          </Typography.Text>
          <Link href="/circles"><Button type="primary">{copy.browseCircles}</Button></Link>
        </Space>
      </Card>

      {error && <Alert type="error" showIcon title={error} />}
      <Typography.Title level={4} style={{ margin: 0 }}>{copy.recentConversations}</Typography.Title>
      {loading && <Typography.Text type="secondary">Loading conversations...</Typography.Text>}
      {!loading && !error && joined.length === 0 && (
        <Card>
          <Typography.Text type="secondary">You have not joined a circle yet. Browse circles to find a conversation.</Typography.Text>
        </Card>
      )}
      {!loading && joined.map(({ circle, latestPost }) => (
        <Card key={circle.id}>
          <Space orientation="vertical" size={8} style={{ width: "100%" }}>
            <Space wrap>
              <Typography.Title level={5} style={{ margin: 0 }}>
                {circle.titles[lang] || circle.titles.en || circle.slug}
              </Typography.Title>
              <Tag>{circle.post_count} posts</Tag>
            </Space>
            {latestPost ? (
              <ProtectedPost>
                <Typography.Text type="secondary">Latest from {latestPost.author_handle}</Typography.Text>
                <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0 }}>
                  {latestPost.body}
                </Typography.Paragraph>
              </ProtectedPost>
            ) : (
              <Typography.Text type="secondary">No conversations yet. You can start one.</Typography.Text>
            )}
            <Link href={`/circles/${circle.id}`}><Button>{copy.openCommunity}</Button></Link>
          </Space>
        </Card>
      ))}
    </Space>
  );
}
