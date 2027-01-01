/**
 * Fork-local (docs/FORK.md): MCP hints for each tool, which upstream doesn't set. A tool that
 * isn't listed counts as changing something, so clients ask before running it.
 */
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

const READ_ONLY = new Set([
  "doctor",
  "find-duplicates",
  "get-photo",
  "get-photos",
  "get-selected-photos",
  "get-thumbnail",
  "health-check",
  "library-info",
  "list-albums",
  "list-folders",
  "list-keywords",
  "list-persons",
  "query",
]);

export function forkAnnotations(name: string): ToolAnnotations {
  const readOnly = READ_ONLY.has(name);
  return {
    readOnlyHint: readOnly,
    destructiveHint: !readOnly,
    idempotentHint: readOnly,
    openWorldHint: false,
  };
}
