"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { Alert, Button, ConfigProvider, Modal, Select, Space, Typography } from "antd";
import {
  BgColorsOutlined,
  BookOutlined,
  CompassOutlined,
  GlobalOutlined,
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
import { getEhitThemeConfig } from "@/src/lib/theme";
import { LANGUAGES, type LanguageCode, t } from "@/src/lib/i18n";
import {
  type DecoyScreenMode,
  getDisguisedConfig,
  getPrivacyGuardSettings,
  getStoredLanguage,
  getStoredMember,
  getStoredTheme,
  hasPickedLanguage,
  setStoredLanguage,
  setStoredTheme,
  type StoredMember,
  type ThemeId,
  wipeSensitiveDeviceState,
} from "@/src/lib/storage";
import { DisguisedCalculator } from "./DisguisedCalculator";
import { type DecoyLockReason, PrivacyGuardMonitor } from "./PrivacyGuard";
import { ThemePicker } from "./ThemePicker";

interface AppCtx {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  themeId: ThemeId;
  setThemeId: (theme: ThemeId) => void;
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

function EhitMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9.5" cy="12" r="6.25" stroke="var(--plum)" strokeWidth="1.75" />
      <circle cx="14.5" cy="12" r="6.25" stroke="var(--plum)" strokeWidth="1.75" opacity="0.6" />
      <circle cx="12" cy="12" r="2" fill="var(--clay)" />
    </svg>
  );
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [lang, setLangState] = useState<LanguageCode>("am");
  const [themeId, setThemeIdState] = useState<ThemeId>("linen");
  const [member, setMember] = useState<StoredMember | null>(null);
  const [showLangModal, setShowLangModal] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [locked, setLocked] = useState(false);
  const [lockReason, setLockReason] = useState<DecoyLockReason>(null);
  const [quickExited, setQuickExited] = useState(false);
  const [decoyMode, setDecoyMode] = useState<DecoyScreenMode>("recipe");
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
      const storedTheme = getStoredTheme();
      setThemeIdState(storedTheme);
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-theme", storedTheme);
      }

      const currentMember = getStoredMember();
      setMember(currentMember);

      const dis = getDisguisedConfig();
      setSecretPin(dis.pin);
      if (dis.enabled && pathname !== "/resources" && pathname !== "/crisis") {
        setLocked(true);
        setLockReason("manual_pin");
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

  const setThemeId = (next: ThemeId) => {
    setThemeIdState(next);
    setStoredTheme(next);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", next);
    }
  };

  /**
   * FR-10.1 / UX-5: Immediately clear visible screen, wipe session + companion history,
   * replace URL history, and present plausible neutral calculator screen.
   */
  const quickExit = useCallback(() => {
    revokeSessionRemote();
    wipeSensitiveDeviceState(true);
    setMember(null);
    setPgActive(false);
    setDecoyMode("calculator");
    setLocked(true);
    setLockReason("quick_exit");
    setQuickExited(true);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/");
    }
  }, []);

  const triggerManualDecoy = useCallback(() => {
    if (pathname === "/resources" || pathname === "/crisis") return;
    const pg = getPrivacyGuardSettings();
    setDecoyMode(pg.decoy);
    setLocked(true);
    setLockReason("manual_pin");
  }, [pathname]);

  const triggerPrivacyDecoy = useCallback(() => {
    if (pathname === "/resources" || pathname === "/crisis") return;
    const pg = getPrivacyGuardSettings();
    setDecoyMode(pg.decoy);
    setLocked(true);
    setLockReason((prev) => (prev === "quick_exit" || prev === "manual_pin" ? prev : "privacy_guard"));
  }, [pathname]);

  const restoreFromPrivacyDecoy = useCallback(() => {
    setLocked(false);
    setLockReason(null);
  }, []);

  const copy = t(lang);
  const isResourcesRoute = pathname === "/resources" || pathname === "/crisis";
  const currentLangShort = lang.toUpperCase();

  const navItems: NavItem[] = member
    ? [
        { href: "/app", label: "Home", icon: <CompassOutlined />, active: pathname === "/app" },
        ...(member.role === "member"
          ? [
              {
                href: "/community",
                label: copy.community,
                icon: <TeamOutlined />,
                active: pathname === "/community" || pathname.startsWith("/circles"),
              },
              {
                href: "/evidence",
                label: "Evidence",
                icon: <LockOutlined />,
                active: pathname === "/evidence",
              },
              {
                href: "/companion",
                label: "AI Help",
                icon: <MessageOutlined />,
                active: pathname === "/companion",
              },
            ]
          : []),
        ...(member.role === "admin"
          ? [{ href: "/admin", label: "Admin", icon: <SettingOutlined />, active: pathname === "/admin" }]
          : []),
        { href: "/settings", label: "Safety", icon: <SettingOutlined />, active: pathname === "/settings" },
      ]
    : [
        { href: "/", label: "Home", icon: <CompassOutlined />, active: pathname === "/" },
        { href: "/awareness", label: "Learn", icon: <BookOutlined />, active: pathname === "/awareness" },
        { href: "/resources", label: "Resources", icon: <SafetyOutlined />, active: isResourcesRoute },
        { href: "/onboarding", label: "Join", icon: <TeamOutlined />, active: pathname === "/onboarding" },
      ];
  const showDecoyOverlay = locked && (!isResourcesRoute || quickExited);

  return (
    <AntdRegistry>
      <ConfigProvider theme={getEhitThemeConfig(themeId)}>
        <AppContext.Provider
          value={{
            lang,
            setLang,
            themeId,
            setThemeId,
            member,
            refreshMember,
            quickExit,
            lockToDecoy: triggerManualDecoy,
          }}
        >
          {showDecoyOverlay && (
            <DisguisedCalculator
              secretPin={secretPin}
              mode={decoyMode}
              onUnlock={() => {
                setLocked(false);
                setLockReason(null);
                setQuickExited(false);
              }}
            />
          )}

          {!isResourcesRoute && pgActive && member && !quickExited && (
            <PrivacyGuardMonitor
              active={pgActive && !quickExited}
              isLocked={showDecoyOverlay}
              lockReason={lockReason}
              onTriggerDecoy={triggerPrivacyDecoy}
              onRestoreFromDecoy={restoreFromPrivacyDecoy}
            />
          )}

          {!quickExited && (
            <div
              aria-hidden={showDecoyOverlay}
              inert={showDecoyOverlay || undefined}
              style={{
                minHeight: "100vh",
                background: "#F7F5F0",
                paddingBottom: 84,
                visibility: showDecoyOverlay ? "hidden" : "visible",
                pointerEvents: showDecoyOverlay ? "none" : "auto",
              }}
            >
              {/* Persistent Top Safety Bar (UX-1, FR-10.1) */}
              <header className="ehit-header">
                <div className="ehit-header-inner">
                  <div className="ehit-brand-group">
                    <Link href={member ? "/app" : "/"} className="ehit-brand">
                      <EhitMark />
                      <span>{copy.appName}</span>
                    </Link>
                    {member && (
                      <span className="ehit-handle-pill" title={member.handle}>
                        {member.handle}
                      </span>
                    )}
                  </div>

                  <nav className="ehit-nav-desktop" aria-label="Primary navigation">
                    {navItems.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`ehit-nav-link${item.active ? " ehit-nav-link--active" : ""}`}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </nav>

                  <div className="ehit-header-actions">
                    <button
                      type="button"
                      className="ehit-lang-btn"
                      onClick={() => setShowThemeModal(true)}
                      aria-label="Choose color theme"
                      title="Color theme"
                    >
                      <BgColorsOutlined />
                    </button>
                    <button
                      type="button"
                      className="ehit-lang-btn"
                      onClick={() => setShowLangModal(true)}
                      aria-label={copy.chooseLanguage}
                    >
                      <GlobalOutlined />
                      <span>{currentLangShort}</span>
                    </button>
                    <Button
                      danger
                      type="primary"
                      icon={<LogoutOutlined />}
                      onClick={quickExit}
                      className="ehit-exit-btn"
                    >
                      {copy.quickExit}
                    </Button>
                  </div>
                </div>
              </header>

              <main className="ehit-main">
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

              {/* Language Selector Modal (Section 4.1) */}
              <Modal
                open={showLangModal}
                title={copy.chooseLanguage}
                footer={null}
                closable={true}
                onCancel={() => setShowLangModal(false)}
              >
                <Space orientation="vertical" size={12} style={{ width: "100%" }}>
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

              {/* Color Theme Picker Modal */}
              <Modal
                open={showThemeModal}
                title="Appearance"
                footer={null}
                closable={true}
                onCancel={() => setShowThemeModal(false)}
              >
                <Space orientation="vertical" size={12} style={{ width: "100%" }}>
                  <Typography.Text type="secondary">
                    Choose a calm palette or low-glare evening theme for this device:
                  </Typography.Text>
                  <ThemePicker
                    value={themeId}
                    onChange={(next) => {
                      setThemeId(next);
                      setShowThemeModal(false);
                    }}
                  />
                </Space>
              </Modal>
            </div>
          )}
        </AppContext.Provider>
      </ConfigProvider>
    </AntdRegistry>
  );
}
