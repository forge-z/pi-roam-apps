import { update } from "./core.ts";

// The held book and its ref see the same live grants, including revocations.
export function writableBook(notes, ticks = ["write"]) {
  const granted = new Set(ticks);
  const ref = {
    granted,
    data: { value: JSON.stringify(notes) },
    async change(input) {
      const out = update(this.data.value, input);
      if (out.data) this.data.value = out.data;
      return out.status;
    },
  };
  return { ref, granted, depth: 0 };
}
