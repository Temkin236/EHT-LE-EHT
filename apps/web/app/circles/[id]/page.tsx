"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Popover,
  Segmented,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import {
  ArrowLeftOutlined,
  CommentOutlined,
  ExclamationCircleOutlined,
  FlagOutlined,
  HeartOutlined,
  PlusOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SendOutlined,
  UserOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { ProtectedPost } from "@/src/components/ProtectedPost";
import { useParams } from "next/navigation";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { avatarStyleForHandle } from "@/src/lib/avatar";
import { useEhitApp } from "@/src/components/AppShell";

interface PostItem {
  id: string;
  circle_id: string;
  parent_post_id?: string | null;
  author_handle: string;
  author_helper_role?: string | null;
  body: string;
  kind: "discussion" | "question" | "poll";
  poll_options: string[];
  poll_vote_counts: number[];
  my_poll_vote: number | null;
  reply_count: number;
  language: string;
  status: string;
  expires_at?: string | null;
  created_at: string;
  reactions: Record<string, number>;
}

interface CircleItem {
  id: string;
  titles: Record<string, string>;
  descriptions: Record<string, string>;
  topic: string;
  is_joined: boolean;
}

type PostKind = "discussion" | "question" | "poll";

interface CrisisGuidance {
  detected_signals: string[];
  title: string;
  safe_steps: string[];
  referrals: { id: string; name: string; phone: string; description: string }[];
  offer_helper_handoff: boolean;
  disclaimer: string;
}

interface CircleSuggestion {
  id: string;
  slug: string;
  topic: string;
  title: string;
  description: string;
  is_helper_hosted: boolean;
  is_joined: boolean;
  reason: string;
}

interface PostSubmitResult {
  action: string;
  post_status: string;
  reason: string;
  self_pii_warnings: string[];
  redacted_preview?: string | null;
  redacted_poll_options?: string[] | null;
  post?: PostItem | null;
  private_crisis_guidance?: CrisisGuidance | null;
  suggested_circles?: CircleSuggestion[];
}

export default function CircleDetailPage() {
  const params = useParams<{ id: string }>();
  const circleId = params?.id;
  const { lang, member } = useEhitApp();
  const [circle, setCircle] = useState<CircleItem | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [myHidden, setMyHidden] = useState<PostItem[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [postKind, setPostKind] = useState<PostKind>("discussion");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [feedFilter, setFeedFilter] = useState<"all" | "question" | "poll">("all");
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [votingPostId, setVotingPostId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [disappearHours, setDisappearHours] = useState<number | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [piiModalWarnings, setPiiModalWarnings] = useState<string[] | null>(null);
  const [redactedPreview, setRedactedPreview] = useState<string | null>(null);
  const [redactedPollOptions, setRedactedPollOptions] = useState<string[] | null>(null);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const [privateCrisis, setPrivateCrisis] = useState<CrisisGuidance | null>(null);
  const [suggestedCircles, setSuggestedCircles] = useState<CircleSuggestion[]>([]);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [appealTarget, setAppealTarget] = useState<string | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [joiningCircle, setJoiningCircle] = useState(false);
  const [joiningSuggestedId, setJoiningSuggestedId] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const loadPosts = useCallback(async () => {
    if (!circleId || !member) return;
    setLoadingFeed(true);
    setLoadError(null);
    try {
      const circles = await apiFetch<CircleItem[]>("/circles", { auth: true });
      const currentCircle = circles.find((item) => item.id === circleId);
      if (!currentCircle) throw new Error("Circle not found.");
      setCircle(currentCircle);
      if (!currentCircle.is_joined) {
        setPosts([]);
        setMyHidden([]);
        return;
      }
      const [feed, mine] = await Promise.all([
        apiFetch<PostItem[]>(`/circles/${circleId}/posts`, { auth: true }),
        apiFetch<PostItem[]>("/circles/my-posts", { auth: true }),
      ]);
      setPosts(feed);
      setMyHidden(
        mine.filter((p) => p.circle_id === circleId && (p.status === "held_review" || p.status === "auto_hidden"))
      );
    } catch (err) {
      const text = getErrorMessage(err, "Failed to load circle conversations.");
      setLoadError(text);
      msgApi.error(text);
    } finally {
      setLoadingFeed(false);
    }
  }, [circleId, member, msgApi]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadPosts();
    });
    return () => {
      active = false;
    };
  }, [loadPosts]);

  useEffect(() => {
    if (!circle?.is_joined || typeof window === "undefined") return;
    let active = true;
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    url.searchParams.delete("new");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    Promise.resolve().then(() => { if (active) setComposerOpen(true); });
    return () => { active = false; };
  }, [circle]);

  const submitPost = async (confirmSelfPii = false) => {
    if (!circleId || !body.trim()) return;
    if (postKind === "poll" && (pollOptions.length < 2 || pollOptions.some((option) => !option.trim()))) {
      const text = "Add at least two poll choices and fill in each one.";
      setComposerError(text);
      msgApi.warning(text);
      return;
    }
    setSubmitting(true);
    setBlockedReason(null);
    setComposerError(null);
    try {
      const res = await apiFetch<PostSubmitResult>(`/circles/${circleId}/posts`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          body: body.trim(),
          kind: replyToId ? "discussion" : postKind,
          poll_options: postKind === "poll" && !replyToId ? pollOptions.map((option) => option.trim()) : [],
          parent_post_id: replyToId,
          confirm_self_pii: confirmSelfPii,
          disappear_after_hours: disappearHours ?? null,
          has_image_attachment: false,
        }),
      });

      if (res.action === "warn_self_pii") {
        setPiiModalWarnings(res.self_pii_warnings);
        setRedactedPreview(res.redacted_preview || null);
        setRedactedPollOptions(res.redacted_poll_options || null);
        setRiskAcknowledged(false);
        return;
      }

      if (res.action === "block_named_offender") {
        setBlockedReason(res.reason);
        if (res.private_crisis_guidance) setPrivateCrisis(res.private_crisis_guidance);
        return;
      }

      setPiiModalWarnings(null);
      setRedactedPreview(null);
      setRedactedPollOptions(null);
      setBody("");
      setPollOptions(["", ""]);
      setReplyToId(null);
      setComposerOpen(false);

      if (res.private_crisis_guidance) {
        setPrivateCrisis(res.private_crisis_guidance);
      }
      setSuggestedCircles(res.suggested_circles || []);
      if (res.post_status === "held_review") {
        msgApi.info("Your post is held for human moderator review to protect community safety.");
      } else if (res.post_status === "auto_hidden") {
        msgApi.warning("Your post was auto-hidden by moderation. You can appeal it below.");
      } else {
        msgApi.success("Posted anonymously.");
      }
      loadPosts();
    } catch (err) {
      const text = getErrorMessage(err, "Failed to post.");
      setComposerError(text);
      msgApi.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  const react = async (postId: string) => {
    try {
      await apiFetch(`/posts/${postId}/react`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({ reaction: "support" }),
      });
      await loadPosts();
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not save your reaction."));
    }
  };

  const useRedactedDraft = () => {
    if (!redactedPreview && !redactedPollOptions) return;
    if (redactedPreview) setBody(redactedPreview);
    if (redactedPollOptions) setPollOptions(redactedPollOptions);
    setPiiModalWarnings(null);
    setRedactedPreview(null);
    setRedactedPollOptions(null);
    setRiskAcknowledged(false);
  };

  const openComposer = (parentId: string | null = null) => {
    setReplyToId(parentId);
    setPostKind("discussion");
    setBody("");
    setPollOptions(["", ""]);
    setComposerError(null);
    setComposerOpen(true);
  };

  const joinThisCircle = async () => {
    if (!circleId) return;
    setJoiningCircle(true);
    try {
      await apiFetch(`/circles/${circleId}/join`, { method: "POST", auth: true });
      await loadPosts();
      msgApi.success("You joined this circle.");
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not join circle."));
    } finally {
      setJoiningCircle(false);
    }
  };

  const vote = async (postId: string, optionIndex: number | null) => {
    setVotingPostId(postId);
    try {
      await apiFetch(`/posts/${postId}/vote`, {
        method: optionIndex === null ? "DELETE" : "POST",
        auth: true,
        ...(optionIndex === null ? {} : { body: JSON.stringify({ option_index: optionIndex }) }),
      });
      await loadPosts();
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not save your vote."));
    } finally {
      setVotingPostId(null);
    }
  };

  const submitConsultation = async (vals: { category: string; shared_note?: string; opt_in_confirmed: boolean }) => {
    try {
      await apiFetch("/consultations", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          category: vals.category,
          preferred_language: lang,
          shared_note: vals.shared_note || null,
          opt_in_confirmed: vals.opt_in_confirmed,
        }),
      });
      msgApi.success("Private consultation request sent to a verified helper.");
      setHandoffOpen(false);
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Could not send request."));
    }
  };

  const submitReport = async (vals: { reason_code: string; details?: string }) => {
    if (!reportTarget) return;
    try {
      await apiFetch(`/posts/${reportTarget}/report`, {
        method: "POST",
        auth: true,
        body: JSON.stringify(vals),
      });
      msgApi.success("Report submitted to moderators.");
      setReportTarget(null);
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Failed to report."));
    }
  };

  const submitAppeal = async (vals: { appeal_note: string }) => {
    if (!appealTarget) return;
    try {
      await apiFetch(`/posts/${appealTarget}/appeal`, {
        method: "POST",
        auth: true,
        body: JSON.stringify(vals),
      });
      msgApi.success("Appeal sent to human moderators.");
      setAppealTarget(null);
      loadPosts();
    } catch (err) {
      msgApi.error(getErrorMessage(err, "Failed to appeal."));
    }
  };

  const visiblePosts = posts
    .filter((post) => !post.parent_post_id)
    .filter((post) => feedFilter === "all" || post.kind === feedFilter)
    .filter((post) => !searchQuery.trim() || post.body.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()));

  const renderPost = (post: PostItem, isReply = false): React.ReactNode => {
    const totalVotes = post.poll_vote_counts.reduce((sum, count) => sum + count, 0);
    const replies = posts.filter((item) => item.parent_post_id === post.id);
    return (
      <div key={post.id} className={isReply ? "circle-reply" : "circle-feed-item"}>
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
                  {new Date(post.created_at).toLocaleDateString()} · {post.kind === "poll" ? "Poll" : post.kind === "question" ? "Question" : "Post"}
                </Typography.Text>
              </div>
              <Button type="text" icon={<FlagOutlined />} aria-label="Report post" onClick={() => setReportTarget(post.id)} />
            </div>
            {post.author_helper_role && <Tag color="green" style={{ marginTop: 8 }}>Verified {post.author_helper_role}</Tag>}
            <Typography.Paragraph className={post.kind === "question" || post.kind === "poll" ? "circle-post-body circle-post-body--question" : "circle-post-body"}>
              {post.body}
            </Typography.Paragraph>
            {post.kind === "poll" && (
              <div className="circle-poll">
                {post.poll_options.map((option, index) => {
                  const count = post.poll_vote_counts[index] || 0;
                  const percentage = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
                  const voted = post.my_poll_vote !== null;
                  return (
                    <button
                      key={index}
                      type="button"
                      className={`circle-poll-option${post.my_poll_vote === index ? " circle-poll-option--selected" : ""}`}
                      style={voted ? { background: `linear-gradient(90deg, var(--poll-fill) ${percentage}%, var(--bg-subtle) ${percentage}%)` } : undefined}
                      disabled={votingPostId === post.id}
                      onClick={() => void vote(post.id, index)}
                    >
                      <span>{option}</span>
                      <span style={{ fontWeight: 600, color: "var(--plum)" }}>{voted ? `${percentage}%` : "○"}</span>
                    </button>
                  );
                })}
                <div className="circle-poll-meta">
                  <span>{totalVotes} {totalVotes === 1 ? "vote" : "votes"}</span>
                  {post.my_poll_vote !== null && <Button type="link" size="small" onClick={() => void vote(post.id, null)}>Remove vote</Button>}
                </div>
              </div>
            )}
            <div className="circle-post-actions">
              <Button type="text" icon={<HeartOutlined />} onClick={() => react(post.id)}>Support {post.reactions.support || 0}</Button>
              {!isReply && <Button type="text" icon={<CommentOutlined />} onClick={() => setExpandedPostId(expandedPostId === post.id ? null : post.id)}>
                Replies {post.reply_count}
              </Button>}
              {!isReply && <Button type="link" onClick={() => openComposer(post.id)}>Reply</Button>}
              {post.expires_at && <Tag color="gold" style={{ marginLeft: "auto" }}>Disappearing</Tag>}
            </div>
          </Card>
        </ProtectedPost>
        {!isReply && expandedPostId === post.id && (
          <div className="circle-replies">
            {replies.length ? replies.map((reply) => renderPost(reply, true)) : <Typography.Text type="secondary">No replies yet. Start the conversation.</Typography.Text>}
            <Button size="small" icon={<CommentOutlined />} onClick={() => openComposer(post.id)}>Write a reply</Button>
          </div>
        )}
      </div>
    );
  };

  if (!member || member.role !== "member") {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Join to read circle posts</h1>
        <Typography.Text type="secondary">Circle conversations are available to members who have joined that circle.</Typography.Text>
        <Space wrap>
          <Link href="/onboarding"><Button type="primary" size="large">Join the community</Button></Link>
          <Link href="/awareness"><Button size="large">Read public safety guidance</Button></Link>
        </Space>
      </div>
    );
  }

  if (circle && !circle.is_joined) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        {contextHolder}
        <h1 className="ehit-display ehit-display--page">{circle.titles[lang] || circle.titles.en}</h1>
        <Typography.Text type="secondary">Join this circle to read posts, ask questions, and vote in polls.</Typography.Text>
        <Space wrap>
          <Button type="primary" size="large" loading={joiningCircle} onClick={() => void joinThisCircle()}>Join circle</Button>
          <Link href="/circles"><Button size="large">Browse other circles</Button></Link>
        </Space>
      </div>
    );
  }

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="circle-feed-top">
        <Link href="/circles"><Button type="text" icon={<ArrowLeftOutlined />}>Circles</Button></Link>
        <Space size={8}>
          <Popover
            trigger="click"
            title="Circle privacy limits"
            content={
              <Typography.Text type="secondary" style={{ display: "block", maxWidth: 280, fontSize: 13 }}>
                Text selection, copying, and printing are limited inside circles. Device screenshots or photos of a screen cannot be blocked by a website, so remove identifying details before posting.
              </Typography.Text>
            }
          >
            <Button type="text" size="small" style={{ color: "var(--ink-muted)", fontSize: 12.5 }}>
              Privacy limits
            </Button>
          </Popover>
          <Tag color="purple" style={{ margin: 0 }}>Private circle</Tag>
        </Space>
      </div>
      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Could not load this circle"
          description={loadError}
          action={
            <Space>
              <Button size="small" type="primary" loading={loadingFeed} onClick={() => void loadPosts()}>
                Try again
              </Button>
              <Link href="/circles">
                <Button size="small">All circles</Button>
              </Link>
            </Space>
          }
        />
      )}
      <div className="ehit-page-head">
        <div className="circle-feed-intro">
          <h1 className="ehit-display ehit-display--page">{circle?.titles[lang] || circle?.titles.en || "Community conversations"}</h1>
          <Typography.Text type="secondary">{circle?.descriptions[lang] || circle?.descriptions.en || "Share safely under your anonymous handle."}</Typography.Text>
        </div>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => openComposer()} className="circle-new-post-top">New post</Button>
      </div>
      <div style={{ display: "grid", gap: 12 }}>
        <Input
          size="large"
          prefix={<SearchOutlined style={{ color: "var(--ink-faint)" }} />}
          placeholder="Search posts in this circle"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          className="circle-search"
          aria-label="Search posts"
        />
        <Segmented
          block
          value={feedFilter}
          onChange={(value) => setFeedFilter(value as "all" | "question" | "poll")}
          options={[
            { label: "All posts", value: "all" },
            { label: "Questions", value: "question" },
            { label: "Polls", value: "poll" },
          ]}
        />
      </div>

      {/* Private Crisis Guidance Card (FR-4.2–4.6: visible ONLY to the author) */}
      {privateCrisis && (
        <Card
          style={{ borderColor: "var(--sage-border)", background: "var(--bg-sage)", borderRadius: 14 }}
          title={
            <Space>
              <SafetyCertificateOutlined style={{ color: "var(--sage)" }} />
              <span>{privateCrisis.title}</span>
              <Tag color="green">Private to you</Tag>
            </Space>
          }
        >
          <Space orientation="vertical" size={10} style={{ width: "100%" }}>
            <Typography.Text type="secondary">{privateCrisis.disclaimer}</Typography.Text>
            {privateCrisis.safe_steps.map((s, idx) => (
              <Typography.Text key={idx}>• {s}</Typography.Text>
            ))}
            <Space wrap>
              {privateCrisis.referrals.slice(0, 3).map((r) => (
                <Button key={r.id} icon={<PhoneOutlined />} href={`tel:${r.phone}`}>
                  {r.name} ({r.phone})
                </Button>
              ))}
              {privateCrisis.offer_helper_handoff && (
                <Button type="primary" onClick={() => setHandoffOpen(true)}>
                  Request Private Helper Handoff (Opt-In)
                </Button>
              )}
            </Space>
          </Space>
        </Card>
      )}

      {suggestedCircles.length > 0 && (
        <Card title="Suggested Matching Circles for Your Post" style={{ borderRadius: 14 }}>
          <Space orientation="vertical" size={10} style={{ width: "100%" }}>
            {suggestedCircles.map((sc) => (
              <div key={sc.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <Typography.Text strong>{sc.title}</Typography.Text>
                  {sc.reason && (
                    <Typography.Text type="secondary" style={{ display: "block", fontSize: 12 }}>
                      {sc.reason}
                    </Typography.Text>
                  )}
                </div>
                <Space>
                  {!sc.is_joined && (
                    <Button
                      size="small"
                      loading={joiningSuggestedId === sc.id}
                      onClick={async () => {
                        setJoiningSuggestedId(sc.id);
                        try {
                          await apiFetch(`/circles/${sc.id}/join`, { method: "POST", auth: true });
                          setSuggestedCircles((prev) => prev.map((x) => (x.id === sc.id ? { ...x, is_joined: true } : x)));
                          msgApi.success(`Joined ${sc.title}`);
                        } catch (err) {
                          msgApi.error(getErrorMessage(err, "Could not join suggested circle."));
                        } finally {
                          setJoiningSuggestedId(null);
                        }
                      }}
                    >
                      Join
                    </Button>
                  )}
                  <Link href={`/circles/${sc.id}`}>
                    <Button size="small" type="primary">Open Circle</Button>
                  </Link>
                </Space>
              </div>
            ))}
          </Space>
        </Card>
      )}

      {blockedReason && (
        <Alert
          type="warning"
          showIcon
          title="Cannot Publish Public Accusation Naming an Individual (FR-3.8)"
          description={blockedReason}
          action={
            <Button size="small" onClick={() => setHandoffOpen(true)}>
              Private Legal Helper
            </Button>
          }
        />
      )}

      <Modal
        open={composerOpen}
        onCancel={() => setComposerOpen(false)}
        footer={null}
        title={replyToId ? "Write a reply" : "New anonymous post"}
        width={620}
      >
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          {!replyToId && (
            <Segmented
              block
              value={postKind}
              onChange={(value) => setPostKind(value as PostKind)}
              options={[
                { label: "Story", value: "discussion" },
                { label: "Question", value: "question" },
                { label: "Poll", value: "poll" },
              ]}
            />
          )}
          <Alert
            type="info"
            showIcon
            title="Pause before you share"
            description="Names, phone numbers, usernames, workplaces, and locations can reveal who you are. Keep original details in private evidence and share a safer version here. Another member can still photograph or screenshot a visible post."
          />
          {composerError && (
            <Alert type="error" showIcon closable onClose={() => setComposerError(null)} title={composerError} />
          )}
          <Input.TextArea
            rows={postKind === "discussion" ? 5 : 3}
            maxLength={3000}
            showCount
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={replyToId ? "Write a thoughtful reply..." : postKind === "poll" ? "Ask a clear poll question..." : postKind === "question" ? "What would you like to ask the circle?" : "Share your story or a safe update..."}
          />
          {postKind === "poll" && !replyToId && (
            <div className="circle-poll-editor">
              <Typography.Text strong>Poll choices</Typography.Text>
              {pollOptions.map((option, index) => (
                <div key={index} className="circle-poll-editor-row">
                  <Input
                    maxLength={80}
                    value={option}
                    placeholder={`Choice ${index + 1}`}
                    onChange={(event) => setPollOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                    aria-label={`Poll choice ${index + 1}`}
                  />
                  {pollOptions.length > 2 && <Button onClick={() => setPollOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</Button>}
                </div>
              ))}
              {pollOptions.length < 5 && <Button type="dashed" onClick={() => setPollOptions((current) => [...current, ""])}>Add choice</Button>}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <Select
              allowClear
              placeholder="Disappearing timer (optional)"
              value={disappearHours}
              onChange={(val) => setDisappearHours(val)}
              style={{ minWidth: 220 }}
              options={[
                { value: 1, label: "Disappear after 1 hour" },
                { value: 24, label: "Disappear after 24 hours" },
                { value: 168, label: "Disappear after 7 days" },
              ]}
            />
            <Button
              type="primary"
              icon={<SendOutlined />}
              size="large"
              loading={submitting}
              disabled={!body.trim()}
              onClick={() => submitPost(false)}
            >
              {replyToId ? "Send reply" : postKind === "poll" ? "Publish poll" : postKind === "question" ? "Ask question" : "Publish post"}
            </Button>
          </div>
          <Link href="/awareness">Read safety guidance before sharing</Link>
        </Space>
      </Modal>

      {/* Author's Held / Auto-Hidden Posts with Appeal Option (FR-9.3) */}
      {myHidden.length > 0 && (
        <Card title="Your Posts Pending Review / Hidden">
          <Space orientation="vertical" size={10} style={{ width: "100%" }}>
            {myHidden.map((p) => (
              <ProtectedPost key={p.id}>
              <Card size="small">
                <Space orientation="vertical" size={6} style={{ width: "100%" }}>
                  <Tag color={p.status === "held_review" ? "orange" : "red"}>{p.status}</Tag>
                  <Typography.Text>{p.body}</Typography.Text>
                  <Button size="small" onClick={() => setAppealTarget(p.id)}>
                    Appeal Decision
                  </Button>
                </Space>
              </Card>
              </ProtectedPost>
            ))}
          </Space>
        </Card>
      )}

      <div className="circle-feed-list">
        {loadingFeed && posts.length === 0 && !loadError && (
          <Card><Typography.Text type="secondary">Loading circle conversations...</Typography.Text></Card>
        )}
        {visiblePosts.map((post) => renderPost(post))}
        {!loadingFeed && !loadError && visiblePosts.length === 0 && (
          <Card><Typography.Text type="secondary">No posts match yet. Start a conversation or try another filter.</Typography.Text></Card>
        )}
      </div>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => openComposer()} className="circle-new-post-fab">New post</Button>

      {/* FR-3.4 Self-PII Warning Modal */}
      <Modal
        open={Boolean(piiModalWarnings)}
        title={<><ExclamationCircleOutlined style={{ color: "var(--ochre)" }} /> Protect Your Anonymity</>}
        onCancel={() => setPiiModalWarnings(null)}
        footer={[
          <Button key="edit" type="primary" onClick={() => setPiiModalWarnings(null)}>
            Edit My Draft
          </Button>,
          <Button key="redact" onClick={useRedactedDraft} disabled={(!redactedPreview || redactedPreview === body.trim()) && (!redactedPollOptions || redactedPollOptions.every((option, index) => option === pollOptions[index]))}>
            Use Safer Version
          </Button>,
          <Button key="force" danger onClick={() => submitPost(true)} disabled={!riskAcknowledged} loading={submitting}>
            Share Original Anyway
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Typography.Text>
            The site limits copying, but another person can still capture a screenshot or photo of a post. Removing identifying details protects your privacy while you ask for support.
          </Typography.Text>
          {piiModalWarnings?.map((w, i) => (
            <Alert key={i} type="warning" title={w} />
          ))}
          {redactedPreview && redactedPreview !== body.trim() && (
            <Card size="small" title="Safer draft preview">
              <Typography.Text>{redactedPreview}</Typography.Text>
            </Card>
          )}
          {redactedPollOptions && redactedPollOptions.some((option, index) => option !== pollOptions[index]) && (
            <Card size="small" title="Safer poll choices preview">
              {redactedPollOptions.map((option, index) => <Typography.Paragraph key={index}>{index + 1}. {option}</Typography.Paragraph>)}
            </Card>
          )}
          <Checkbox checked={riskAcknowledged} onChange={(event) => setRiskAcknowledged(event.target.checked)}>
            I understand that sharing the original could reveal personal details to other members.
          </Checkbox>
        </Space>
      </Modal>

      {/* SD-6 Structured Helper Consultation Modal */}
      <Modal
        open={handoffOpen}
        title="Request Private Helper Consultation (Opt-In)"
        footer={null}
        onCancel={() => setHandoffOpen(false)}
      >
        <Form layout="vertical" onFinish={submitConsultation} initialValues={{ category: "blackmail", opt_in_confirmed: false }}>
          <Form.Item label="Topic" name="category" rules={[{ required: true }]}>
            <Select
              options={[
                { value: "blackmail", label: "Blackmail / Extortion" },
                { value: "stalking", label: "Cyberstalking" },
                { value: "ncii", label: "Non-consensual intimate content" },
                { value: "legal_aid", label: "Legal aid question" },
                { value: "counseling", label: "Counseling support" },
                { value: "workplace", label: "Workplace / campus issue" },
              ]}
            />
          </Form.Item>
          <Form.Item label="Optional Note (The helper sees ONLY what you write here)" name="shared_note">
            <Input.TextArea rows={3} placeholder="Optional non-identifying context..." />
          </Form.Item>
          <Form.Item name="opt_in_confirmed" valuePropName="checked" rules={[{ required: true }]}>
            <Checkbox>I opt in to share this request with a verified helper (FR-4.6).</Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Send Structured Request
          </Button>
        </Form>
      </Modal>

      {/* Report Modal */}
      <Modal open={Boolean(reportTarget)} title="Report Post" footer={null} onCancel={() => setReportTarget(null)}>
        <Form layout="vertical" onFinish={submitReport} initialValues={{ reason_code: "harassment" }}>
          <Form.Item label="Reason" name="reason_code" rules={[{ required: true }]}>
            <Select
              options={[
                { value: "harassment", label: "Harassment or abuse" },
                { value: "threat", label: "Threat of violence" },
                { value: "doxxing", label: "Exposing personal information" },
                { value: "offender_naming", label: "Naming an alleged offender" },
                { value: "impersonation", label: "Impersonation / probing identity" },
                { value: "scam", label: "Scam / solicitation" },
              ]}
            />
          </Form.Item>
          <Form.Item label="Additional context (optional)" name="details">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>Submit Report</Button>
        </Form>
      </Modal>

      {/* Appeal Modal */}
      <Modal open={Boolean(appealTarget)} title="Appeal Moderation Decision" footer={null} onCancel={() => setAppealTarget(null)}>
        <Form layout="vertical" onFinish={submitAppeal}>
          <Form.Item label="Why should a human moderator review this post?" name="appeal_note" rules={[{ required: true, min: 5 }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>Submit Appeal</Button>
        </Form>
      </Modal>
    </div>
  );
}
