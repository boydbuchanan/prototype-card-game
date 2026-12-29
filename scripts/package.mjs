// Zips a clean copy of the project: `npm run package [output.zip]`.
//
// Git decides what exists (tracked files, plus new ones that aren't ignored), so
// .git, node_modules, build output and anything in .gitignore never get in.
// The files are taken as they are in the working tree.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

const NAME = "prototype-card-game";

// Left out even if git knows about them. Edit this list to change the package.
const EXCLUDE = [
  /^\.claude\//,
  /(^|\/)node_modules\//,
  /^(build|dist|coverage)\//,
  /(^|\/)\.env(\..*)?$/,
  /(^|\/)(\.DS_Store|Thumbs\.db)$/,
  /\.(zip|log|tsbuildinfo)$/,
  /^(tasks|roadmap)\.md$/, // planning notes
];

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] ?? join(root, `${NAME}.zip`));

const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);

const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
  .filter((f) => !EXCLUDE.some((re) => re.test(f)))
  .filter((f) => existsSync(join(root, f))) // deleted but not yet committed
  .sort();

/** MS-DOS date and time, which is what a zip entry stores. */
const now = new Date();
const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

const body = [];
const directory = [];
let offset = 0;

for (const file of files) {
  const name = Buffer.from(`${NAME}/${file}`);
  const data = readFileSync(join(root, file));
  const packed = deflateRawSync(data);

  // The fields a local header and a central directory record have in common.
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);        // version needed
  common.writeUInt16LE(0x0800, 2);    // UTF-8 names
  common.writeUInt16LE(8, 4);         // deflate
  common.writeUInt16LE(time, 6);
  common.writeUInt16LE(date, 8);
  common.writeUInt32LE(crc32(data), 10);
  common.writeUInt32LE(packed.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(name.length, 22);

  const local = Buffer.alloc(4);
  local.writeUInt32LE(0x04034b50);
  body.push(local, common, name, packed);

  const head = Buffer.alloc(6);
  head.writeUInt32LE(0x02014b50);
  head.writeUInt16LE(20, 4);          // version made by
  const tail = Buffer.alloc(14);      // no comment or attributes
  tail.writeUInt32LE(offset, 10);
  directory.push(head, common, tail, name);

  offset += 30 + name.length + packed.length;
}

const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(directory.reduce((n, b) => n + b.length, 0), 12);
end.writeUInt32LE(offset, 16);

writeFileSync(out, Buffer.concat([...body, ...directory, end]));
console.log(`${files.length} files -> ${out}`);

const uncommitted = git("status", "--porcelain", "-z");
if (uncommitted.length) console.log("Note: includes uncommitted changes.");
