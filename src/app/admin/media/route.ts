import { hasRole } from "@/lib/auth/roles";
import { actorLabel, getAdminSession } from "@/lib/auth/session";
import { IMAGE_UPLOAD, POSTS_MIN_ROLE } from "@/lib/post-options";
import { logServerError } from "@/lib/server/log";
import { saveImage } from "@/lib/server/media";
import { isDatabaseConfigured } from "@/lib/server/mongodb";
import { consumeRateLimit } from "@/lib/server/rate-limit";

/**
 * Image upload for the post editor (featured image, gallery, images inside
 * the article). Lives under /admin so the admin session cookie is sent; the
 * proxy and the session/role check below both guard it.
 * Body: multipart/form-data with one "file". Response: { url, width, height }.
 */
export async function POST(request: Request): Promise<Response> {
  const json = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

  const session = await getAdminSession();
  if (!session) return json({ error: "Your session has ended. Please sign in again." }, 401);
  if (!hasRole(session.role, POSTS_MIN_ROLE)) return json({ error: "You don't have permission to upload images." }, 403);

  // Same-origin only (the session cookie is SameSite=Lax as well).
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin) {
    try {
      if (new URL(origin).host !== host) return json({ error: "Cross-site upload refused." }, 403);
    } catch {
      return json({ error: "Cross-site upload refused." }, 403);
    }
  }
  if (!isDatabaseConfigured()) return json({ error: "The database isn't configured, so images can't be stored." }, 503);

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > IMAGE_UPLOAD.maxBytes + 64 * 1024) return json({ error: "Images must be under 4 MB." }, 413);

  const limit = await consumeRateLimit(`upload:${session.userId}`, 200, 60 * 60).catch(() => ({ allowed: true }));
  if (!limit.allowed) return json({ error: "Too many uploads in the last hour. Please wait a little." }, 429);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return json({ error: "Send the image as multipart form data." }, 400);
  }
  if (!(file instanceof File)) return json({ error: "Choose an image to upload." }, 400);
  if (file.size > IMAGE_UPLOAD.maxBytes) return json({ error: "Images must be under 4 MB." }, 413);

  try {
    const result = await saveImage({ bytes: new Uint8Array(await file.arrayBuffer()), name: file.name || "image", uploadedBy: actorLabel(session) });
    if (!result.ok) return json({ error: result.error }, 400);
    return json({ url: result.image.url, width: result.image.width, height: result.image.height, size: result.image.size, contentType: result.image.contentType }, 201);
  } catch (error) {
    logServerError("[media] upload failed", error);
    return json({ error: "The image couldn't be saved. Please try again." }, 500);
  }
}
