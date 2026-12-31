import test from "node:test";
import assert from "node:assert/strict";
import { quiet, resolveBindings } from "./options.ts";
import { appendBinding, validate } from "./service.ts";
import { mockApi } from "./fixtures.mjs";

const account = { person: crypto.randomUUID(), user: "42" };
const schedule = { start: 22, end: 6, zone: "UTC" };
const defaults = {
  ...account,
  menu: "complete",
  progress: true,
  receipts: false,
  usage: false,
  quiet: schedule,
};
const bot = (n, fields = {}) => ({
  ...account,
  session: crypto.randomUUID(),
  token: `${10000 + n}:${"x".repeat(32)}`,
  ...fields,
});
const noRead = () => assert.fail("unexpected secret lookup");
const resolve = async (file, read = noRead) =>
  validate(await resolveBindings(JSON.stringify(file), read));

test("legacy arrays stay arrays; opting in with no preferences preserves behavior", async () => {
  const original = [
    bot(1, { media: true, quiet: schedule, memory: false }),
    bot(2),
  ];
  const late = bot(3);
  assert.deepEqual(await resolve(original), original);
  assert.deepEqual(await resolve({ bots: original, defaults: [] }), original);
  assert.deepEqual(JSON.parse(await appendBinding(original, late, noRead)), [
    ...original,
    late,
  ]);
  await assert.rejects(appendBinding(original, original[0], noRead));
  await assert.rejects(resolve([bot(4, { quiet: false })]));
});

test("only matching person AND account inherit, with independent overrides and no shared consent", async () => {
  const plain = bot(1),
    otherPerson = bot(2, { person: crypto.randomUUID() }),
    otherUser = bot(3, { user: "43" });
  const own = bot(4, {
    topic: 7,
    usage: true,
    menu: "essential",
    progress: false,
    quiet: false,
    followups: true,
    followupRounds: true,
    media: true,
    zip: true,
    commentary: true,
    memory: false,
  });
  const local = bot(5, { receipts: true, quiet: { ...schedule, start: 21 } });
  const bots = [plain, otherPerson, otherUser, own, local];
  const resolved = await resolve({
    bots,
    defaults: [defaults, { ...account, user: otherUser.user, progress: false }],
  });
  const { quiet: _, ...withoutSchedule } = own;
  assert.deepEqual(resolved, [
    { ...plain, ...defaults },
    otherPerson,
    { ...otherUser, progress: false },
    { ...withoutSchedule, receipts: false },
    { ...defaults, ...local },
  ]);
  const at = Date.UTC(2026, 1, 1, 23);
  assert.equal(quiet(resolved[0], at), true);
  assert.equal(quiet(resolved[3], at), false);
  assert.deepEqual(await resolve({ bots: [plain], defaults: [] }), [plain]);
  const commands = [];
  for (const c of [resolved[0], resolved[3]]) {
    await mockApi(c, (_, body) => {
      commands.push(body.commands.length);
      return true;
    }).registerCommands();
  }
  assert.ok(commands[0] > 1);
  assert.equal(commands[1], 1);
});

test("setup preserves references and exceptions, never materializes defaults, and late bots track changes", async () => {
  const first = bot(1, { menu: "essential", quiet: false });
  const { token, ...rest } = first;
  const read = async () => token;
  const file = {
    defaults: [defaults],
    bots: [{ ...rest, secret: "pi_telegram_fixture" }],
  };
  const late = bot(2);
  const next = JSON.parse(await appendBinding(file, late, read));
  assert.deepEqual(next, {
    defaults: file.defaults,
    bots: [...file.bots, late],
  });
  assert.deepEqual((await resolve(next, read))[1], { ...late, ...defaults });
  next.defaults[0].progress = false;
  const [prior, current] = await resolve(next, read);
  assert.equal(prior.menu, "essential");
  assert.equal(prior.quiet, undefined);
  assert.equal(current.progress, false);
  await assert.rejects(appendBinding(file, first, read));
});

test("reject malformed or overbroad defaults before secret lookup, even with no matching bot", async () => {
  for (const key of [
    "token",
    "secret",
    "session",
    "topic",
    "memory",
    "media",
    "zip",
    "followups",
    "followupRounds",
    "commentary",
    "permissions",
    "__proto__",
  ]) {
    await assert.rejects(
      resolve({ defaults: [{ ...account, [key]: true }], bots: [] }),
      /field/,
      key,
    );
  }
  const bots = [bot(1)];
  for (const bad of [
    null,
    { bots },
    { defaults: [] },
    { defaults: {}, bots },
    { defaults: [], bots, extra: 1 },
    { defaults: [defaults, defaults], bots },
    { defaults: [], bots: Array(33).fill(bots[0]) },
    { defaults: [null], bots: [] },
  ])
    await assert.rejects(resolve(bad));
  for (const fields of [
    { user: 42 },
    { person: "*" },
    { menu: "all" },
    { progress: 1 },
    { receipts: null },
    { usage: 1 },
    { quiet: false },
    { quiet: { ...schedule, end: 22 } },
    { quiet: { ...schedule, zone: "invalid" } },
    { quiet: { ...schedule, extra: true } },
  ])
    await assert.rejects(
      resolve({ defaults: [{ ...account, ...fields }], bots: [] }),
      `default: ${JSON.stringify(fields)}`,
    );
  for (const fields of [
    { receipts: null },
    { reciepts: false },
    { quiet: {} },
    { followupRounds: true },
    { secret: "pi_telegram_fixture" },
  ])
    await assert.rejects(
      resolve({ defaults: [defaults], bots: [bot(1, fields)] }),
      `bot: ${JSON.stringify(fields)}`,
    );
  let reads = 0;
  const raw = JSON.stringify({
    defaults: [{ ...account, memory: true }],
    bots: [bot(1, { token: undefined, secret: "pi_telegram_fixture" })],
  });
  await assert.rejects(
    resolveBindings(raw, async () => {
      reads++;
      return "";
    }),
  );
  assert.equal(reads, 0);
});
