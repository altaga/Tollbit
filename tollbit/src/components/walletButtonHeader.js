/**
 * 🛰️ GEPPETTO LABS - HEADER WALLET BUTTON
 * 
 * A compact version of the Wallet Connect button designed for placement in the 
 * App Navigation Header. Prioritizes space-efficiency while maintaining status state.
 */

import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { Toast } from "toastify-react-native";
import { useState } from "react";
import { mainColor, WalletButtonHeaderStyles as styles } from "../core/styles";
import { useWallet } from "../providers/walletProvider";

const ConnectButtonHeader = () => {
  const { account, status, connect, disconnect, usdcBalance } = useWallet();
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [faucetClaimed, setFaucetClaimed] = useState(false);

  const handleFaucet = async () => {
    if (!account || faucetLoading || faucetClaimed) return;
    
    setFaucetLoading(true);
    try {
      const response = await fetch("/api/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: account }),
      });

      const data = await response.json();
      if (response.ok) {
        setFaucetClaimed(true);
        Toast.success("USDC is on the way! (Hash: " + data.hash.substring(0, 10) + "...)");
      } else {
        throw new Error(data.error || "Faucet failed");
      }
    } catch (err) {
      Toast.error(err.message);
    } finally {
      setFaucetLoading(false);
    }
  };

  // UI: Loading state optimized for header density.
  if (status === "loading") {
    return (
      <TouchableOpacity style={[styles.button, styles.loadingButton]} disabled>
        <ActivityIndicator size="small" color="#FFFFFF" />
        <Text style={styles.buttonText}>Connecting...</Text>
      </TouchableOpacity>
    );
  }

  // UI: Connected state (Simplified Disconnect CTA)
  if (status === "connected") {
    // CONDITION: Show faucet button if USDC balance is zero
    const showFaucet = parseFloat(usdcBalance) === 0;

    return (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {showFaucet && (
          <TouchableOpacity
            style={[
              styles.button, 
              styles.faucetButton,
              (faucetLoading || faucetClaimed) && styles.faucetButtonDisabled
            ]}
            onPress={handleFaucet}
            disabled={faucetLoading || faucetClaimed}
          >
            {faucetLoading ? (
              <ActivityIndicator size="small" color="#000000" />
            ) : (
              <Text style={styles.faucetButtonText}>
                {faucetClaimed ? "DROP RECEIVED" : "Get USDC (FREE)"}
              </Text>
            )}
          </TouchableOpacity>
        )}
        
        <TouchableOpacity
          style={[styles.button, styles.disconnectButton]}
          onPress={disconnect}
        >
          <Text style={styles.disconnectButtonText}>Disconnect</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // UI: Disconnected state (Primary Header CTA)
  return (
    <TouchableOpacity style={styles.button} onPress={connect}>
      <Text style={styles.buttonText}>Connect Wallet</Text>
    </TouchableOpacity>
  );
};

export default ConnectButtonHeader;
