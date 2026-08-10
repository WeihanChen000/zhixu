export type Layer = "A" | "B" | "C" | "D" | "other";
export type LearningState = "unlearned" | "learning" | "review" | "mastered";
export type Mastery = LearningState;
export type MasteryEvidenceType = "summary" | "exercise" | "reproduction";

export interface MasteryEvidence {
  type: MasteryEvidenceType;
  noteId?: string;
  label?: string;
}
export type ViewName = "home" | "capture" | "library" | "index" | "graph" | "research" | "discover" | "settings";

export interface VaultStatus {
  ok: boolean;
  vaultPath: string;
  notes: number;
  edges: number;
  orphans: number;
  layerCounts: Record<string, number>;
  annotations: number;
  pendingAnnotations: number;
  updatedAt: number;
}

export interface NoteSummary {
  id: string;
  path: string;
  title: string;
  type: string;
  status: string;
  layer: Layer;
  tags: string[];
  topics: string[];
  project: string;
  course: string;
  sourceType: string;
  difficulty: string;
  importance: string;
  collection: string;
  mastery: Mastery;
  masteryEvidence: MasteryEvidence[];
  masteryUpdated: string;
  reviewAt: string;
  headings: Array<{ level: number; text: string }>;
  excerpt: string;
  modifiedAt: number;
  createdAt: number;
  size: number;
  inbound: number;
  outbound: number;
  degree: number;
}

export interface NoteDetail extends NoteSummary {
  content: string;
  frontmatter: Record<string, unknown>;
}

export interface NoteResponse {
  note: NoteDetail;
  incoming: NoteSummary[];
  outgoing: NoteSummary[];
}

export interface GraphNode {
  id: string;
  label: string;
  layer: Layer;
  type: string;
  path: string;
  degree: number;
  status: string;
  tags: string[];
  mastery: Mastery;
  project: string;
  sourceType: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  totalNodes?: number;
  truncated?: boolean;
}

export interface HelperHealth {
  ok: boolean;
  version?: string;
  asrModelReady?: boolean;
  summaryModelReady?: boolean;
  queued?: number;
  computeBackend?: string;
  computeDevice?: string;
  asrProvider?: string;
  asrModel?: string;
  summaryModel?: string;
  paired?: boolean;
  error?: string;
  detail?: string;
}

export interface HelperJob {
  id: string;
  status: string;
  percent?: number;
  message?: string;
  title?: string;
  partTitle?: string;
  transcript?: string;
  summary?: unknown;
  error?: string;
  bvid?: string;
  page?: number;
  [key: string]: unknown;
}

export interface OllamaStatus {
  ok: boolean;
  available: boolean;
  model: string;
  error?: string;
}

export interface OllamaChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface OllamaChatResponse {
  ok: boolean;
  model: string;
  answer: string;
  summary: string;
}

export type AnnotationColor = "yellow" | "green" | "blue" | "red";

export interface Annotation {
  id: string;
  sourceId: string;
  sourcePath: string;
  sourceTitle: string;
  exact: string;
  prefix: string;
  suffix: string;
  heading: string;
  color: AnnotationColor;
  comment: string;
  project: string;
  status: "open" | "organized";
  created: string;
  updated: string;
}

export interface Recommendation {
  id: string;
  title: string;
  source: string;
  sourceType: "paper" | "github" | "course" | "article";
  url: string;
  summary: string;
  reason: string;
  topics: string[];
  relatedNotes: Array<{ id: string; title: string }>;
  relevanceLabel: "高度相关" | "相关" | "补充基础";
  noveltyLabel: "新方向" | "已有基础";
  matchedTopics: string[];
  relationship: string;
  sourceUpdatedAt?: string;
  state: "new" | "later";
}
