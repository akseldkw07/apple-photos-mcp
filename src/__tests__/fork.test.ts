/**
 * Fork-local tests (docs/FORK.md): what each tool is labeled as, and that the locked Python
 * packages still match upstream's pins. Runs the committed bundle, which is what gets deployed.
 */
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { beforeAll, describe, expect, it } from "vitest";
import { searchHint } from "../utils/searchHint.js";

const ROOT = resolve(__dirname, "../..");

const READ_ONLY = [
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
];
const CHANGES_SOMETHING = [
  "add-to-album",
  "create-album",
  "export",
  "import-photos",
  "remove-from-album",
  "set-keywords",
  "set-location",
  "set-photo-date",
  "set-photo-metadata",
];

interface Tool {
  name: string;
  annotations?: Record<string, boolean>;
}
interface Reply {
  id?: number;
  result: { tools: Tool[]; isError?: boolean; content: { text: string }[] };
}

/** Starts the bundle with editing off, makes two calls, and returns their results. */
async function talkToServer(): Promise<{ tools: Tool[]; createAlbum: Reply["result"] }> {
  const env = { ...process.env, APPLE_PHOTOS_MCP_CONFIG_FILE: "/nonexistent" };
  delete env.APPLE_PHOTOS_MCP_ENABLE_WRITES;
  const child = spawn(process.execPath, [join(ROOT, "build/index.js")], {
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const send = (message: object) =>
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const replies = new Map<number, Reply["result"]>();
  const lines = createInterface({ input: child.stdout });
  try {
    send({
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "fork-test", version: "1" },
      },
    });
    send({ method: "notifications/initialized" });
    send({ id: 2, method: "tools/list" });
    send({
      id: 3,
      method: "tools/call",
      params: { name: "create-album", arguments: { name: "fork-test" } },
    });
    for await (const line of lines) {
      const reply = JSON.parse(line) as Reply;
      if (reply.id !== undefined) replies.set(reply.id, reply.result);
      if (replies.has(2) && replies.has(3)) break;
    }
  } finally {
    child.kill();
  }
  return { tools: replies.get(2)!.tools, createAlbum: replies.get(3)! };
}

describe("fork: tool labels", () => {
  let seen: Awaited<ReturnType<typeof talkToServer>>;
  beforeAll(async () => {
    seen = await talkToServer();
  });

  it("knows every tool, so a new upstream tool gets looked at before it ships", () => {
    expect(seen.tools.map((t) => t.name).sort()).toEqual(
      [...READ_ONLY, ...CHANGES_SOMETHING].sort()
    );
  });

  it("labels only the tools that change nothing as read-only", () => {
    const labeled = seen.tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
    expect(labeled.sort()).toEqual(READ_ONLY);
  });

  it("sets all four hints on every tool", () => {
    for (const { name, annotations } of seen.tools) {
      expect(Object.keys(annotations ?? {}).sort(), name).toEqual([
        "destructiveHint",
        "idempotentHint",
        "openWorldHint",
        "readOnlyHint",
      ]);
      expect(annotations?.destructiveHint, name).toBe(!READ_ONLY.includes(name));
    }
  });

  it("refuses to edit the library by default", () => {
    expect(seen.createAlbum.isError).toBe(true);
    expect(seen.createAlbum.content[0].text).toContain("Write tools are disabled");
  });
});

describe("fork: locked Python packages", () => {
  const pins = (file: string) =>
    readFileSync(join(ROOT, file), "utf8").match(/^[A-Za-z][\w.-]*==[^\s\\]+/gm) ?? [];

  it("lock the versions upstream pins (run `python3 scripts/deploy.py --lock` if not)", () => {
    const direct = pins("requirements.txt");
    expect(direct.length).toBeGreaterThan(0);
    expect(pins("requirements.lock")).toEqual(expect.arrayContaining(direct));
  });

  it("include what osxphotos needs on current macOS", () => {
    expect(pins("requirements.lock").some((p) => p.startsWith("pyobjc-framework-metal=="))).toBe(
      true
    );
  });
});

describe("fork: forgiving person and label searches", () => {
  const known = [
    "Beach",
    "Dog",
    "Golden Retriever",
    "Sarah Smith",
    "Sarah Jones",
    "José",
    "_UNKNOWN_",
  ];
  const resolveTerms = (...wanted: string[]) =>
    JSON.parse(
      execFileSync(
        "python3",
        [
          "-c",
          "import json,sys; sys.path.insert(0, sys.argv[1]); import fork_terms; " +
            "print(json.dumps(fork_terms.resolve(json.loads(sys.argv[2]), json.loads(sys.argv[3]))))",
          join(ROOT, "src/utils"),
          JSON.stringify(wanted),
          JSON.stringify(known),
        ],
        { encoding: "utf8" }
      )
    ) as [string[], Record<string, string[]>];

  it("ignores capitals and accents", () => {
    expect(resolveTerms("beach", "DOG", "jose")).toEqual([["Beach", "Dog", "José"], {}]);
  });

  it("suggests the full name for a first name, without searching for it", () => {
    expect(resolveTerms("sarah")).toEqual([["sarah"], { sarah: ["Sarah Jones", "Sarah Smith"] }]);
  });

  it("suggests existing words for an unknown or misspelled one", () => {
    expect(resolveTerms("golden hour")[1]).toEqual({ "golden hour": ["Golden Retriever"] });
    expect(resolveTerms("beech")[1]).toEqual({ beech: ["Beach"] });
    expect(resolveTerms("xylophone")[1]).toEqual({ xylophone: [] });
  });

  it("never offers Photos' placeholder for unnamed faces", () => {
    expect(resolveTerms("_unknown_")).toEqual([["_unknown_"], { _unknown_: [] }]);
  });

  it("says so in the reply", () => {
    expect(searchHint(undefined)).toBe("");
    expect(searchHint({ label: { beech: ["Beach"] }, person: { Zed: [] } })).toBe(
      '\nNo label is called "beech" in this library. Closest: Beach.' +
        '\nNo person is called "Zed" in this library. Nothing is close to it.'
    );
  });
});
