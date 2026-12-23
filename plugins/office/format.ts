import type { Request } from "./contract.ts";
export const fileFormat = (name: string) =>
  /^[^/\\\x00-\x1f]{1,235}\.(xlsx|docx|pptx)$/i
    .exec(name)?.[1]
    ?.toLowerCase() as Request["format"] | undefined;
