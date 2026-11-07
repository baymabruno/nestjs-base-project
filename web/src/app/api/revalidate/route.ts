import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { API_CACHE_TAG } from "@/lib/api";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Clears the cached answers of the API, called by the collection after each
 * statistics refresh, with "Authorization: Bearer <INGESTION_TOKEN>". The
 * next visit reads the API at once: on Cloud Run, a refresh in the
 * background, after the answer, would never finish. Without INGESTION_TOKEN
 * the route does not exist (404).
 */
export async function POST(request: Request) {
  const token = process.env.INGESTION_TOKEN;
  if (!token) return new Response(null, { status: 404 });

  // compares digests: same length and constant time
  const header = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(header), digest(`Bearer ${token}`))) {
    return Response.json({ error: "Invalid token" }, { status: 401 });
  }

  revalidateTag(API_CACHE_TAG, { expire: 0 });
  return Response.json({ cleared: true });
}
