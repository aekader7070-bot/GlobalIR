import React from "react";
import { StyleSheet, View } from "react-native";
import { NavProvider, useNav, type RouteName } from "./navigation";
import { SettingsScreen } from "../screens/SettingsScreen";
import { AuthScreen } from "../screens/AuthScreen";
import { ConsentScreen } from "../screens/ConsentScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { ImportScreen } from "../screens/ImportScreen";
import { DocumentScreen } from "../screens/DocumentScreen";
import { PlayerScreen } from "../screens/PlayerScreen";
import { AccountScreen } from "../screens/AccountScreen";

function CurrentScreen() {
  const { route } = useNav();
  switch (route.name) {
    case "settings":
      return <SettingsScreen />;
    case "auth":
      return <AuthScreen />;
    case "consent":
      return <ConsentScreen />;
    case "library":
      return <LibraryScreen />;
    case "import":
      return <ImportScreen />;
    case "document":
      return <DocumentScreen />;
    case "player":
      return <PlayerScreen />;
    case "account":
      return <AccountScreen />;
    default:
      return <LibraryScreen />;
  }
}

export function StackNavigator({ initial }: { initial: RouteName }) {
  return (
    <NavProvider initial={initial}>
      <StackScreen>
        <CurrentScreen />
      </StackScreen>
    </NavProvider>
  );
}

export function StackScreen({ children }: { children: React.ReactNode }) {
  return <View style={styles.container}>{children}</View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
