export interface ResumeProfile {
  rawText: string;
  targetRoles: string;
  notes: string;
}

export interface JobSite {
  id: string;
  name: string;
  url: string;
  notes: string;
  status: "pending" | "processing" | "done" | "error";
  lastProcessedAt?: string;
  errorMessage?: string;
}

export type WorkflowStatus = "idle" | "requested" | "running" | "completed";

export interface InboxData {
  earliestPublishDate: string;
  latestPublishDate: string;
  resume: ResumeProfile;
  sites: JobSite[];
  workflowStatus: WorkflowStatus;
  requestedAt?: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface MatchedJob {
  id: string;
  company: string;
  title: string;
  /** 具体岗位 JD/投递页；二次解析后优先填此项 */
  directLink: string;
  /** 二次解析前保留的企业校招门户入口 */
  portalLink?: string;
  publishDate?: string;
  matchScore: number;
  matchAnalysis: string;
  sourceSiteId: string;
  sourceSiteName: string;
  sourceUrl: string;
  location?: string;
  department?: string;
  createdAt: string;
  status: "new" | "reviewed" | "skipped";
}

export interface OutboxData {
  jobs: MatchedJob[];
  updatedAt: string;
}
