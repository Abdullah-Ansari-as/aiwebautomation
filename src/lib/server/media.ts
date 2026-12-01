import "server-only";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { GridFSBucket } from "mongodb";
import { COLLECTIONS } from "../../../db/schema.mjs";
import { IMAGE_UPLOAD, slugify } from "@/lib/post-options";
import { getCollection, getDb } from "./mongodb";

/**
 * Image storage for posts: files live in MongoDB GridFS (bucket "media", i.e.
 * the media.files + media.chunks collections) — the same database the app
 * already uses, so no extra service is needed on Vercel. Posts store only the
 * public URL (/media/<key>/<name>), never the bytes.
 *
 * The key is random (not the ObjectId), so file URLs can't be guessed.
 * Uploaded files are validated by their content (magic bytes), not by the
 * name or the browser's declared type.
 */

const BUCKET = "media";
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };

export interface StoredImage {
  key: string;
  url: string;
  contentType: string;
  size: number;
  width: number | null;
  height: number | null;
}

interface MediaFileDocument {
  _id: import("mongodb").ObjectId;
  length: number;
  uploadDate: Date;
  filename: string;
  metadata?: { key: string; contentType: string; uploadedBy: string; width: number | null; height: number | null };
}

async function bucket(): Promise<GridFSBucket> {
  return new GridFSBucket(await getDb(), { bucketName: BUCKET });
}

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** Detects the image format from the file's first bytes. */
export function detectImageType(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a) return "image/png";
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") return "image/gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  if (ascii(bytes, 4, 8) === "ftyp") {
    const brands = ascii(bytes, 8, Math.min(bytes.length, 40));
    if (/avif|avis/.test(brands)) return "image/avif";
  }
  return null;
}

/** Reads width/height from the file header (no image library needed). AVIF returns null. */
export function imageDimensions(bytes: Uint8Array, type: string): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (type === "image/png") return { width: view.getUint32(16), height: view.getUint32(20) };
    if (type === "image/gif") return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    if (type === "image/webp") {
      const chunk = ascii(bytes, 12, 16);
      if (chunk === "VP8 ") return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
      if (chunk === "VP8L") {
        const b = view.getUint32(21, true);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === "VP8X") {
        const w = bytes[24] | (bytes[25] << 8) | (bytes[26] << 16);
        const h = bytes[27] | (bytes[28] << 8) | (bytes[29] << 16);
        return { width: w + 1, height: h + 1 };
      }
    }
    if (type === "image/jpeg") {
      let offset = 2;
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) return null;
        const marker = bytes[offset + 1];
        const length = view.getUint16(offset + 2);
        // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
        }
        offset += 2 + length;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export type SaveImageResult = { ok: true; image: StoredImage } | { ok: false; error: string };

export async function saveImage({ bytes, name, uploadedBy }: { bytes: Uint8Array; name: string; uploadedBy: string }): Promise<SaveImageResult> {
  if (bytes.length === 0) return { ok: false, error: "The file is empty." };
  if (bytes.length > IMAGE_UPLOAD.maxBytes) return { ok: false, error: `Images must be under ${Math.round(IMAGE_UPLOAD.maxBytes / 1024 / 1024)} MB.` };
  const contentType = detectImageType(bytes);
  if (!contentType || !IMAGE_UPLOAD.types.includes(contentType)) return { ok: false, error: "Only JPG, PNG, WebP, AVIF or GIF images can be uploaded." };

  const dims = imageDimensions(bytes, contentType);
  const key = randomBytes(12).toString("base64url");
  const base = slugify(name.replace(/\.[a-z0-9]{2,5}$/i, "")).slice(0, 60) || "image";
  const filename = `${base}.${EXTENSIONS[contentType]}`;

  const upload = (await bucket()).openUploadStream(filename, {
    metadata: { key, contentType, uploadedBy, width: dims?.width ?? null, height: dims?.height ?? null },
  });
  await new Promise<void>((resolve, reject) => {
    upload.once("finish", () => resolve());
    upload.once("error", reject);
    upload.end(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  });

  return { ok: true, image: { key, url: `/media/${key}/${filename}`, contentType, size: bytes.length, width: dims?.width ?? null, height: dims?.height ?? null } };
}

/** Opens an uploaded image for streaming to the browser. */
export async function openImage(key: string): Promise<{ body: ReadableStream; contentType: string; size: number; uploaded: Date } | null> {
  if (!/^[A-Za-z0-9_-]{16}$/.test(key)) return null;
  const file = await (await getCollection<MediaFileDocument>(COLLECTIONS.mediaFiles)).findOne({ "metadata.key": key });
  if (!file?.metadata) return null;
  const stream = (await bucket()).openDownloadStream(file._id);
  return { body: Readable.toWeb(stream) as ReadableStream, contentType: file.metadata.contentType, size: file.length, uploaded: file.uploadDate };
}
