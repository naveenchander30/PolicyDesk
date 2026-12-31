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

/** "+91 98765 43210" for "+919876543210", as numbers are written in India. Any other number stays as it is. */
export const spacedNumber = (number: string) => number.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");

// What people write between the digits of one number.
const BETWEEN = String.raw`[\s().\-]*`;
const INDIAN_MOBILE = new RegExp(String.raw`(?<!\d)(?<!\+\d{1,3}${BETWEEN})(?:\+?91${BETWEEN}|0${BETWEEN})?[6-9](?:${BETWEEN}\d){9}(?!\d)`);

/**
 * The number to call for what an agent has typed, such as "Office 2: 98765 43210 / 98111 22334". It is the first one
 * that is long enough. Null when there is none. A call shows the number before it is made, so this may guess more than
 * whatsAppNumber().
 */
export function numberToCall(typed: string): string | null {
  const complete = whatsAppNumber(typed);
  if (complete) return complete;
  const plain = typed.replace(/\p{Cf}/gu, "").replace(/\p{Pd}/gu, "-");
  for (const [part] of plain.matchAll(/\+?\d[\d\s().-]*/g)) {
    const number = (part.match(INDIAN_MOBILE)?.[0] ?? part).replace(/[^\d+]/g, "");
    if (/^\+?\d{8,13}$/.test(number)) return number;
  }
  return null;
}
