import { Button } from "@earendil-works/elanor-react";
import type { PathRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  ChevronRightIcon,
  ExpandMoreIcon,
  type Target,
  usePageView,
} from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection as Section } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentProps, type ComponentType, useState } from "react";

type Props = ComponentProps<Section["component"]>;
export type ShortcutProps = Props & {
  session: WorkspaceId;
  focus: Target | null;
  path: readonly PathRow[];
};
type Tool = Section & { forgeToolV1: ComponentType<Props | ShortcutProps> };
const preference = "forge.rail.tools.open.v1";
function remembered(next?: boolean) {
  try {
    if (next === undefined) return localStorage.getItem(preference) === "1";
    localStorage.setItem(preference, next ? "1" : "0");
  } catch {
    // Storage is optional.
  }
  return next ?? false;
}
function isTool(s: Section & { forgeToolV1?: unknown }): s is Tool {
  return s.slot === "header" && typeof s.forgeToolV1 === "function";
}
// Only the first installed shortcut follows the page and remembers the group state.
export function tool(
  part: string,
  order: number,
  Shortcut: ComponentType<ShortcutProps>,
): Tool {
  function Tools({ group, ...rail }: Props & { group?: boolean }) {
    const page = usePageView();
    const [open, setOpen] = useState(group ? remembered : false);
    if (page.kind !== "app") return null;
    const { path, focus } = page;
    const here = path.at(-1);
    if (here?.kind !== SessionWorkspace.name) return null;
    const props = { ...rail, session: here.workspace, path, focus };
    const members = group && rail.model.sections.filter(isTool);
    if (!members || members.length === 1) return <Shortcut {...props} />;
    return (
      <>
        <Button
          hierarchy="tertiary"
          aria-expanded={open}
          iconStart={open ? <ExpandMoreIcon /> : <ChevronRightIcon />}
          onClick={() => setOpen(remembered(!open))}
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
  }
  return {
    slot: "header",
    part,
    order,
    // Older groups pass only the rail props. Resolve the session locally then.
    forgeToolV1: (props) =>
      "session" in props ? <Shortcut {...props} /> : <Tools {...props} />,
    component: (props) =>
      props.model.sections.find(isTool)?.part === part ? (
        <Tools {...props} group />
      ) : null,
  };
}
