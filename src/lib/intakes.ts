/** Returns the earliest intake timestamp in a locally grouped day. */
export function firstIntakeAt(intakes: ReadonlyArray<{ consumedAt: string }>): Date | null {
  let earliest: Date | null = null;
  for (const intake of intakes) {
    const at = new Date(intake.consumedAt);
    if (Number.isNaN(at.getTime())) continue;
    if (!earliest || at < earliest) earliest = at;
  }
  return earliest;
}
