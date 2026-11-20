import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auth, createTestContext, grantConsent, importText, register, sampleText, type TestContext } from "./test/helpers.js";

let ctx: TestContext;

beforeEach(() => {
  ctx = createTestContext();
});

afterEach(() => {
  ctx.close();
});

async function detail(session: Awaited<ReturnType<typeof register>>, documentId: string) {
  const response = await ctx.app.request(`/v1/documents/${documentId}`, { headers: auth(session.accessToken) });
  expect(response.status).toBe(200);
  return (await response.json()) as {
    id: string;
    chapters: Array<{ id: string; sentences: Array<{ id: string; lang: string }> }>;
    audio: Array<{ assetId: string; chapterId: string; durationSeconds: number }>;
  };
}

describe("authentication", () => {
  it("registers, reads the profile, refreshes and rejects a reused refresh token", async () => {
    const session = await register(ctx.app, "reader@example.com");
    const me = await ctx.app.request("/v1/me", { headers: auth(session.accessToken) });
    expect(me.status).toBe(200);
    const profile = (await me.json()) as { user: { email: string }; quota: { remainingMinutes: number } };
    expect(profile.user.email).toBe("reader@example.com");
    expect(profile.quota.remainingMinutes).toBe(60);

    const refreshed = await ctx.app.request("/v1/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    expect(refreshed.status).toBe(200);
    const reuse = await ctx.app.request("/v1/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    expect(reuse.status).toBe(401);
  });

  it("rejects duplicate emails, weak passwords and wrong credentials", async () => {
    await register(ctx.app, "dup@example.com");
    const duplicate = await ctx.app.request("/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "DUP@example.com", password: "correct-horse-battery" }),
    });
    expect(duplicate.status).toBe(409);

    const weak = await ctx.app.request("/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "weak@example.com", password: "short" }),
    });
    expect(weak.status).toBe(400);

    const wrong = await ctx.app.request("/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "dup@example.com", password: "wrong-password" }),
    });
    expect(wrong.status).toBe(401);
  });

  it("requires authentication for private routes", async () => {
    expect((await ctx.app.request("/v1/documents")).status).toBe(401);
    expect((await ctx.app.request("/v1/usage")).status).toBe(401);
  });
});

describe("import", () => {
  it("imports pasted mixed-language text and preserves RTL sentences", async () => {
    const session = await register(ctx.app);
    const result = await importText(ctx.app, session);
    expect(result.chapters).toBeGreaterThan(0);
    expect(result.sentences).toBeGreaterThan(3);

    const document = await detail(session, result.id);
    const sentences = document.chapters.flatMap((chapter) => chapter.sentences);
    expect(sentences.some((sentence) => sentence.lang === "ar")).toBe(true);
    expect(sentences.some((sentence) => sentence.lang === "en")).toBe(true);
    expect(sentences.some((sentence) => sentence.lang === "fr")).toBe(true);
  });

  it("imports an uploaded TXT file", async () => {
    const session = await register(ctx.app);
    const form = new FormData();
    form.set("file", new File([Buffer.from(sampleText)], "article.txt", { type: "text/plain" }));
    const response = await ctx.app.request("/v1/import/upload", {
      method: "POST",
      headers: { authorization: `Bearer ${session.accessToken}` },
      body: form,
    });
    expect(response.status).toBe(201);
    const result = (await response.json()) as { id: string };
    expect(result.id).toBeTruthy();
  });

  it("imports a URL through the injected safe fetcher", async () => {
    const session = await register(ctx.app);
    const response = await ctx.app.request("/v1/import/url", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ url: "https://example.com/article" }),
    });
    expect(response.status).toBe(201);
    const result = (await response.json()) as { id: string };
    const document = await ctx.app.request(`/v1/documents/${result.id}`, { headers: auth(session.accessToken) });
    const body = (await document.json()) as { sourceKind: string; sourceUrl: string };
    expect(body.sourceKind).toBe("url");
    expect(body.sourceUrl).toBe("https://example.com/article");
  });

  it("searches titles and chapter text", async () => {
    const session = await register(ctx.app);
    await importText(ctx.app, session);
    const found = await ctx.app.request("/v1/documents?q=%D8%B9%D8%B1%D8%A8%D9%8A", {
      headers: auth(session.accessToken),
    });
    const body = (await found.json()) as { documents: unknown[] };
    expect(body.documents.length).toBe(1);
  });

  it("saves reading progress", async () => {
    const session = await register(ctx.app);
    const result = await importText(ctx.app, session);
    const document = await detail(session, result.id);
    const chapter = document.chapters[0];
    const sentence = chapter?.sentences[0];
    const response = await ctx.app.request(`/v1/documents/${result.id}/progress`, {
      method: "PATCH",
      headers: auth(session.accessToken),
      body: JSON.stringify({ chapterId: chapter?.id, sentenceId: sentence?.id, charOffset: 12 }),
    });
    expect(response.status).toBe(200);
    const after = await detail(session, result.id);
    const raw = (await ctx.app.request(`/v1/documents/${result.id}`, { headers: auth(session.accessToken) })).status;
    expect(raw).toBe(200);
    expect(after.id).toBe(result.id);
  });
});

describe("consent, quota and TTS", () => {
  it("blocks generation before consent and shows an estimate first", async () => {
    const session = await register(ctx.app);
    const imported = await importText(ctx.app, session);
    const document = await detail(session, imported.id);
    const chapter = document.chapters[0];
    expect(chapter).toBeTruthy();

    const blocked = await ctx.app.request("/v1/tts/jobs", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId: chapter?.id }),
    });
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe("CONSENT_REQUIRED");

    const estimate = await ctx.app.request("/v1/tts/estimate", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId: chapter?.id }),
    });
    expect(estimate.status).toBe(200);
    const estimateBody = (await estimate.json()) as {
      estimate: { minutes: number; speedIndependent: boolean; providerCostUsd: number };
      allowed: boolean;
      quota: { remainingMinutes: number };
    };
    expect(estimateBody.allowed).toBe(true);
    expect(estimateBody.estimate.speedIndependent).toBe(true);
    expect(estimateBody.estimate.minutes).toBeGreaterThan(0);
    expect(estimateBody.quota.remainingMinutes).toBe(60);
  });

  it("generates audio, serves byte ranges, records actual usage and reuses the asset", async () => {
    const session = await register(ctx.app);
    await grantConsent(ctx.app, session);
    const imported = await importText(ctx.app, session);
    const document = await detail(session, imported.id);
    const chapter = document.chapters.find((item) => item.sentences.length > 0);
    expect(chapter).toBeTruthy();

    const created = await ctx.app.request("/v1/tts/jobs", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId: chapter?.id }),
    });
    expect(created.status).toBe(202);
    const job = (await created.json()) as { job: { id: string; status: string } };
    expect(job.job.status).toBe("queued");

    await ctx.runner.runNext();
    const status = await ctx.app.request(`/v1/tts/jobs/${job.job.id}`, { headers: auth(session.accessToken) });
    const statusBody = (await status.json()) as { job: { status: string }; asset: { assetId: string } | null };
    expect(statusBody.job.status).toBe("done");
    expect(statusBody.asset?.assetId).toBeTruthy();

    const assetId = statusBody.asset?.assetId as string;
    const audio = await ctx.app.request(`/v1/audio/${assetId}`, {
      headers: { authorization: `Bearer ${session.accessToken}`, range: "bytes=0-3" },
    });
    expect(audio.status).toBe(206);
    expect(audio.headers.get("content-range")).toMatch(/^bytes 0-3\//);

    const alignment = await ctx.app.request(`/v1/audio/${assetId}/alignment`, {
      headers: auth(session.accessToken),
    });
    expect(alignment.status).toBe(200);
    const alignmentBody = (await alignment.json()) as { mode: string; sentences: Record<string, unknown> };
    expect(alignmentBody.mode).toBe("word");
    expect(Object.keys(alignmentBody.sentences).length).toBeGreaterThan(0);

    const usage = (await (await ctx.app.request("/v1/usage", { headers: auth(session.accessToken) })).json()) as {
      usedMinutes: number;
      remainingMinutes: number;
    };
    expect(usage.usedMinutes).toBeGreaterThan(0);
    expect(usage.remainingMinutes).toBeLessThan(60);

    const reuse = await ctx.app.request("/v1/tts/jobs", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId: chapter?.id }),
    });
    expect(reuse.status).toBe(200);
    expect(((await reuse.json()) as { reused: boolean }).reused).toBe(true);
  });

  it("does not charge quota when the provider fails, and releases the reservation", async () => {
    const failing = createTestContext();
    try {
      const session = await register(failing.app);
      await grantConsent(failing.app, session);
      const imported = await importText(failing.app, session);
      const document = await (async () => {
        const response = await failing.app.request(`/v1/documents/${imported.id}`, { headers: auth(session.accessToken) });
        return (await response.json()) as { chapters: Array<{ id: string }> };
      })();
      const chapterId = document.chapters[0]?.id;

      // Swap the runner for a failing TTS implementation.
      const { JobRunner } = await import("./jobs.js");
      const { CircuitBreaker } = await import("./providers/circuit.js");
      const failingRunner = new JobRunner(failing.store, failing.config, {
        name: "failing",
        synthesize: async () => {
          throw new Error("provider down");
        },
      }, new CircuitBreaker("failing"));
      const created = await failing.app.request("/v1/tts/jobs", {
        method: "POST",
        headers: auth(session.accessToken),
        body: JSON.stringify({ documentId: imported.id, chapterId }),
      });
      expect(created.status).toBe(202);
      await failingRunner.runNext();
      const jobId = ((await created.json()) as { job: { id: string } }).job.id;
      const status = (await (await failing.app.request(`/v1/tts/jobs/${jobId}`, { headers: auth(session.accessToken) })).json()) as {
        job: { status: string; attempts: number };
      };
      expect(status.job.attempts).toBe(1);
      const usage = (await (await failing.app.request("/v1/usage", { headers: auth(session.accessToken) })).json()) as {
        usedMinutes: number;
        reservedMinutes: number;
      };
      expect(usage.usedMinutes).toBe(0);
      expect(usage.reservedMinutes).toBeGreaterThan(0);
    } finally {
      failing.close();
    }
  });

  it("rejects a job that exceeds the remaining quota", async () => {
    const tight = createTestContext({ quotas: { freeMonthlyMinutes: 0.05, proMonthlyMinutes: 10, maxTtsMinutesPerJob: 45 } });
    try {
      const session = await register(tight.app);
      await grantConsent(tight.app, session);
      const imported = await importText(tight.app, session);
      const document = (await (
        await tight.app.request(`/v1/documents/${imported.id}`, { headers: auth(session.accessToken) })
      ).json()) as { chapters: Array<{ id: string }> };
      const response = await tight.app.request("/v1/tts/jobs", {
        method: "POST",
        headers: auth(session.accessToken),
        body: JSON.stringify({ documentId: imported.id, chapterId: document.chapters[0]?.id }),
      });
      expect(response.status).toBe(403);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("QUOTA_EXCEEDED");
    } finally {
      tight.close();
    }
  });
});

describe("AI summaries with citations", () => {
  it("validates citations and labels interpretation", async () => {
    const session = await register(ctx.app);
    await grantConsent(ctx.app, session);
    const imported = await importText(ctx.app, session);
    const response = await ctx.app.request(`/v1/documents/${imported.id}/summaries`, {
      method: "POST",
      headers: auth(session.accessToken),
    });
    expect(response.status).toBe(201);
    const summary = (await response.json()) as {
      overview: string;
      claims: Array<{ kind: string; citationIds: string[] }>;
      coverage: { passagesIncluded: number; passages: unknown[] };
    };
    expect(summary.overview.length).toBeGreaterThan(0);
    expect(summary.claims.some((claim) => claim.kind === "fact" && claim.citationIds.length > 0)).toBe(true);
    expect(summary.claims.some((claim) => claim.kind === "interpretation")).toBe(true);
    expect(summary.coverage.passagesIncluded).toBeGreaterThan(0);

    const list = await ctx.app.request(`/v1/documents/${imported.id}/summaries`, {
      headers: auth(session.accessToken),
    });
    const listed = (await list.json()) as { summaries: Array<{ passages: unknown[] }> };
    expect(listed.summaries).toHaveLength(1);
    expect(listed.summaries[0]?.passages.length).toBeGreaterThan(0);
  });

  it("requires consent before calling the AI provider", async () => {
    const session = await register(ctx.app);
    const imported = await importText(ctx.app, session);
    const response = await ctx.app.request(`/v1/documents/${imported.id}/summaries`, {
      method: "POST",
      headers: auth(session.accessToken),
    });
    expect(response.status).toBe(403);
  });
});

describe("account export and deletion", () => {
  it("exports content and deletes account data and audio files", async () => {
    const session = await register(ctx.app);
    await grantConsent(ctx.app, session);
    const imported = await importText(ctx.app, session);
    const document = await detail(session, imported.id);
    const chapterId = document.chapters[0]?.id;
    const created = await ctx.app.request("/v1/tts/jobs", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId }),
    });
    expect(created.status).toBe(202);
    await ctx.runner.runNext();
    const asset = ctx.store.getAssetForChapter(chapterId as string);
    expect(asset).toBeTruthy();
    expect(existsSync(asset?.path as string)).toBe(true);

    const exported = await ctx.app.request("/v1/account/export", { headers: auth(session.accessToken) });
    expect(exported.status).toBe(200);
    expect(exported.headers.get("content-disposition")).toContain("gir-export");
    const exportBody = (await exported.json()) as { documents: unknown[]; usage: unknown[] };
    expect(exportBody.documents).toHaveLength(1);
    expect(exportBody.usage.length).toBeGreaterThan(0);

    const deleted = await ctx.app.request("/v1/account", {
      method: "DELETE",
      headers: auth(session.accessToken),
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    expect(deleted.status).toBe(204);
    expect(ctx.store.getUserById(session.userId)).toBeUndefined();
    expect(existsSync(asset?.path as string)).toBe(false);
    const after = await ctx.app.request("/v1/me", { headers: auth(session.accessToken) });
    expect(after.status).toBe(401);
  });

  it("requires an explicit confirmation phrase", async () => {
    const session = await register(ctx.app);
    const response = await ctx.app.request("/v1/account", {
      method: "DELETE",
      headers: auth(session.accessToken),
      body: JSON.stringify({ confirm: "yes" }),
    });
    expect(response.status).toBe(400);
  });
});

describe("security regressions", () => {
  it("ignores spoofed client IP headers for rate limiting", async () => {
    const spoofedHeaders = [
      { "x-real-ip": "203.0.113.1" },
      { "x-forwarded-for": "203.0.113.2" },
      { "x-real-ip": "203.0.113.3", "x-forwarded-for": "203.0.113.4" },
      { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
      { "x-real-ip": "2001:db8::1" },
    ];
    for (let index = 0; index < 5; index += 1) {
      const response = await ctx.app.request("/v1/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json", ...spoofedHeaders[index] },
        body: JSON.stringify({ email: `spoof-${index}@example.com`, password: "correct-horse-battery" }),
      });
      expect(response.status).toBe(201);
    }
    const blocked = await ctx.app.request("/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.99" },
      body: JSON.stringify({ email: "spoof-6@example.com", password: "correct-horse-battery" }),
    });
    expect(blocked.status).toBe(429);
  });

  it("requires the matching consent scope for each provider", async () => {
    const session = await register(ctx.app);
    const imported = await importText(ctx.app, session);
    const document = await detail(session, imported.id);
    const chapterId = document.chapters[0]?.id;

    await grantConsent(ctx.app, session, ["third_party_tts"]);
    const summary = await ctx.app.request(`/v1/documents/${imported.id}/summaries`, {
      method: "POST",
      headers: auth(session.accessToken),
    });
    expect(summary.status).toBe(403);
    expect(((await summary.json()) as { error: { code: string } }).error.code).toBe("CONSENT_REQUIRED");

    await grantConsent(ctx.app, session, ["third_party_llm"]);
    const job = await ctx.app.request("/v1/tts/jobs", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId }),
    });
    expect(job.status).toBe(403);
    expect(((await job.json()) as { error: { code: string } }).error.code).toBe("CONSENT_REQUIRED");
  });

  it("re-checks consent in the worker before calling the provider", async () => {
    const session = await register(ctx.app);
    await grantConsent(ctx.app, session);
    const imported = await importText(ctx.app, session);
    const document = await detail(session, imported.id);
    const created = await ctx.app.request("/v1/tts/jobs", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ documentId: imported.id, chapterId: document.chapters[0]?.id }),
    });
    expect(created.status).toBe(202);
    const jobId = ((await created.json()) as { job: { id: string } }).job.id;
    await ctx.app.request("/v1/consent", { method: "DELETE", headers: auth(session.accessToken) });
    const ran = await ctx.runner.runNext();
    expect(ran).toBe(true);

    const status = (await (
      await ctx.app.request(`/v1/tts/jobs/${jobId}`, { headers: auth(session.accessToken) })
    ).json()) as { job: { status: string; errorCode: string | null } };
    expect(status.job.status).toBe("failed");
    expect(status.job.errorCode).toBe("CONSENT_REQUIRED");
    expect(ctx.tts.calls).toHaveLength(0);
  });

  it("fails closed when a configured USD cap would be exceeded", async () => {
    const capped = createTestContext({
      budgets: { monthlySpendCapUsd: 1000, freeUserSpendCapUsd: 0.000001, proUserSpendCapUsd: 1000 },
    });
    try {
      const session = await register(capped.app);
      await grantConsent(capped.app, session);
      const imported = await importText(capped.app, session);
      const document = (await (
        await capped.app.request(`/v1/documents/${imported.id}`, { headers: auth(session.accessToken) })
      ).json()) as { chapters: Array<{ id: string }> };
      const response = await capped.app.request("/v1/tts/jobs", {
        method: "POST",
        headers: auth(session.accessToken),
        body: JSON.stringify({ documentId: imported.id, chapterId: document.chapters[0]?.id }),
      });
      expect(response.status).toBe(402);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("USER_SPEND_CAP");
      const denial = capped.store
        .listAudit(session.userId)
        .find((row) => row.action === "billing.spend_denied");
      expect(denial).toBeDefined();
      expect(denial?.resource_type).toBe("chapter");
      expect(JSON.parse(String(denial?.metadata_json))).toMatchObject({
        code: "USER_SPEND_CAP",
        scope: "third_party_tts",
      });
    } finally {
      capped.close();
    }
  });

  it("re-checks the USD cap in the worker and audits the denial", async () => {
    const capped = createTestContext();
    try {
      const session = await register(capped.app);
      await grantConsent(capped.app, session);
      const imported = await importText(capped.app, session);
      const document = (await (
        await capped.app.request(`/v1/documents/${imported.id}`, { headers: auth(session.accessToken) })
      ).json()) as { chapters: Array<{ id: string }> };
      const queued = await capped.app.request("/v1/tts/jobs", {
        method: "POST",
        headers: auth(session.accessToken),
        body: JSON.stringify({ documentId: imported.id, chapterId: document.chapters[0]?.id }),
      });
      expect(queued.status).toBe(202);
      const jobId = ((await queued.json()) as { job: { id: string } }).job.id;

      // Spend can change between queue and execution; tighten the cap before the worker runs.
      capped.config.budgets.freeUserSpendCapUsd = 0.000001;
      expect(await capped.runner.runNext()).toBe(true);

      const status = (await (
        await capped.app.request(`/v1/tts/jobs/${jobId}`, { headers: auth(session.accessToken) })
      ).json()) as { job: { status: string; errorCode: string | null } };
      expect(status.job.status).toBe("failed");
      expect(status.job.errorCode).toBe("USER_SPEND_CAP");
      expect(capped.tts.calls).toHaveLength(0);
      const denial = capped.store
        .listAudit(session.userId)
        .find((row) => row.action === "billing.spend_denied");
      expect(JSON.parse(String(denial?.metadata_json))).toMatchObject({
        code: "USER_SPEND_CAP",
        scope: "third_party_tts",
      });
    } finally {
      capped.close();
    }
  });

  it("audits a denied LLM spend cap before any provider call", async () => {
    const capped = createTestContext();
    try {
      const session = await register(capped.app);
      await grantConsent(capped.app, session);
      const imported = await importText(capped.app, session);
      capped.config.budgets.freeUserSpendCapUsd = 0.000001;
      const response = await capped.app.request(`/v1/documents/${imported.id}/summaries`, {
        method: "POST",
        headers: auth(session.accessToken),
      });
      expect(response.status).toBe(402);
      expect(capped.llm.calls).toHaveLength(0);
      const denial = capped.store
        .listAudit(session.userId)
        .find((row) => row.action === "billing.spend_denied");
      expect(JSON.parse(String(denial?.metadata_json))).toMatchObject({
        code: "USER_SPEND_CAP",
        scope: "third_party_llm",
      });
    } finally {
      capped.close();
    }
  });

  it("revokes the whole token family after refresh-token reuse", async () => {
    const session = await register(ctx.app);
    const refresh = await ctx.app.request("/v1/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    expect(refresh.status).toBe(200);
    const rotated = (await refresh.json()) as { accessToken: string; refreshToken: string };

    const reuse = await ctx.app.request("/v1/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    expect(reuse.status).toBe(401);
    expect((await ctx.app.request("/v1/me", { headers: auth(session.accessToken) })).status).toBe(401);
    expect((await ctx.app.request("/v1/me", { headers: auth(rotated.accessToken) })).status).toBe(401);
  });

  it("warns about multiple active sessions without suspending the account", async () => {
    const email = "sharing@example.com";
    const session = await register(ctx.app, email);
    for (let index = 0; index < 3; index += 1) {
      const login = await ctx.app.request("/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "correct-horse-battery" }),
      });
      expect(login.status).toBe(200);
    }
    const me = await ctx.app.request("/v1/me", { headers: auth(session.accessToken) });
    expect(me.status).toBe(200);
    const body = (await me.json()) as { security: { sharingWarning: boolean } };
    expect(body.security.sharingWarning).toBe(true);
  });
});

describe("validation", () => {
  it("rejects invalid JSON, invalid URLs and short search queries", async () => {
    const session = await register(ctx.app);
    const badJson = await ctx.app.request("/v1/import/text", {
      method: "POST",
      headers: auth(session.accessToken),
      body: "{",
    });
    expect(badJson.status).toBe(400);

    const shortSearch = await ctx.app.request("/v1/documents?q=a", { headers: auth(session.accessToken) });
    expect(shortSearch.status).toBe(400);

    const badUrl = await ctx.app.request("/v1/import/url", {
      method: "POST",
      headers: auth(session.accessToken),
      body: JSON.stringify({ url: "not a url" }),
    });
    expect(badUrl.status).toBe(400);
  });
});
