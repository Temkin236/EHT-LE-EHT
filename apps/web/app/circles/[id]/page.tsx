"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import {
  ArrowLeftOutlined,
  ExclamationCircleOutlined,
  FlagOutlined,
  HeartOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { ProtectedPost } from "@/src/components/ProtectedPost";
import { useParams } from "next/navigation";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";

interface PostItem {
  id: string;
  circle_id: string;
  parent_post_id?: string | null;
  author_handle: string;
  author_helper_role?: string | null;
  body: string;
  language: string;
  status: string;
  expires_at?: string | null;
  created_at: string;
  reactions: Record<string, number>;
}

interface CrisisGuidance {
  detected_signals: string[];
  title: string;
  safe_steps: string[];
  referrals: { id: string; name: string; phone: string; description: string }[];
  offer_helper_handoff: boolean;
  disclaimer: string;
}

interface PostSubmitResult {
  action: string;
  post_status: string;
  reason: string;
  self_pii_warnings: string[];
  redacted_preview?: string | null;
  post?: PostItem | null;
  private_crisis_guidance?: CrisisGuidance | null;
}

export default function CircleDetailPage() {
  const params = useParams<{ id: string }>();
  const circleId = params?.id;
  const { lang, member } = useEhitApp();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [myHidden, setMyHidden] = useState<PostItem[]>([]);
  const [body, setBody] = useState("");
  const [disappearHours, setDisappearHours] = useState<number | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [piiModalWarnings, setPiiModalWarnings] = useState<string[] | null>(null);
  const [redactedPreview, setRedactedPreview] = useState<string | null>(null);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const [privateCrisis, setPrivateCrisis] = useState<CrisisGuidance | null>(null);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [appealTarget, setAppealTarget] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();

  const loadPosts = useCallback(async () => {
    if (!circleId || !member) return;
    try {
      const [feed, mine] = await Promise.all([
        apiFetch<PostItem[]>(`/circles/${circleId}/posts`, { auth: true }),
        apiFetch<PostItem[]>("/circles/my-posts", { auth: true }),
      ]);
      setPosts(feed);
      setMyHidden(
        mine.filter((p) => p.circle_id === circleId && (p.status === "held_review" || p.status === "auto_hidden"))
      );
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Failed to load posts.");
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

  const submitPost = async (confirmSelfPii = false) => {
    if (!circleId || !body.trim()) return;
    setSubmitting(true);
    setBlockedReason(null);
    try {
      const res = await apiFetch<PostSubmitResult>(`/circles/${circleId}/posts`, {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          body: body.trim(),
          confirm_self_pii: confirmSelfPii,
          disappear_after_hours: disappearHours ?? null,
          has_image_attachment: false,
        }),
      });

      if (res.action === "warn_self_pii") {
        setPiiModalWarnings(res.self_pii_warnings);
        setRedactedPreview(res.redacted_preview || null);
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
      setBody("");

      if (res.private_crisis_guidance) {
        setPrivateCrisis(res.private_crisis_guidance);
      }
      if (res.post_status === "held_review") {
        msgApi.info("Your post is held for human moderator review to protect community safety.");
      } else if (res.post_status === "auto_hidden") {
        msgApi.warning("Your post was auto-hidden by moderation. You can appeal it below.");
      } else {
        msgApi.success("Posted anonymously.");
      }
      loadPosts();
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Failed to post.");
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
      loadPosts();
    } catch {
      // ignore
    }
  };

  const useRedactedDraft = () => {
    if (!redactedPreview || redactedPreview === body.trim()) return;
    setBody(redactedPreview);
    setPiiModalWarnings(null);
    setRedactedPreview(null);
    setRiskAcknowledged(false);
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
      msgApi.error(err instanceof Error ? err.message : "Could not send request.");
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
      msgApi.error(err instanceof Error ? err.message : "Failed to report.");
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
      msgApi.error(err instanceof Error ? err.message : "Failed to appeal.");
    }
  };

  if (!member || member.role !== "member") {
    return (
      <Card>
        <Space orientation="vertical" size={12}>
          <Typography.Title level={3} style={{ margin: 0 }}>Join to read circle posts</Typography.Title>
          <Typography.Text>Circle conversations are available to members who have joined that circle.</Typography.Text>
          <Link href="/onboarding"><Button type="primary">Join the community</Button></Link>
          <Link href="/awareness"><Button>Read public safety guidance</Button></Link>
        </Space>
      </Card>
    );
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: "100%" }}>
      {contextHolder}
      <Link href="/circles">
        <Button icon={<ArrowLeftOutlined />}>All Circles</Button>
      </Link>

      {/* Private Crisis Guidance Card (FR-4.2–4.6: visible ONLY to the author) */}
      {privateCrisis && (
        <Card
          style={{ borderColor: "#3D6B5E", background: "#F3F8F5", borderRadius: 16 }}
          title={
            <Space>
              <SafetyCertificateOutlined style={{ color: "#3D6B5E" }} />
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

      {/* Composer */}
      <Card title="Share Anonymously">
        <Space orientation="vertical" size={10} style={{ width: "100%" }}>
          <Alert
            type="info"
            showIcon
            title="Pause before you share"
            description="Names, phone numbers, usernames, workplaces, and locations can reveal who you are. Keep original details in private evidence and share a safer version here. Another member can still photograph or screenshot a visible post."
          />
          <Link href="/awareness">Read safety guidance before sharing</Link>
          <Input.TextArea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write in Amharic (አማርኛ / Latin), Afaan Oromo, Tigrinya, Somali, or English..."
          />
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
              onClick={() => submitPost(false)}
            >
              Post Anonymously
            </Button>
          </div>
        </Space>
      </Card>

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

      <Alert
        type="info"
        showIcon
        title="Posts stay inside joined circles"
        description="Text selection, copying, and printing are limited here. Screenshots or photos of a screen cannot be reliably blocked by a website, so remove identifying details before posting."
      />

      {/* Circle Feed */}
      <Space orientation="vertical" size={12} style={{ width: "100%" }}>
        {posts.map((post) => (
          <ProtectedPost key={post.id}>
          <Card style={{ borderRadius: 14 }}>
            <Space orientation="vertical" size={8} style={{ width: "100%" }}>
              <Space wrap>
                <Tag color="purple">{post.author_handle}</Tag>
                {post.author_helper_role && (
                  <Tag color="green" icon={<SafetyCertificateOutlined />}>
                    Verified {post.author_helper_role}
                  </Tag>
                )}
                <Tag>{post.language}</Tag>
                {post.expires_at && <Tag color="gold">Disappearing</Tag>}
              </Space>
              <Typography.Paragraph style={{ margin: 0, fontSize: 15 }}>{post.body}</Typography.Paragraph>
              <Space>
                <Button size="small" icon={<HeartOutlined />} onClick={() => react(post.id)}>
                  Support ({post.reactions.support || 0})
                </Button>
                <Button size="small" icon={<FlagOutlined />} onClick={() => setReportTarget(post.id)}>
                  Report
                </Button>
              </Space>
            </Space>
          </Card>
          </ProtectedPost>
        ))}
      </Space>

      {/* FR-3.4 Self-PII Warning Modal */}
      <Modal
        open={Boolean(piiModalWarnings)}
        title={<><ExclamationCircleOutlined style={{ color: "#A66A2C" }} /> Protect Your Anonymity</>}
        onCancel={() => setPiiModalWarnings(null)}
        footer={[
          <Button key="edit" type="primary" onClick={() => setPiiModalWarnings(null)}>
            Edit My Draft
          </Button>,
          <Button key="redact" onClick={useRedactedDraft} disabled={!redactedPreview || redactedPreview === body.trim()}>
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
    </Space>
  );
}
