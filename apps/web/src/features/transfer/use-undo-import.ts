"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast-context";
import { answerOf } from "@/lib/api";
import type { WorkSince } from "./import.server";

/** Takes an import back. When work was done since, nothing happens until the agent has seen what would be lost. */
export function useUndoImport({ id, fileName, onUndone }: { id: string; fileName: string; onUndone?: () => void }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [lost, setLost] = useState<WorkSince | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  return {
    lost, error, isBusy,
    cancel: () => setLost(null),
    async undo() {
      setIsBusy(true);
      setError(null);
      const { status, answer, error } = await answerOf<{ lost: WorkSince }>(`/api/import/${id}`, "DELETE", { accept: lost });
      setIsBusy(false);
      if (status === 409 && answer.lost) return setLost(answer.lost);
      if (error) return setError(error);
      setLost(null);
      addToast(`Everything from ${fileName} was removed.`, "success");
      onUndone?.();
      router.refresh();
    }
  };
}
