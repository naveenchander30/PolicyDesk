import { NextResponse } from "next/server";
import { asAgent } from "@/lib/auth/agent";
import { fetchAppRelease } from "@/lib/app-release.server";

/** Tells the Android app which version is the newest. */
export function GET(request: Request) {
  return asAgent(request, async () => NextResponse.json({ release: await fetchAppRelease() }));
}
