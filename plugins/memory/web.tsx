import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  BuildIcon,
  thingPage,
  type ThingViewProps,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { Book, BookView, labels } from "./contract.ts";
import { parse } from "./core.ts";

export default defineFacet((_, self) => {
  thingPage(self, Book, {
    title: labels.message("title"),
    icon: BuildIcon,
    views: [
      {
        id: BookView,
        title: labels.message("view"),
        area: "main",
        component: Notes,
        read: ["data"],
      },
    ],
  });
  self.contribute(Translations, labels.translations);
});

function Notes({ held }: ThingViewProps<typeof Book, ["data"]>) {
  const { t } = useMessages(labels);
  const notes = parse(held.data.data);
  if (!notes.length) return <p>{t("empty")}</p>;
  return (
    <div
      style={{ padding: "1rem", overflow: "auto", overflowWrap: "anywhere" }}
    >
      {notes.map((note) => (
        <article key={note.key} style={{ marginBottom: "1.5rem" }}>
          <strong>{note.key}</strong>
          <p style={{ margin: "0.25rem 0" }}>{note.text}</p>
          <small>
            {note.source} ·{" "}
            <time dateTime={note.date}>{note.date.slice(0, 10)}</time>
          </small>
        </article>
      ))}
    </div>
  );
}
