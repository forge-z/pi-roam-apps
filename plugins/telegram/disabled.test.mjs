import assert from "node:assert/strict";
import test from "node:test";
import { resolveBindings } from "./options.ts";
import { appendBinding, validate } from "./service.ts";

const account = { person: crypto.randomUUID(), user: "42" };
const bot = (id) => ({
  ...account,
  session: crypto.randomUUID(),
  token: `${id}:${"x".repeat(32)}`,
});

test("disabled is a boolean binding field only; both formats reserve the bot and session", async () => {
  const { token, ...ids } = bot(12345);
  const paused = {
    ...ids,
    topic: 7,
    secret: "pi_telegram_fixture",
    disabled: true,
  };
  const active = bot(23456);
  const read = async (name) => {
    assert.equal(name, paused.secret);
    return token;
  };
  const load = async (file) =>
    validate(await resolveBindings(JSON.stringify(file), read));
  for (const format of [(bots) => bots, (bots) => ({ bots, defaults: [] })]) {
    const file = format([paused]);
    const next = JSON.parse(await appendBinding(file, active, read));
    assert.deepEqual(next, format([paused, active]));
    assert.deepEqual(await load(next), [
      { ...ids, topic: 7, token, disabled: true },
      active,
    ]);
    await assert.rejects(
      appendBinding(file, { ...active, token }, read),
      /Duplicate/,
    );
    await assert.rejects(
      appendBinding(file, { ...active, session: ids.session }, read),
      /Duplicate/,
    );
    await assert.rejects(load(format([{ ...paused, topic: 0 }])), /Invalid/);
    for (const disabled of [null, 1, "false", "true"])
      await assert.rejects(load(format([{ ...active, disabled }])), /Invalid/);
  }
  for (const disabled of [true, false])
    await assert.rejects(
      load({ defaults: [{ ...account, disabled }], bots: [active] }),
      /field/,
    );
});
