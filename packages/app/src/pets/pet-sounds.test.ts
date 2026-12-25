import { describe, expect, it } from "vitest";
import {
  createPetSoundGate,
  PET_SOUND_COOLDOWN_MS,
  PET_SOUND_PRIORITY_GUARD_MS,
  playPetSound,
} from "./pet-sounds";

describe("createPetSoundGate", () => {
  it("throttles repeated done and ask cues by 800ms", () => {
    const gate = createPetSoundGate();

    expect(gate.shouldPlay("done", 1000)).toBe(true);
    expect(gate.shouldPlay("done", 1000 + PET_SOUND_COOLDOWN_MS.done - 1)).toBe(false);
    expect(gate.shouldPlay("done", 1000 + PET_SOUND_COOLDOWN_MS.done)).toBe(true);

    expect(gate.shouldPlay("ask", 2000)).toBe(true);
    expect(gate.shouldPlay("ask", 2000 + PET_SOUND_COOLDOWN_MS.ask - 1)).toBe(false);
    expect(gate.shouldPlay("ask", 2000 + PET_SOUND_COOLDOWN_MS.ask)).toBe(true);
  });

  it("throttles repeated sparkle cues by 300ms", () => {
    const gate = createPetSoundGate();

    expect(gate.shouldPlay("sparkle", 1000)).toBe(true);
    expect(gate.shouldPlay("sparkle", 1000 + PET_SOUND_COOLDOWN_MS.sparkle - 1)).toBe(false);
    expect(gate.shouldPlay("sparkle", 1000 + PET_SOUND_COOLDOWN_MS.sparkle)).toBe(true);
  });

  it("blocks sparkle right after done or ask so priority cues are not interrupted", () => {
    const gate = createPetSoundGate();

    expect(gate.shouldPlay("done", 1000)).toBe(true);
    expect(gate.shouldPlay("sparkle", 1000 + 100)).toBe(false);
    expect(gate.shouldPlay("sparkle", 1000 + PET_SOUND_PRIORITY_GUARD_MS - 1)).toBe(false);
    expect(gate.shouldPlay("sparkle", 1000 + PET_SOUND_PRIORITY_GUARD_MS)).toBe(true);

    expect(gate.shouldPlay("ask", 3000)).toBe(true);
    expect(gate.shouldPlay("sparkle", 3400)).toBe(false);
    expect(gate.shouldPlay("sparkle", 3000 + PET_SOUND_PRIORITY_GUARD_MS)).toBe(true);
  });

  it("allows done or ask immediately after sparkle", () => {
    const gate = createPetSoundGate();

    expect(gate.shouldPlay("sparkle", 1000)).toBe(true);
    expect(gate.shouldPlay("done", 1050)).toBe(true);
    expect(gate.shouldPlay("ask", 1100)).toBe(true);
  });

  it("recovers cleanly on clock skew and supports reset", () => {
    const gate = createPetSoundGate();

    expect(gate.shouldPlay("done", 5000)).toBe(true);
    expect(gate.shouldPlay("done", 4000)).toBe(true);

    gate.reset();
    expect(gate.shouldPlay("done", 4050)).toBe(true);
  });

  it("exposes a safe default playPetSound in Node test environments", () => {
    expect(() => playPetSound("done")).not.toThrow();
    expect(() => playPetSound("ask")).not.toThrow();
    expect(() => playPetSound("sparkle")).not.toThrow();
  });
});
