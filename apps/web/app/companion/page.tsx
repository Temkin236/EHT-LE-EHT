"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Card, Input, Space, Tag, Typography, message } from "antd";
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

  if (!member) {
    return (
      <Card>
        <Space orientation="vertical" size={12}>
          <Typography.Title level={4} style={{ margin: 0 }}>Private AI Companion</Typography.Title>
          <Typography.Text type="secondary">
            Join to chat privately with the safety companion. The guide and support contacts are available without joining.
          </Typography.Text>
          <Space wrap>
            <Link href="/onboarding"><Button type="primary">Join Anonymously</Button></Link>
            <Link href="/resources"><Button>Support resources</Button></Link>
          </Space>
        </Space>
      </Card>
    );
  }

  const sendMessage = async () => {
    if (!input.trim()) return;
    const userMsg: CompanionMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      text: input.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = [...messages, userMsg];
    setMessages(next);
    saveCompanionHistory(next);
    setInput("");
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
        id: `${Date.now()}-a`,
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

  const clearHistory = () => {
    clearCompanionHistory();
    setMessages([]);
    msgApi.success("Device chat history cleared.");
  };

  return (
    <Space orientation="vertical" size={14} style={{ width: "100%" }}>
      {contextHolder}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          <MessageOutlined /> Private AI Companion
        </Typography.Title>
        <Button icon={<DeleteOutlined />} onClick={clearHistory}>
          Clear Device History
        </Button>
      </div>

      <Alert
        type="info"
        showIcon
        title="Stored on Your Device Only (FR-5.3, FR-5.4)"
        description="Conversations are not saved on the server. Do not share your real name or phone number. Responses come strictly from partner-reviewed safety guidance."
      />

      <Space orientation="vertical" size={10} style={{ width: "100%" }}>
        {messages.map((m) => (
          <Card
            key={m.id}
            size="small"
            style={{
              background: m.role === "user" ? "#EFEAE0" : "#FCFBF8",
              borderRadius: 14,
            }}
          >
            <Space orientation="vertical" size={8} style={{ width: "100%" }}>
              <Tag color={m.role === "user" ? "purple" : "green"}>
                {m.role === "user" ? member.handle : "AI Companion"}
              </Tag>
              <Typography.Paragraph style={{ margin: 0, whiteSpace: "pre-line" }}>{m.text}</Typography.Paragraph>
              {m.safeSteps && m.safeSteps.length > 0 && (
                <Space orientation="vertical" size={4} style={{ width: "100%" }}>
                  {m.safeSteps.map((step, idx) => (
                    <Typography.Text key={idx}>• {step}</Typography.Text>
                  ))}
                </Space>
              )}
              {m.citedGuidance && m.citedGuidance.length > 0 && (
                <Space wrap>
                  {m.citedGuidance.map((g) => (
                    <Tag key={g.id}>Source: {g.title} (v{g.version})</Tag>
                  ))}
                </Space>
              )}
              {m.referrals && m.referrals.length > 0 && (
                <Space wrap>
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
            </Space>
          </Card>
        ))}
      </Space>

      <Card>
        <Space.Compact style={{ width: "100%" }}>
          <Input
            size="large"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPressEnter={sendMessage}
            placeholder="Ask about safety steps, rights, or support in your language..."
          />
          <Button type="primary" size="large" icon={<SendOutlined />} loading={sending} onClick={sendMessage}>
            Ask
          </Button>
        </Space.Compact>
      </Card>
    </Space>
  );
}
