import http from "node:http";
import https from "node:https";
import { pipeline, type Transform, Writable } from "node:stream";
import zlib from "node:zlib";

/** An HTTP error the caller may retry (429 and 5xx), with the server's `Retry-After` in ms. */
export class AdmindoorHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterMs: number | undefined,
  ) {
    super(message);
    this.name = "AdmindoorHttpError";
  }

  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

const MAX_REDIRECTS = 5;

function parseRetryAfter(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function createDecoder(encoding: string | undefined): Transform | undefined {
  switch (encoding) {
    case "gzip":
      return zlib.createGunzip();
    case "deflate":
      return zlib.createInflate();
    case "br":
      return zlib.createBrotliDecompress();
    default:
      return undefined;
  }
}

/**
 * Reads a response body, decompressing it if needed. `pipeline` passes on an
 * error from any stream, and treats a connection that closes before the body
 * ends as an error, so a dropped or timed-out response never leaves the
 * promise waiting.
 */
function readBody(response: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const collect = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk);
        callback();
      },
    });
    const done = (error: Error | null) => {
      if (error) reject(error);
      else resolve(Buffer.concat(chunks).toString("utf8"));
    };
    const decoder = createDecoder(response.headers["content-encoding"]);
    if (decoder) pipeline(response, decoder, collect, done);
    else pipeline(response, collect, done);
  });
}

/**
 * GETs a URL and returns the body as text.
 *
 * This uses Node's `https` module rather than `fetch` on purpose. Next.js
 * patches the global `fetch`, and an uncached `fetch` during a build turns
 * the page into a dynamic one, while a cached one is kept in Next's data cache
 * across builds. Caching here is handled by `fetch-once.ts` instead.
 */
export function getText(
  url: string,
  timeoutMs: number,
  redirects = 0,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = target.protocol === "http:" ? http : https;

    const request = client.get(
      target,
      {
        headers: {
          accept: "application/json",
          "accept-encoding": "gzip, deflate, br",
          "user-agent": "admindoor-blog",
        },
        timeout: timeoutMs,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location;

        if (status >= 300 && status < 400 && location) {
          response.resume();
          if (redirects >= MAX_REDIRECTS) {
            reject(new Error(`Too many redirects fetching ${url}`));
            return;
          }
          getText(new URL(location, target).toString(), timeoutMs, redirects + 1).then(
            resolve,
            reject,
          );
          return;
        }

        if (status < 200 || status >= 300) {
          response.resume();
          reject(
            new AdmindoorHttpError(
              `Admindoor responded ${status} ${response.statusMessage ?? ""} for ${url}`.trim(),
              status,
              parseRetryAfter(response.headers["retry-after"]),
            ),
          );
          return;
        }

        readBody(response).then(resolve, reject);
      },
    );

    request.on("timeout", () => {
      const error: NodeJS.ErrnoException = new Error(
        `Timed out after ${timeoutMs}ms fetching ${url}`,
      );
      error.code = "ETIMEDOUT";
      request.destroy(error);
    });
    request.on("error", reject);
  });
}
