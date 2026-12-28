import { NextResponse } from "next/server";

// The old version messaged every client with an open payment, on every press and
// with wrong amounts. Until now nobody could sign in to press the button, so it
// stays off until it is rewritten.
export async function POST() {
  return NextResponse.json({ error: "Reminders are switched off for now." }, { status: 503 });
}
