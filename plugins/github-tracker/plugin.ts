import {
  admin,
  obj,
  plugin,
  viewer,
  type PersonId,
  type SessionId,
  type ShareRow,
  type ThingListRow,
} from "@earendil-works/pi-roam/v1";

export const tracker = plugin("forge.github-tracker");
export const labels = tracker.messages({
  en: {
    title: "GitHub Tracker",
    open: "Open GitHub Tracker",
    access: "GitHub Tracker access",
    disabled:
      "GitHub Tracker is disabled here and below. Saved repositories are kept.",
  },
});

export const Availability = tracker.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "GitHub Tracker access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export const available = (row: ThingListRow) =>
  row.available && row.letIn && !row.hidden && !row.blocked;

// Neither a group, another agent nor an incomplete view of grants counts as private.
export function ownerOnly(
  list: { rows: readonly ShareRow[]; moreAfter: boolean },
  owner: PersonId,
  session: SessionId,
) {
  return (
    list.moreAfter === false &&
    list.rows.some(
      (row) =>
        row.owner && row.party.kind === "person" && row.party.person === owner,
    ) &&
    list.rows.every(
      ({ party }) =>
        (party.kind === "person" && party.person === owner) ||
        (party.kind === "agent" && party.session === session),
    )
  );
}
