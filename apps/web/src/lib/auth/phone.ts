/** Proves that this browser agreed on /phone/sign-in to let the phone app in. Only the server reads it. */
export const PHONE_COOKIE = "policydesk-phone";

/** Where Google and Supabase send the phone's browser back to. */
export const PHONE_RETURN = "/phone/signed-in";

/** The hash of a secret that only the app on the phone knows. */
export const isChallenge = (value: unknown): value is string => typeof value === "string" && /^[\w-]{43}$/.test(value);
