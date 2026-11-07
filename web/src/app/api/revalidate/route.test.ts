import { revalidateTag } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/api", () => ({ API_CACHE_TAG: "api" }));

const TOKEN = "ingestion-token-0123456789abcdef0123";

const request = (authorization?: string) =>
  new Request("http://localhost/api/revalidate", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });

describe("POST /api/revalidate", () => {
  beforeEach(() => {
    vi.stubEnv("INGESTION_TOKEN", TOKEN);
    vi.mocked(revalidateTag).mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("clears the cached answers of the API at once", async () => {
    const response = await POST(request(`Bearer ${TOKEN}`));

    expect(response.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith("api", { expire: 0 });
  });

  it("refuses a wrong or missing token", async () => {
    expect((await POST(request("Bearer wrong"))).status).toBe(401);
    expect((await POST(request())).status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("does not exist without INGESTION_TOKEN", async () => {
    vi.stubEnv("INGESTION_TOKEN", "");

    expect((await POST(request(`Bearer ${TOKEN}`))).status).toBe(404);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
