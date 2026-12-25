import { createInterface } from "node:readline";
import type { MessageTransport } from "../domain/ports";

/** Exchanges one JSON message per line over stdin and stdout. */
export class StdioTransport implements MessageTransport {
  receive(): AsyncIterable<string> {
    // The app's own logging must not end up between protocol messages.
    console.log = console.error;
    console.info = console.error;
    console.debug = console.error;
    return createInterface({ input: process.stdin });
  }

  send(message: string): void {
    process.stdout.write(`${message}\n`);
  }
}
