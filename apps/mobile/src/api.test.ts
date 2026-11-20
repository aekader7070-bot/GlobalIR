import { afterEach, describe, expect, it, vi } from "vitest";
import { api, configureApi } from "./api.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client", () => {
  it("returns account export as raw JSON text", async () => {
    configureApi({
      baseUrl: "https://api.example",
      accessToken: "test-access",
      refreshToken: null,
      onUnauthorized: () => undefined,
      onTokens: () => undefined,
    });
    const json = JSON.stringify({ documents: [], summaries: [], usage: [] });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(json, { status: 200, headers: { "content-type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.exportAccount();

    expect(typeof result).toBe("string");
    expect(result).toBe(json);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
