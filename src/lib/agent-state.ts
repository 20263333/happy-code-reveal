export const AGENT_STATES = [
  "idle",
  "looking",
  "scanning",
  "thinking",
  "speaking",
  "listening",
  "happy",
  "sleep",
  "processing",
] as const;
export type AgentState = (typeof AGENT_STATES)[number];
export const AGENT_STATE_LABELS: Record<AgentState, string> = {
  idle: "Ҳолати оддӣ",
  looking: "Нигоҳ кардан",
  scanning: "Ҷустуҷӯ",
  thinking: "Фикр кардан",
  speaking: "Сухан гуфтан",
  listening: "Гӯш кардан",
  happy: "Хурсандӣ",
  sleep: "Хоб",
  processing: "Коркарди маълумот",
};
export interface AgentActivity {
  recording?: boolean;
  transcribing?: boolean;
  preparingImage?: boolean;
  sending?: boolean;
  sendingImage?: boolean;
  resolving?: boolean;
  fetching?: boolean;
  clearing?: boolean;
  reaction?: "speaking" | "happy" | null;
  focused?: boolean;
  sleeping?: boolean;
}
// Actual work wins over transient expressions and inactivity.
export function agentStateFor(activity: AgentActivity): AgentState {
  if (activity.recording) return "listening";
  if (activity.sending) return activity.sendingImage ? "scanning" : "thinking";
  if (activity.preparingImage) return "scanning";
  if (activity.transcribing || activity.resolving || activity.fetching || activity.clearing)
    return "processing";
  if (activity.reaction) return activity.reaction;
  if (activity.sleeping) return "sleep";
  return activity.focused ? "looking" : "idle";
}
