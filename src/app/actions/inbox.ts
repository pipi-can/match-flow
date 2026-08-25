"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readInbox, writeInbox } from "@/lib/storage";
import type { JobSite } from "@/lib/types";

function newSiteId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function parseSites(formData: FormData, existing: JobSite[]): JobSite[] {
  const idsRaw = formData.get("siteIds");
  if (typeof idsRaw !== "string" || !idsRaw.trim()) return [];

  return idsRaw
    .split(",")
    .filter(Boolean)
    .map((id) => {
      const prev = existing.find((s) => s.id === id);
      return {
        id,
        name: String(formData.get(`site-${id}-name`) ?? ""),
        url: String(formData.get(`site-${id}-url`) ?? ""),
        notes: String(formData.get(`site-${id}-notes`) ?? ""),
        status: prev?.status ?? "pending",
        lastProcessedAt: prev?.lastProcessedAt,
        errorMessage: prev?.errorMessage,
      };
    });
}

async function applyFormToInbox(formData: FormData) {
  const data = await readInbox();
  data.earliestPublishDate = String(formData.get("earliestPublishDate") ?? "");
  data.resume.rawText = String(formData.get("rawText") ?? "");
  data.resume.targetRoles = String(formData.get("targetRoles") ?? "");
  data.resume.notes = String(formData.get("notes") ?? "");
  data.sites = parseSites(formData, data.sites);
  return data;
}

export async function saveInboxAction(formData: FormData) {
  const inbox = await applyFormToInbox(formData);
  await writeInbox(inbox);
  revalidatePath("/");
  redirect("/?saved=1");
}

export async function addSiteAction(formData: FormData) {
  const inbox = await applyFormToInbox(formData);
  inbox.sites.push({
    id: newSiteId(),
    name: "",
    url: "",
    notes: "",
    status: "pending",
  });
  await writeInbox(inbox);
  revalidatePath("/");
}

export async function removeSiteAction(formData: FormData) {
  const siteId = String(formData.get("removeSiteId") ?? "");
  const inbox = await applyFormToInbox(formData);
  inbox.sites = inbox.sites.filter((s) => s.id !== siteId);
  await writeInbox(inbox);
  revalidatePath("/");
}

export async function startWorkflowAction(formData: FormData) {
  const inbox = await applyFormToInbox(formData);

  if (!inbox.earliestPublishDate) {
    redirect("/?error=earliest");
  }
  if (inbox.sites.length === 0) {
    redirect("/?error=sites");
  }

  inbox.workflowStatus = "requested";
  inbox.requestedAt = new Date().toISOString();
  inbox.sites = inbox.sites.map((s) => ({
    ...s,
    status: s.status === "done" ? "done" : "pending",
  }));

  await writeInbox(inbox);
  revalidatePath("/");
  redirect("/?started=1");
}
