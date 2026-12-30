import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("the privacy policy", () => {
  it("names the agency and how to reach it", () => {
    vi.stubEnv("POLICYDESK_BUSINESS_NAME", "Example Insurance Services");
    vi.stubEnv("POLICYDESK_CONTACT_EMAIL", "office@example.test");
    render(<PrivacyPage />);
    expect(screen.getByText("Example Insurance Services")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "office@example.test" })).toHaveAttribute("href", "mailto:office@example.test");
  });

  it("still reads well before both are entered", () => {
    vi.stubEnv("POLICYDESK_BUSINESS_NAME", "");
    vi.stubEnv("POLICYDESK_CONTACT_EMAIL", "");
    render(<PrivacyPage />);
    expect(screen.getByText(/We are an insurance agency/)).toBeInTheDocument();
    expect(screen.getByText(/the phone number or email address you already use with us/)).toBeInTheDocument();
  });
});
