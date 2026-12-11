import { memo, type ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { type IndicatorLoop, useIndicatorLoop } from "@/components/indicator-motion/loop.web";

const PET_SIZE = 85;
const PET_BREATHE_PX = 4 * (PET_SIZE / 512) * 2;
const PET_SWAY_DEG = 1.2;

const BREATHE_LOOP: IndicatorLoop = {
  keyframes: [
    { transform: "translateY(0px)", easing: "ease-in-out" },
    { transform: `translateY(${-PET_BREATHE_PX}px)`, offset: 0.5, easing: "ease-in-out" },
    { transform: "translateY(0px)" },
  ],
  durationMs: 3400,
  phase: "shared",
};

const SWAY_LOOP: IndicatorLoop = {
  keyframes: [
    { transform: "rotate(0deg)", easing: "ease-in-out" },
    { transform: `rotate(${PET_SWAY_DEG}deg)`, offset: 0.5, easing: "ease-in-out" },
    { transform: "rotate(0deg)" },
  ],
  durationMs: 12000,
  phase: "shared",
};

export interface PetIdleMotionViewProps {
  active: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** Web idle breathe/sway layer driven by the browser compositor via Web Animations API. */
export const PetIdleMotionView = memo(function PetIdleMotionView({
  active,
  style,
  children,
}: PetIdleMotionViewProps) {
  const motion = useIndicatorMotion();
  const moving = active && motion === "moving";
  const breatheRef = useIndicatorLoop(moving ? BREATHE_LOOP : null);
  const swayRef = useIndicatorLoop(moving ? SWAY_LOOP : null);

  return (
    <View ref={breatheRef} style={style}>
      <View ref={swayRef} style={style}>
        {children}
      </View>
    </View>
  );
});
