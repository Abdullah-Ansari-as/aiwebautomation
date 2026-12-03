import { csvResponse, toCsv } from "@/lib/server/csv";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { findPortal, listPortalLeads } from "@/lib/server/portal";

/** CSV of all of this portal's leads (newest first). Unknown or replaced links get 404. */
export async function GET(_request: Request, { params }: RouteContext<"/portal/[token]/export">): Promise<Response> {
  const { token } = await params;
  const portal = isDatabaseConfigured() ? await findPortal(token) : null;
  if (!portal) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  const leads = await listPortalLeads(portal.assistantId, 5000);
  const csv = toCsv(
    ["captured_at_utc", "name", "phone", "email", "what_they_need"],
    leads.map((l) => [l.capturedAt, l.name, l.phone ?? "", l.email ?? "", l.need]),
  );
  const slug = portal.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "leads";
  const response = csvResponse(`${slug}-leads-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
