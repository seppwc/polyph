import { read } from "./read";
import { write } from "./write";

export const defineApi = {
  read,
  write,
} as const;
