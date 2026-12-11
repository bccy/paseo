import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useClientActivity } from "./use-client-activity";

const appState = vi.hoisted(() => ({
  currentState: "active",
  change: undefined as ((state: string) => void) | undefined,
}));
vi.mock("react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native")>()),
  AppState: {
    get currentState() {
      return appState.currentState;
    },
    addEventListener: (_type: string, change: (state: string) => void) => {
      appState.change = change;
      return {
        remove: () => {
          appState.change = undefined;
        },
      };
    },
  },
}));
vi.mock("@/constants/platform", () => ({
  isNative: true,
  isWeb: false,
  getIsElectron: () => false,
}));

it("reports one leave and resume, without periodic mobile presence in the background", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const root = createRoot(document.createElement("div"));
  const sendHeartbeat = vi.fn<DaemonClient["sendHeartbeat"]>();
  const client = {
    isConnected: true,
    sendHeartbeat,
    subscribeConnectionStatus(callback: (status: { status: "connected" }) => void) {
      callback({ status: "connected" });
      return () => {};
    },
  } as unknown as DaemonClient;

  function Activity() {
    useClientActivity({ client, focusedAgentId: null, focusedTerminalId: null });
    return null;
  }

  try {
    act(() => root.render(<Activity />));
    expect(sendHeartbeat).toHaveBeenCalledTimes(1);
    expect(sendHeartbeat).toHaveBeenLastCalledWith(expect.objectContaining({ appVisible: true }));

    act(() => appState.change?.("inactive"));
    act(() => appState.change?.("background"));
    vi.advanceTimersByTime(60_000);
    expect(sendHeartbeat).toHaveBeenCalledTimes(2);
    expect(sendHeartbeat).toHaveBeenLastCalledWith(expect.objectContaining({ appVisible: false }));

    act(() => appState.change?.("active"));
    expect(sendHeartbeat).toHaveBeenCalledTimes(3);
    expect(sendHeartbeat).toHaveBeenLastCalledWith(expect.objectContaining({ appVisible: true }));
    vi.advanceTimersByTime(15_000);
    expect(sendHeartbeat).toHaveBeenCalledTimes(4);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
