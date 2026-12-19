import { HttpResponse, graphql, http } from "msw";
import catalog from "../../../../fixtures/hardcover-catalog.json" with { type: "json" };
import library from "../../../../fixtures/hardcover-library.json" with { type: "json" };

const HARDCOVER_GRAPHQL = "https://api.hardcover.app/v1/graphql";

/**
 * Default Hardcover handlers, shaped like Hasura's responses and backed by
 * the same fixtures local dev uses. Tests override per case with
 * `server.use(...)` (e.g. to make a query variant fail).
 */
export const handlers = [
  graphql.link(HARDCOVER_GRAPHQL).query("CatalogPage", ({ variables }) => {
    const { limit, offset } = variables as { limit: number; offset: number };
    return HttpResponse.json({
      data: { books: catalog.books.slice(offset, offset + limit) },
    });
  }),

  graphql.link(HARDCOVER_GRAPHQL).query("UserLibrary", ({ variables }) => {
    const { username, limit, offset } = variables as {
      username: string;
      limit: number;
      offset: number;
    };
    const rows = username === library.username ? library.user_books : [];
    return HttpResponse.json({
      data: { user_books: rows.slice(offset, offset + limit) },
    });
  }),

  // Cover images, so jsdom doesn't trip on <img src>.
  http.get(
    "https://assets.hardcover.app/*",
    () => new HttpResponse(null, { status: 200 }),
  ),
];
