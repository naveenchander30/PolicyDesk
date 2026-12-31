"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useToast } from "@/components/toast-context";
import { askServer } from "@/lib/api";
import { errorMessage } from "@policydesk/shared/errors";
import { markRead } from "./message.queries";

/** Marks an open chat as read, and keeps the newest message in view. */
export function ChatEffects({ conversationId, unread, newestId }: { conversationId: string; unread: number; newestId?: string }) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // When this fails the number simply stays, and the next message tries again.
    if (unread > 0 && !document.hidden) markRead(conversationId).catch(() => {});
  }, [conversationId, unread]);

  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [newestId]);

  useEffect(() => {
    const box = end.current?.parentElement;
    if (!box) return;
    // A longer text makes the field below grow. Whoever is at the end stays there.
    let height = box.clientHeight;
    const observer = new ResizeObserver(() => {
      if (box.scrollHeight - box.scrollTop - height < 40) box.scrollTop = box.scrollHeight;
      height = box.clientHeight;
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return <div ref={end} />;
}

export function DeleteConversation({ conversationId, name }: { conversationId: string; name: string }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, startDeleting] = useTransition();

  const remove = () =>
    startDeleting(async () => {
      try {
        await askServer(`/api/messages/conversations/${conversationId}`, "DELETE");
        addToast("Conversation deleted.", "success");
        router.push("/messages");
        router.refresh();
      } catch (error) {
        addToast(`The conversation was not deleted completely. ${errorMessage(error)}`, "error");
      }
    });

  if (!isAsking) {
    return <button type="button" className="quiet-button" onClick={() => setIsAsking(true)}>Delete conversation</button>;
  }
  return (
    <div className="confirm" role="group" aria-label="Delete conversation">
      <p>
        Delete all messages and files with {name} from PolicyDesk? This cannot be undone. The client keeps their copy, and the
        record of permissions stays.
      </p>
      <div className="form-actions">
        <button type="button" onClick={remove} disabled={isDeleting}>{isDeleting ? "Deleting..." : "Delete for good"}</button>
        <button type="button" onClick={() => setIsAsking(false)} disabled={isDeleting}>Cancel</button>
      </div>
    </div>
  );
}
