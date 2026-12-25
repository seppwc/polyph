import * as fs from "node:fs/promises";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { checkCode } from "../core/compile";

const RULES = [
  "POLYPH310",
  "POLYPH402",
  "POLYPH404",
  "POLYPH405",
  "POLYPH406",
  "POLYPH408",
  "POLYPH410",
  "POLYPH411",
  "POLYPH412",
  "POLYPH413",
  "POLYPH414",
  "POLYPH415",
  "POLYPH420",
  "POLYPH510",
  "POLYPH511",
  "POLYPH520",
  "POLYPH560",
  "POLYPH610",
  "POLYPH620",
  "POLYPH710",
  "POLYPH720",
  "POLYPH730",
] as const;

const GOLDEN_DIR = path.resolve(import.meta.dirname, "golden");

describe("@polyph/compiler golden-file diagnostic suite", () => {
  for (const rule of RULES) {
    describe(rule, () => {
      it(`passes valid fixture with 0 diagnostics (${rule}.valid.polyph.tsx)`, async () => {
        const fileName = `${rule}.valid.polyph.tsx`;
        const filePath = path.join(GOLDEN_DIR, fileName);
        const code = await fs.readFile(filePath, "utf8");
        const { diagnostics } = checkCode(code, filePath);
        expect(diagnostics).toEqual([]);
      });

      it(`matches golden diagnostics for invalid fixture (${rule}.invalid.polyph.tsx)`, async () => {
        const fileName = `${rule}.invalid.polyph.tsx`;
        const filePath = path.join(GOLDEN_DIR, fileName);
        const goldenPath = path.join(GOLDEN_DIR, `${rule}.golden.json`);
        const code = await fs.readFile(filePath, "utf8");
        const { diagnostics } = checkCode(code, filePath);

        expect(diagnostics.every((d) => d.code === rule)).toBe(true);

        const normalized = diagnostics.map((d) => ({
          ...d,
          file: path.basename(d.file),
        }));

        await expect(JSON.stringify(normalized, null, 2) + "\n").toMatchFileSnapshot(
          goldenPath,
        );
      });
    });
  }
});
