// KST wall-clock strings. Midnight ends are exclusive.
export function weekBars<T extends { start: string; end: string }>(
  events: T[],
  dates: string[],
) {
  const lanes: number[] = [];
  return events.flatMap((event) => {
    const occupied = dates.flatMap((date, i) =>
      date && event.start.slice(0, 10) <= date && event.end > date + "T00:00"
        ? [i]
        : [],
    );
    if (!occupied.length) return [];
    const first = occupied[0],
      last = occupied[occupied.length - 1];
    let lane = lanes.findIndex((end) => end < first);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = last;
    return [{ event, first, last, lane }];
  });
}

// Reserve space only under bars crossing this day, through the lowest bar.
export function dayLaneCounts(
  bars: { first: number; last: number; lane: number }[],
) {
  const counts = Array<number>(7).fill(0);
  for (const { first, last, lane } of bars) {
    for (let day = first; day <= last; day++) {
      counts[day] = Math.max(counts[day], lane + 1);
    }
  }
  return counts;
}
