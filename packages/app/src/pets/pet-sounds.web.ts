/**
 * Desk-pet sound cues (web/Electron entry).
 *
 * Web and Electron builds stay silent by default so browser autoplay policies,
 * SSR, and test environments never throw or steal focus.
 *
 * @module paseo/pets/pet-sounds
 */

import type { PetSoundCue } from "./pet-sound-gate";

export {
  createPetSoundGate,
  PET_SOUND_COOLDOWN_MS,
  PET_SOUND_PRIORITY_GUARD_MS,
  type PetSoundCue,
  type PetSoundGate,
  type PetSoundGateOptions,
} from "./pet-sound-gate";

export function playPetSound(_cue: PetSoundCue): void {
  // Deliberately silent on web/Electron to stay non-intrusive and SSR-safe.
}
