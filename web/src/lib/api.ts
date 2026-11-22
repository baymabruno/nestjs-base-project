// Client of the API shared by the games (each game has its own routes in
// games/<game>/api.ts), used on the server (Server Components).
// API_URL is read at runtime, so the same image works in any environment.

export const API_URL = process.env.API_URL ?? "http://localhost:3000";

// the worker recalculates the statistics every 15 minutes
const REVALIDATE_SECONDS = 900;

/**
 * Tag of every answer of the API in the cache: the collection clears it after
 * each statistics refresh (app/api/revalidate)
 */
export const API_CACHE_TAG = "api";

/** Tier of a hero or a weapon, from the score */
export type Tier = "S" | "A" | "B" | "C" | "D";

/** The API did not answer or answered with an error */
export class ApiError extends Error {}

export async function get<T>(path: string): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1${path}`, {
      next: { revalidate: REVALIDATE_SECONDS, tags: [API_CACHE_TAG] },
    });
  } catch (error) {
    throw new ApiError(`API unavailable: ${(error as Error).message}`);
  }
  if (response.status === 204) return null;
  if (!response.ok) {
    throw new ApiError(`API answered ${response.status} for ${path}`);
  }
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : null;
}

export const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  return search.toString();
};

export async function required<T>(path: string): Promise<T> {
  const result = await get<T>(path);
  if (!result) throw new ApiError(`Empty answer for ${path}`);
  return result;
}
