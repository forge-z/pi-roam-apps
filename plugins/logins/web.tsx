import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  KeyIcon,
  usePageView,
  useThings,
  thingPage,
  useAction,
  useHeld,
  useMe,
  type Held,
} from "@earendil-works/pi-roam/v1/web";
import {
  CodingRailSections,
  type RailModel,
} from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState, type FormEvent } from "react";
import {
  Logins,
  Availability,
  Account,
  labels,
  view,
  MAX_EXTRA,
  type Item,
} from "./contract.ts";
import { loginsPlugin } from "./plugin.ts";
import styles from "./web.module.css";

export default defineFacet((_, self) => {
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: KeyIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  thingPage(self, Logins, {
    title: labels.message("name"),
    icon: KeyIcon,
    views: [
      {
        id: view,
        title: labels.message("name"),
        area: "main",
        component: Page,
        read: [],
      },
    ],
  });
  self.contribute(CodingRailSections, [
    {
      slot: "header",
      part: loginsPlugin.id("shortcut"),
      order: 4,
      component: Shortcut,
    },
  ]);
  self.contribute(Translations, labels.translations);
});
function Shortcut({ model }: { model: RailModel }) {
  const me = useMe();
  const page = usePageView();
  const list = useThings(
    (page.kind === "app" ? page.path.at(-1)?.workspace : undefined) ??
      model.root,
    { kind: Availability },
  );
  if (
    list.kind !== "ready" ||
    !list.rows.some((r) => r.available && r.letIn && !r.hidden && !r.blocked)
  )
    return null;
  // The global rail already lists every item with a view in Content and All.
  if (model.root === model.rootPath[0] && model.thingsShown !== "none")
    return null;
  return me?.kind === "person" && me.owner ? <OwnerLink model={model} /> : null;
}
function OwnerLink({ model }: { model: RailModel }) {
  const root = model.rootPath[0]!;
  const level = model.things(
    root,
    [root],
    model.source.useThings(root),
    model.source.useGrouping(),
  );
  if (level.kind !== "ready") return null;
  const row = level.content.find(
    (row) => row.thingKind === Logins.name && row.letIn && !row.hidden,
  );
  return row ? (
    <ButtonLink
      hierarchy="tertiary"
      iconStart={<KeyIcon />}
      href={model.linkOf(row)}
    >
      Logins
    </ButtonLink>
  ) : null;
}
const read = [] as const;
function Page() {
  const me = useMe();
  return me?.kind === "person" && me.owner ? (
    <OwnerPage key={me.person} />
  ) : null;
}
function OwnerPage() {
  const hold = useHeld(Account, {}, read);
  if (hold.kind !== "ready")
    return (
      <p role="status">
        {hold.kind === "loading" ? "Loading…" : "Logins unavailable"}
      </p>
    );
  return <Panel held={hold.held} />;
}
const blank: Item = { id: "", revision: "", name: "", url: "" };
function Panel({ held }: { held: Held<typeof Account, typeof read> }) {
  const { run, overlap } = useAction(held);
  const { list, save, remove } = held.plain;
  const [entries, setEntries] = useState<readonly Item[]>(),
    [draft, edit] = useState<Item>(),
    [filter, search] = useState(""),
    [busy, lock] = useState(false),
    [notice, report] = useState(""),
    [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    void overlap((ctx) => list({}, ctx)).then((result) => {
      if (!active) return;
      if (result.kind === "done") setEntries(result.value);
      else {
        setEntries(undefined);
        report("Could not load logins. Refresh to retry.");
      }
    });
    return () => {
      active = false;
    };
  }, [list, overlap, version]);
  function reload() {
    setEntries(undefined);
    refresh((v) => v + 1);
  }
  async function change(item: Item, form?: HTMLFormElement) {
    if (busy) return;
    if (
      !form &&
      !confirm(
        `Delete “${item.name}” and its saved credentials? This cannot be undone.`,
      )
    )
      return;
    lock(true);
    report("");
    try {
      const field = (name: string) =>
        form?.elements.namedItem(name) as HTMLInputElement;
      const input = form
        ? {
            ...item,
            name: field("label").value,
            url: field("website").value,
            username: field("user").value,
            password: field("pass").value,
          }
        : undefined;
      if (form) {
        field("user").value = "";
        field("pass").value = "";
      }
      const result = await run((ctx) =>
        input
          ? save(input, ctx)
          : remove({ id: item.id, revision: item.revision }, ctx),
      );
      if (result.kind !== "done") {
        report("Request interrupted. Refresh before retrying.");
        return;
      }
      if (result.value !== "ok") {
        report(result.value);
        return;
      }
      edit(undefined);
      search("");
      report(form ? "Login saved." : "Login deleted.");
      reload();
    } finally {
      lock(false);
    }
  }
  const q = filter.trim().toLowerCase();
  const matches = entries?.filter((row) =>
    `${row.name} ${row.url} ${(row.websites ?? []).join(" ")}`
      .toLowerCase()
      .includes(q),
  );
  return (
    <div className={styles.root}>
      <main>
        <header>
          <h2>
            <KeyIcon /> Logins
          </h2>
          <small>Private · Pi Vault</small>
        </header>
        {draft ? (
          <form
            method="post"
            key={draft.id}
            autoComplete="off"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              void change(draft, e.currentTarget);
            }}
          >
            <fieldset disabled={busy}>
              <legend>{draft.id ? "Edit login" : "New login"}</legend>
              <label>
                Name
                <input
                  name="label"
                  defaultValue={draft.name}
                  required
                  placeholder="Account name"
                  maxLength={100}
                  data-sensitive=""
                />
              </label>
              <label>
                Primary website
                <input
                  name="website"
                  type="url"
                  placeholder="https://example.com/login"
                  required
                  defaultValue={draft.url}
                  maxLength={2048}
                  data-sensitive=""
                />
              </label>
              {draft.websites?.map((website, i) => (
                <div className={styles.website} key={i}>
                  <label>
                    Website {i + 2}
                    <input
                      type="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      data-sensitive=""
                      maxLength={2048}
                      required
                      value={website}
                      placeholder="https://www.example.com"
                      onChange={(e) =>
                        edit({
                          ...draft,
                          websites: draft.websites?.map((url, j) =>
                            i === j ? e.target.value : url,
                          ),
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove website ${i + 2}`}
                    onClick={() =>
                      edit({
                        ...draft,
                        websites: draft.websites?.filter((_, j) => i !== j),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              {(draft.websites?.length ?? 0) < MAX_EXTRA && (
                <button
                  type="button"
                  onClick={() =>
                    edit({
                      ...draft,
                      websites: [...(draft.websites ?? []), ""],
                    })
                  }
                >
                  + Add website
                </button>
              )}
              <small>
                HTTPS only. Each listed origin can receive this login. Include
                www and other subdomains explicitly. Names and URLs are
                metadata; never include tokens or passwords.
              </small>
              {draft.id && (
                <p>
                  Leave both fields blank to keep your credentials. To replace
                  them, change the primary URL or add a new origin, enter both
                  again. Saving revokes previous agent approvals.
                </p>
              )}
              <label>
                Username
                <input
                  name="user"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-sensitive=""
                  required={!draft.id}
                  maxLength={512}
                />
              </label>
              <label>
                Password
                <input
                  name="pass"
                  type="password"
                  autoComplete="new-password"
                  data-sensitive=""
                  required={!draft.id}
                  maxLength={4096}
                />
              </label>
              <footer>
                <button
                  type="button"
                  onClick={() => {
                    edit(undefined);
                    report("");
                    reload();
                  }}
                >
                  Cancel
                </button>
                <button className={styles.primary} type="submit">
                  {busy ? "Saving…" : "Save login"}
                </button>
              </footer>
            </fieldset>
          </form>
        ) : (
          <>
            <nav>
              <input
                aria-label="Search logins"
                type="search"
                placeholder="Search by name or website"
                value={filter}
                data-sensitive=""
                onChange={(e) => search(e.target.value)}
              />
              <button
                disabled={busy}
                onClick={() => {
                  report("");
                  reload();
                }}
              >
                Refresh
              </button>
              <button
                className={styles.primary}
                disabled={busy || !entries}
                onClick={() => {
                  report("");
                  edit(blank);
                }}
              >
                + New login
              </button>
            </nav>
            {matches?.map((item) => (
              <article key={item.id}>
                <div>
                  <b>{item.name}</b>
                  <small>{item.url}</small>
                  {item.websites?.map((site) => (
                    <small key={site}>{site}</small>
                  ))}
                </div>
                <button
                  disabled={busy}
                  onClick={() => {
                    report("");
                    edit(item);
                  }}
                >
                  Edit
                </button>
                <button
                  disabled={busy}
                  className={styles.danger}
                  onClick={() => void change(item)}
                >
                  Delete
                </button>
              </article>
            ))}
            {!matches?.length && (
              <p>
                {!entries
                  ? notice
                    ? ""
                    : "Loading…"
                  : entries.length
                    ? "No matching logins."
                    : "No logins yet. Add your first website account."}
              </p>
            )}
            <small>
              Saved usernames and passwords cannot be displayed or read by
              agents through Logins.
            </small>
          </>
        )}
        <p role="status">{notice}</p>
      </main>
    </div>
  );
}
