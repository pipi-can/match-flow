export interface ResumeProfile {
  name: string;
  education: string;
  skills: string;
  targetRoles: string;
  experience: string;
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
  directLink: string;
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
