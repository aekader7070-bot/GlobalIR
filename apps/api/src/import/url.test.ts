import { describe, expect, it, vi } from "vitest";
import { importArticleFromUrl } from "./url.js";

const resolver = { lookup: async (_hostname: string) => ["93.184.216.34"] };

function fakeResponse(status: number, headers: Record<string, string>, body = "") {
  let sent = false;
  return {
    status,
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
    body: {
      getReader: () => ({
        read: async () => {
          if (sent) return { done: true, value: undefined };
          sent = true;
          return { done: false, value: Buffer.from(body, "utf8") };
        },
        cancel: async () => undefined,
      }),
    },
  } as never;
}

describe("URL import redirect validation", () => {
  it("rejects a redirect to a private IP before fetching the second hop", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(fakeResponse(302, { location: "http://127.0.0.1/admin" }));

    await expect(
      importArticleFromUrl("https://public.example/article", { resolver, fetcher }),
    ).rejects.toMatchObject({ code: "URL_PRIVATE_IP" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects a redirect to the cloud metadata address", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(fakeResponse(302, { location: "http://169.254.169.254/latest/meta-data" }));

    await expect(
      importArticleFromUrl("https://public.example/article", { resolver, fetcher }),
    ).rejects.toMatchObject({ code: "URL_PRIVATE_IP" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("follows a redirect whose destination remains public", async () => {
    const body = "This is a safe public article body. ".repeat(10);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(fakeResponse(302, { location: "https://second.example/story" }))
      .mockResolvedValueOnce(fakeResponse(200, { "content-type": "text/plain; charset=utf-8" }, body));

    const document = await importArticleFromUrl("https://public.example/article", { resolver, fetcher });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(document.chapters[0]?.text).toContain("safe public article body");
  });
});
