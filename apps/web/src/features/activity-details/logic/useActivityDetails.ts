import type { Activity } from "../../../shared/api/types";

export type ActivityDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  activity: Activity | null;
};

export function useActivityDetails({ activity }: ActivityDialogProps) {
  const tools = activity
    ? Object.entries(activity.tools)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => `${name}: ${count}`)
    : [];
  return {
    hasActivity: Boolean(activity),
    summary: activity
      ? [
          { label: "Time range", value: `${activity.start} – ${activity.end}` },
          { label: "Sessions", value: String(activity.sessions) },
          { label: "Edits", value: String(activity.edits) },
          { label: "Reads", value: String(activity.reads) },
        ]
      : [],
    tools,
    areas: activity?.areas ?? [],
    edited: activity?.edited ?? [],
    commands: activity?.commands ?? [],
    prompts: activity?.prompts ?? [],
  };
}
