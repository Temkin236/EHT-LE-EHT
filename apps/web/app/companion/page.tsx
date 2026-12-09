"use client";

import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, Select, Space, Tag, Typography, message } from "antd";
import { DeleteOutlined, MessageOutlined, PhoneOutlined, SendOutlined } from "@ant-design/icons";
import Link from "next/link";
import { apiFetch, getErrorMessage } from "@/src/lib/api";
import { useEhitApp } from "@/src/components/AppShell";
import { LANGUAGES, type LanguageCode } from "@/src/lib/i18n";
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
  language?: LanguageCode;
}

const WELCOME_BY_LANG: Record<LanguageCode, string> = {
  en: "Hi, I'm Ehit. I'm here to listen—no judgment, no rush. You can write in Amharic, Afaan Oromoo, Tigrinya, Somali, or English.",
  am: "ሰላም እህቴ፣ እኔ እህት ነኝ። ያለምንም ፍርድ ልሰማሽ እዚህ ነኝ። በአማርኛ፣ በአፋን ኦሮሞ፣ በትግርኛ፣ በሶማሊኛ ወይም በእንግሊዝኛ መጻፍ ትችያለሽ።",
  om: "Akkam obboleettii koo, ani Ehit dha. Murtoo malee si dhaggeeffachuuf as jira. Afaan Oromoo, Amaariffa, Tigiriffa, Soomaalee ykn Ingiliffaan barreessuu dandeessa.",
  ti: "ሰላም ሓብተይ፣ ኣነ እህት እየ። ብዘይ ዝኾነ ፍርዲ ክሰምዓኪ ኣብዚ ኣለኹ። ብትግርኛ፣ ኣማርኛ፣ ኣፋን ኦሮሞ፣ ሶማሊ ወይ እንግሊዝኛ ክትጽሕፊ ትኽእሊ ኢኺ።",
  so: "Salaan walaal, waxaan ahay Ehit. Waxaan halkaan u joogaa inaan ku dhegaysto—xukun la'aan. Waxaad ku qori kartaa Af-Soomaali, Amxaari, Afaan Oromoo, Tigrinya, ama Ingiriisi.",
};

const PLACEHOLDER_BY_LANG: Record<LanguageCode, string> = {
  en: "Write a message in any of the 5 languages...",
  am: "መልዕክትሽን በፈለግሽው ቋንቋ ጻፊ...",
  om: "Ergaa kee afaan barbaaddeen barreessi...",
  ti: "መልእኽትኺ ብዝደለኽዮ ቋንቋ ጽሓፊ...",
  so: "Fariintaada ku qor mid ka mid ah 5-ta luqadood...",
};

const STARTER_PROMPTS = [
  "Someone is threatening to share my private photos",
  "How do I lock down my Telegram and email accounts?",
  "What details should I save before blocking a harasser?",
];

export default function CompanionPage() {
  const { lang, setLang, member } = useEhitApp();
  const [messages, setMessages] = useState<CompanionMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [msgApi, contextHolder] = message.useMessage();
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setMessages(getCompanionHistory());
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const requestReply = async (text: string, currentMessages: CompanionMessage[], priorHistory: CompanionMessage[]) => {
    setSending(true);
    setSendError(null);
    try {
      const res = await apiFetch<CompanionApiReply>("/companion/chat", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          message: text,
          language: lang,
          history: priorHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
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
      const updated = [...currentMessages, aiMsg];
      setMessages(updated);
      saveCompanionHistory(updated);
      if (res.language && res.language !== lang) {
        setLang(res.language);
      }
      setFailedText(null);
    } catch (err) {
      const textErr = getErrorMessage(err, "Could not reach companion.");
      setSendError(textErr);
      setFailedText(text);
      msgApi.error(textErr);
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || sending) return;
    const userMsg: CompanionMessage = {
      id: `${crypto.randomUUID()}-u`,
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    const next = [...messages, userMsg];
    setMessages(next);
    saveCompanionHistory(next);
    if (!overrideText) setInput("");
    await requestReply(trimmed, next, messages);
  };

  const retryLastMessage = async () => {
    if (!failedText || sending) return;
    await requestReply(failedText, messages, messages.slice(0, -1));
  };

  if (!member) {
    return (
      <div className="ehit-surface" style={{ display: "grid", gap: 14, maxWidth: 560 }}>
        <h1 className="ehit-display ehit-display--page">Private AI Companion</h1>
        <Typography.Text type="secondary" style={{ fontSize: 15 }}>
          Join to chat privately with Ehit. The guide and support contacts are available without joining.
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
    setSendError(null);
    setFailedText(null);
    msgApi.success("Device chat cleared.");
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
        <Space wrap>
          <Select
            value={lang}
            onChange={(value) => setLang(value as LanguageCode)}
            aria-label="Companion language"
            style={{ minWidth: 150 }}
            options={LANGUAGES.map((item) => ({
              value: item.code,
              label: item.nativeLabel,
            }))}
          />
          <Link href="/resources"><Button>Support resources</Button></Link>
          {messages.length > 0 && (
            <Button icon={<DeleteOutlined />} onClick={clearHistory}>
              Clear Device History
            </Button>
          )}
        </Space>
      </div>

      {messages.length === 0 && (
        <div className="ehit-surface" style={{ display: "grid", gap: 12 }}>
          <Typography.Text strong style={{ fontSize: 14.5 }}>
            {WELCOME_BY_LANG[lang] || WELCOME_BY_LANG.en}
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
                  {m.safeSteps.map((step, idx) => <Typography.Text key={idx} style={{ fontSize: 14 }}>{step}</Typography.Text>)}
                </div>
              )}
              {m.citedGuidance && m.citedGuidance.length > 0 && (
                <Space wrap size={6}>
                  {m.citedGuidance.map((guidance) => <Tag key={guidance.id} style={{ margin: 0 }}>Source: {guidance.title} (v{guidance.version})</Tag>)}
                </Space>
              )}
              {m.referrals && m.referrals.length > 0 && (
                <Space wrap size={8}>
                  {m.referrals.slice(0, 3).map((referral) => (
                    <Button key={referral.id} size="small" icon={<PhoneOutlined />} href={`tel:${referral.phone}`}>
                      {referral.name} ({referral.phone})
                    </Button>
                  ))}
                </Space>
              )}
              {m.limitationsNotice && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{m.limitationsNotice}</Typography.Text>}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      {sendError && (
        <Alert
          type="error"
          showIcon
          title="Could not get a response"
          description={sendError}
          action={
            failedText ? (
              <Button size="small" type="primary" loading={sending} onClick={() => void retryLastMessage()}>
                Retry
              </Button>
            ) : undefined
          }
        />
      )}

      <div className="ehit-surface" style={{ padding: 14 }}>
        <Space.Compact style={{ width: "100%" }}>
          <Input
            size="large"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPressEnter={() => void sendMessage()}
            placeholder={PLACEHOLDER_BY_LANG[lang] || PLACEHOLDER_BY_LANG.en}
          />
          <Button type="primary" size="large" icon={<SendOutlined />} loading={sending} onClick={() => void sendMessage()}>
            Send
          </Button>
        </Space.Compact>
      </div>

    </div>
  );
}
