import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, configureApi, getApiBaseUrl, setApiBaseUrl, type Quota, type Tokens, type UserProfile } from "./api";
import { clearLocalUserData } from "./lib/storage";

export const CONSENT_VERSION = "2026-11-01";
export const CONSENT_SCOPES = ["third_party_tts", "third_party_llm"] as const;

const SESSION_KEY = "gir.session.v1";
const SERVER_KEY = "gir.serverUrl.v1";
const PROFILE_KEY = "gir.profile.v1";
const CONSENT_KEY = "gir.consent.v1";

interface StoredSession extends Tokens {
  user: UserProfile;
}

interface AuthContextValue {
  loading: boolean;
  session: StoredSession | null;
  profile: UserProfile | null;
  quota: Quota | null;
  consentActive: boolean;
  sharingWarning: boolean;
  serverUrl: string;
  offline: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  grantConsent: () => Promise<void>;
  revokeConsent: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  changeServerUrl: (url: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function defaultServerUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const fromConfig = Constants.expoConfig?.extra?.apiBaseUrl;
  return typeof fromConfig === "string" ? fromConfig.replace(/\/$/, "") : "http://10.0.2.2:8787";
}

function isPrivateDevHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "10.0.2.2") return true;
  if (h.endsWith(".local")) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  const rfc1918_172 = /^172\.(\d{1,3})\./.exec(h);
  return rfc1918_172 ? Number(rfc1918_172[1]) >= 16 && Number(rfc1918_172[1]) <= 31 : false;
}

export function isValidServerUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return false;
    if (url.protocol === "https:") return true;
    // Plain HTTP is limited to emulator/loopback/private development hosts.
    return url.protocol === "http:" && isPrivateDevHost(url.hostname);
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<StoredSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [consentActive, setConsentActive] = useState(false);
  const [sharingWarning, setSharingWarning] = useState(false);
  const [serverUrl, setServerUrl] = useState(defaultServerUrl);
  const [offline, setOffline] = useState(false);

  const applySession = useCallback(async (next: StoredSession) => {
    setSession(next);
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(next));
  }, []);

  const clearSession = useCallback(async () => {
    setSession(null);
    setProfile(null);
    setQuota(null);
    setConsentActive(false);
    setSharingWarning(false);
    await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => undefined);
    await AsyncStorage.removeMany([PROFILE_KEY, CONSENT_KEY]).catch(() => undefined);
    await clearLocalUserData();
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await api.me();
      setProfile(data.user);
      setQuota(data.quota);
      setConsentActive(data.consent.active);
      setSharingWarning(Boolean(data.security?.sharingWarning));
      setOffline(false);
      await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify({ user: data.user, quota: data.quota }));
      await AsyncStorage.setItem(CONSENT_KEY, JSON.stringify({ active: data.consent.active, version: data.consent.version }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        setOffline(true);
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        await clearSession();
      }
      throw error;
    }
  }, [clearSession]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const savedServer = await AsyncStorage.getItem(SERVER_KEY).catch(() => null);
      const url = savedServer || defaultServerUrl();
      if (mounted) setServerUrl(url);
      setApiBaseUrl(url);

      const raw = await SecureStore.getItemAsync(SESSION_KEY).catch(() => null);
      if (!raw) {
        if (mounted) setLoading(false);
        return;
      }
      try {
        const stored = JSON.parse(raw) as StoredSession;
        if (!stored.accessToken || !stored.refreshToken || !stored.user) throw new Error("bad session");
        configureApi({
          baseUrl: url,
          accessToken: stored.accessToken,
          refreshToken: stored.refreshToken,
          onUnauthorized: () => {
            void clearSession();
          },
          onTokens: (tokens) => {
            const next = { ...stored, ...tokens };
            void applySession(next);
          },
        });
        if (!mounted) return;
        setSession(stored);
        setProfile(stored.user);
        const cachedProfile = await AsyncStorage.getItem(PROFILE_KEY);
        const cachedConsent = await AsyncStorage.getItem(CONSENT_KEY);
        if (cachedProfile) {
          try {
            const parsed = JSON.parse(cachedProfile) as { user: UserProfile; quota: Quota };
            if (mounted && parsed.user) {
              setProfile(parsed.user);
              setQuota(parsed.quota ?? null);
            }
          } catch {
            // Ignore corrupted cache.
          }
        }
        if (cachedConsent) {
          try {
            const parsed = JSON.parse(cachedConsent) as { active: boolean; version: string };
            if (mounted && parsed.version === CONSENT_VERSION) setConsentActive(parsed.active);
          } catch {
            // Ignore corrupted cache.
          }
        }
        await refreshProfile().catch(() => undefined);
      } catch {
        await clearSession();
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [applySession, clearSession, refreshProfile]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.login({ email: email.trim(), password });
      const next: StoredSession = { accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user };
      configureApi({
        baseUrl: serverUrl,
        accessToken: next.accessToken,
        refreshToken: next.refreshToken,
        onUnauthorized: () => {
          void clearSession();
        },
        onTokens: (tokens) => {
          void applySession({ ...next, ...tokens });
        },
      });
      await applySession(next);
      setProfile(data.user);
      await refreshProfile();
    },
    [applySession, clearSession, refreshProfile, serverUrl],
  );

  const register = useCallback(
    async (email: string, password: string, displayName: string) => {
      const data = await api.register({ email: email.trim(), password, displayName: displayName.trim() || undefined });
      const next: StoredSession = { accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user };
      configureApi({
        baseUrl: serverUrl,
        accessToken: next.accessToken,
        refreshToken: next.refreshToken,
        onUnauthorized: () => {
          void clearSession();
        },
        onTokens: (tokens) => {
          void applySession({ ...next, ...tokens });
        },
      });
      await applySession(next);
      setProfile(data.user);
      await refreshProfile();
    },
    [applySession, clearSession, refreshProfile, serverUrl],
  );

  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    await clearSession();
  }, [clearSession]);

  const grantConsent = useCallback(async () => {
    await api.grantConsent(CONSENT_VERSION, [...CONSENT_SCOPES]);
    setConsentActive(true);
    await AsyncStorage.setItem(CONSENT_KEY, JSON.stringify({ active: true, version: CONSENT_VERSION }));
  }, []);

  const revokeConsent = useCallback(async () => {
    await api.revokeConsent();
    setConsentActive(false);
    await AsyncStorage.setItem(CONSENT_KEY, JSON.stringify({ active: false, version: CONSENT_VERSION }));
  }, []);

  const changeServerUrl = useCallback(
    async (url: string) => {
      const cleaned = url.trim().replace(/\/$/, "");
      if (!isValidServerUrl(cleaned)) throw new Error("Invalid server address");
      if (cleaned === serverUrl) return;
      // Revoke the session against the OLD server before the base URL changes;
      // otherwise the refresh token would be sent to an arbitrary new host.
      setApiBaseUrl(getApiBaseUrl() || serverUrl);
      await api.logout().catch(() => undefined);
      await AsyncStorage.setItem(SERVER_KEY, cleaned);
      setServerUrl(cleaned);
      setApiBaseUrl(cleaned);
      await clearSession();
    },
    [clearSession, serverUrl],
  );

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    await clearSession();
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      session,
      profile,
      quota,
      consentActive,
      sharingWarning,
      serverUrl,
      offline,
      login,
      register,
      logout,
      grantConsent,
      revokeConsent,
      refreshProfile,
      changeServerUrl,
      deleteAccount,
    }),
    [
      loading,
      session,
      profile,
      quota,
      consentActive,
      sharingWarning,
      serverUrl,
      offline,
      login,
      register,
      logout,
      grantConsent,
      revokeConsent,
      refreshProfile,
      changeServerUrl,
      deleteAccount,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
