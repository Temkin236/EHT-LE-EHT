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
import { PrivacyGuardMonitor } from "./PrivacyGuard";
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
        { href: "/settings", label: "Safety", icon: <SettingOutlined />, active: pathname === "/settings" },
      ]
    : [
        { href: "/", label: "Home", icon: <CompassOutlined />, active: pathname === "/" },
        { href: "/awareness", label: "Learn", icon: <BookOutlined />, active: pathname === "/awareness" },
        { href: "/resources", label: "Resources", icon: <SafetyOutlined />, active: isResourcesRoute },
        { href: "/onboarding", label: "Join", icon: <TeamOutlined />, active: pathname === "/onboarding" },
      ];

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
            lockToDecoy: triggerDecoy,
          }}
        >
          {locked && (!isResourcesRoute || quickExited) ? (
            <DisguisedCalculator
              secretPin={secretPin}
              mode={decoyMode}
              onUnlock={() => {
                setLocked(false);
                setQuickExited(false);
              }}
            />
          ) : (
            <div className="ehit-shell">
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
                {!isResourcesRoute && pgActive && member && (
                  <PrivacyGuardMonitor active={pgActive && !locked} onTriggerDecoy={triggerDecoy} />
                )}
                {children}
              </main>

              {/* Mobile-first Bottom Navigation (UX-3) */}
              <nav className="ehit-bottom-nav" aria-label="Mobile navigation">
                <div className="ehit-bottom-nav-inner">
                  {navItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`ehit-bottom-link${item.active ? " ehit-bottom-link--active" : ""}`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </Link>
                  ))}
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
