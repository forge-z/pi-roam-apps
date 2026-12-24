import { crc32, inflateRawSync } from "node:zlib";
export const cap = 8 * 1024 * 1024;
// Conservative OPC subset. No extraction or path resolution. Bound decompression
// by actual output as well as advertised sizes before handing data to OfficeCLI.
export function inspect(bytes: Buffer, format: "xlsx" | "docx" | "pptx") {
  const end = bytes.length - 22;
  function requirePart(ok: unknown) {
    if (!ok) throw Error("Unsupported Office package");
  }
  requirePart(
    end >= 0 &&
      bytes.length <= cap &&
      bytes.readUInt32LE(end) === 0x06054b50 &&
      bytes.readUInt16LE(end + 20) === 0 &&
      bytes.readUInt32LE(end + 4) === 0,
  );
  const count = bytes.readUInt16LE(end + 10),
    start = bytes.readUInt32LE(end + 16);
  requirePart(
    count <= 1500 &&
      count === bytes.readUInt16LE(end + 8) &&
      start + bytes.readUInt32LE(end + 12) === end,
  );
  const names = new Set<string>(),
    formulas: string[] = [],
    merges: string[] = [];
  let cells = 0;
  let at = start,
    left = 32 * 1024 * 1024,
    missing = 0;
  for (let i = 0; i < count; i++) {
    requirePart(bytes.readUInt32LE(at) === 0x02014b50);
    const size = bytes.readUInt32LE(at + 24),
      packed = bytes.readUInt32LE(at + 20),
      n = bytes.readUInt16LE(at + 28),
      local = bytes.readUInt32LE(at + 42),
      flags = bytes.readUInt16LE(at + 8),
      method = bytes.readUInt16LE(at + 10);
    const name = bytes.toString("utf8", at + 46, at + 46 + n);
    requirePart(
      name.length <= 240 &&
        /^[a-zA-Z0-9_./\[\] -]+$/.test(name) &&
        !name.startsWith("/") &&
        !name.includes("..") &&
        !names.has(name.toLowerCase()),
    );
    names.add(name.toLowerCase());
    requirePart(
      !/(?:vbaProject|activeX|embeddings|externalLinks|_xmlsignatures|customUI|connections\.xml|\.bin$)/i.test(
        name,
      ),
    );
    requirePart(
      (flags & ~0x80e) === 0 &&
        (method === 0 || method === 8) &&
        size <= left &&
        local + 30 <= start &&
        bytes.readUInt32LE(local) === 0x04034b50 &&
        bytes.readUInt16LE(local + 6) === flags &&
        bytes.readUInt16LE(local + 8) === method &&
        bytes.readUInt16LE(local + 26) === n &&
        bytes.toString("utf8", local + 30, local + 30 + n) === name,
    );
    left -= size;
    const first = local + 30 + n + bytes.readUInt16LE(local + 28);
    requirePart(first + packed <= start);
    const raw = bytes.subarray(first, first + packed),
      data =
        method === 0
          ? raw
          : inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
    requirePart(
      data.length === size && crc32(data) === bytes.readUInt32LE(at + 16),
    );
    if (/\.(?:xml|rels)$/i.test(name)) {
      const xml = new TextDecoder("utf-8", { fatal: true }).decode(data);
      requirePart(
        !/\0|<!DOCTYPE|<!ENTITY|macroEnabled|TargetMode\s*=\s*["']External/i.test(
          xml,
        ),
      );
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) {
        // Scan boundaries once, including empty cells. Avoid backtracking over
        // an unbounded suffix for each tag in a malformed worksheet.
        let open: { at: number; ref: string } | undefined;
        for (const token of xml.matchAll(/<(\/?)(?:\w+:)?c\b([^<>]*)>/g)) {
          if (!token[1]) {
            requirePart(!open && ++cells <= 150000);
            if (!token[2]!.endsWith("/"))
              open = {
                at: token.index + token[0].length,
                ref:
                  token[2]!.match(/\sr\s*=\s*(["'])([A-Z]+\d+)\1/)?.[2] ?? "",
              };
            continue;
          }
          if (!open) throw Error("Cell boundary");
          const body = xml.slice(open.at, token.index),
            ref = open.ref;
          open = undefined;
          const f = body.match(/<(?:\w+:)?f\b[^<>]*>([^<]*)/);
          if (!f) continue;
          requirePart(ref && formulas.length < 25000);
          formulas.push(name + ":" + ref + ":" + f[1]);
          if (!/<(?:\w+:)?v>[^<]+</.test(body)) missing++;
        }
        requirePart(!open);
        for (const m of xml.matchAll(
          /<(?:\w+:)?mergeCell\b[^<>]*\sref\s*=\s*(["'])([^"'<>]+)\1/g,
        )) {
          requirePart(merges.length < 25000);
          merges.push(name + ":" + m[2]);
        }
      }
    }
    at += 46 + n + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  const main = {
    xlsx: "xl/workbook.xml",
    docx: "word/document.xml",
    pptx: "ppt/presentation.xml",
  }[format];
  requirePart(
    at === end &&
      names.has(main) &&
      names.has("[content_types].xml") &&
      names.has("_rels/.rels"),
  );
  return { missing, formulas: formulas.sort(), merges: merges.sort(), names };
}
