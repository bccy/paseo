import { memo, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { createIndicatorClock, useRunningClock } from "@/components/indicator-motion/clock";

/** On-screen standee size in points, matching `pet-overlay.tsx`. */
const PET_SIZE = 85;
/** Upstream soft-set breathe travel (-4px in 512px art space, doubled for display). */
const PET_BREATHE_PX = 4 * (PET_SIZE / 512) * 2;
/** Upstream soft-set sway amplitude in degrees. */
const PET_SWAY_DEG = 1.2;

/**
 * Both idle loops share an exact 15fps step grid (66.67ms/step):
 * - Breathe full round-trip: 3400ms (1700ms up + 1700ms down) -> 51 steps
 * - Sway full round-trip: 12000ms (6000ms right + 6000ms left) -> 180 steps
 *
 * Per `docs/running-indicators.md`, driving perpetual idle motion on React Native's
 * native `Animated` clock instead of Reanimated avoids cloning/committing a shadow
 * tree on every frame, while aligning both loops on one 15fps grid cuts idle screen
 * compositing from 60/120Hz down to 15Hz with sub-pixel steps (<0.16pt) that remain
 * visually identical to the smooth upstream keyframes.
 */
const BREATHE_PERIOD_MS = 3400;
const BREATHE_STEPS = 51;
const SWAY_PERIOD_MS = 12000;
const SWAY_STEPS = 180;
const CURVE_SAMPLES = 16;

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function easeInOutSin(t: number): number {
  return 0.5 * (1 - Math.cos(Math.PI * t));
}

function buildRoundTripCurve(
  periodMs: number,
  easing: (t: number) => number,
): { inputRange: number[]; normalized: number[] } {
  const inputRange: number[] = [];
  const normalized: number[] = [];
  const totalPoints = CURVE_SAMPLES * 2;
  for (let i = 0; i <= totalPoints; i += 1) {
    const progress = i / totalPoints;
    inputRange.push(progress * periodMs);
    const half = progress <= 0.5 ? progress * 2 : (1 - progress) * 2;
    normalized.push(easing(half));
  }
  return { inputRange, normalized };
}

const petIdleClock = createIndicatorClock();

const breatheCurve = buildRoundTripCurve(BREATHE_PERIOD_MS, easeInOutQuad);
const breatheTranslateY = petIdleClock
  .cycle(BREATHE_PERIOD_MS, { steps: BREATHE_STEPS })
  .interpolate({
    inputRange: breatheCurve.inputRange,
    outputRange: breatheCurve.normalized.map((v) => -v * PET_BREATHE_PX),
  });

const swayCurve = buildRoundTripCurve(SWAY_PERIOD_MS, easeInOutSin);
const swayRotate = petIdleClock.cycle(SWAY_PERIOD_MS, { steps: SWAY_STEPS }).interpolate({
  inputRange: swayCurve.inputRange,
  outputRange: swayCurve.normalized.map((v) => `${(v * PET_SWAY_DEG).toFixed(3)}deg`),
});

const idleTransformStyle = {
  transform: [{ translateY: breatheTranslateY }, { rotate: swayRotate }],
};

export interface PetIdleMotionViewProps {
  /** Free-floating pet runs idle breathe/sway; a peeked pet stays flush on its edge. */
  active: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * Native idle breathe/sway layer driven by RN's native animation driver on a 15fps
 * stepped clock (`docs/running-indicators.md`), keeping Reanimated completely idle
 * when the user is not dragging or tapping the pet.
 */
export const PetIdleMotionView = memo(function PetIdleMotionView({
  active,
  style,
  children,
}: PetIdleMotionViewProps) {
  const motion = useIndicatorMotion();
  useRunningClock(petIdleClock, active && motion === "moving");

  return (
    <Animated.View style={[style, active && motion !== "resting" && idleTransformStyle]}>
      {children}
    </Animated.View>
  );
});
