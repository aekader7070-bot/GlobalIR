import { StatusBar } from "expo-status-bar";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LocaleProvider } from "./i18n";
import { AuthProvider, useAuth } from "./auth";
import { StackNavigator } from "./nav/Stack";
import type { RouteName } from "./nav/navigation";

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <LocaleProvider>
        <AuthProvider>
          <RootRouter />
        </AuthProvider>
      </LocaleProvider>
    </SafeAreaProvider>
  );
}

function RootRouter() {
  const { loading, session, consentActive } = useAuth();
  if (loading) return null;
  const initial: RouteName = !session ? "auth" : !consentActive ? "consent" : "library";
  // Remount the navigation stack whenever the authentication root changes.
  return <StackNavigator key={initial} initial={initial} />;
}
