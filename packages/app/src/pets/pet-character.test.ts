import { describe, expect, it } from "vitest";
import {
  CROSSPET_CLAUDE_ASSETS,
  CROSSPET_DEEPSEEK_ASSETS,
  CROSSPET_GEMINI_ASSETS,
  CROSSPET_GPT_ASSETS,
} from "./crosspet-assets";
import {
  resolveCharacterStandee,
  resolveCrosspetWorkAction,
  resolveEffectivePeekEdge,
  resolvePetCharacter,
  type PetActionStandee,
  type PetCharacterId,
} from "./pet-character";
import { POSE_ASSETS, type PoseName } from "./pose-map";

const ALL_CHARACTERS: readonly PetCharacterId[] = ["deepseek", "claude", "gpt", "gemini"];
const ALL_POSES = Object.keys(POSE_ASSETS) as PoseName[];
const ALL_ACTIONS: readonly PetActionStandee[] = [
  "deepthink",
  "reading",
  "writing",
  "running",
  "searching",
  "compact",
  "delegating",
  "asking",
  "oops",
  "proud",
  "happy",
  "puffed",
  "coaxed",
  "pat",
  "surprised",
];

describe("resolvePetCharacter", () => {
  it("maps provider identifiers to the four CrossPet characters", () => {
    expect(resolvePetCharacter("claude")).toBe("claude");
    expect(resolvePetCharacter("claude-code")).toBe("claude");
    expect(resolvePetCharacter("claude/sonnet")).toBe("claude");

    expect(resolvePetCharacter("codex")).toBe("gpt");
    expect(resolvePetCharacter("codex/o3")).toBe("gpt");
    expect(resolvePetCharacter("openai")).toBe("gpt");
    expect(resolvePetCharacter("openai/gpt-5")).toBe("gpt");
    expect(resolvePetCharacter("gpt-4.1")).toBe("gpt");

    expect(resolvePetCharacter("antigravity")).toBe("gemini");
    expect(resolvePetCharacter("antigravity/pro")).toBe("gemini");
    expect(resolvePetCharacter("gemini")).toBe("gemini");
    expect(resolvePetCharacter("gemini-2.5-pro")).toBe("gemini");

    expect(resolvePetCharacter("deepseek-harness-native")).toBe("deepseek");
    expect(resolvePetCharacter("opencode")).toBe("deepseek");
    expect(resolvePetCharacter("")).toBe("deepseek");
    expect(resolvePetCharacter(null)).toBe("deepseek");
    expect(resolvePetCharacter(undefined)).toBe("deepseek");
  });
});

describe("resolveEffectivePeekEdge", () => {
  const bounds = { minX: 10, maxX: 310, minY: 50, maxY: 700 };

  it("preserves null, left, and right edges untouched", () => {
    expect(resolveEffectivePeekEdge({ storedEdge: null, x: 160, bounds })).toBeNull();
    expect(resolveEffectivePeekEdge({ storedEdge: "left", x: 300, bounds })).toBe("left");
    expect(resolveEffectivePeekEdge({ storedEdge: "right", x: 20, bounds })).toBe("right");
  });

  it("migrates legacy bottom edges to the nearer side edge and prefers right on ties", () => {
    expect(resolveEffectivePeekEdge({ storedEdge: "bottom", x: 40, bounds })).toBe("left");
    expect(resolveEffectivePeekEdge({ storedEdge: "bottom", x: 260, bounds })).toBe("right");
    // Exact center (x = 160 -> distLeft 150, distRight 150): prefers right.
    expect(resolveEffectivePeekEdge({ storedEdge: "bottom", x: 160, bounds })).toBe("right");
  });
});

describe("resolveCrosspetWorkAction", () => {
  const base = {
    toolName: null,
    commandText: null,
    thinking: false,
    waiting: false,
    error: false,
    character: "deepseek" as PetCharacterId,
  };

  it("prioritizes waiting and error ahead of tool calls and thinking", () => {
    expect(
      resolveCrosspetWorkAction({ ...base, waiting: true, error: true, toolName: "bash" }),
    ).toBe("asking");
    expect(
      resolveCrosspetWorkAction({ ...base, error: true, toolName: "read_file", thinking: true }),
    ).toBe("oops");
  });

  it("classifies tools and shell commands into fine-grained actions", () => {
    expect(resolveCrosspetWorkAction({ ...base, toolName: "compact_context" })).toBe("compact");
    expect(resolveCrosspetWorkAction({ ...base, toolName: "invoke_subagent" })).toBe("delegating");
    expect(resolveCrosspetWorkAction({ ...base, toolName: "swarm" })).toBe("delegating");
    expect(resolveCrosspetWorkAction({ ...base, toolName: "edit_file" })).toBe("writing");
    expect(resolveCrosspetWorkAction({ ...base, toolName: "read_file" })).toBe("reading");
    expect(resolveCrosspetWorkAction({ ...base, toolName: "search_web" })).toBe("searching");
    expect(
      resolveCrosspetWorkAction({ ...base, toolName: "run_command", commandText: "rg foo" }),
    ).toBe("searching");
    expect(
      resolveCrosspetWorkAction({ ...base, toolName: "run_command", commandText: "git status" }),
    ).toBe("reading");
    expect(
      resolveCrosspetWorkAction({
        ...base,
        toolName: "run_command",
        commandText: "npx vitest run",
      }),
    ).toBe("running");
  });

  it("returns deepthink when thinking without an active tool and null when idle", () => {
    expect(resolveCrosspetWorkAction({ ...base, thinking: true })).toBe("deepthink");
    expect(resolveCrosspetWorkAction(base)).toBeNull();
  });
});

describe("resolveCharacterStandee", () => {
  it("resolves left and right side peeks to each character's edge artwork", () => {
    expect(
      resolveCharacterStandee({ character: "deepseek", pose: "idle-cute", peekEdge: "left" }),
    ).toBe(CROSSPET_DEEPSEEK_ASSETS.edge_left);
    expect(
      resolveCharacterStandee({ character: "deepseek", pose: "idle-cute", peekEdge: "right" }),
    ).toBe(CROSSPET_DEEPSEEK_ASSETS.edge_right);
    expect(
      resolveCharacterStandee({ character: "claude", pose: "idle-cute", peekEdge: "left" }),
    ).toBe(CROSSPET_CLAUDE_ASSETS.edge_left);
    expect(
      resolveCharacterStandee({ character: "gpt", pose: "idle-cute", peekEdge: "right" }),
    ).toBe(CROSSPET_GPT_ASSETS.edge_right);
    expect(
      resolveCharacterStandee({ character: "gemini", pose: "idle-cute", peekEdge: "left" }),
    ).toBe(CROSSPET_GEMINI_ASSETS.edge_left);
    // Unexpected bottom edge gracefully falls back to idle.
    expect(
      resolveCharacterStandee({ character: "gemini", pose: "running", peekEdge: "bottom" }),
    ).toBe(CROSSPET_GEMINI_ASSETS.idle);
  });

  it("honors actionOverride with character-specific asset variants", () => {
    expect(
      resolveCharacterStandee({
        character: "deepseek",
        pose: "idle-cute",
        peekEdge: null,
        actionOverride: "deepthink",
      }),
    ).toBe(CROSSPET_DEEPSEEK_ASSETS.deepthink);
    expect(
      resolveCharacterStandee({
        character: "claude",
        pose: "idle-cute",
        peekEdge: null,
        actionOverride: "happy",
      }),
    ).toBe(CROSSPET_CLAUDE_ASSETS["happy-2"]);
    expect(
      resolveCharacterStandee({
        character: "claude",
        pose: "idle-cute",
        peekEdge: null,
        actionOverride: "pat",
      }),
    ).toBe(CROSSPET_CLAUDE_ASSETS["pat-2"]);
    expect(
      resolveCharacterStandee({
        character: "claude",
        pose: "idle-cute",
        peekEdge: null,
        actionOverride: "reading",
      }),
    ).toBe(CROSSPET_CLAUDE_ASSETS["reading-2"]);
    expect(
      resolveCharacterStandee({
        character: "gpt",
        pose: "idle-cute",
        peekEdge: null,
        actionOverride: "proud",
      }),
    ).toBe(CROSSPET_GPT_ASSETS.proud);
    expect(
      resolveCharacterStandee({
        character: "gemini",
        pose: "idle-cute",
        peekEdge: null,
        actionOverride: "puffed",
      }),
    ).toBe(CROSSPET_GEMINI_ASSETS.puffed);

    // Side peek still overrides actionOverride so wall alignment is never broken.
    expect(
      resolveCharacterStandee({
        character: "claude",
        pose: "idle-cute",
        peekEdge: "right",
        actionOverride: "proud",
      }),
    ).toBe(CROSSPET_CLAUDE_ASSETS.edge_right);
  });

  it("uses signature character art (clawd, float, deepthink, reset variants)", () => {
    expect(
      resolveCharacterStandee({ character: "claude", pose: "cool-shades", peekEdge: null }),
    ).toBe(CROSSPET_CLAUDE_ASSETS.clawd);
    expect(resolveCharacterStandee({ character: "gemini", pose: "star", peekEdge: null })).toBe(
      CROSSPET_GEMINI_ASSETS.float,
    );
    expect(resolveCharacterStandee({ character: "gemini", pose: "abstract", peekEdge: null })).toBe(
      CROSSPET_GEMINI_ASSETS.float,
    );
    expect(
      resolveCharacterStandee({ character: "deepseek", pose: "thinking", peekEdge: null }),
    ).toBe(CROSSPET_DEEPSEEK_ASSETS.deepthink);
    expect(resolveCharacterStandee({ character: "gpt", pose: "meme-shock", peekEdge: null })).toBe(
      CROSSPET_GPT_ASSETS.reset_bell,
    );
  });

  it("maps all 4 characters x every PoseName and actionOverride to valid assets with broad artwork coverage", () => {
    for (const character of ALL_CHARACTERS) {
      const distinctAssets = new Set<number>();
      for (const pose of ALL_POSES) {
        const asset = resolveCharacterStandee({ character, pose, peekEdge: null });
        expect(asset, `${character}:${pose}`).toBeTruthy();
        distinctAssets.add(asset);
      }
      for (const action of ALL_ACTIONS) {
        const asset = resolveCharacterStandee({
          character,
          pose: "idle-cute",
          peekEdge: null,
          actionOverride: action,
        });
        expect(asset, `${character}:action:${action}`).toBeTruthy();
        distinctAssets.add(asset);
      }
      expect(distinctAssets.size, `${character} distinct asset coverage`).toBeGreaterThanOrEqual(
        35,
      );
    }
  });
});
