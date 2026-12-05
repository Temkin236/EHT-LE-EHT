"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert, Avatar, Button, Card, Input, Segmented, Select, Space, Tag, Typography } from "antd";
import { CommentOutlined, HeartOutlined, PlusOutlined, SearchOutlined, TeamOutlined, UserOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { avatarStyleForHandle } from "@/src/lib/avatar";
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
  parent_post_id?: string | null;
  author_handle: string;
  body: string;
  kind: "discussion" | "question" | "poll";
  poll_options: string[];
  poll_vote_counts: number[];
  reply_count: number;
  reactions: Record<string, number>;
  created_at: string;
}

interface FeedPost {
  circle: CircleItem;
  post: PostItem;
}

export default function CommunityPage() {
  const { lang, member } = useEhitApp();
  const copy = t(lang);
  const [joined, setJoined] = useState<CircleItem[]>([]);
  const [feed, setFeed] = useState<FeedPost[]>([]);
  const [selectedCircleId, setSelectedCircleId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "question" | "poll">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);

  const loadCommunity = useCallback(async () => {
    if (!member || member.role !== "member") return;
    setLoading(true);
    setError(null);
    setPartialWarning(null);
    try {
      const circles = await apiFetch<CircleItem[]>("/circles", { auth: true });
      const joinedCircles = circles.filter((circle) => circle.is_joined);
      const settled = await Promise.allSettled(
        joinedCircles.map(async (circle) => ({
          circle,
          posts: await apiFetch<PostItem[]>(`/circles/${circle.id}/posts`, { auth: true }),
        }))
      );
      const loadedRows: { circle: CircleItem; posts: PostItem[] }[] = [];
      let failedCount = 0;
      for (const item of settled) {
        if (item.status === "fulfilled") {
          loadedRows.push(item.value);
        } else {
          failedCount += 1;
        }
      }
      setJoined(joinedCircles);
      setSelectedCircleId((current) =>
        current && joinedCircles.some((circle) => circle.id === current) ? current : joinedCircles[0]?.id ?? null
      );
      setFeed(
        loadedRows
          .flatMap(({ circle, posts }) =>
            posts.filter((post) => !post.parent_post_id).map((post) => ({ circle, post }))
          )
          .sort((a, b) => Date.parse(b.post.created_at) - Date.parse(a.post.created_at))
      );
      if (failedCount > 0) {
        setPartialWarning(
          failedCount === joinedCircles.length
            ? "Could not load posts from your circles right now."
            : `${failedCount} circle(s) could not be loaded right now. Showing available conversations.`
        );
      }
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not load community conversations."));
    } finally {
      setLoading(false);
    }
  }, [member]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadCommunity();
    });
    return () => {
      active = false;
    };
  }, [loadCommunity]);

  if (!member || member.role !== "member") {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <span className="ehit-eyebrow">Anonymous community</span>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span className="ehit-icon-frame ehit-icon-frame--plum"><TeamOutlined /></span>
          <h1 className="ehit-display ehit-display--page">{copy.community}</h1>
        </div>
        <Typography.Text type="secondary" style={{ fontSize: 15 }}>
          Join private topic circles to read conversations, ask questions, and support other women under an anonymous handle.
        </Typography.Text>
        <Space wrap size={10}>
          <Link href="/onboarding"><Button type="primary" size="large">{copy.joinCommunity}</Button></Link>
          <Link href="/resources"><Button size="large">{copy.crisisHelp}</Button></Link>
        </Space>
      </div>
    );
  }

  const visibleFeed = feed
    .filter(({ post }) => filter === "all" || post.kind === filter)
    .filter(({ circle, post }) => !search.trim() || `${post.body} ${circle.titles[lang] || circle.titles.en}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .slice(0, 30);

  return (
    <div className="ehit-stack">
      <div className="ehit-page-head">
        <div className="circle-feed-intro">
          <span className="ehit-eyebrow">Anonymous handles only</span>
          <h1 className="ehit-display ehit-display--page">{copy.community}</h1>
          <Typography.Text type="secondary">
            Private conversations from circles you joined. Your handle is shown; your real name is not.
          </Typography.Text>
        </div>
        <Link href="/circles"><Button>Browse circles</Button></Link>
      </div>

      <div style={{ display: "grid", gap: 12 }}>
        <Input
          size="large"
          prefix={<SearchOutlined style={{ color: "var(--ink-faint)" }} />}
          placeholder="Search your conversations"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="circle-search"
          aria-label="Search community posts"
        />
        <Segmented
          block
          value={filter}
          onChange={(value) => setFilter(value as "all" | "question" | "poll")}
          options={[
            { label: "All posts", value: "all" },
            { label: "Questions", value: "question" },
            { label: "Polls", value: "poll" },
          ]}
        />
      </div>

      <div className="community-compose-row">
        <Select
          value={selectedCircleId}
          onChange={setSelectedCircleId}
          placeholder="Choose a circle"
          style={{ minWidth: 190, flex: 1 }}
          options={joined.map((circle) => ({ value: circle.id, label: circle.titles[lang] || circle.titles.en || circle.slug }))}
        />
        {selectedCircleId && (
          <Link href={`/circles/${selectedCircleId}?new=1`}>
            <Button type="primary" icon={<PlusOutlined />}>New post</Button>
          </Link>
        )}
      </div>
      {error && (
        <Alert
          type="error"
          showIcon
          title="Could not load community conversations"
          description={error}
          action={
            <Button size="small" type="primary" loading={loading} onClick={() => void loadCommunity()}>
              Try again
            </Button>
          }
        />
      )}
      {!error && partialWarning && (
        <Alert
          type="warning"
          showIcon
          title={partialWarning}
          action={
            <Button size="small" loading={loading} onClick={() => void loadCommunity()}>
              Retry
            </Button>
          }
        />
      )}
      {loading && <Typography.Text type="secondary">Loading conversations...</Typography.Text>}
      {!loading && !error && joined.length === 0 && (
        <Card>
          <Space orientation="vertical" size={10}>
            <Typography.Text type="secondary">Join a topic circle to see conversations here.</Typography.Text>
            <Link href="/circles"><Button type="primary">Browse circles</Button></Link>
          </Space>
        </Card>
      )}

      <div className="circle-feed-list">
        {visibleFeed.map(({ circle, post }) => {
          const circleName = circle.titles[lang] || circle.titles.en || circle.slug;
          const totalVotes = post.poll_vote_counts.reduce((sum, count) => sum + count, 0);
          return (
            <div key={post.id}>
              <ProtectedPost>
                <Card className="circle-feed-card">
                  <div className="circle-post-header">
                    <Avatar
                      size={38}
                      icon={<UserOutlined />}
                      className="circle-avatar"
                      style={avatarStyleForHandle(post.author_handle)}
                    />
                    <div className="circle-author">
                      <Typography.Text strong>{post.author_handle}</Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                        {circleName} · {new Date(post.created_at).toLocaleDateString()}
                      </Typography.Text>
                    </div>
                    <Tag color={post.kind === "poll" ? "purple" : post.kind === "question" ? "geekblue" : "default"} style={{ margin: 0 }}>
                      {post.kind === "poll" ? "Poll" : post.kind === "question" ? "Question" : "Story"}
                    </Tag>
                  </div>
                  <Typography.Paragraph className={post.kind === "discussion" ? "circle-post-body" : "circle-post-body circle-post-body--question"}>
                    {post.body}
                  </Typography.Paragraph>
                  {post.kind === "poll" && (
                    <div className="circle-poll">
                      {post.poll_options.map((option, index) => (
                        <div key={index} className="circle-poll-option">
                          <span>{option}</span>
                          <span style={{ fontWeight: 600, color: "var(--plum)" }}>
                            {totalVotes ? `${Math.round(((post.poll_vote_counts[index] || 0) / totalVotes) * 100)}%` : "○"}
                          </span>
                        </div>
                      ))}
                      <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                        {totalVotes} {totalVotes === 1 ? "vote" : "votes"} · Open circle to vote
                      </Typography.Text>
                    </div>
                  )}
                  <div className="circle-post-actions">
                    <span><HeartOutlined /> {post.reactions.support || 0}</span>
                    <span><CommentOutlined /> {post.reply_count}</span>
                    <Link href={`/circles/${circle.id}`} style={{ marginLeft: "auto" }}>
                      <Button type="link">Open conversation</Button>
                    </Link>
                  </div>
                </Card>
              </ProtectedPost>
            </div>
          );
        })}
        {!loading && joined.length > 0 && visibleFeed.length === 0 && (
          <Card>
            <Typography.Text type="secondary">No posts match yet. Try another filter or start a post.</Typography.Text>
          </Card>
        )}
      </div>

      {selectedCircleId && (
        <Link href={`/circles/${selectedCircleId}?new=1`}>
          <Button type="primary" icon={<PlusOutlined />} className="circle-new-post-fab">New post</Button>
        </Link>
      )}
    </div>
  );
}
