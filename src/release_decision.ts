export type ReleaseDecision = "release" | "hold";

export function decideRelease(input: { buildPassed: boolean; roomReady: boolean; rollbackPrepared: boolean }): ReleaseDecision {
  return input.buildPassed && input.roomReady && input.rollbackPrepared ? "release" : "hold";
}
