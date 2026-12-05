"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { Alert, Button, ConfigProvider, Modal, Select, Space, Tag, Typography } from "antd";
import {
  BookOutlined,
  CompassOutlined,
  LockOutlined,
  LogoutOutlined,
  MessageOutlined,
  SafetyOutlined,
  SettingOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SESSION_EXPIRED_EVENT, SESSION_REFRESHED_EVENT, revokeSessionRemote } from "@/src/lib/api";
import { ehitTheme } from "@/src/lib/theme";
import { LANGUAGES, type LanguageCode, t } from "@/src/lib/i18n";
import {
  getDisguisedConfig,
  getPrivacyGuardSettings,
  getStoredLanguage,
  getStoredMember,
  hasPickedLanguage,
  setStoredLanguage,
  type StoredMember,
  wipeSensitiveDeviceState,
} from "@/src/lib/storage";
import { DisguisedCalculator } from "./DisguisedCalculator";
import { PrivacyGuardMonitor } from "./PrivacyGuard";

interface AppCtx {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  member: StoredMember | null;
  refreshMember: () => void;
  quickExit: () => void;
  lockToDecoy: () => void;
}

const AppContext = createContext<AppCtx | null>(null);

export function useEhitApp(): AppCtx {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useEhitApp must be used within AppShell");
  }
  return ctx;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [lang, setLangState] = useState<LanguageCode>("am");
  const [member, setMember] = useState<StoredMember | null>(null);
  const [showLangModal, setShowLangModal] = useState(false);
  const [locked, setLocked] = useState(false);
  const [quickExited, setQuickExited] = useState(false);
  const [decoyMode, setDecoyMode] = useState<"calculator" | "notes">("calculator");
  const [secretPin, setSecretPin] = useState("2468");
  const [pgActive, setPgActive] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const refreshMember = useCallback(() => {
    const nextMember = getStoredMember();
    setMember(nextMember);
    if (nextMember) {
      setSessionNotice(null);
    }
    const dis = getDisguisedConfig();
    setSecretPin(dis.pin);
    const pg = getPrivacyGuardSettings();
    setPgActive(pg.enabled);
    setDecoyMode(pg.decoy);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onExpired = (event: Event) => {
      const custom = event as CustomEvent<string | undefined>;
      setMember(null);
      setSessionNotice(custom.detail || "Your anonymous session expired. Please verify or sign in again.");
    };
    const onRefreshed = () => {
      refreshMember();
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    window.addEventListener(SESSION_REFRESHED_EVENT, onRefreshed);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
      window.removeEventListener(SESSION_REFRESHED_EVENT, onRefreshed);
    };
  }, [refreshMember]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setLangState(getStoredLanguage());
      const currentMember = getStoredMember();
      setMember(currentMember);

      const dis = getDisguisedConfig();
      setSecretPin(dis.pin);
      if (dis.enabled && pathname !== "/resources" && pathname !== "/crisis") {
        setLocked(true);
      }

      const pg = getPrivacyGuardSettings();
      setPgActive(pg.enabled);
      setDecoyMode(pg.decoy);

      // Public support information remains readable without joining.
      if (!hasPickedLanguage() && pathname !== "/resources" && pathname !== "/crisis") {
        setShowLangModal(true);
      }
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  const setLang = (next: LanguageCode) => {
    setLangState(next);
    setStoredLanguage(next);
    setShowLangModal(false);
  };

  /**
   * FR-10.1 / UX-5: Immediately clear visible screen, wipe session + companion history,
   * replace URL history, and present plausible neutral calculator screen.
   */
  const quickExit = useCallback(() => {
    revokeSessionRemote();
    wipeSensitiveDeviceState(true);
    setMember(null);
    setDecoyMode("calculator");
    setLocked(true);
    setQuickExited(true);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/");
    }
  }, []);

  const triggerDecoy = useCallback(() => {
    if (pathname === "/resources" || pathname === "/crisis") return;
    const pg = getPrivacyGuardSettings();
    setDecoyMode(pg.decoy);
    setLocked(true);
  }, [pathname]);

  const copy = t(lang);
  const isResourcesRoute = pathname === "/resources" || pathname === "/crisis";

  return (
    <AntdRegistry>
      <ConfigProvider theme={ehitTheme}>
        <AppContext.Provider
          value={{
            lang,
            setLang,
            member,
            refreshMember,
            quickExit,
            lockToDecoy: triggerDecoy,
          }}
        >
          {locked && (!isResourcesRoute || quickExited) ? (
            <DisguisedCalculator
              secretPin={secretPin}
              mode={decoyMode}
              onUnlock={() => { setLocked(false); setQuickExited(false); }}
            />
          ) : (
            <div style={{ minHeight: "100vh", background: "#F7F5F0", paddingBottom: 84 }}>
              {/* Persistent Top Safety Bar (UX-1, FR-10.1) */}
              <header
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 50,
                  background: "#FCFBF8",
                  borderBottom: "1px solid #E5DFD3",
                  padding: "10px 14px",
                }}
              >
                <div
                  style={{
                    maxWidth: 880,
                    margin: "0 auto",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <Space size={8}>
                    <Link href="/" style={{ fontWeight: 700, fontSize: 17, color: "#5B3E6B" }}>
                      {copy.appName}
                    </Link>
                    {member && (
                      <Tag color="purple" style={{ margin: 0 }}>
                        {member.handle}
                      </Tag>
                    )}
                  </Space>

                  <Space size={8}>
                    <Link href={member ? (member.role === "member" ? "/community" : "/app") : "/onboarding"}>
                      <Button type="primary" size="middle" icon={<TeamOutlined />}>
                        {member ? (member.role === "member" ? copy.openCommunity : "My dashboard") : copy.joinCommunity}
                      </Button>
                    </Link>
                    <Button
                      danger
                      type="primary"
                      size="middle"
                      icon={<LogoutOutlined />}
                      onClick={quickExit}
                      style={{ background: "#9E3B42", borderColor: "#9E3B42" }}
                    >
                      {copy.quickExit}
                    </Button>
                  </Space>
                </div>
              </header>

              <main style={{ maxWidth: 880, margin: "0 auto", padding: "16px 14px" }}>
                {sessionNotice && !member && (
                  <Alert
                    type="warning"
                    showIcon
                    closable
                    onClose={() => setSessionNotice(null)}
                    style={{ marginBottom: 14 }}
                    title="Session ended"
                    description={sessionNotice}
                    action={
                      <Space wrap>
                        <Link href="/onboarding"><Button size="small" type="primary">Verify & Rejoin</Button></Link>
                        <Link href="/staff"><Button size="small">Staff Sign-In</Button></Link>
                      </Space>
                    }
                  />
                )}
                {!isResourcesRoute && pgActive && member && (
                  <PrivacyGuardMonitor active={pgActive && !locked} onTriggerDecoy={triggerDecoy} />
                )}
                {children}
              </main>

              {/* Mobile-first Bottom Navigation (UX-3) */}
              <nav
                  style={{
                    position: "fixed",
                    bottom: 0,
                    left: 0,
                    right: 0,
                    background: "#FCFBF8",
                    borderTop: "1px solid #E5DFD3",
                    padding: "8px 10px",
                    zIndex: 50,
                  }}
                >
                  <div
                    style={{
                      maxWidth: 880,
                      margin: "0 auto",
                      display: "flex",
                      justifyContent: "space-around",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    {member ? (
                      <>
                        <Link href="/app"><Button type={pathname === "/app" ? "primary" : "text"} icon={<CompassOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Home</Button></Link>
                        {member.role === "member" && (
                          <>
                            <Link href="/community"><Button type={pathname === "/community" || pathname.startsWith("/circles") ? "primary" : "text"} icon={<TeamOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>{copy.community}</Button></Link>
                            <Link href="/evidence"><Button type={pathname === "/evidence" ? "primary" : "text"} icon={<LockOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Evidence</Button></Link>
                            <Link href="/companion"><Button type={pathname === "/companion" ? "primary" : "text"} icon={<MessageOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>AI Help</Button></Link>
                          </>
                        )}
                        <Link href="/settings"><Button type={pathname === "/settings" ? "primary" : "text"} icon={<SettingOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Safety</Button></Link>
                      </>
                    ) : (
                      <>
                        <Link href="/"><Button type={pathname === "/" ? "primary" : "text"} icon={<CompassOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Home</Button></Link>
                        <Link href="/awareness"><Button type={pathname === "/awareness" ? "primary" : "text"} icon={<BookOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Learn</Button></Link>
                        <Link href="/resources"><Button type={pathname === "/resources" ? "primary" : "text"} icon={<SafetyOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Resources</Button></Link>
                        <Link href="/onboarding"><Button type={pathname === "/onboarding" ? "primary" : "text"} icon={<TeamOutlined />} style={{ paddingInline: 4, fontSize: 12 }}>Join</Button></Link>
                      </>
                    )}
                  </div>
              </nav>

              {/* First-launch Language Selector (Section 4.1) */}
              <Modal
                open={showLangModal}
                title={copy.chooseLanguage}
                footer={null}
                closable={true}
                onCancel={() => setShowLangModal(false)}
              >
                <Space orientation="vertical" size={10} style={{ width: "100%" }}>
                  <Typography.Text type="secondary">
                    Select your preferred language (you can change this anytime in Safety & Settings):
                  </Typography.Text>
                  <Select
                    value={lang}
                    onChange={(v) => setLang(v)}
                    size="large"
                    style={{ width: "100%" }}
                    options={LANGUAGES.map((l) => ({
                      value: l.code,
                      label: `${l.nativeLabel} (${l.label})`,
                    }))}
                  />
                  <Button type="primary" block size="large" onClick={() => setLang(lang)}>
                    Continue
                  </Button>
                </Space>
              </Modal>
            </div>
          )}
        </AppContext.Provider>
      </ConfigProvider>
    </AntdRegistry>
  );
}
