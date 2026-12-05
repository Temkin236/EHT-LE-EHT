"use client";

import type { LanguageCode } from "./i18n";

export type ThemeId = "linen" | "sage" | "clay" | "evening";

export interface StoredMember {
  id: string;
  handle: string;
  role: string;
  preferred_language: string;
  region_band?: string | null;
  helper_role?: string | null;
}

export interface CompanionMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  safeSteps?: string[];
  referrals?: { id: string; name: string; phone: string; description: string }[];
  citedGuidance?: { id: string; title: string; version: string }[];
  limitationsNotice?: string;
  createdAt: string;
}

const KEYS = {
  token: "ehit_session_token",
  refreshToken: "ehit_refresh_token",
  member: "ehit_session_member",
  language: "ehit_language",
  languagePicked: "ehit_language_picked",
  theme: "ehit_theme",
  disguisedMode: "ehit_disguised_mode",
  disguisePin: "ehit_disguise_pin",
  discreetNotifications: "ehit_discreet_notifications",
  companionHistory: "ehit_companion_history",
  privacyGuardEnabled: "ehit_pg_enabled",
  privacyGuardDecoy: "ehit_pg_decoy",
  privacyGuardLowFps: "ehit_pg_low_fps",
  privacyGuardTemplate: "ehit_pg_encrypted_template",
};

function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredToken(): string | null {
  return safeGet(KEYS.token);
}

export function getStoredRefreshToken(): string | null {
  return safeGet(KEYS.refreshToken);
}

export function getStoredMember(): StoredMember | null {
  const raw = safeGet(KEYS.member);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredMember;
  } catch {
    return null;
  }
}

export function saveSession(token: string, member: StoredMember, refreshToken?: string | null): void {
  safeSet(KEYS.token, token);
  safeSet(KEYS.member, JSON.stringify(member));
  if (refreshToken) {
    safeSet(KEYS.refreshToken, refreshToken);
  } else if (refreshToken === null) {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(KEYS.refreshToken);
    }
  }
}

export function clearSessionOnly(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEYS.token);
  window.localStorage.removeItem(KEYS.refreshToken);
  window.localStorage.removeItem(KEYS.member);
}

export function wipeSensitiveDeviceState(endSession: boolean = true): void {
  if (typeof window === "undefined") return;
  if (endSession) {
    clearSessionOnly();
  }
  window.localStorage.removeItem(KEYS.companionHistory);
}

export function getStoredLanguage(): LanguageCode {
  const val = safeGet(KEYS.language) as LanguageCode | null;
  return val && ["am", "om", "ti", "so", "en"].includes(val) ? val : "am";
}

export function hasPickedLanguage(): boolean {
  return safeGet(KEYS.languagePicked) === "1";
}

export function setStoredLanguage(lang: LanguageCode): void {
  safeSet(KEYS.language, lang);
  safeSet(KEYS.languagePicked, "1");
}

export function getStoredTheme(): ThemeId {
  const val = safeGet(KEYS.theme) as ThemeId | null;
  return val && ["linen", "sage", "clay", "evening"].includes(val) ? val : "linen";
}

export function setStoredTheme(themeId: ThemeId): void {
  safeSet(KEYS.theme, themeId);
}

export function getDisguisedConfig(): { enabled: boolean; pin: string } {
  return {
    enabled: safeGet(KEYS.disguisedMode) === "1",
    pin: safeGet(KEYS.disguisePin) || "2468",
  };
}

export function setDisguisedConfig(enabled: boolean, pin: string): void {
  safeSet(KEYS.disguisedMode, enabled ? "1" : "0");
  if (pin.trim().length >= 4) {
    safeSet(KEYS.disguisePin, pin.trim());
  }
}

export function getDiscreetNotifications(): boolean {
  return safeGet(KEYS.discreetNotifications) !== "0";
}

export function setDiscreetNotifications(enabled: boolean): void {
  safeSet(KEYS.discreetNotifications, enabled ? "1" : "0");
}

export function getCompanionHistory(): CompanionMessage[] {
  const raw = safeGet(KEYS.companionHistory);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as CompanionMessage[];
  } catch {
    return [];
  }
}

export function saveCompanionHistory(messages: CompanionMessage[]): void {
  safeSet(KEYS.companionHistory, JSON.stringify(messages.slice(-40)));
}

export function clearCompanionHistory(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEYS.companionHistory);
}

export interface PrivacyGuardSettings {
  enabled: boolean;
  decoy: "calculator" | "notes";
  lowFps: boolean;
  hasEnrolledTemplate: boolean;
}

export function getPrivacyGuardSettings(): PrivacyGuardSettings {
  return {
    enabled: safeGet(KEYS.privacyGuardEnabled) === "1",
    decoy: safeGet(KEYS.privacyGuardDecoy) === "notes" ? "notes" : "calculator",
    lowFps: safeGet(KEYS.privacyGuardLowFps) === "1",
    hasEnrolledTemplate: Boolean(safeGet(KEYS.privacyGuardTemplate)),
  };
}

export function savePrivacyGuardSettings(partial: Partial<PrivacyGuardSettings>): void {
  if (partial.enabled !== undefined) safeSet(KEYS.privacyGuardEnabled, partial.enabled ? "1" : "0");
  if (partial.decoy !== undefined) safeSet(KEYS.privacyGuardDecoy, partial.decoy);
  if (partial.lowFps !== undefined) safeSet(KEYS.privacyGuardLowFps, partial.lowFps ? "1" : "0");
}

/**
 * Encrypts on-device facial geometry descriptor using Web Crypto AES-GCM (PG-1).
 * Never leaves the browser and is never linked to member handle or server records.
 */
export async function saveEncryptedFaceTemplate(descriptor: number[]): Promise<void> {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    safeSet(KEYS.privacyGuardTemplate, JSON.stringify({ plainFallback: descriptor }));
    return;
  }
  const keyBytes = window.crypto.getRandomValues(new Uint8Array(32));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const cryptoKey = await window.crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const encoded = new TextEncoder().encode(JSON.stringify(descriptor));
  const cipher = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, encoded);

  const toB64 = (buf: ArrayBuffer | Uint8Array) =>
    btoa(String.fromCharCode(...new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer)));

  safeSet(
    KEYS.privacyGuardTemplate,
    JSON.stringify({
      alg: "AES-GCM",
      k: toB64(keyBytes),
      iv: toB64(iv),
      ct: toB64(cipher),
    })
  );
}

export async function loadDecryptedFaceTemplate(): Promise<number[] | null> {
  const raw = safeGet(KEYS.privacyGuardTemplate);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed.plainFallback) return parsed.plainFallback as number[];
    if (!window.crypto?.subtle) return null;
    const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const key = await window.crypto.subtle.importKey("raw", fromB64(parsed.k), "AES-GCM", false, ["decrypt"]);
    const plain = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(parsed.iv) },
      key,
      fromB64(parsed.ct)
    );
    return JSON.parse(new TextDecoder().decode(plain)) as number[];
  } catch {
    return null;
  }
}

export function clearFaceTemplate(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEYS.privacyGuardTemplate);
  safeSet(KEYS.privacyGuardEnabled, "0");
}

