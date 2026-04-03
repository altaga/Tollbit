/**
 * 📱 GEPPETTO LABS - SMART PHOTO/WEB PROVIDER
 * 
 * This provider handles the "Mobile-in-Web" visual framing.
 * When the app is viewed on a desktop browser (Web), it wraps the UI in a 
 * physical phone asset ('frame.png') to maintain a consistent mobile aspect ratio.
 */

import frame from "../assets/frame.png"; // High-quality phone frame asset.
import React, { useState, createContext, useContext, useMemo } from "react";
import { Dimensions, Image, Platform, View } from "react-native";
import ToastManager from "toastify-react-native";

// CONTEXT: Provides the current layout dimensions to child components (useful for FlashList/Images).
const SmartSizeContext = createContext({ width: 0, height: 0 });
export const useSmartSize = () => useContext(SmartSizeContext);

export default function SmartProvider({ children }) {
  // --- STATE: Tracks the actual pixel dimensions of the container. ---
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  
  const window = Dimensions.get("window");
  const ratio = window.height / window.width;

  // LOGIC: Determine if we should show the "Phone Frame" mockup.
  // Triggers on Web when the screen is in landscape/desktop mode.
  const isWebMobileView = Platform.OS === "web" && ratio < 1;

  /**
   * DIMENSION CALCULATION:
   * Dynamically calculates the "Inner" width/height of the phone screen 
   * based on the scaling of the 'frame.png' asset.
   */
  const internalSize = useMemo(() => {
    if (!isWebMobileView) {
      return { width: window.width, height: window.height };
    }
    return {
      // MAGIC NUMBERS: These ratios match the screen area within the frame.png asset.
      width: frameSize.height / 2.3179,
      height: frameSize.height * 0.7668,
    };
  }, [frameSize, window, isWebMobileView]);

  /**
   * ONLAYOUT: Triggered when the phone frame is resized.
   * Updates state to recalculate the inner screen area.
   */
  const handleLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    setFrameSize((prev) => {
      // Optimization: Prevent unnecessary state updates if dimensions haven't materially changed.
      if (Math.round(prev.width) === Math.round(width) && 
          Math.round(prev.height) === Math.round(height)) {
        return prev;
      }
      return { width, height };
    });
  };

  return (
    <SmartSizeContext.Provider value={internalSize}>
      {isWebMobileView ? (
        // RENDER: Desktop Web View (Framed)
        <React.Fragment>
          {/* BACKGROUND PHONE ASSET */}
          <Image
            source={frame}
            onLayout={handleLayout}
            style={{
              width: "auto",
              height: window.height,
              resizeMode: "contain",
              backgroundColor: "black",
            }}
          />
          {/* INNER SCREEN PORTAL */}
          <View
            style={{
              position: "absolute",
              width: `100%`,
              height: `100%`,
              alignSelf: "center",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: internalSize.width,
                height: "76.68%", // Matches the frame's visible screen vertical ratio.
                alignSelf: "center",
                justifyContent: "center",
              }}
            >
              {children}
              {/* TOAST OVERLAY: Constrained to the phone screen width. */}
              <ToastManager style={{ width: internalSize.width }} />
            </View>
          </View>
        </React.Fragment>
      ) : (
        // RENDER: Native Mobile / Standard Web View (Full Screen)
        <React.Fragment>
          {children}
          <ToastManager />
        </React.Fragment>
      )}
    </SmartSizeContext.Provider>
  );
}