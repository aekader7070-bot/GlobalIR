import React, { createContext, useCallback, useContext, useMemo, useState } from "react";

export type RouteName =
  | "settings"
  | "auth"
  | "consent"
  | "library"
  | "import"
  | "document"
  | "player"
  | "account";

export interface RouteParams {
  documentId?: string;
  chapterId?: string;
  assetId?: string;
  sentenceId?: string;
  title?: string;
  chapterTitle?: string;
}

export interface NavEntry {
  name: RouteName;
  params: RouteParams;
}

interface NavContextValue {
  route: NavEntry;
  canBack: boolean;
  navigate: (name: RouteName, params?: RouteParams) => void;
  replace: (name: RouteName, params?: RouteParams) => void;
  reset: (name: RouteName, params?: RouteParams) => void;
  back: () => void;
}

const NavContext = createContext<NavContextValue | null>(null);

export function NavProvider({
  initial,
  children,
}: {
  initial: RouteName;
  children: React.ReactNode;
}) {
  const [entries, setEntries] = useState<NavEntry[]>([{ name: initial, params: {} }]);

  const navigate = useCallback((name: RouteName, params: RouteParams = {}) => {
    setEntries((prev) => [...prev, { name, params }]);
  }, []);

  const replace = useCallback((name: RouteName, params: RouteParams = {}) => {
    setEntries((prev) => [...prev.slice(0, -1), { name, params }]);
  }, []);

  const reset = useCallback((name: RouteName, params: RouteParams = {}) => {
    setEntries([{ name, params }]);
  }, []);

  const back = useCallback(() => {
    setEntries((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const value = useMemo<NavContextValue>(
    () => ({
      route: entries[entries.length - 1] ?? { name: initial, params: {} },
      canBack: entries.length > 1,
      navigate,
      replace,
      reset,
      back,
    }),
    [entries, initial, navigate, replace, reset, back],
  );

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavContextValue {
  const value = useContext(NavContext);
  if (!value) throw new Error("useNav must be used inside NavProvider");
  return value;
}
