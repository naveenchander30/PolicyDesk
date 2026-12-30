import { REMINDER_TEMPLATE, REMINDER_TEMPLATE_TEXT } from "@/lib/whatsapp/template-text";

const Outside = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer">{children}</a>
);

export function WhatsAppHelp({ privacyAddress }: { privacyAddress: string }) {
  return (
    <details className="fold help">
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
        <li>
          In the dashboard open Use cases, then Customize next to &quot;Connect with customers through WhatsApp&quot;, then
          &quot;Step 2. Production setup&quot;. Under &quot;Register your WhatsApp phone number&quot; press Add phone number, and
          verify it with the code you receive. If you are asked for a currency, choose the one you pay in, such as INR: it cannot
          be changed later. Copy the phone number ID and the WhatsApp Business account ID of this number, not of Meta&apos;s test
          number, into the form here.
        </li>
        <li>
          In <Outside href="https://business.facebook.com/settings/system-users">Business settings, System users</Outside>, add a
          system user and give it full control of your app and your WhatsApp account. Generate a token for the app that does not
          expire, with the permissions whatsapp_business_messaging and whatsapp_business_management. The one that
          Meta offers for trying it out works for one day only.
        </li>
        <li>In the app dashboard, under App settings, Basic, show the app secret and copy it.</li>
        <li>
          If the dashboard says &quot;Registered&quot; beside your number, leave the PIN empty. If it says &quot;Not registered&quot;,
          choose a PIN of 6 digits, enter it here and write it down: PolicyDesk registers the number with it when you connect. If the
          number already has a two-step verification PIN, enter that one. You can change it in WhatsApp Manager, under Account
          tools, Phone numbers.
        </li>
        <li>Press Connect here. PolicyDesk checks everything with Meta before it saves.</li>
        <li>
          Copy the callback URL and the verify token that then appear here into the dashboard, in the same &quot;Step 2. Production
          setup&quot; under Configure Webhooks. Press Verify and save, then subscribe to the field &quot;messages&quot;.
        </li>
        <li>
          In the app dashboard, under App settings, Basic, enter this as the privacy policy URL: <code>{privacyAddress}</code>. For
          data deletion instructions enter <code>{`${privacyAddress}#your-data`}</code>. Then publish the app, so that its mode is
          Live. No message of a client reaches PolicyDesk before that.
        </li>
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
