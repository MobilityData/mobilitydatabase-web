// Whether the expanded map was opened from the report in this tab. Closing
// it then goes back in history (the report keeps its scroll position and
// the back button doesn't bounce between the two); a map page opened from a
// link closes by navigating to the report instead.

let openedFromReport = false;

export function markOpenedFromReport(): void {
  openedFromReport = true;
}

/** Reads and resets the flag. */
export function takeOpenedFromReport(): boolean {
  const value = openedFromReport;
  openedFromReport = false;
  return value;
}
