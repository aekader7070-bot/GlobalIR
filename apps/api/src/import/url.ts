import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import type { ParsedDocument } from "@gir/core";
import { SsrfError, validateRemoteUrl } from "@gir/core";
import { Agent, fetch } from "undici";
import { AppError } from "../errors.js";
import { parseArticleHtml } from "./html.js";

export const MAX_ARTICLE_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export interface UrlImportDeps {
  resolver?: { lookup(hostname: string): Promise<string[]> };
  fetcher?: typeof fetch;
}

const resolver = {
  async lookup(hostname: string): Promise<string[]> {
    const results: LookupAddress[] = await dnsLookup(hostname, { all: true, verbatim: true });
    return results.map((result) => result.address);
  },
};

function pinnedAgent(address: string): Agent {
  const family = address.includes(":") ? 6 : 4;
  return new Agent({
    connect: {
      // Pin the validated DNS answer so a rebinding resolver cannot redirect the
      // actual TCP connection to a private address after validation.
      lookup: ((_hostname: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
        if (options && options.all) callback(null, [{ address, family }]);
        else callback(null, address, family);
      }) as never,
    },
  });
}

function contentTypeAllowed(contentType: string): boolean {
  return /text\/html|application\/xhtml\+xml|text\/plain/i.test(contentType);
}

async function readLimited(response: Awaited<ReturnType<typeof fetch>>, limit: number): Promise<string> {
  if (!response.body) throw new AppError(400, "URL_EMPTY", "The page returned no content.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new AppError(413, "URL_TOO_LARGE", "The page is larger than the import limit.");
      }
      chunks.push(value);
    }
  }
  const buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  const charset = /charset=([^;]+)/i.exec(response.headers.get("content-type") ?? "")?.[1]?.trim().toLowerCase();
  try {
    return new TextDecoder(charset || "utf-8").decode(buffer);
  } catch {
    return new TextDecoder("utf-8").decode(buffer);
  }
}

export async function importArticleFromUrl(rawUrl: string, deps: UrlImportDeps = {}): Promise<ParsedDocument> {
  const dns = deps.resolver ?? resolver;
  const fetcher = deps.fetcher ?? fetch;
  let current = rawUrl;
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    let validated;
    try {
      validated = await validateRemoteUrl(current, dns);
    } catch (error) {
      if (error instanceof SsrfError) {
        throw new AppError(400, error.code, error.message);
      }
      throw error;
    }

    const address = validated.addresses[0];
    if (!address) throw new AppError(400, "URL_DNS", "Hostname did not resolve.");
    const agent = pinnedAgent(address);
    let response: Awaited<ReturnType<typeof fetch>>;
    try {
      response = await fetcher(validated.url, {
        method: "GET",
        redirect: "manual",
        dispatcher: agent,
        signal: AbortSignal.timeout(15_000),
        headers: {
          "user-agent": "GIR-Reader/0.1 (+https://example.invalid/gir)",
          accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
          "accept-language": "ar,fr;q=0.8,en;q=0.7",
        },
      });
    } catch {
      await agent.close();
      throw new AppError(502, "URL_FETCH_FAILED", "Could not fetch the page.");
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await agent.close();
      if (!location) throw new AppError(502, "URL_REDIRECT", "The page redirected without a location.");
      current = new URL(location, validated.url).toString();
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      await agent.close();
      throw new AppError(502, "URL_HTTP_ERROR", `The page returned HTTP ${response.status}.`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentTypeAllowed(contentType)) {
      await agent.close();
      throw new AppError(415, "URL_CONTENT_TYPE", "Only HTML and plain-text pages can be imported.");
    }

    const body = await readLimited(response, MAX_ARTICLE_BYTES).finally(() => agent.close());
    if (/text\/plain/i.test(contentType)) {
      const text = body.trim();
      if (text.length < 100) throw new AppError(422, "URL_EMPTY", "Page text is too short.");
      return {
        title: new URL(current).hostname,
        language: "ar",
        chapters: [{ title: new URL(current).hostname, text }],
        sourceKind: "url",
      };
    }
    return parseArticleHtml(body, current);
  }
  throw new AppError(400, "URL_REDIRECTS", "Too many redirects.");
}
