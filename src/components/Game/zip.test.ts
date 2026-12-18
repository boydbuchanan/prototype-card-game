import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "./zip";

describe("zip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes entries that can be read back from the central directory", () => {
    const zip = makeZip([
      { name: "cards.csv", content: "id,cardName\n1,Ace" },
      { name: "loot.csv", content: "id,cardName\n2,Gold" },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);

    // Walk the central directory and recover each name and its stored bytes.
    let at = view.getUint32(end + 16, true);
    const dec = new TextDecoder();
    const found: Record<string, string> = {};
    for (let i = 0; i < 2; i++) {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      const size = view.getUint32(at + 24, true);
      const nameLen = view.getUint16(at + 28, true);
      const local = view.getUint32(at + 42, true);
      const name = dec.decode(zip.subarray(at + 46, at + 46 + nameLen));
      const start = local + 30 + view.getUint16(local + 26, true);
      found[name] = dec.decode(zip.subarray(start, start + size));
      at += 46 + nameLen;
    }
    expect(found).toEqual({
      "cards.csv": "id,cardName\n1,Ace",
      "loot.csv": "id,cardName\n2,Gold",
    });
  });
});
