"use client";

import { IMAGE_UPLOAD } from "@/lib/post-options";

export interface UploadedImage {
  url: string;
  width: number | null;
  height: number | null;
}

/**
 * Shrinks large photos in the browser before uploading (longest side
 * IMAGE_UPLOAD.maxDimension, WebP), which keeps uploads fast and storage
 * small. GIFs are sent as they are (resizing would drop the animation).
 */
async function prepare(file: File): Promise<Blob> {
  if (file.type === "image/gif" || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // The server will validate it.
  }
  const scale = Math.min(1, IMAGE_UPLOAD.maxDimension / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1.5 * 1024 * 1024) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
  return blob && blob.size < file.size ? blob : file;
}

/** Uploads one image to the media library and returns its public URL. Throws an Error with a readable message. */
export async function uploadImage(file: File): Promise<UploadedImage> {
  if (!IMAGE_UPLOAD.types.includes(file.type)) throw new Error(`“${file.name}” isn't a supported image. Use JPG, PNG, WebP, AVIF or GIF.`);
  const blob = await prepare(file);
  if (blob.size > IMAGE_UPLOAD.maxBytes) throw new Error(`“${file.name}” is larger than 4 MB, even after resizing.`);
  const name = blob === file ? file.name : file.name.replace(/\.[a-z0-9]+$/i, "") + ".webp";
  const body = new FormData();
  body.set("file", blob, name);
  const response = await fetch("/admin/media", { method: "POST", body, credentials: "same-origin" });
  const data = (await response.json().catch(() => ({}))) as { url?: string; width?: number | null; height?: number | null; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error ?? `Upload failed (${response.status}). Please try again.`);
  return { url: data.url, width: data.width ?? null, height: data.height ?? null };
}
