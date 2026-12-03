"use server";

import { refresh } from "next/cache";
import { actorLabel, requireAdmin } from "@/lib/auth/session";
import { logActivity } from "@/lib/server/activity";
import { isObjectIdString } from "@/lib/server/ids";
import { logServerError } from "@/lib/server/log";
import { rotatePortalLink } from "@/lib/server/portal";
import type { ActionState } from "./types";

/** Creates the client's portal link, or replaces it so the old one stops working. */
export async function rotatePortalLinkAction(assistantId: string): Promise<ActionState> {
  const session = await requireAdmin("admin");
  if (!isObjectIdString(assistantId)) return { error: "Invalid assistant." };
  try {
    const result = await rotatePortalLink(assistantId, actorLabel(session));
    if (!result.ok) return { error: result.error };
    await logActivity(actorLabel(session), "portal.link", result.replaced ? "Replaced a client portal link (the old link stopped working)" : "Created a client portal link", `/admin/assistants/${assistantId}`);
    refresh();
    return { ok: true, message: result.replaced ? "New link created. The old link no longer works." : "Portal link created." };
  } catch (error) {
    logServerError("[portal] rotate failed", error);
    return { error: "Something went wrong. Please try again." };
  }
}
