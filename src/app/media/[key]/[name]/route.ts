import { logServerError } from "@/lib/server/log";
import { openImage } from "@/lib/server/media";
import { isDatabaseConfigured } from "@/lib/server/mongodb";

/**
 * Serves images uploaded in the post editor. File URLs contain a random key
 * and never change, so browsers and the CDN may cache them for a year.
 */
export async function GET(_request: Request, ctx: RouteContext<"/media/[key]/[name]">): Promise<Response> {
  const { key } = await ctx.params;
  if (!isDatabaseConfigured()) return new Response("Not found", { status: 404 });
  try {
    const file = await openImage(key);
    if (!file) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
    return new Response(file.body, {
      headers: {
        "Content-Type": file.contentType,
        "Content-Length": String(file.size),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Last-Modified": file.uploaded.toUTCString(),
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (error) {
    logServerError("[media] read failed", error);
    return new Response("Image unavailable", { status: 503 });
  }
}
