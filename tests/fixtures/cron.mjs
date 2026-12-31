import assert from "node:assert/strict";
import { step } from "../../plugins/telegram/bridge.ts";

// Enable the exact proposed row, even if the same binding also has a watch.
export function schedule(
  run,
  { at, target = "root", text = "Check", isolated = true } = {},
) {
  const receipt = {};
  run(
    { op: "manage", input: { action: "propose", when: "1m", text }, receipt },
    at,
  );
  const row = run({ op: "rows" }).find((r) => r.id === receipt.id);
  assert.equal(row.mode, "em");
  assert.ok(
    run(
      {
        op: "enableTask",
        id: row.id,
        snapshot: JSON.stringify(row),
        target,
        isolated,
      },
      at,
    ),
  );
}

// The sender is independent of the private chat: foreign clicks must reach step too.
export function press(
  cfg,
  pi,
  api,
  { data, from, message, topic = cfg.topic, id = "cb", since = 0 },
  now,
) {
  const update = {
    update_id: 1,
    callback_query: {
      id,
      data,
      from: { id: from, is_bot: false },
      message: {
        message_id: message,
        chat: { id: 42, type: "private" },
        date: 1,
        message_thread_id: topic,
      },
    },
  };
  // Keep the original transport: the menu binds its callbacks by identity.
  api.next = async () => update;
  return step(cfg, { offset: 0, since }, async () => {}, api, pi, now);
}
