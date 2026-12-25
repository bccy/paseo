/**
 * Pure throttle and priority gate for desk-pet sound cues.
 *
 * Kept in a platform-neutral helper without `.native`/`.web` variants so Metro
 * never self-imports `pet-sounds.native.ts` while every platform entry and unit
 * test shares the exact same gating rules.
 *
 * @module paseo/pets/pet-sound-gate
 */

export type PetSoundCue = "done" | "ask" | "sparkle";

export const PET_SOUND_COOLDOWN_MS: Readonly<Record<PetSoundCue, number>> = {
  done: 800,
  ask: 800,
  sparkle: 300,
};

/** High-priority cues (`done` / `ask`) suppress low-priority `sparkle` for this window. */
export const PET_SOUND_PRIORITY_GUARD_MS = 800;

export interface PetSoundGateOptions {
  readonly cooldownMs?: Readonly<Partial<Record<PetSoundCue, number>>>;
  readonly priorityGuardMs?: number;
}

export interface PetSoundGate {
  /** Returns `true` and records playback time when `cue` is allowed to play. */
  shouldPlay(cue: PetSoundCue, now?: number): boolean;
  /** Clears recorded playback timestamps (useful for tests). */
  reset(): void;
}

export function createPetSoundGate(options: PetSoundGateOptions = {}): PetSoundGate {
  const cooldowns: Record<PetSoundCue, number> = {
    done: options.cooldownMs?.done ?? PET_SOUND_COOLDOWN_MS.done,
    ask: options.cooldownMs?.ask ?? PET_SOUND_COOLDOWN_MS.ask,
    sparkle: options.cooldownMs?.sparkle ?? PET_SOUND_COOLDOWN_MS.sparkle,
  };
  const priorityGuardMs = options.priorityGuardMs ?? PET_SOUND_PRIORITY_GUARD_MS;

  const lastPlayedAt: Record<PetSoundCue, number> = {
    done: Number.NEGATIVE_INFINITY,
    ask: Number.NEGATIVE_INFINITY,
    sparkle: Number.NEGATIVE_INFINITY,
  };

  return {
    shouldPlay(cue: PetSoundCue, now: number = Date.now()): boolean {
      const lastSame = lastPlayedAt[cue];
      if (now >= lastSame && now - lastSame < cooldowns[cue]) {
        return false;
      }

      if (cue === "sparkle") {
        const lastHighPriority = Math.max(lastPlayedAt.done, lastPlayedAt.ask);
        if (now >= lastHighPriority && now - lastHighPriority < priorityGuardMs) {
          return false;
        }
      }

      lastPlayedAt[cue] = now;
      return true;
    },
    reset(): void {
      lastPlayedAt.done = Number.NEGATIVE_INFINITY;
      lastPlayedAt.ask = Number.NEGATIVE_INFINITY;
      lastPlayedAt.sparkle = Number.NEGATIVE_INFINITY;
    },
  };
}
