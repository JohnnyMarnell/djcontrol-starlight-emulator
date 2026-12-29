/**
 * Lists the messages Mixxx's own Starlight mapping listens to and sends, so the
 * tests can hold the emulator against it.
 *
 *   bun scripts/extract-mixxx-mapping.ts ~/src/mixxx > test/fixtures/mixxx-mapping.json
 */
const root = process.argv[2];
if (!root) throw new Error("usage: extract-mixxx-mapping.ts <mixxx checkout>");
const xml = await Bun.file(`${root}/res/controllers/Hercules DJControl Starlight.midi.xml`).text();

const field = (block: string, name: string) =>
  new RegExp(`<${name}>\\s*(.*?)\\s*</${name}>`, "s").exec(block)?.[1] ?? "";
const list = (tag: "control" | "output") =>
  [...xml.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, "gs"))].map(([, block]) => ({
    status: Number(field(block!, "status")),
    midino: Number(field(block!, "midino")),
    target: `${field(block!, "group")},${field(block!, "key")}`,
  }));

console.log(JSON.stringify({ inputs: list("control"), outputs: list("output") }, null, 1));
export {};
