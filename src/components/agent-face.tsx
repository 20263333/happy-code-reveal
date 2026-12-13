import { cn } from "@/lib/utils";
import { AGENT_STATE_LABELS, type AgentState } from "@/lib/agent-state";

/** React/SVG adaptation of the owner's binosoz-agent.html, without demo scripts. */
export function AgentFace({
  large = false,
  state = "idle",
}: {
  large?: boolean;
  state?: AgentState;
}) {
  return (
    <span
      role="img"
      aria-label={AGENT_STATE_LABELS[state]}
      data-testid="agent-face"
      data-state={state}
      className={cn(
        "agent-mascot relative inline-flex shrink-0",
        large ? "h-20 w-20 text-[80px]" : "h-8 w-8 text-[32px]",
      )}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {state === "scanning" && (
          <path
            className="agent-brackets"
            d="M20 33 V27 Q20 23 24 23 H30 M70 23 H76 Q80 23 80 27 V33 M20 66 V72 Q20 76 24 76 H30 M70 76 H76 Q80 76 80 72 V66"
          />
        )}
        {state === "listening" && (
          <path
            className="agent-waves"
            d="M-5 38 Q-13 50 -5 62 M-11 34 Q-22 50 -11 66 M105 38 Q113 50 105 62 M111 34 Q122 50 111 66"
          />
        )}
        <g className="agent-gaze" data-testid="agent-gaze">
          <g className="agent-eyes" data-testid="agent-eye">
            {state === "happy" ? (
              <path d="M29 45 Q36 33 43 45 M57 45 Q64 33 71 45" />
            ) : state === "sleep" ? (
              <path d="M29 42 Q36 52 43 42 M57 42 Q64 52 71 42" />
            ) : (
              <>
                <circle cx="36" cy="43" r="6" />
                <circle cx="64" cy="43" r="6" />
              </>
            )}
          </g>
          {state === "speaking" ? (
            <ellipse className="agent-mouth agent-speech" cx="50" cy="59" rx="6.5" ry="4.5" />
          ) : state === "listening" ? (
            <circle className="agent-dot" cx="50" cy="59" r="2.2" />
          ) : state === "processing" ? (
            <g className="agent-dots">
              {[44, 50, 56].map((x) => (
                <circle key={x} cx={x} cy="59" r="2.2" />
              ))}
            </g>
          ) : (
            <path
              className="agent-mouth"
              d={
                state === "happy"
                  ? "M43.5 57 Q50 65 56.5 57"
                  : state === "sleep"
                    ? "M47 59 H53"
                    : state === "scanning" || state === "thinking"
                      ? "M46 59 H54"
                      : "M46 58 Q50 61 54 58"
              }
            />
          )}
        </g>
      </svg>
    </span>
  );
}
