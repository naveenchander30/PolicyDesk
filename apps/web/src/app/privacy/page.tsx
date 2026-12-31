import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";

export const metadata: Metadata = { title: "Privacy policy" };

// The name and the address below belong to whoever runs this server, so they are read when the page is opened.
export const dynamic = "force-dynamic";

/** Open to everyone: clients read here what is kept about them, and Meta asks for its address. */
export default function PrivacyPage() {
  const name = process.env.POLICYDESK_BUSINESS_NAME?.trim();
  const email = process.env.POLICYDESK_CONTACT_EMAIL?.trim();
  const contact = email ? <a href={`mailto:${email}`}>{email}</a> : "the phone number or email address you already use with us";

  return (
    <main className="privacy-page">
      <Link className="brand" href="/">
        <Brand />
      </Link>
      <header>
        <h1>Privacy policy</h1>
        <p>Last changed on 31 December 2026</p>
      </header>

      <section>
        <h2>Who we are</h2>
        <p>
          {name ? <><strong>{name}</strong> is</> : "We are"} an insurance agency. We use PolicyDesk to look after our clients&apos;
          policies and to remind them of payments. This page says what we keep about you and what you can ask for.
        </p>
      </section>

      <section>
        <h2>What we keep</h2>
        <ul>
          <li>Your name, phone number and email address, our notes, and who belongs to your family if we look after you together.</li>
          <li>Your policies: insurer, number, dates, premium, vehicle number, and the policy documents.</li>
          <li>Your payments, and which reminders you were sent.</li>
          <li>Messages and files you exchange with our WhatsApp Business number, your WhatsApp name, and when each was sent and read.</li>
          <li>Whether you agreed to messages or asked us to stop, when and how.</li>
        </ul>
        <p>You gave us these facts, or they come from your insurer or from your messages to us.</p>
      </section>

      <section>
        <h2>What we use it for</h2>
        <p>
          To look after your policies, to remind you of payments and to answer you. We do not sell it and do not use it for other
          companies&apos; advertising.
        </p>
      </section>

      <section>
        <h2>Who else handles it</h2>
        <ul>
          <li>Supabase stores the records and files for us.</li>
          <li>The company that hosts this website passes them on when we open a page.</li>
          <li>WhatsApp, which belongs to Meta, carries the messages. <a href="https://www.whatsapp.com/legal/privacy-policy">Its own privacy policy</a> applies too.</li>
          <li>If we turned on notifications, the maker of our browser passes them on. In a browser they are encrypted, so only our own device can read them. Those of our Android app go through Google, with your name and the beginning of your message.</li>
          <li>Your insurer, when it is about your policy.</li>
        </ul>
        <p>Their computers may be outside India. We also give out data when the law obliges us to.</p>
      </section>

      <section>
        <h2>How it is protected</h2>
        <p>
          The records open only after signing in, and connections to this website are encrypted. This website uses cookies only to
          keep us signed in. It has no advertising and does not follow visitors.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          As long as we look after your policies, and longer only where the law requires it. Deleted data can stay in backups until
          they expire. If you asked us not to message you, we keep your number with that wish, so that it is respected.
        </p>
      </section>

      <section>
        <h2>Stop messages</h2>
        <p>Write <strong>STOP</strong> to our WhatsApp Business number. You then get no more reminders. Write START to allow them again.</p>
      </section>

      <section id="your-data">
        <h2>See, correct or delete your data</h2>
        <p>
          Contact us at {contact}. You can ask what we keep about you, have it corrected or deleted, take back your permission, or
          complain. To have everything deleted, ask for your records and your chat to be deleted. We may first check that it is you.
        </p>
      </section>
    </main>
  );
}
