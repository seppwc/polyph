import * as fs from "node:fs/promises";
import * as path from "node:path";
import { checkCode, type InternalCheckOptions } from "./compile";
import type { CheckResult } from "./types";

export async function checkFile(
  fileName: string,
  options?: InternalCheckOptions,
): Promise<CheckResult> {
  const resolved = path.resolve(fileName);
  const code = await fs.readFile(resolved, "utf8");
  return checkCode(code, resolved, options);
}
