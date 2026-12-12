import { Suspense, useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";

interface PageTransitionProps {
  children: ReactNode;
}

function InlineRouteFallback() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

/**
 * Re-triggers a fade/slide-in on every route change (keyed by pathname) and
 * resets scroll position, since <Outlet> swaps content instantly otherwise.
 * Also carries its own Suspense boundary so a not-yet-loaded lazy route chunk
 * shows a page skeleton here instead of the app-wide fallback tearing
 * down the sidebar/topbar around it.
 */
export function PageTransition({ children }: PageTransitionProps) {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div key={pathname} className="mx-auto w-full max-w-[1600px] animate-page-in">
      <Suspense fallback={<InlineRouteFallback />}>{children}</Suspense>
    </div>
  );
}
