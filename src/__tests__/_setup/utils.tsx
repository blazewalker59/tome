import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import type { RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function renderWithProviders(
  ui: ReactElement,
  options?: Omit<RenderOptions, "wrapper">,
) {
  const queryClient = makeQueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper, ...options });
}

/**
 * Render `ui` as the root route of a real in-memory TanStack router, for
 * components that render `<Link>`s. The router mounts asynchronously, so
 * query with `findBy*` (or await `ready`) before asserting.
 */
export function renderWithRouter(
  ui: ReactElement,
  options?: Omit<RenderOptions, "wrapper">,
) {
  const rootRoute = createRootRoute({ component: () => ui });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const result = renderWithProviders(
    <RouterProvider router={router} />,
    options,
  );
  return { ...result, router, ready: router.load() };
}

// Re-export everything from RTL so tests can `import { ... } from '@test/utils'`.
export * from "@testing-library/react";
