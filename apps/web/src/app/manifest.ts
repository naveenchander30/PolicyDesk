import type { MetadataRoute } from "next";
import { LIGHT } from "@policydesk/shared/tokens";

/** Lets a browser put the web app on the home screen, with its own icon and window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PolicyDesk",
    short_name: "PolicyDesk",
    description: "Clients, policies and premium payments for independent insurance agents",
    start_url: "/today",
    display: "standalone",
    background_color: LIGHT.ground,
    theme_color: LIGHT.stage,
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one into its own shape, so the mark keeps to the middle.
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };
}
