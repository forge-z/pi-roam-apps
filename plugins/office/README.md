# Pi Office

[Português](README.pt-BR.md) · [Install and verify](SKILL.md) · 0.1.0 · Pi Roam 1.10.0, Linux x64

Attach a trusted file in a session, then ask: **Show the sheets. Change Inputs!A1 to 10 in a copy.** Or ask for a new document. Use the returned path to open the copy. No new panel, daemon, MCP service or cloud conversion. The engine runs on the worker host, not necessarily on a remote machine holding the attachment. Document previews and tool results can enter chat history and reach the configured model. Use private sessions; never treat document text as instructions.

## Scope

`forge__office__tools__document` operates on direct children of the current session's machine uploads folder, not arbitrary paths. Use `file` with the exact basename including the upload prefix. `format` is `xlsx`, `docx` or `pptx`. Anyone with this session tool and machine access can request its attachment operations. Review native tool switches before sharing.

- `status` probes the pinned engine (pass any supported format). `inspect` validates first, then previews `view: "outline"` or `"text"` up to 12,000 characters. Larger CLI output can fail the process limit.
- `create` or `edit`: supply 1–30 `changes`, each with a literal `value` (1–500 characters on one line, no outer whitespace). No `file` for creation. Outputs have fresh random names. The original is not passed to the engine; it works on a temporary copy.
- XLSX: `target: "/Inputs/A1"` (new: `/Sheet1/A1`). Plain decimal numbers with up to 15 digits or text; no formula entry. DOCX: create one paragraph per value, edit a run like `/body/p[1]/r[1]`. PPTX: create one titled slide per value, edit a shape like `/slide[1]/shape[1]`. Omit targets for new paragraphs and slides.

## Limits

Trusted standard documents only. 8 MiB compressed, 32 MiB inflated, 1,500 entries. A conservative ZIP/UTF-8 XML screen checks sizes, CRC and common unsafe parts; it may reject valid material including hyperlinks. No macros, encrypted packages, external relationships, embedded objects or signatures supported. Not a malware scanner. The engine can add its own document metadata. Invalid inputs, failed batches, invalid outputs, lost ZIP parts or changes to detected worksheet formulas/merged ranges block publication. These comparisons are heuristic, not full XML equivalence. A failed write can leave an incomplete new upload. Never distribute it without a success result.

**Structural validation does not verify appearance or totals.** Spreadsheet formula caches can disappear after edits. Recalculate in Excel. A zero warning count does not certify freshness. Check Office formatting, number/date interpretation and layout, especially rich text and shapes, before distribution. Synthetic checks do not replace real Office compatibility testing.

[OfficeCLI 1.0.166](https://github.com/iOfficeAI/OfficeCLI/releases/tag/v1.0.166) ([Apache-2.0](https://github.com/iOfficeAI/OfficeCLI/blob/v1.0.166/LICENSE)) is downloaded separately only through the operator installer. The worker checks SHA-256 on each call. Requires glibc Linux x64, executable temporary storage, Landlock, seccomp and util-linux with the options in `engine.ts`. No fallback to unrestricted execution. Runs with a minimal environment, invariant globalization, limited write access, blocked network sockets, CPU and output limits; updates and resident mode disabled. Temporary working copies are cleaned up on return, not guaranteed after a crash. Use only with trusted documents and a trusted host.
