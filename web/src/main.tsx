import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./styles.css";
import { ApiError } from "./api";
import { Layout, RequireRole } from "./components/Layout";
import { Home } from "./pages/Home";
import { MoviePage } from "./pages/Movie";
import { SeatsPage } from "./pages/Seats";
import { TicketPage } from "./pages/Ticket";
import { TicketsPage } from "./pages/Tickets";
import { PlusPage } from "./pages/Plus";
import { LoginPage, SignupPage } from "./pages/Auth";
import { AccountPage } from "./pages/Account";
import { TheatrePage } from "./pages/Theatre";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { Overview } from "./pages/admin/Overview";
import { MoviesAdmin } from "./pages/admin/Movies";
import { TheatresAdmin } from "./pages/admin/Theatres";
import { PeopleAdmin } from "./pages/admin/People";
import { BookingsAdmin } from "./pages/admin/Bookings";
import { NoticesAdmin } from "./pages/admin/Notices";
import { NotFound } from "./pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
  },
});

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: "movies/:id", element: <MoviePage /> },
      { path: "shows/:id", element: <SeatsPage /> },
      { path: "plus", element: <PlusPage /> },
      { path: "login", element: <LoginPage /> },
      { path: "signup", element: <SignupPage /> },
      {
        element: <RequireRole />,
        children: [
          { path: "tickets", element: <TicketsPage /> },
          { path: "tickets/:ref", element: <TicketPage /> },
          { path: "account", element: <AccountPage /> },
        ],
      },
      { element: <RequireRole role="owner" />, children: [{ path: "theatre", element: <TheatrePage /> }] },
      {
        path: "admin",
        element: <RequireRole role="admin" />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              { index: true, element: <Overview /> },
              { path: "movies", element: <MoviesAdmin /> },
              { path: "theatres", element: <TheatresAdmin /> },
              { path: "customers", element: <PeopleAdmin /> },
              { path: "bookings", element: <BookingsAdmin /> },
              { path: "notices", element: <NoticesAdmin /> },
            ],
          },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
