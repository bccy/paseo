/**
 * Desk-pet sound cues (native iOS/Android implementation).
 *
 * Uses `expo-audio` with `playsInSilentMode: false` and
 * `interruptionMode: "mixWithOthers"` so iOS hardware mute is always honored,
 * background music is never interrupted, and recording permissions are never
 * requested. Each short WAV player is disposed as soon as playback finishes.
 *
 * @module paseo/pets/pet-sounds
 */

import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { CROSSPET_SOUND_ASSETS } from "./crosspet-assets";
import { createPetSoundGate, type PetSoundCue } from "./pet-sound-gate";

export {
  createPetSoundGate,
  PET_SOUND_COOLDOWN_MS,
  PET_SOUND_PRIORITY_GUARD_MS,
  type PetSoundCue,
  type PetSoundGate,
  type PetSoundGateOptions,
} from "./pet-sound-gate";

/** Safety cap to release the native player even if finish events never arrive. */
const PLAYER_CLEANUP_TIMEOUT_MS = 4_000;

const soundGate = createPetSoundGate();

async function applyPetAudioMode(): Promise<void> {
  // Always re-apply before each cue: other features (e.g. voice playback) can
  // switch the shared audio session to `playsInSilentMode: true`, and desk-pet
  // cues must never bypass the iOS hardware mute switch.
  await setAudioModeAsync({
    playsInSilentMode: false,
    allowsRecording: false,
    interruptionMode: "mixWithOthers",
    interruptionModeAndroid: "duckOthers",
  });
}

async function playCueAsync(cue: PetSoundCue): Promise<void> {
  try {
    await applyPetAudioMode();
    const player = createAudioPlayer(CROSSPET_SOUND_ASSETS[cue], {
      updateInterval: 100,
      keepAudioSessionActive: false,
    });
    let disposed = false;
    let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
    let subscription: { remove(): void } | undefined;

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      if (cleanupTimer !== undefined) {
        clearTimeout(cleanupTimer);
        cleanupTimer = undefined;
      }
      try {
        subscription?.remove();
      } catch {
        // Ignore listener teardown failures on already-released native handles.
      }
      try {
        player.remove();
      } catch {
        // Ignore native player teardown failures.
      }
    };

    subscription = player.addListener("playbackStatusUpdate", (status) => {
      if (
        status.didJustFinish ||
        status.playbackState === "error" ||
        status.playbackState === "failed"
      ) {
        dispose();
      }
    });
    cleanupTimer = setTimeout(dispose, PLAYER_CLEANUP_TIMEOUT_MS);
    player.play();
  } catch {
    // Desk-pet sound effects are strictly best-effort and must never surface errors.
  }
}

export function playPetSound(cue: PetSoundCue): void {
  if (!soundGate.shouldPlay(cue)) return;
  void playCueAsync(cue);
}
