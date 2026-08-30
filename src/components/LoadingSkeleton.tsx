import { Skeleton } from "@/components/ui/skeleton";

export const DashboardSkeleton = () => (
  <div className="container py-8 px-4">
    <div className="mb-8 flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64 shimmer" />
        <Skeleton className="h-4 w-40 shimmer" />
      </div>
      <Skeleton className="h-10 w-36 shimmer" />
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map(i => (
        <div key={i} className="glass-card p-5 space-y-3">
          <Skeleton className="h-5 w-3/4 shimmer" />
          <Skeleton className="h-4 w-1/2 shimmer" />
          <Skeleton className="h-3 w-full shimmer" />
        </div>
      ))}
    </div>
  </div>
);
