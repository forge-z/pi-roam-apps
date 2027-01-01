// A fixed grid in local civil time. Never add elapsed minutes to the actual
// dispatch time: a late check must not shift the remaining appointments.
export function grid(clock: string) {
  const m =
    /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)\/([1-9]\d{0,3})m$/.exec(
      clock,
    );
  if (!m) throw Error("Bad window");
  const start = Number(m[1]) * 60 + Number(m[2]),
    end = Number(m[3]) * 60 + Number(m[4]),
    step = Number(m[5]);
  if (end <= start || (end - start) % step) throw Error("Unaligned window");
  return { start, end, step, slots: 1 + (end - start) / step };
}
function* slotsAfter(
  now: number,
  clock: string,
  zone: string,
): Generator<number, never> {
  const { start, end, step } = grid(clock);
  const here =
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone);
  const today = here.toPlainDate();
  const elapsed = here.hour * 60 + here.minute;
  for (let day = today; ; day = day.add({ days: 1 })) {
    for (let min = start; min <= end; min += step) {
      // Avoid converting up to 1,440 past minutes on every check.
      if (day === today && min <= elapsed) continue;
      const local = day.toPlainDateTime({
        hour: Math.floor(min / 60),
        minute: min % 60,
      });
      const at = local.toZonedDateTime(zone, { disambiguation: "earlier" });
      // Skip nonexistent times. A repeated local time only fires on the first occurrence.
      if (at.epochMilliseconds > now && at.toPlainDateTime().equals(local))
        yield at.epochMilliseconds;
    }
  }
}
export function nextSlot(now: number, clock: string, zone: string): number {
  return slotsAfter(now, clock, zone).next().value;
}
// Spend every elapsed slot, even during downtime. At most the latest one can
// launch, and only during its own minute. Never replay a backlog after restart.
export function advance(
  now: number,
  due: number,
  remaining: number,
  clock: string,
  zone: string,
) {
  const slots = slotsAfter(due, clock, zone);
  let last = due;
  while (--remaining > 0) {
    const at = slots.next().value;
    if (at > now) return { remaining, due: at, skip: now - last >= 60000 };
    last = at;
  }
  return { remaining: 0, due: 0, skip: now - last >= 60000 };
}
