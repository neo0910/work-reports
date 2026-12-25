import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../shared/styles/global.css";
import { ConnectionProvider } from "../shared/api/ConnectionProvider";
import { AuthCallbackPage } from "../features/auth";
import { AppShell } from "./ui/AppShell";
import { MonthsPage } from "../pages/months/ui/MonthsPage";
import { MonthPage } from "../pages/month/ui/MonthPage";
import { RulesPage } from "../pages/rules/ui/RulesPage";
import { SettingsPage } from "../pages/settings/ui/SettingsPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const rootRoute = createRootRoute({
  component: AppShell,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: MonthsPage,
});

const monthsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/months",
  component: MonthsPage,
});

const monthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/months/$month",
  component: MonthPage,
});

const rulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/rules",
  component: RulesPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});

const authCallbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auth/callback",
  component: AuthCallbackPage,
});

const routeTree = rootRoute.addChildren([indexRoute, monthsRoute, monthRoute, rulesRoute, settingsRoute, authCallbackRoute]);

const basepath = import.meta.env.BASE_URL.replace(/\/$/, "") || "/";

const router = createRouter({
  routeTree,
  basepath,
  defaultNotFoundComponent: () => (
    <main style={{ padding: "var(--space-page-y) var(--space-page-x)", maxWidth: 720, margin: "0 auto" }}>
      <h1>Page not found</h1>
      <p style={{ color: "var(--color-text-muted)" }}>
        <a href={import.meta.env.BASE_URL}>Back to Work Reports</a>
      </p>
    </main>
  ),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ConnectionProvider>
        <RouterProvider router={router} />
      </ConnectionProvider>
    </QueryClientProvider>
  </StrictMode>,
);
