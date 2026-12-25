/**
 * Platform-neutral entry for desk-pet sound cues.
 *
 * Metro resolves `pet-sounds.native.ts` on iOS/Android and `pet-sounds.web.ts`
 * on web/Electron. TypeScript and Node unit tests resolve this file without
 * pulling in native `expo-audio` bindings.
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
  // No-op in headless/Node environments; native & web entries provide platform playback.
}
