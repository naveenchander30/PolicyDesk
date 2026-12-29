import { demoAccount } from "@/lib/demo";

/** Says on every page of the demo that nothing there is real. */
export function DemoMark() {
  if (!demoAccount()) return null;
  return (
    <p className="demo-mark">
      <strong>Demo with invented records.</strong> <span>Nothing is sent, and everything is gone when you stop it.</span>
      {process.env.WHATSAPP_DEMO_URL && <a href={process.env.WHATSAPP_DEMO_URL} target="_blank" rel="noreferrer">Write as a client</a>}
    </p>
  );
}
