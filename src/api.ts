import type { Annotation, GraphData, HelperHealth, HelperJob, Mastery, MasteryEvidence, NoteResponse, NoteSummary, OllamaChatMessage, OllamaChatResponse, OllamaStatus, Recommendation, VaultStatus } from "./types";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const method = String(options?.method || "GET").toUpperCase();
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch (reason) {
    if (method !== "GET" || options?.signal?.aborted) throw reason;
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    response = await fetch(url, options);
  }
  const payload = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
  if (!response.ok) throw new Error(payload.error || payload.detail || "请求失败");
  return payload as T;
}

export const api = {
  status: () => request<VaultStatus>("/api/status"),

  notes: (query = "", layer = "all", limit = 300) =>
    request<{ notes: NoteSummary[] }>(`/api/notes?query=${encodeURIComponent(query)}&layer=${layer}&limit=${limit}`),

  note: (id: string, signal?: AbortSignal) => request<NoteResponse>(`/api/note?id=${encodeURIComponent(id)}`, { signal }),

  updateMastery: (id: string, mastery: Mastery, evidence: MasteryEvidence[] = [], reviewAt = "") =>
    request<{ ok: boolean; note: NoteSummary }>("/api/note/mastery", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, mastery, evidence, reviewAt }),
    }),

  annotations: (sourceId = "") => request<{ annotations: Annotation[] }>(`/api/annotations${sourceId ? `?sourceId=${encodeURIComponent(sourceId)}` : ""}`),

  createAnnotation: (payload: Omit<Annotation, "id" | "created" | "updated">) =>
    request<{ ok: boolean; annotation: Annotation }>("/api/annotations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateAnnotation: (id: string, payload: Partial<Pick<Annotation, "color" | "comment" | "project" | "status">>) =>
    request<{ ok: boolean; annotation: Annotation }>(`/api/annotations/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteAnnotation: (id: string) => request<{ ok: boolean }>(`/api/annotations/${encodeURIComponent(id)}`, { method: "DELETE" }),

  recommendations: () => request<{ recommendations: Recommendation[] }>("/api/recommendations"),

  recommendationAction: (id: string, action: "collect" | "later" | "dismiss") =>
    request<{ ok: boolean; note?: NoteSummary }>(`/api/recommendations/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    }),

  graph: (params: { focus?: string; depth?: number; layer?: string; query?: string }) => {
    const search = new URLSearchParams();
    if (params.focus) search.set("focus", params.focus);
    if (params.depth) search.set("depth", String(params.depth));
    if (params.layer) search.set("layer", params.layer);
    if (params.query) search.set("query", params.query);
    return request<GraphData>(`/api/graph?${search}`);
  },

  capture: (payload: { title: string; content: string; sourceUrl?: string; sourceType?: string }) =>
    request<{ ok: boolean; note: NoteSummary }>("/api/capture", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  captureDecision: (id: string, action: "keep" | "refine") => request<{ ok: boolean; source: NoteSummary; note?: NoteSummary }>("/api/capture/decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, action }),
  }),

  helperHealth: () => request<HelperHealth>("/api/helper/health"),

  startHelper: () => request<{ ok: boolean; health: HelperHealth }>("/api/helper/start", { method: "POST" }),

  createHelperJob: (url: string) => request<{ ok: boolean; job: HelperJob }>("/api/helper/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  }),

  helperJob: (id: string) => request<{ ok: boolean; job: HelperJob }>(`/api/helper/jobs/${id}`),

  ollamaStatus: () => request<OllamaStatus>("/api/ollama/status"),

  ollamaChat: (payload: { title: string; selection: string; context: string; question: string; history: OllamaChatMessage[] }) =>
    request<OllamaChatResponse>("/api/ollama/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
