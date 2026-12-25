/**
 * Multi-agent CrossPet character mapping, edge migration, and fine-grained
 * work-action pose classification.
 *
 * All four characters (`deepseek`, `claude`, `gpt`, `gemini`) share the same
 * 384x384 CrossPet standee geometry and support side-edge peeking only (`left`
 * / `right`). Legacy `"bottom"` persisted edges migrate non-destructively to
 * the nearer side edge via `resolveEffectivePeekEdge`.
 *
 * @module paseo/pets/pet-character
 */

import {
  CROSSPET_CLAUDE_ASSETS,
  CROSSPET_DEEPSEEK_ASSETS,
  CROSSPET_GEMINI_ASSETS,
  CROSSPET_GPT_ASSETS,
  type CrosspetCharacterId,
  type CrosspetClaudeAssetKey,
  type CrosspetDeepseekAssetKey,
  type CrosspetGeminiAssetKey,
  type CrosspetGptAssetKey,
} from "./crosspet-assets";
import type { PeekEdge, PetBounds, PoseName } from "./pose-map";

export type PetCharacterId = CrosspetCharacterId;

export type PetActionStandee =
  | "deepthink"
  | "reading"
  | "writing"
  | "running"
  | "searching"
  | "compact"
  | "delegating"
  | "asking"
  | "oops"
  | "proud"
  | "happy"
  | "puffed"
  | "coaxed"
  | "pat"
  | "surprised";

/**
 * Resolve which CrossPet character represents `provider`.
 *
 * Matching is case-insensitive and checks provider prefixes/segments so both
 * bare ids (`claude`, `codex`, `antigravity`) and qualified ids
 * (`claude/opus`, `openai/gpt-5`, `gemini-2.5-pro`) resolve cleanly.
 */
export function resolvePetCharacter(provider: string | null | undefined): PetCharacterId {
  const normalized = (provider ?? "").trim().toLowerCase();
  if (!normalized) return "deepseek";
  if (/(^|[/:_-])claude($|[/:_-])/.test(normalized) || normalized.startsWith("claude")) {
    return "claude";
  }
  if (
    /(^|[/:_-])(codex|openai|gpt)($|[/:_-])/.test(normalized) ||
    normalized.startsWith("codex") ||
    normalized.startsWith("openai") ||
    normalized.startsWith("gpt")
  ) {
    return "gpt";
  }
  if (
    /(^|[/:_-])(antigravity|gemini)($|[/:_-])/.test(normalized) ||
    normalized.startsWith("antigravity") ||
    normalized.startsWith("gemini")
  ) {
    return "gemini";
  }
  return "deepseek";
}

/**
 * Translate a persisted `storedEdge` into an effective CrossPet peek edge.
 *
 * CrossPet characters only ship `edge_left` and `edge_right` peek art, so a
 * legacy `"bottom"` value migrates safely to the closer side edge (preferring
 * `"right"` when equidistant) without mutating stored user data.
 */
export function resolveEffectivePeekEdge(input: {
  readonly storedEdge: PeekEdge | null;
  readonly x: number;
  readonly bounds: PetBounds;
}): PeekEdge | null {
  "worklet";
  if (input.storedEdge !== "bottom") return input.storedEdge;
  const distLeft = Math.abs(input.x - input.bounds.minX);
  const distRight = Math.abs(input.bounds.maxX - input.x);
  return distLeft < distRight ? "left" : "right";
}

const TOOL_ACTION_RULES: readonly {
  readonly pattern: RegExp;
  readonly action: PetActionStandee;
}[] = [
  { pattern: /compact|memory|context|cache|remember|prune|summariz/i, action: "compact" },
  {
    pattern:
      /task|agent|spawn|subagent|swarm|teamwork|orchestr|delegate|workflow|handoff|advisor|committee/i,
    action: "delegating",
  },
  {
    pattern:
      /write|edit|apply_patch|patch|replace|create_file|insert|notebook|multi_replace|format|lint/i,
    action: "writing",
  },
  {
    pattern: /read|view|open|inspect|outline|slice|diff|status|list_dir|list_resources/i,
    action: "reading",
  },
  {
    pattern: /search|grep|ripgrep|find|glob|fetch|web|browser|playwright|curl|http|lookup|explore/i,
    action: "searching",
  },
];

const COMMAND_ACTION_RULES: readonly {
  readonly pattern: RegExp;
  readonly action: PetActionStandee;
}[] = [
  { pattern: /\b(compact|memory|context|cache|remember|prune|summariz)/i, action: "compact" },
  { pattern: /\b(rg|grep|find|fd|curl|wget|http)\b/i, action: "searching" },
  { pattern: /\b(cat|head|tail|ls|tree|git\s+(status|diff|log|show))\b/i, action: "reading" },
];

function classifyToolAction(toolName: string, commandText: string): PetActionStandee {
  if (commandText && COMMAND_ACTION_RULES[0]!.pattern.test(commandText)) {
    return "compact";
  }
  for (const rule of TOOL_ACTION_RULES) {
    if (rule.pattern.test(toolName)) return rule.action;
  }
  if (commandText) {
    for (const rule of COMMAND_ACTION_RULES) {
      if (rule.pattern.test(commandText)) return rule.action;
    }
  }
  return "running";
}

/**
 * Map live agent activity signals onto a fine-grained CrossPet work action.
 *
 * Priority: waiting for user input (`asking`) > agent error (`oops`) > active
 * tool call > deep thinking (`deepthink` for DeepSeek, `thinking` elsewhere).
 */
export function resolveCrosspetWorkAction(input: {
  readonly toolName: string | null;
  readonly commandText: string | null;
  readonly thinking: boolean;
  readonly waiting: boolean;
  readonly error: boolean;
  readonly character: PetCharacterId;
}): PetActionStandee | null {
  if (input.waiting) return "asking";
  if (input.error) return "oops";

  const toolName = input.toolName?.trim() ?? "";
  if (toolName) {
    return classifyToolAction(toolName, input.commandText?.trim() ?? "");
  }

  return input.thinking ? "deepthink" : null;
}

const DEEPSEEK_ACTION_KEYS: Readonly<Record<PetActionStandee, CrosspetDeepseekAssetKey>> = {
  deepthink: "deepthink",
  reading: "reading",
  writing: "writing",
  running: "running",
  searching: "searching",
  compact: "compact",
  delegating: "delegating",
  asking: "asking",
  oops: "oops",
  proud: "proud",
  happy: "happy",
  puffed: "puffed",
  coaxed: "coaxed",
  pat: "pat",
  surprised: "surprised",
};

const CLAUDE_ACTION_KEYS: Readonly<Record<PetActionStandee, CrosspetClaudeAssetKey>> = {
  deepthink: "thinking-2",
  reading: "reading-2",
  writing: "writing",
  running: "running",
  searching: "searching",
  compact: "compact",
  delegating: "delegating",
  asking: "asking",
  oops: "oops",
  proud: "proud",
  happy: "happy-2",
  puffed: "puffed",
  coaxed: "coaxed",
  pat: "pat-2",
  surprised: "surprised",
};

const GPT_ACTION_KEYS: Readonly<Record<PetActionStandee, CrosspetGptAssetKey>> = {
  deepthink: "thinking",
  reading: "reading",
  writing: "writing",
  running: "running",
  searching: "searching",
  compact: "compact",
  delegating: "delegating",
  asking: "asking",
  oops: "oops",
  proud: "proud",
  happy: "happy",
  puffed: "puffed",
  coaxed: "coaxed",
  pat: "pat",
  surprised: "surprised",
};

const GEMINI_ACTION_KEYS: Readonly<Record<PetActionStandee, CrosspetGeminiAssetKey>> = {
  deepthink: "thinking",
  reading: "reading",
  writing: "writing",
  running: "running",
  searching: "searching",
  compact: "compact",
  delegating: "delegating",
  asking: "asking",
  oops: "oops",
  proud: "proud",
  happy: "happy",
  puffed: "puffed",
  coaxed: "coaxed",
  pat: "pat",
  surprised: "surprised",
};

const DEEPSEEK_POSE_KEYS: Readonly<Record<PoseName, CrosspetDeepseekAssetKey>> = {
  abstract: "dizzy",
  achievement: "proud",
  afk: "idle-2",
  angry: "annoyed",
  blush: "coaxed",
  bold: "redhot",
  celebrate: "happy",
  "cool-shades": "proud",
  curious: "listening",
  "daily-coffee": "drink",
  "daily-cooking": "eat",
  "daily-done": "forgiven",
  "daily-eat": "feast",
  "daily-fishing": "swim",
  "daily-gaming": "slack",
  "daily-melt": "tired",
  "daily-painting": "drawing",
  "daily-pajama": "yawn",
  "daily-picnic": "greet_afternoon",
  "daily-shower": "swim",
  "daily-stretch": "stretch",
  eat: "eat",
  failure: "oops",
  "game-cheat": "searching",
  "game-happy": "happy",
  "game-lose": "sulk",
  "game-think": "deepthink",
  "game-win": "proud",
  greet: "greet_morning",
  "idle-cute": "idle",
  levelup: "update",
  "meme-broke": "sulk",
  "meme-cry": "pout",
  "meme-doge": "idle-3",
  "meme-doubt": "asking",
  "meme-heart": "coaxed",
  "meme-kyun": "forgiven",
  "meme-music": "hum",
  "meme-no": "puffed",
  "meme-ojisan": "bye",
  "meme-omg": "surprised",
  "meme-peace": "greet_noon",
  "meme-shock": "surprised",
  "meme-sike": "puffed",
  "meme-smile-pain": "tired",
  "meme-smug": "proud",
  "meme-wakuwaku": "roll_call",
  "meme-worship": "greet_dawn",
  "meme-yes": "happy",
  night: "greet_night",
  "pick-up": "surprised",
  "react-belly": "coaxed",
  "react-head": "pat",
  "react-tail": "forgiven",
  running: "running",
  sleep: "sleeping",
  star: "greet_evening",
  success: "happy",
  sweep: "compact",
  "tail-swing": "idle-blink",
  teasing: "pout",
  thinking: "deepthink",
  tool: "running",
  valentine: "coaxed",
  waiting: "asking",
  wink: "idle-blink",
  "work-boss": "delegating",
  "work-celebrate": "proud",
  "work-deadline": "swamped_right",
  "work-debug": "redhot",
  "work-deploy": "update",
  "work-idea": "searching",
  "work-meeting": "writing",
  "work-pat": "pat",
  "work-ram": "compact",
  "work-review": "reading",
  "work-slack": "slack",
  "work-slack-phone": "busy_right",
  "work-sleep": "yawn",
  "home-peek": "idle",
  "workbench-peek": "edge_right",
  "settings-peek": "edge_left",
};

const CLAUDE_POSE_KEYS: Readonly<Record<PoseName, CrosspetClaudeAssetKey>> = {
  abstract: "dizzy",
  achievement: "proud",
  afk: "idle-2",
  angry: "annoyed",
  blush: "coaxed",
  bold: "redhot",
  celebrate: "happy-2",
  "cool-shades": "clawd",
  curious: "listening",
  "daily-coffee": "drink",
  "daily-cooking": "happy-2",
  "daily-done": "forgiven",
  "daily-eat": "drink",
  "daily-fishing": "hum",
  "daily-gaming": "clawd",
  "daily-melt": "tired",
  "daily-painting": "writing",
  "daily-pajama": "yawn",
  "daily-picnic": "greet_afternoon",
  "daily-shower": "stretch",
  "daily-stretch": "stretch",
  eat: "drink",
  failure: "oops",
  "game-cheat": "clawd",
  "game-happy": "happy-2",
  "game-lose": "sorry",
  "game-think": "thinking-2",
  "game-win": "proud",
  greet: "greet_morning",
  "idle-cute": "idle",
  levelup: "update",
  "meme-broke": "sulk",
  "meme-cry": "sorry",
  "meme-doge": "idle-3",
  "meme-doubt": "asking",
  "meme-heart": "coaxed",
  "meme-kyun": "forgiven",
  "meme-music": "hum",
  "meme-no": "puffed",
  "meme-ojisan": "bye",
  "meme-omg": "surprised",
  "meme-peace": "greet_noon",
  "meme-shock": "surprised",
  "meme-sike": "puffed",
  "meme-smile-pain": "tired",
  "meme-smug": "proud",
  "meme-wakuwaku": "roll_call",
  "meme-worship": "greet_dawn",
  "meme-yes": "happy-2",
  night: "greet_night",
  "pick-up": "surprised",
  "react-belly": "coaxed",
  "react-head": "pat-2",
  "react-tail": "forgiven",
  running: "running",
  sleep: "sleeping-2",
  star: "greet_evening",
  success: "happy-2",
  sweep: "compact",
  "tail-swing": "idle-blink",
  teasing: "puffed",
  thinking: "thinking",
  tool: "running",
  valentine: "coaxed",
  waiting: "asking",
  wink: "idle-blink",
  "work-boss": "delegating",
  "work-celebrate": "proud",
  "work-deadline": "swamped_right",
  "work-debug": "redhot",
  "work-deploy": "update",
  "work-idea": "searching",
  "work-meeting": "writing",
  "work-pat": "pat-2",
  "work-ram": "compact",
  "work-review": "reading-2",
  "work-slack": "hum",
  "work-slack-phone": "busy_right",
  "work-sleep": "yawn",
  "home-peek": "idle",
  "workbench-peek": "edge_right",
  "settings-peek": "edge_left",
};

const GPT_POSE_KEYS: Readonly<Record<PoseName, CrosspetGptAssetKey>> = {
  abstract: "dizzy",
  achievement: "proud",
  afk: "idle-2",
  angry: "annoyed",
  blush: "coaxed",
  bold: "redhot",
  celebrate: "happy",
  "cool-shades": "proud",
  curious: "listening",
  "daily-coffee": "drink",
  "daily-cooking": "happy",
  "daily-done": "reset_check",
  "daily-eat": "drink",
  "daily-fishing": "reset_hope",
  "daily-gaming": "hum",
  "daily-melt": "tired",
  "daily-painting": "drawing",
  "daily-pajama": "yawn",
  "daily-picnic": "greet_afternoon",
  "daily-shower": "stretch",
  "daily-stretch": "stretch",
  eat: "drink",
  failure: "oops",
  "game-cheat": "searching",
  "game-happy": "happy",
  "game-lose": "reset_nope",
  "game-think": "reset_maybe",
  "game-win": "proud",
  greet: "greet_morning",
  "idle-cute": "idle",
  levelup: "update",
  "meme-broke": "sulk",
  "meme-cry": "reset_nope",
  "meme-doge": "idle-3",
  "meme-doubt": "reset_maybe",
  "meme-heart": "coaxed-2",
  "meme-kyun": "forgiven",
  "meme-music": "hum",
  "meme-no": "puffed",
  "meme-ojisan": "bye",
  "meme-omg": "surprised",
  "meme-peace": "greet_noon",
  "meme-shock": "reset_bell",
  "meme-sike": "puffed",
  "meme-smile-pain": "tired",
  "meme-smug": "proud",
  "meme-wakuwaku": "roll_call",
  "meme-worship": "greet_dawn",
  "meme-yes": "reset_check",
  night: "greet_night",
  "pick-up": "surprised",
  "react-belly": "coaxed-2",
  "react-head": "pat",
  "react-tail": "forgiven",
  running: "running",
  sleep: "sleeping",
  star: "greet_evening",
  success: "happy",
  sweep: "reset",
  "tail-swing": "idle-blink",
  teasing: "puffed",
  thinking: "thinking",
  tool: "running",
  valentine: "coaxed",
  waiting: "asking",
  wink: "idle-blink",
  "work-boss": "delegating",
  "work-celebrate": "proud",
  "work-deadline": "swamped_right",
  "work-debug": "redhot",
  "work-deploy": "update",
  "work-idea": "searching",
  "work-meeting": "writing",
  "work-pat": "pat",
  "work-ram": "compact",
  "work-review": "reading",
  "work-slack": "hum",
  "work-slack-phone": "busy_right",
  "work-sleep": "yawn",
  "home-peek": "idle",
  "workbench-peek": "edge_right",
  "settings-peek": "edge_left",
};

const GEMINI_POSE_KEYS: Readonly<Record<PoseName, CrosspetGeminiAssetKey>> = {
  abstract: "float",
  achievement: "proud",
  afk: "idle-2",
  angry: "annoyed",
  blush: "coaxed",
  bold: "redhot",
  celebrate: "happy",
  "cool-shades": "float",
  curious: "listening",
  "daily-coffee": "drink",
  "daily-cooking": "happy",
  "daily-done": "forgiven",
  "daily-eat": "drink",
  "daily-fishing": "float",
  "daily-gaming": "hum",
  "daily-melt": "tired",
  "daily-painting": "drawing",
  "daily-pajama": "yawn",
  "daily-picnic": "greet_afternoon",
  "daily-shower": "stretch",
  "daily-stretch": "stretch",
  eat: "drink",
  failure: "oops",
  "game-cheat": "searching",
  "game-happy": "happy",
  "game-lose": "reset_nope",
  "game-think": "thinking",
  "game-win": "proud",
  greet: "greet_morning",
  "idle-cute": "idle",
  levelup: "update",
  "meme-broke": "sulk",
  "meme-cry": "reset_nope",
  "meme-doge": "idle-3",
  "meme-doubt": "asking",
  "meme-heart": "coaxed",
  "meme-kyun": "forgiven",
  "meme-music": "hum",
  "meme-no": "puffed",
  "meme-ojisan": "bye",
  "meme-omg": "surprised",
  "meme-peace": "greet_noon",
  "meme-shock": "surprised",
  "meme-sike": "puffed",
  "meme-smile-pain": "tired",
  "meme-smug": "proud",
  "meme-wakuwaku": "roll_call",
  "meme-worship": "greet_dawn",
  "meme-yes": "happy",
  night: "greet_night",
  "pick-up": "surprised",
  "react-belly": "coaxed",
  "react-head": "pat",
  "react-tail": "forgiven",
  running: "running",
  sleep: "sleeping",
  star: "float",
  success: "happy",
  sweep: "reset",
  "tail-swing": "idle-3",
  teasing: "puffed",
  thinking: "thinking",
  tool: "running",
  valentine: "coaxed",
  waiting: "asking",
  wink: "greet_evening",
  "work-boss": "delegating",
  "work-celebrate": "proud",
  "work-deadline": "swamped_right",
  "work-debug": "redhot",
  "work-deploy": "update",
  "work-idea": "searching",
  "work-meeting": "writing",
  "work-pat": "pat",
  "work-ram": "compact",
  "work-review": "reading",
  "work-slack": "hum",
  "work-slack-phone": "busy_right",
  "work-sleep": "yawn",
  "home-peek": "idle",
  "workbench-peek": "edge_right",
  "settings-peek": "edge_left",
};

function resolveEdgeStandee(character: PetCharacterId, edge: "left" | "right"): number {
  const key = edge === "left" ? "edge_left" : "edge_right";
  switch (character) {
    case "claude":
      return CROSSPET_CLAUDE_ASSETS[key];
    case "gpt":
      return CROSSPET_GPT_ASSETS[key];
    case "gemini":
      return CROSSPET_GEMINI_ASSETS[key];
    default:
      return CROSSPET_DEEPSEEK_ASSETS[key];
  }
}

function resolveActionStandee(character: PetCharacterId, action: PetActionStandee): number {
  switch (character) {
    case "claude":
      return CROSSPET_CLAUDE_ASSETS[CLAUDE_ACTION_KEYS[action]];
    case "gpt":
      return CROSSPET_GPT_ASSETS[GPT_ACTION_KEYS[action]];
    case "gemini":
      return CROSSPET_GEMINI_ASSETS[GEMINI_ACTION_KEYS[action]];
    default:
      return CROSSPET_DEEPSEEK_ASSETS[DEEPSEEK_ACTION_KEYS[action]];
  }
}

function resolvePoseStandee(character: PetCharacterId, pose: PoseName): number {
  switch (character) {
    case "claude":
      return CROSSPET_CLAUDE_ASSETS[CLAUDE_POSE_KEYS[pose]];
    case "gpt":
      return CROSSPET_GPT_ASSETS[GPT_POSE_KEYS[pose]];
    case "gemini":
      return CROSSPET_GEMINI_ASSETS[GEMINI_POSE_KEYS[pose]];
    default:
      return CROSSPET_DEEPSEEK_ASSETS[DEEPSEEK_POSE_KEYS[pose]];
  }
}

/**
 * Resolve the CrossPet standee asset for a character, state pose, peek edge,
 * and optional high-priority work/interaction action override.
 */
export function resolveCharacterStandee(input: {
  readonly character: PetCharacterId;
  readonly pose: PoseName;
  readonly peekEdge: PeekEdge | null;
  readonly actionOverride?: PetActionStandee | null;
}): number {
  if (input.peekEdge === "left" || input.peekEdge === "right") {
    return resolveEdgeStandee(input.character, input.peekEdge);
  }
  if (input.actionOverride) {
    return resolveActionStandee(input.character, input.actionOverride);
  }
  if (input.peekEdge === "bottom") {
    return resolvePoseStandee(input.character, "idle-cute");
  }
  return resolvePoseStandee(input.character, input.pose);
}
