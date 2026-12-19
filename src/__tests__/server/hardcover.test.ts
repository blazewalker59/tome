import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HttpResponse, graphql } from "msw";
import { server } from "@test/msw/server";
import {
  HardcoverError,
  __resetRateLimitForTests,
  fetchCatalogPage,
  fetchUserLibraryPage,
  liveVariants,
} from "@/server/hardcover";

const GQL = graphql.link("https://api.hardcover.app/v1/graphql");

beforeEach(() => {
  process.env.HARDCOVER_API_TOKEN = "test-token";
  __resetRateLimitForTests();
});
afterEach(() => {
  delete process.env.HARDCOVER_API_TOKEN;
});

describe("fetchCatalogPage", () => {
  it("pages through books and sends the token as a Bearer header", async () => {
    let auth: string | null = null;
    server.use(
      GQL.query("CatalogPage", ({ request, variables }) => {
        auth = request.headers.get("authorization");
        return HttpResponse.json({
          data: {
            books: [
              { id: (variables as { offset: number }).offset + 1, title: "X" },
            ],
          },
        });
      }),
    );
    expect(
      await fetchCatalogPage({ minRatings: 50, limit: 100, offset: 200 }),
    ).toEqual([{ id: 201, title: "X" }]);
    expect(auth).toBe("Bearer test-token");
  });

  it("falls back to the next ordering when Hardcover rejects a field", async () => {
    const tried: Array<string> = [];
    server.use(
      GQL.query("CatalogPage", ({ query }) => {
        const order = /order_by: \{ (\w+): desc \}/.exec(query)?.[1] ?? "";
        tried.push(order);
        if (order === "users_read_count") {
          return HttpResponse.json({
            errors: [{ message: "field 'users_read_count' not found" }],
          });
        }
        return HttpResponse.json({ data: { books: [] } });
      }),
    );
    await fetchCatalogPage({ minRatings: 50, limit: 100, offset: 0 });
    expect(tried).toEqual(["users_read_count", "users_count"]);
    expect(liveVariants().catalogOrder).toBe("users_count");
    // Remembered: the next call goes straight to the working variant.
    await fetchCatalogPage({ minRatings: 50, limit: 100, offset: 100 });
    expect(tried.at(-1)).toBe("users_count");
  });

  it("does not mask auth or rate-limit failures as schema mismatches", async () => {
    server.use(
      GQL.query("CatalogPage", () => new HttpResponse(null, { status: 401 })),
    );
    await expect(
      fetchCatalogPage({ minRatings: 50, limit: 100, offset: 0 }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("refuses to run without a token", async () => {
    delete process.env.HARDCOVER_API_TOKEN;
    await expect(
      fetchCatalogPage({ minRatings: 50, limit: 1, offset: 0 }),
    ).rejects.toThrow(/HARDCOVER_API_TOKEN/);
  });
});

describe("fetchUserLibraryPage", () => {
  it("reads a public library by username", async () => {
    const rows = await fetchUserLibraryPage({
      username: "demo-reader",
      limit: 100,
      offset: 0,
    });
    expect(rows.length).toBeGreaterThan(10);
    expect(rows[0]!.book?.id).toBeTypeOf("number");
  });

  it("validates the username before sending anything", async () => {
    await expect(
      fetchUserLibraryPage({ username: "bad name!", limit: 1, offset: 0 }),
    ).rejects.toThrow(HardcoverError);
  });

  it("tries the String! variable type if citext! is rejected", async () => {
    const types: Array<string> = [];
    server.use(
      GQL.query("UserLibrary", ({ query }) => {
        const t = /\$username: (\w+!)/.exec(query)?.[1] ?? "";
        types.push(t);
        return t === "citext!"
          ? HttpResponse.json({ errors: [{ message: "unknown type citext" }] })
          : HttpResponse.json({ data: { user_books: [] } });
      }),
    );
    await fetchUserLibraryPage({ username: "someone", limit: 100, offset: 0 });
    expect(types).toEqual(["citext!", "String!"]);
  });
});
