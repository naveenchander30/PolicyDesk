import Link from "next/link";
import { contactName, dayLabel, timeInIndia } from "@/lib/messages/message-rules";
import type { Conversation } from "./message.types";

export type ListFilter = { search: string; needsReply: boolean; limit: number };

const STEP = 50;

export function filterQuery({ search, needsReply, limit }: ListFilter): string {
  const query = new URLSearchParams();
  if (search) query.set("q", search);
  if (needsReply) query.set("filter", "needs-reply");
  if (limit > STEP) query.set("show", String(limit));
  return query.size > 0 ? `?${query}` : "";
}

/** Reads the filter from the address. Anything unknown falls back to the full list. */
export function readFilter(params: Record<string, string | string[] | undefined>): ListFilter {
  const steps = Math.ceil(Number(params.show) / STEP) || 1;
  return {
    search: typeof params.q === "string" ? params.q : "",
    needsReply: params.filter === "needs-reply",
    limit: Math.min(Math.max(steps, 1), 20) * STEP
  };
}

type ConversationListProps = {
  conversations: Conversation[];
  total: number;
  filter: ListFilter;
  /** The conversation that is open. */
  currentId?: string;
};

export function ConversationList({ conversations, total, filter, currentId }: ConversationListProps) {
  const here = currentId ? `/messages/${currentId}` : "/messages";

  return (
    <nav className="conversations" aria-label="Conversations">
      <form className="conversation-search" role="search" action={here}>
        <input type="search" name="q" defaultValue={filter.search} placeholder="Name or number" aria-label="Search conversations" />
        {filter.needsReply && <input type="hidden" name="filter" value="needs-reply" />}
        <button type="submit" aria-label="Search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13zM15.3 15.3L21 21" /></svg>
        </button>
      </form>

      <div className="view-tabs">
        <Link href={here + filterQuery({ ...filter, needsReply: false })} aria-current={filter.needsReply ? undefined : "page"}>
          All
        </Link>
        <Link href={here + filterQuery({ ...filter, needsReply: true })} aria-current={filter.needsReply ? "page" : undefined}>
          Needs reply
        </Link>
      </div>

      {conversations.length === 0 && (
        <p className="quiet">
          {filter.search
            ? "No conversation matches your search."
            : filter.needsReply
              ? "Nobody is waiting for a reply."
              : "No messages yet."}
        </p>
      )}

      <ul>
        {conversations.map((talk) => (
          <li key={talk.id}>
            <Link
              href={`/messages/${talk.id}${filterQuery(filter)}`}
              className="conversation"
              aria-current={talk.id === currentId ? "page" : undefined}
            >
              <span className="conversation-name">{contactName(talk)}</span>
              <time className="conversation-time" dateTime={talk.last_message_at!}>{when(talk.last_message_at!)}</time>
              <span className="conversation-text">
                {talk.last_message_direction === "out" && "You: "}
                {talk.last_message_text || "File"}
              </span>
              {talk.unread_count > 0 && (
                <span className="count">
                  {talk.unread_count}<span className="visually-hidden"> unread</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>

      {conversations.length < total && (
        <Link className="button button-secondary" href={here + filterQuery({ ...filter, limit: filter.limit + STEP })}>
          Show more ({total - conversations.length} left)
        </Link>
      )}
    </nav>
  );
}

function when(moment: string): string {
  const day = dayLabel(moment);
  return day === "Today" ? timeInIndia(moment) : day;
}
