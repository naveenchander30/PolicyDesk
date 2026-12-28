import { formatDate } from "@policydesk/shared/dates";
import { timeInIndia } from "@/lib/messages/message-rules";
import type { Connection } from "@/lib/whatsapp/connection";
import { qualityText } from "./whatsapp-settings";

const moment = (value: string) => `${formatDate(value)}, ${timeInIndia(value)}`;

export function ConnectionState({ connection }: { connection: Omit<Connection, "webhook_id"> }) {
  const { display_name, display_address, quality, checked_at, webhook_confirmed_at, last_event_at, problem, problem_at } = connection;

  return (
    <>
      {problem && <p className="notice is-late" role="alert">{problem}{problem_at && ` (${moment(problem_at)})`}</p>}
      <dl className="detail-list settings-facts">
        <dt>Number</dt>
        <dd>{display_address ?? "—"}</dd>
        <dt>Name</dt>
        <dd>{display_name ?? "—"}</dd>
        <dt>Quality</dt>
        <dd>{qualityText(quality)}{checked_at && `, checked ${moment(checked_at)}`}</dd>
        <dt>Address checked by Meta</dt>
        <dd>{webhook_confirmed_at ? moment(webhook_confirmed_at) : "Not yet. Enter the address below in Meta's dashboard."}</dd>
        <dt>Last news from WhatsApp</dt>
        <dd>{last_event_at ? moment(last_event_at) : "Nothing yet. Send a message to your number to try it."}</dd>
      </dl>
    </>
  );
}
