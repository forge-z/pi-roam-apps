import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  CalendarMonthIcon,
  CheckRow,
  plugin,
} from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import {
  SessionParts,
  sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { CronHistory } from "./panel.tsx";
import { names, Tools } from "./contract.ts";
import { scheduler } from "./plugin.ts";

const labels = scheduler.messages({
  en: {
    title: "Scheduler",
    history: "Cron history",
    note: "Agents work with the paired Telegram chat. The owner must approve AI tasks and delivery watches in Telegram.",
    reminders: "Manage reminders and propose AI tasks or delivery watches",
    line: "Turning this off doesn’t stop existing schedules.",
    hidden:
      "Agents here and below can’t use Scheduler. Existing schedules continue.",
  },
});

export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
  self.contribute(SessionParts, [
    sidePart({
      token: plugin("forge.scheduler").sidePart<undefined>("history"),
      title: labels.message("history"),
      icon: CalendarMonthIcon,
      component: CronHistory,
    }),
  ]);
  switchesPage(self, Tools, {
    title: labels.message("title"),
    icon: CalendarMonthIcon,
    makeRow: CheckRow,
    note: labels.message("note"),
    hiddenLine: labels.message("hidden"),
    switches: names,
    labels: {
      reminders: {
        label: labels.message("reminders"),
        line: labels.message("line"),
      },
    },
  });
});
