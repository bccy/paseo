import { describe, expect, it, vi } from "vitest";
import { createHistoryStartSettleScheduler } from "./history-start-settle-scheduler";

describe("history start settle scheduler", () => {
  it("has no queued frames while loading and resumes when geometry is ready", () => {
    let isLoading = true;
    const requestFrame = vi.fn<(callback: () => void) => number>().mockReturnValue(1);
    const onFrame = vi.fn();
    const onSettle = vi.fn();
    const scheduler = createHistoryStartSettleScheduler({
      settleFrames: 1,
      requestFrame,
      cancelFrame: vi.fn(),
      isSettling: () => true,
      isLoading: () => isLoading,
      onFrame,
      onSettle,
    });

    scheduler.schedule();
    expect(requestFrame).not.toHaveBeenCalled();

    isLoading = false;
    scheduler.schedule();
    isLoading = true;
    requestFrame.mock.lastCall?.[0]();
    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(onSettle).not.toHaveBeenCalled();

    isLoading = false;
    scheduler.schedule();
    requestFrame.mock.lastCall?.[0]();
    requestFrame.mock.lastCall?.[0]();
    expect(onFrame).toHaveBeenCalledTimes(3);
    expect(onSettle).toHaveBeenCalledOnce();
  });

  it("does not restart its countdown when geometry keeps changing", () => {
    const frames = new Map<number, () => void>();
    let nextFrameId = 1;
    const onFrame = vi.fn();
    const onSettle = vi.fn();
    const scheduler = createHistoryStartSettleScheduler({
      settleFrames: 2,
      requestFrame(callback) {
        const id = nextFrameId;
        nextFrameId += 1;
        frames.set(id, callback);
        return id;
      },
      cancelFrame: (id) => frames.delete(id),
      isSettling: () => true,
      isLoading: () => false,
      onFrame,
      onSettle,
    });
    const runNextFrame = () => {
      const next = frames.entries().next().value as [number, () => void] | undefined;
      if (!next) {
        throw new Error("Expected a scheduled settlement frame");
      }
      frames.delete(next[0]);
      next[1]();
    };

    scheduler.schedule();
    scheduler.schedule();
    runNextFrame();
    scheduler.schedule();
    runNextFrame();
    scheduler.schedule();
    runNextFrame();

    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenCalledTimes(3);
    expect(frames.size).toBe(0);
  });
});
