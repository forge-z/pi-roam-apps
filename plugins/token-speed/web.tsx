import { display, useDisplay } from "./display.tsx";
import { prefSpeed, tokenSpeedPlugin } from "./plugin.ts";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  Components,
  componentOf,
  type TranscriptItem,
} from "@earendil-works/pi-roam/v1/web";
import {
  ComposerFooterView,
  type ComposerFooterViewProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { isValidElement, useSyncExternalStore } from "react";
import { lastSpeed } from "./speed.ts";
import styles from "./web.module.css";

type Source = {
  items(): readonly TranscriptItem[];
  subscribe: (listener: () => void) => () => void;
};
function Speed({ model }: { model: Source }) {
  const rate = useSyncExternalStore(model.subscribe, () =>
    lastSpeed(model.items()),
  );
  const value = rate === undefined ? "–" : rate.toFixed(1);
  return (
    <span
      className={styles.speed}
      title="Average output tokens per second · last model request, including wait time"
      aria-label={`${value} output tokens per second`}
    >
      {value} tok/s
    </span>
  );
}
function Footer(props: ComposerFooterViewProps) {
  // Pi 1.12.0 supplies the conversation model on the built-in figures element.
  // Keep the original footer untouched if that internal prop changes.
  const { BuiltIn, figures } = props;
  const model = isValidElement<{ model?: Source }>(figures)
    ? figures.props.model
    : undefined;
  if (
    useDisplay(prefSpeed) !== "Show" ||
    typeof model?.items !== "function" ||
    typeof model.subscribe !== "function"
  )
    return <BuiltIn {...props} />;
  return (
    <BuiltIn
      {...props}
      figures={
        <>
          {figures}
          <Speed model={model} />
        </>
      }
    />
  );
}
const appearance = tokenSpeedPlugin.messages({
  en: {
    displayGroup: "Chat & project defaults",
    prefSpeed: "Token Speed · composer",
  },
});
export default defineFacet((_host, self) => {
  self.contribute(Translations, appearance.translations);
  display(
    self,
    prefSpeed,
    appearance.message("displayGroup"),
    appearance.message("prefSpeed"),
    { Show: "Show", Hide: "Hide" },
  );
  self.contribute(Components, [
    componentOf(ComposerFooterView, Footer, { replaces: true }),
  ]);
});
