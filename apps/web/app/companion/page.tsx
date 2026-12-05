"use client";

import React, { useEffect, useState } from "react";
import { Button, Input, Space, Tag, Typography, message } from "antd";
import { DeleteOutlined, MessageOutlined, PhoneOutlined, SendOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";
import {
  clearCompanionHistory,
  type CompanionMessage,
  getCompanionHistory,
  saveCompanionHistory,
} from "@/src/lib/storage";

interface CompanionApiReply {
  reply: string;
  safe_steps: string[];
  cited_guidance: { id: string; title: string; version: string }[];
  referrals: { id: string; name: string; phone: string; description: string }[];
  limitations_notice: string;
  model_used: string;
}

const STARTER_PROMPTS = [
  "Someone is threatening to share my private photos",
  "How do I lock down my Telegram and email accounts?",
  "What details should I save before blocking a harasser?",
];

export default function CompanionPage() {
  const { lang, member } = useEhitApp();
  const [messages, setMessages] = useState<CompanionMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [msgApi, contextHolder] = message.useMessage();

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setMessages(getCompanionHistory());
    });
    return () => {
      active = false;
    };
  }, []);

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text) return;
    const userMsg: CompanionMessage = {
      id: `${crypto.randomUUID()}-u`,
      role: "user",
      text,
      createdAt: new Date().toISOString(),
    };
    const next = [...messages, userMsg];
    setMessages(next);
    saveCompanionHistory(next);
    if (!overrideText) setInput("");
    setSending(true);
    try {
      const res = await apiFetch<CompanionApiReply>("/companion/chat", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          message: userMsg.text,
          language: lang,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const aiMsg: CompanionMessage = {
        id: `${crypto.randomUUID()}-a`,
        role: "assistant",
        text: res.reply,
        safeSteps: res.safe_steps,
        referrals: res.referrals,
        citedGuidance: res.cited_guidance,
        limitationsNotice: res.limitations_notice,
        createdAt: new Date().toISOString(),
      };
      const updated = [...next, aiMsg];
      setMessages(updated);
      saveCompanionHistory(updated);
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : "Could not reach companion.");
    } finally {
      setSending(false);
    }
  };

  if (!member) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Private AI Companion</h1>
        <Typography.Text type="secondary" style={{ fontSize: 15 }}>
          Join to chat privately with the safety companion. The guide and support contacts are available without joining.
        </Typography.Text>
        <Space wrap size={10}>
          <Link href="/onboarding"><Button type="primary" size="large">Join Anonymously</Button></Link>
          <Link href="/resources"><Button size="large">Support resources</Button></Link>
        </Space>
      </div>
    );
  }

  const clearHistory = () => {
    clearCompanionHistory();
    setMessages([]);
    msgApi.success("Device chat history cleared.");
  };

  return (
    <div className="ehit-stack">
      {contextHolder}
      <div className="ehit-page-head">
        <div style={{ display: "grid", gap: 6 }}>
          <span className="ehit-eyebrow">Stored on your device only</span>
          <h1 className="ehit-display ehit-display--page">
            <MessageOutlined style={{ marginRight: 8, fontSize: 24, color: "var(--sage)" }} />
            Private AI Companion
          </h1>
          <Typography.Text type="secondary">
            History stays on this device; avoid entering your real name or phone number.
          </Typography.Text>
        </div>
        <Button icon={<DeleteOutlined />} onClick={clearHistory}>
          Clear Device History
        </Button>
      </div>

      {messages.length === 0 && (
        <div className="ehit-surface" style={{ display: "grid", gap: 12 }}>
          <Typography.Text strong style={{ fontSize: 14.5 }}>
            Ask a safety question in your language, or start from one of these topics:
          </Typography.Text>
          <div className="companion-starter-grid">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="companion-starter-chip"
                onClick={() => void sendMessage(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      {messages.length > 0 && (
        <div className="companion-stream">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`companion-msg ${m.role === "user" ? "companion-msg--user" : "companion-msg--assistant"}`}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Tag color={m.role === "user" ? "purple" : "green"} style={{ margin: 0 }}>
                  {m.role === "user" ? member.handle : "AI Companion"}
                </Tag>
                <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </Typography.Text>
              </div>
              <Typography.Paragraph style={{ margin: 0, whiteSpace: "pre-line", fontSize: 15, lineHeight: 1.6 }}>
                {m.text}
              </Typography.Paragraph>
              {m.safeSteps && m.safeSteps.length > 0 && (
                <div style={{ display: "grid", gap: 6, padding: "10px 12px", background: "var(--bg-canvas)", borderRadius: 10, border: "1px solid var(--border)" }}>
                  {m.safeSteps.map((step, idx) => (
                    <Typography.Text key={idx} style={{ fontSize: 14 }}>• {step}</Typography.Text>
                  ))}
                </div>
              )}
              {m.citedGuidance && m.citedGuidance.length > 0 && (
                <Space wrap size={6}>
                  {m.citedGuidance.map((g) => (
                    <Tag key={g.id} style={{ margin: 0 }}>Source: {g.title} (v{g.version})</Tag>
                  ))}
                </Space>
              )}
              {m.referrals && m.referrals.length > 0 && (
                <Space wrap size={8}>
                  {m.referrals.slice(0, 3).map((r) => (
                    <Button key={r.id} size="small" icon={<PhoneOutlined />} href={`tel:${r.phone}`}>
                      {r.name} ({r.phone})
                    </Button>
                  ))}
                </Space>
              )}
              {m.limitationsNotice && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {m.limitationsNotice}
                </Typography.Text>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="ehit-surface" style={{ padding: 14 }}>
        <Space.Compact style={{ width: "100%" }}>
          <Input
            size="large"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPressEnter={() => void sendMessage()}
            placeholder="Ask about safety steps, rights, or support in your language..."
          />
          <Button type="primary" size="large" icon={<SendOutlined />} loading={sending} onClick={() => void sendMessage()}>
            Ask
          </Button>
        </Space.Compact>
      </div>
    </div>
  );
}
