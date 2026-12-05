"use client";

import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Input, Select, Space, Typography, message } from "antd";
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

  if (!member) {
    return (
      <Card>
        <Space orientation="vertical" size={12}>
          <Typography.Title level={4} style={{ margin: 0 }}>Private AI Companion</Typography.Title>
          <Typography.Text type="secondary">
            Join to chat privately with Ehit. The guide and support contacts are available without joining.
          </Typography.Text>
          <Space wrap>
            <Link href="/onboarding"><Button type="primary">Join Anonymously</Button></Link>
            <Link href="/resources"><Button>Support resources</Button></Link>
          </Space>
        </Space>
      </Card>
    );
  }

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
        id: `${Date.now()}-a`,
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

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    const userMsg: CompanionMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    const next = [...messages, userMsg];
    setMessages(next);
    saveCompanionHistory(next);
    setInput("");
    await requestReply(trimmed, next, messages);
  };

  const retryLastMessage = async () => {
    if (!failedText || sending) return;
    await requestReply(failedText, messages, messages.slice(0, -1));
  };

  const clearHistory = () => {
    clearCompanionHistory();
    setMessages([]);
    setSendError(null);
    setFailedText(null);
    msgApi.success("Device chat cleared.");
  };

  const latestNotice = [...messages].reverse().find((m) => m.limitationsNotice)?.limitationsNotice;

  return (
    <Space orientation="vertical" size={12} style={{ width: "100%" }}>
      {contextHolder}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          <MessageOutlined /> Chat with Ehit
        </Typography.Title>
        <Space wrap>
          <Select
            size="small"
            value={lang}
            onChange={(value) => setLang(value as LanguageCode)}
            aria-label="Companion language"
            style={{ minWidth: 150 }}
            options={LANGUAGES.map((item) => ({
              value: item.code,
              label: item.nativeLabel,
            }))}
          />
          <Link href="/crisis"><Button size="small">Helplines</Button></Link>
          {messages.length > 0 && (
            <Button size="small" icon={<DeleteOutlined />} onClick={clearHistory}>
              Clear Chat
            </Button>
          )}
        </Space>
      </div>

      <Alert
        type="info"
        showIcon
        title="Private & stored only on your device"
        description="You can talk freely here without judgment. Please don't share your real name or phone number."
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "4px 0" }}>
        {messages.length === 0 && (
          <div
            style={{
              alignSelf: "flex-start",
              maxWidth: "86%",
              background: "#FCFBF8",
              border: "1px solid #E5DFD3",
              borderRadius: "16px 16px 16px 4px",
              padding: "12px 14px",
            }}
          >
            <Typography.Text style={{ fontSize: 15 }}>
              {WELCOME_BY_LANG[lang] || WELCOME_BY_LANG.en}
            </Typography.Text>
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === "user";
          const hasExtras = Boolean(m.safeSteps?.length || m.citedGuidance?.length);
          return (
            <div
              key={m.id}
              style={{
                alignSelf: isUser ? "flex-end" : "flex-start",
                maxWidth: "86%",
                background: isUser ? "#5B3E6B" : "#FCFBF8",
                color: isUser ? "#FFFFFF" : "#232126",
                border: isUser ? "none" : "1px solid #E5DFD3",
                borderRadius: isUser ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                padding: "11px 14px",
              }}
            >
              <Typography.Paragraph
                style={{
                  margin: 0,
                  whiteSpace: "pre-line",
                  color: isUser ? "#FFFFFF" : "#232126",
                  fontSize: 15,
                  lineHeight: 1.5,
                }}
              >
                {m.text}
              </Typography.Paragraph>

              {!isUser && m.referrals && m.referrals.length > 0 && (
                <Space wrap size={6} style={{ marginTop: 10 }}>
                  {m.referrals.slice(0, 2).map((r) => (
                    <Button key={r.id} size="small" shape="round" icon={<PhoneOutlined />} href={`tel:${r.phone}`}>
                      {r.name.split(" (")[0]} · {r.phone}
                    </Button>
                  ))}
                </Space>
              )}

              {!isUser && hasExtras && (
                <details style={{ marginTop: 8, fontSize: 12, color: "#5A5660" }}>
                  <summary style={{ cursor: "pointer" }}>More steps & sources</summary>
                  {m.safeSteps && m.safeSteps.length > 0 && (
                    <ul style={{ margin: "6px 0 4px", paddingLeft: 18 }}>
                      {m.safeSteps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                  )}
                  {m.citedGuidance && m.citedGuidance.length > 0 && (
                    <div>Sources: {m.citedGuidance.map((g) => g.title).join(" · ")}</div>
                  )}
                </details>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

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

      <Card size="small" style={{ borderRadius: 14 }}>
        <Space.Compact style={{ width: "100%" }}>
          <Input
            size="large"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPressEnter={sendMessage}
            placeholder={PLACEHOLDER_BY_LANG[lang] || PLACEHOLDER_BY_LANG.en}
          />
          <Button type="primary" size="large" icon={<SendOutlined />} loading={sending} onClick={sendMessage}>
            Send
          </Button>
        </Space.Compact>
      </Card>

      {latestNotice && (
        <Typography.Text type="secondary" style={{ fontSize: 12, textAlign: "center", display: "block" }}>
          {latestNotice}
        </Typography.Text>
      )}
    </Space>
  );
}
