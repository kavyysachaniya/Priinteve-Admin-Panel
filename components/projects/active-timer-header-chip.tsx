"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { TIMER_CHANGED_EVENT, notifyTimerChanged } from "@/lib/timer-events";
import { Square, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTimerClock } from "@/lib/time-format";

interface ActiveTimerData {
  id: string;
  projectId: string;
  projectName: string;
  startedAt: string;
  taskDescription: string | null;
  taskId: string | null;
  /** Server clock minus this browser's clock, so a wrong PC clock doesn't skew the display. */
  clockOffsetMs: number;
}

/** The signed-in user's running timer: a chip, or the persistent bar at the bottom of the app shell. */
export function ActiveTimerHeaderChip({ layout = "chip" }: { layout?: "chip" | "bar" }) {
  const router = useRouter();
  const [timer, setTimer] = useState<ActiveTimerData | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [taskDescription, setTaskDescription] = useState("");
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const res = await fetch("/api/timer/active");
        if (res.ok && mounted) {
          const data = await res.json();
          if (data.activeTimer) {
            const serverTime = Date.parse(data.activeTimer.serverTime ?? "");
            setTimer({
              ...data.activeTimer,
              startedAt: data.activeTimer.startedAt,
              clockOffsetMs: Number.isNaN(serverTime) ? 0 : serverTime - Date.now(),
            });
            setTaskDescription(data.activeTimer.taskDescription || "");
          } else {
            setTimer(null);
          }
        }
      } catch {
        // Silently fail if network interrupted
      }
    };

    void load();
    const interval = setInterval(load, 15000);
    const handleTimerChanged = () => void load();

    window.addEventListener(TIMER_CHANGED_EVENT, handleTimerChanged);
    return () => {
      mounted = false;
      clearInterval(interval);
      window.removeEventListener(TIMER_CHANGED_EVENT, handleTimerChanged);
    };
  }, []);

  useEffect(() => {
    if (!timer?.startedAt) return;

    const startedTime = new Date(timer.startedAt).getTime();
    const offset = timer.clockOffsetMs;
    const updateElapsed = () => {
      const diff = Math.max(0, Math.floor((Date.now() + offset - startedTime) / 1000));
      setElapsedSeconds(diff);
    };

    const frame = requestAnimationFrame(updateElapsed);
    const ticker = setInterval(updateElapsed, 1000);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(ticker);
    };
  }, [timer?.startedAt, timer?.clockOffsetMs]);

  const handleStop = async () => {
    setStopping(true);
    try {
      const res = await fetch("/api/timer/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskDescription: taskDescription.trim() || undefined }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to stop timer");
      }

      toast.success("Timer stopped.");
      setTimer(null);
      setStopModalOpen(false);
      notifyTimerChanged();
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to stop timer");
    } finally {
      setStopping(false);
    }
  };

  if (!timer) return null;

  const pulse = (
    <span className="relative flex size-2 shrink-0">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75" />
      <span className="relative inline-flex size-2 rounded-full bg-success" />
    </span>
  );

  return (
    <>
      {layout === "bar" ? (
        <div className="flex h-14 shrink-0 items-center gap-4 border-t bg-sidebar px-4 sm:px-6 lg:px-8">
          {pulse}
          <div className="min-w-0 flex-1">
            <Link
              href={`/projects/${timer.projectId}`}
              className="block truncate text-sm font-bold hover:underline"
              title={timer.projectName}
            >
              {timer.projectName}
            </Link>
            <p className="truncate text-xs text-muted-foreground">
              {timer.taskDescription || "Timer running"}
            </p>
          </div>
          <span className="font-mono text-base font-medium tabular-nums">
            {formatTimerClock(elapsedSeconds)}
          </span>
          <Button variant="outline" size="sm" onClick={() => setStopModalOpen(true)}>
            <Square className="fill-current" />
            Stop
          </Button>
        </div>
      ) : (
      <div className="flex items-center gap-2 rounded-full bg-success/15 px-3 py-1 text-xs font-medium text-success">
        {pulse}

        <Link
          href={`/projects/${timer.projectId}`}
          className="max-w-[120px] truncate hover:underline sm:max-w-[160px]"
          title={timer.projectName}
        >
          {timer.projectName}
        </Link>

        <span className="font-mono font-semibold tracking-wider">
          {formatTimerClock(elapsedSeconds)}
        </span>

        <Button
          variant="ghost"
          size="icon"
          className="size-5 rounded-full p-0 text-success hover:bg-success/20 hover:text-foreground"
          onClick={() => setStopModalOpen(true)}
          title="Stop Timer"
        >
          <Square className="size-3 fill-current" />
          <span className="sr-only">Stop Timer</span>
        </Button>
      </div>
      )}

      <Dialog open={stopModalOpen} onOpenChange={setStopModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Stop Timer</DialogTitle>
            <DialogDescription>
              Stop tracking time on <strong>{timer.projectName}</strong>. Recorded duration:{" "}
              <span className="font-mono font-medium text-foreground">
                {formatTimerClock(elapsedSeconds)}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <Label htmlFor="stop-task-description">Task Description (optional edit)</Label>
            <Input
              id="stop-task-description"
              placeholder="What did you work on?"
              value={taskDescription}
              onChange={(e) => setTaskDescription(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setStopModalOpen(false)}
              disabled={stopping}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleStop}
              disabled={stopping}
              className="gap-1.5"
            >
              {stopping ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Square className="size-3.5 fill-current" />
              )}
              Stop Timer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
