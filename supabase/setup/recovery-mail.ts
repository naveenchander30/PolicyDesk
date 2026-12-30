/** Where the link in PolicyDesk's mail leads, whatever the text around it says. */
export const RECOVERY_LINK = "/api/auth/callback?token_hash=";

/**
 * The mail for a forgotten password. The link also works when the mail is opened on another device, and is not used
 * up by a mail scanner. With Supabase's own text it works only in the browser that asked for it.
 */
export const RECOVERY_MAIL = `<h2>Choose a new password</h2>
<p>Somebody asked for a new password for your PolicyDesk account. If it was not you, ignore this mail.</p>
<p><a href="{{ .SiteURL }}${RECOVERY_LINK}{{ .TokenHash }}&type=recovery">Choose a new password</a></p>
`;
