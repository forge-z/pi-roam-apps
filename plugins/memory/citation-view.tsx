import { useState } from "react";
import { type CitedNote } from "./citations.ts";

export function CitedText({ hit }: { hit: CitedNote & { match: string } }) {
  const { text, start, end, match } = hit;
  if (match !== "text" && match !== "citation") return <p>{text}</p>;
  return (
    <p>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </p>
  );
}

export function Citation({ hit }: { hit: CitedNote }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(hit.citation);
      setMessage("Citation copied.");
    } catch {
      setMessage("Select the citation above and copy it manually.");
    }
  }
  return (
    <details>
      <summary>Cite this note</summary>
      <p>
        <code>{hit.citation}</code>
      </p>
      <button onClick={copy}>Copy citation</button>{" "}
      <span role="status">{message}</span>
      <p>
        Paste it into this notebook’s search box to check the revision. It
        includes the notebook ID and note key, not the note text. It does not
        verify the original claim.
      </p>
    </details>
  );
}
