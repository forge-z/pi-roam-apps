import { admin, viewer, plugin, obj } from "@earendil-works/pi-roam/v1";
export const botInbox = plugin("forge.inbox");
export const labels = botInbox.messages({
  en: {
    title: "Bot Inbox · requires Executor Bot Inbox via MCP",
    hidden:
      "Bot Inbox is disabled here and below. Existing approvals keep their original expiry.",
  },
});
export const Availability = botInbox.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Bot Inbox access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("title"), gives: [] },
  },
});
