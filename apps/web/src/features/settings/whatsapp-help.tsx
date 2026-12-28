import { REMINDER_TEMPLATE, REMINDER_TEMPLATE_TEXT } from "@/lib/whatsapp/template-text";

const Outside = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer">{children}</a>
);

export function WhatsAppHelp() {
  return (
    <details className="help">
      <summary>How to connect, step by step</summary>
      <ol>
        <li>
          Get a phone number that is not used in any WhatsApp app and can receive a text message or a call. The new number
          does not need a phone afterwards.
        </li>
        <li>
          Open <Outside href="https://developers.facebook.com/apps">Meta&apos;s app dashboard</Outside>, choose Create App, then
          &quot;Connect with customers through WhatsApp&quot;, and pick or create your business.
        </li>
        <li>Under API Setup, add your number. Copy the phone number ID and the WhatsApp Business account ID into the form here.</li>
        <li>
          In <Outside href="https://business.facebook.com/settings/system-users">Business settings, System users</Outside>, add a
          system user and give it full control of your app and your WhatsApp account. Generate a token for the app that does not
          expire, with the permissions whatsapp_business_messaging and whatsapp_business_management. The token on the API Setup
          page works for one day only.
        </li>
        <li>In the app dashboard, under App settings, Basic, show the app secret and copy it.</li>
        <li>Press Connect here. PolicyDesk checks everything with Meta before it saves.</li>
        <li>
          Copy the callback URL and the verify token that then appear here into the dashboard, under WhatsApp, Configuration.
          Press Verify and save, then subscribe to the field &quot;messages&quot;.
        </li>
        <li>Publish the app, so that its mode is Live. Meta holds some deliveries back until then.</li>
        <li>
          Add a payment method in Meta Business Suite. Templates cost money, and so do replies above a monthly number. See{" "}
          <Outside href="https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing">Meta&apos;s prices</Outside>.
        </li>
        <li>
          For payment reminders, create a template in{" "}
          <Outside href="https://business.facebook.com/wa/manage/message-templates/">WhatsApp Manager</Outside>. Name:{" "}
          <code>{REMINDER_TEMPLATE.name}</code>. Category: Utility. Language: English. Text:
          <blockquote>{REMINDER_TEMPLATE_TEXT}</blockquote>
          The first gap is the client&apos;s name, the second lists the payments. Do not add an offer, or it counts as advertising.
        </li>
        <li>Send a message to your number from another phone. It appears under Messages within seconds.</li>
      </ol>
    </details>
  );
}
