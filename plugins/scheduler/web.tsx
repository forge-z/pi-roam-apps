import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CalendarMonthIcon, CheckRow } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { names, Tools } from "./contract.ts";
import { scheduler } from "./plugin.ts";

const labels = scheduler.messages({
  en: {
    title: "Scheduler",
    note: "Agents work with the paired Telegram chat. The owner must approve AI tasks and delivery watches in Telegram.",
    reminders: "Manage reminders and propose AI tasks or delivery watches",
    line: "Turning this off doesn’t stop existing schedules.",
    hidden:
      "Agents here and below can’t use Scheduler. Existing schedules continue.",
  },
});

export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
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
