import type { AppInspectorPort } from "../domain/ports";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const REQUEST_TIMEOUT_MS = 5000;

/** Reads the live app that the Vite plugin reports at `/__polyph`. */
export class DevServerInspector implements AppInspectorPort {
  async inspect(serverUrl: string): Promise<string> {
    const url = new URL("/__polyph", serverUrl);
    if (!LOCAL_HOSTS.has(url.hostname)) {
      throw new Error(`Only a dev server on this machine can be read, not ${url.host}.`);
    }
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (cause) {
      throw new Error(`No dev server answered at ${url.origin}. Start it with "vite".`, { cause });
    }
    if (!response.ok) {
      throw new Error(`${url.href} answered ${response.status}. Is the polyph() Vite plugin on?`);
    }
    return response.text();
  }
}
