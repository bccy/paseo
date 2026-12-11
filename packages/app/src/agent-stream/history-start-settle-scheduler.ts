export interface HistoryStartSettleScheduler {
  schedule(): void;
  cancel(): void;
}

export function createHistoryStartSettleScheduler(input: {
  settleFrames: number;
  requestFrame: (callback: () => void) => number;
  cancelFrame: (id: number) => void;
  isSettling: () => boolean;
  isLoading: () => boolean;
  onFrame?: () => void;
  onSettle: () => void;
}): HistoryStartSettleScheduler {
  let frameId: number | null = null;
  let remainingFrames = 0;

  const tick = () => {
    input.onFrame?.();
    if (!input.isSettling() || input.isLoading()) {
      frameId = null;
      remainingFrames = 0;
      return;
    }
    if (remainingFrames > 0) {
      remainingFrames -= 1;
      frameId = input.requestFrame(tick);
      return;
    }
    frameId = null;
    input.onSettle();
  };

  return {
    schedule() {
      if (frameId !== null || !input.isSettling() || input.isLoading()) {
        return;
      }
      remainingFrames = input.settleFrames;
      frameId = input.requestFrame(tick);
    },
    cancel() {
      if (frameId !== null) {
        input.cancelFrame(frameId);
      }
      frameId = null;
      remainingFrames = 0;
    },
  };
}
