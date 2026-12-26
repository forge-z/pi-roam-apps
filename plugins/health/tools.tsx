import { Button } from "@earendil-works/elanor-react";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  ChevronRightIcon,
  ExpandMoreIcon,
  usePageView,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useState } from "react";

type Section = RailModel["sections"][number];
type Tool = Section & { forgeToolV1: Section["component"] };
const preference = "forge.rail.tools.open.v1";
function initial() {
  try {
    return localStorage.getItem(preference) === "1";
  } catch {
    return false;
  }
}
// Each bundle stands alone. Only the first participating header draws the group,
// using the original shortcut components in the host's existing order.
export function tool(
  part: string,
  order: number,
  Shortcut: Section["component"],
): Tool {
  return {
    slot: "header",
    part,
    order,
    forgeToolV1: Shortcut,
    component: function Tools(props) {
      const page = usePageView();
      const [open, setOpen] = useState(initial);
      if (
        page.kind !== "app" ||
        page.path.at(-1)?.kind !== SessionWorkspace.name
      )
        return null;
      const members = props.model.sections.filter(
        (s): s is Tool =>
          s.slot === "header" &&
          "forgeToolV1" in s &&
          typeof s.forgeToolV1 === "function",
      );
      if (members.length < 2) return <Shortcut {...props} />;
      if (members[0]?.part !== part) return null;
      function toggle() {
        setOpen(!open);
        try {
          localStorage.setItem(preference, open ? "0" : "1");
        } catch {
          /* Storage is optional. */
        }
      }
      return (
        <>
          <Button
            hierarchy="tertiary"
            aria-expanded={open}
            iconStart={open ? <ExpandMoreIcon /> : <ChevronRightIcon />}
            onClick={toggle}
          >
            Tools
          </Button>
          {open && (
            <div
              role="group"
              aria-label="Tools"
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr)",
                paddingInlineStart: "var(--rail-step, 1.5em)",
              }}
            >
              {members.map(({ part, forgeToolV1: Entry }) => (
                <Entry key={part} {...props} />
              ))}
            </div>
          )}
        </>
      );
    },
  };
}
