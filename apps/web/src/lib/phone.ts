/**
 * Turns a phone number as typed into "+919876543210". Returns null for anything
 * that is not clearly one complete number, because a wrong guess would show a
 * stranger what the client owes. The database has the same rule in
 * whatsapp_number(), to find the client behind a number.
 */
export function whatsAppNumber(typed: string): string | null {
  // \p{Cf} are the invisible characters that come along when a number is copied
  // from a contact.
  const number = typed.replace(/[\s\p{Pd}\p{Cf}().]/gu, "");

  const indianMobile = number.match(/^(?:(?:\+|00)?91)?0?([6-9]\d{9})$/);
  if (indianMobile) return `+91${indianMobile[1]}`;

  // Every number in India has ten digits after +91. A shorter or longer one is
  // a typing mistake.
  const complete = number.startsWith("+91") ? /^\+91[1-9]\d{9}$/ : /^\+[1-9]\d{7,14}$/;
  return complete.test(number) ? number : null;
}
