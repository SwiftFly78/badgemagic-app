export type Problem =
  | "unsupported"
  | "bluetooth-off"
  | "cancelled"
  | "unreachable"
  | "interrupted"
  | "rejected"
  | "no-access"
  | "wrong-chip"
  | "wrong-file"
  | "download-failed"
  | "flash-failed";

/** Something went wrong with the badge. The UI explains the problem. */
export class BadgeError extends Error {
  override readonly name = "BadgeError";
  readonly problem: Problem;

  constructor(problem: Problem, cause?: unknown) {
    super(problem, { cause });
    this.problem = problem;
  }
}
