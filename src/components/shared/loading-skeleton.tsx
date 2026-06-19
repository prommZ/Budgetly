import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function CardSkeleton() {
  return (
    <Card className="glass-card animate-pulse border-border">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <div className="h-4 w-24 rounded bg-muted" />
        <div className="h-4 w-4 rounded-full bg-muted" />
      </CardHeader>
      <CardContent>
        <div className="h-8 w-32 rounded bg-muted mb-2" />
        <div className="h-3 w-40 rounded bg-muted" />
      </CardContent>
    </Card>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 w-full">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between p-4 rounded-xl border border-border/60 bg-card/40 animate-pulse"
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-muted" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-32 rounded bg-muted" />
              <div className="h-2.5 w-20 rounded bg-muted" />
            </div>
          </div>
          <div className="h-4 w-16 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <Card className="glass-card border-border animate-pulse h-[350px] flex flex-col p-6 justify-between">
      <div className="space-y-2">
        <div className="h-4 w-36 rounded bg-muted" />
        <div className="h-3 w-48 rounded bg-muted" />
      </div>
      <div className="flex-1 flex items-end gap-4 px-2 pt-6">
        <div className="h-[20%] w-full rounded-t bg-muted/60" />
        <div className="h-[45%] w-full rounded-t bg-muted/60" />
        <div className="h-[30%] w-full rounded-t bg-muted/60" />
        <div className="h-[65%] w-full rounded-t bg-muted/60" />
        <div className="h-[80%] w-full rounded-t bg-muted/60" />
        <div className="h-[50%] w-full rounded-t bg-muted/60" />
      </div>
    </Card>
  );
}
