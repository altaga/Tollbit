/**
 * 🛰️ GEPPETTO LABS - MAIN CHAT DASHBOARD
 * 
 * This is the primary screen where users interact with the AI agents.
 * It features the Gemini-inspired header (Logo + Wallet status) and 
 * the full-screen AIAppChat component.
 */

import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Image, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import LogoText from "../../assets/logotxtb.png"; // Horizontal logo variant.
import AIAppChat from "../../components/chat";
import ConnectWallet from "../../components/walletButtonHeader";
import GlobalStyles from "../../core/styles";
import { useWallet } from "../../providers/walletProvider";

export default function Main() {
  const { status } = useWallet();
  const router = useRouter();
  const redirectedRef = useRef(false); // Latch to prevent multiple redirect cycles.

  /**
   * AUTH GUARD:
   * Re-directs the user to the 'Connect' screen if they are not logged in.
   * This ensures that only authenticated users can access the chat interface.
   */
  useEffect(() => {
    if (redirectedRef.current) return;
    if (status === "loading") return;

    if (status === "disconnected") {
      redirectedRef.current = true;
      router.replace("/(screens)/connect");
    }
  }, [status, router]);

  return (
    // UI: Safe area wrapper for the main application viewport.
    <SafeAreaView style={GlobalStyles.container}>
      {/* HEADER: Contains branding and the compact wallet connection toggle. */}
      <View style={GlobalStyles.header}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {/* MENU: Placeholder for future side-navigation functionality. */}
          <Image
            source={LogoText}
            accessibilityLabel="Logo Text"
            style={{
              width: 80,
              height: 24,
              resizeMode: "contain",
              tintColor: "#FFFFFF"
            }}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {/* WALLET BUTTON: Header-optimized variant. */}
          <ConnectWallet />
        </View>
      </View>

      {/* CHAT CONTAINER: Housing for the core conversational AI component. */}
      <View style={GlobalStyles.main}>
        <AIAppChat />
      </View>
    </SafeAreaView>
  );
}
