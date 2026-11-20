export type Lang = "ar" | "fr" | "en";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  plan: "free" | "pro";
  createdAt: string;
}

export interface Quota {
  plan: "free" | "pro";
  monthlyQuotaMinutes: number;
  usedMinutes: number;
  reservedMinutes: number;
  remainingMinutes: number;
  periodStart: string;
  periodEnd: string;
}

export interface Sentence {
  id: string;
  index: number;
  text: string;
  lang: Lang;
  charStart: number;
  charEnd: number;
  wordCount: number;
  langOverride?: boolean;
}

export interface Chapter {
  id: string;
  index: number;
  title: string;
  text: string;
  charCount: number;
  wordCount: number;
  sentences: Sentence[];
}

export interface AudioAsset {
  assetId: string;
  chapterId: string;
  durationSeconds: number;
  bytes: number;
  createdAt: string;
}

export interface DocumentDetail {
  id: string;
  title: string;
  author: string | null;
  sourceKind: string;
  sourceUrl: string | null;
  language: Lang;
  createdAt: string;
  updatedAt: string;
  progress: {
    chapterId: string | null;
    sentenceId: string | null;
    charOffset: number;
    updatedAt: string | null;
  };
  chapters: Chapter[];
  audio: AudioAsset[];
}

export interface DocumentListItem {
  id: string;
  title: string;
  author: string | null;
  sourceKind: string;
  language: Lang;
  chapterCount: number;
  createdAt: string;
  updatedAt: string;
  progress: {
    chapterId: string | null;
    sentenceId: string | null;
    charOffset: number;
  };
}

export interface Estimate {
  charCount: number;
  wordCount: number;
  seconds: number;
  minutes: number;
  providerCostUsd: number;
  speedIndependent: true;
}

export interface EstimateResponse {
  documentId: string;
  chapterId: string;
  lang: Lang;
  estimate: Estimate;
  quota: Quota;
  allowed: boolean;
  shortfallMinutes: number;
  maxMinutesPerJob: number;
}

export interface TtsJob {
  id: string;
  documentId: string;
  chapterId: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  lang: Lang;
  reservedMinutes: number;
  attempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface Claim {
  text: string;
  kind: "fact" | "interpretation";
  citationIds: string[];
}

export interface Passage {
  id: string;
  sentenceIds: string[];
  text: string;
}

export interface Summary {
  id: string;
  documentId: string;
  createdAt: string;
  model: string;
  overview: string;
  claims: Claim[];
  coverage: {
    passagesIncluded: number;
    passagesTotal: number;
    truncated: boolean;
    charactersIncluded: number;
    passages?: Passage[];
  };
  passages: Passage[];
}

export interface Collection {
  id: string;
  name: string;
  createdAt: string;
  documentCount: number;
}

export interface Alignment {
  version: 1;
  mode: "word" | "sentence";
  sentences: Record<string, { start: number; end: number }>;
  words: Array<{ sentenceId: string; text: string; start: number; end: number }>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Unexpected error.";
}

let baseUrl = "";
let accessToken: string | null = null;
let refreshToken: string | null = null;
let onUnauthorized: (() => void) | null = null;
let onTokens: ((tokens: Tokens) => void) | null = null;

export function configureApi(options: {
  baseUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
  onUnauthorized: () => void;
  onTokens: (tokens: Tokens) => void;
}): void {
  baseUrl = options.baseUrl.replace(/\/$/, "");
  accessToken = options.accessToken;
  refreshToken = options.refreshToken;
  onUnauthorized = options.onUnauthorized;
  onTokens = options.onTokens;
}

export function setApiBaseUrl(url: string): void {
  baseUrl = url.replace(/\/$/, "");
}

export function getApiBaseUrl(): string {
  return baseUrl;
}

export function setApiTokens(tokens: Tokens | null): void {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function rawRequest(path: string, init: RequestInit = {}, token: string | null = accessToken): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (!isForm && init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  try {
    return await fetch(`${baseUrl}${path}`, { ...init, headers, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function refreshTokens(): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const response = await rawRequest(
      "/v1/auth/refresh",
      { method: "POST", body: JSON.stringify({ refreshToken }) },
      null,
    );
    if (!response.ok) return false;
    const data = (await response.json()) as Tokens & { user?: UserProfile };
    accessToken = data.accessToken;
    refreshToken = data.refreshToken;
    onTokens?.({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return true;
  } catch {
    return false;
  }
}

async function requestWithParser<T>(
  path: string,
  init: RequestInit,
  retry: boolean,
  parser: (response: Response) => Promise<T>,
): Promise<T> {
  let response: Response;
  try {
    response = await rawRequest(path, init);
  } catch {
    throw new ApiError(0, "NETWORK", "No connection to the GIR server.");
  }

  if (response.status === 401 && retry && refreshToken) {
    const refreshed = await refreshTokens();
    if (refreshed) return requestWithParser(path, init, false, parser);
    onUnauthorized?.();
  }

  if (response.status === 204) return undefined as T;
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let payload: { error?: { code?: string; message?: string } } | null = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    throw new ApiError(
      response.status,
      payload?.error?.code ?? "HTTP_ERROR",
      payload?.error?.message ?? `Server returned ${response.status}.`,
    );
  }
  return parser(response);
}

async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  return requestWithParser(path, init, retry, async (response) => {
    const text = await response.text();
    try {
      return (text ? JSON.parse(text) : null) as T;
    } catch {
      return null as T;
    }
  });
}

function json(body: unknown): RequestInit {
  return { method: "POST", body: JSON.stringify(body) };
}

export interface SessionResponse extends Tokens {
  expiresIn: number;
  user: UserProfile;
}

export const api = {
  register(input: { email: string; password: string; displayName?: string }) {
    return request<SessionResponse>("/v1/auth/register", json(input), false);
  },
  login(input: { email: string; password: string }) {
    return request<SessionResponse>("/v1/auth/login", json(input), false);
  },
  logout() {
    return request<void>("/v1/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken }) });
  },
  me() {
    return request<{
      user: UserProfile;
      quota: Quota;
      consent: { version: string; active: boolean; latest: Record<string, unknown> | null };
      security?: { sharingWarning: boolean };
    }>("/v1/me");
  },
  grantConsent(version: string, scopes: string[] = []) {
    return request<{ active: boolean; version: string }>("/v1/consent", json({ version, scopes }));
  },
  revokeConsent() {
    return request<void>("/v1/consent", { method: "DELETE" });
  },
  usage() {
    return request<Quota>("/v1/usage");
  },
  listDocuments(query?: string, collectionId?: string) {
    const params = new URLSearchParams();
    if (query && query.trim().length >= 2) params.set("q", query.trim());
    if (collectionId) params.set("collection", collectionId);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return request<{ documents: DocumentListItem[] }>(`/v1/documents${suffix}`);
  },
  getDocument(id: string) {
    return request<DocumentDetail>(`/v1/documents/${encodeURIComponent(id)}`);
  },
  updateProgress(id: string, progress: { chapterId?: string; sentenceId?: string; charOffset?: number }) {
    return request<{ ok: true }>(`/v1/documents/${encodeURIComponent(id)}/progress`, {
      method: "PATCH",
      body: JSON.stringify(progress),
    });
  },
  updateSentenceLanguage(sentenceId: string, lang: Lang) {
    return request<{ sentence: Sentence }>(`/v1/sentences/${encodeURIComponent(sentenceId)}/language`, {
      method: "PATCH",
      body: JSON.stringify({ lang }),
    });
  },
  importText(text: string, title?: string) {
    return request<{ id: string }>("/v1/import/text", json({ text, title }));
  },
  importUrl(url: string) {
    return request<{ id: string }>("/v1/import/url", json({ url }));
  },
  importFile(file: { uri: string; name: string; mimeType: string }) {
    const form = new FormData();
    form.append("file", {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as unknown as Blob);
    return request<{ id: string }>("/v1/import/upload", { method: "POST", body: form });
  },
  estimate(documentId: string, chapterId: string) {
    return request<EstimateResponse>("/v1/tts/estimate", json({ documentId, chapterId }));
  },
  createJob(documentId: string, chapterId: string, force = false) {
    return request<
      | { reused: true; assetId: string; durationSeconds: number; status: "done" }
      | { job: TtsJob; estimate: Estimate; quota: Quota }
    >("/v1/tts/jobs", json({ documentId, chapterId, force }));
  },
  getJob(jobId: string) {
    return request<{ job: TtsJob; asset: { assetId: string; durationSeconds: number } | null }>(
      `/v1/tts/jobs/${encodeURIComponent(jobId)}`,
    );
  },
  audioHeaders(): Record<string, string> {
    return accessToken ? { authorization: `Bearer ${accessToken}` } : {};
  },
  audioUrl(assetId: string) {
    return `${baseUrl}/v1/audio/${encodeURIComponent(assetId)}`;
  },
  alignment(assetId: string) {
    return request<Alignment>(`/v1/audio/${encodeURIComponent(assetId)}/alignment`);
  },
  listCollections() {
    return request<{ collections: Collection[] }>("/v1/collections");
  },
  createCollection(name: string) {
    return request<Collection>("/v1/collections", json({ name }));
  },
  addToCollection(collectionId: string, documentId: string) {
    return request<{ ok: true }>(`/v1/collections/${encodeURIComponent(collectionId)}/documents`, json({ documentId }));
  },
  createSummary(documentId: string) {
    return request<Summary>(`/v1/documents/${encodeURIComponent(documentId)}/summaries`, { method: "POST" });
  },
  listSummaries(documentId: string) {
    return request<{ summaries: Summary[] }>(`/v1/documents/${encodeURIComponent(documentId)}/summaries`);
  },
  exportAccount(): Promise<string> {
    return requestWithParser<string>("/v1/account/export", {}, true, (response) => response.text());
  },
  deleteAccount() {
    return request<void>("/v1/account", { method: "DELETE", body: JSON.stringify({ confirm: "DELETE" }) });
  },
};

export { request as rawRequest };
