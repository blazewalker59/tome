import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old links and shared results point here; the puzzle now lives at /. */
export const Route = createFileRoute("/daily")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/", search: search as never, replace: true });
  },
});
