export * from "@policydesk/shared/chat";

// Words around a request that do not change it: "Please stop, sir. Thank you".
const POLITE =
  "please|pls|plz|kindly|sir|madam|maam|bhai|bhaiya|ji|hi|hello|ok|okay|thanks|thank you|dhanyavad|kripya|plij|" +
  "कृपया|जी|सर|भाई|धन्यवाद|प्लीज|प्लीज़";
const MESSAGES = "(?:whatsapp |whats app )?(?:messages?|msgs?|massages?|mesages?|sms|texts?|reminders?)";
const ME = "(?: to)? (?:me|us|this number|my number|here)";
const AGAIN = "(?: (?:now|again|anymore|any more|on whatsapp))*";
const SUCH = "(?: (?:any|more|the|these|this|such|your|all|me))*";
const NOUN = "(?:whatsapp|messages?|msgs?|massages?|mesages?|sms|reminders?|sandesh)";
const FOR_ME = "(?:(?:mujhe|muje|mujhko|mereko|humko|hume|hame|hamein|aap|ab|abse|yeh?|aise|koi|aur|is number (?:par|pe)) )*";
const SEND_OR_DO =
  "(?:bhejo|bhej|bhejiye|bhejiyega|bhejna|bheje|bhejen|bhejein|karo|kar|kariye|kariyega|kare|karen|karein|karna|kijiye|kijiyega|do|dena)";
const END =
  "(?:karo|kar do|kardo|kar de|karde|kar den|kariye|kare|karen|karein|kijiye|kar dijiye|kar dijiyega|kar dena|karna)";
const HINDI_NOUN = "(?:मैसेज|मेसेज|मेसिज|मैसेजेस|संदेश|सन्देश|संदेशे|एसएमएस|रिमाइंडर|व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप)";
const HINDI_FOR_ME = "(?:(?:मुझे|मुझको|हमें|हमको|आप|अब|अबसे|ये|यह|ऐसे|कोई|और|इस नंबर पर) )*";
const HINDI_SEND = "(?:भेजो|भेजे|भेजें|भेजिए|भेजिये|भेजना|भेजिएगा|करो|करे|करें|कीजिए|कीजिये|करिए|करना|दो)";
const HINDI_END = "(?:करो|करे|करें|कीजिए|कीजिये|करिए|कर दो|कर दें|कर दीजिए|कर दीजिये|कर देना|करना)";

const STOP = new RegExp(`^(?:${[
  `stop+(?: it| this| that| all)?(?: sending| texting| messaging)?(?:${ME})?${SUCH}(?: ${MESSAGES})?(?:${ME})?${AGAIN}`,
  `(?:do not|dont|don t|never) (?:message|msg|text|disturb|spam)(?: me| us| here| this number)?${AGAIN}`,
  `(?:do not|dont|don t|never) send(?: me| us)?${SUCH} ${MESSAGES}(?:${ME})?${AGAIN}`,
  `(?:i )?(?:do not|dont|don t) want${SUCH} ${MESSAGES}${AGAIN}`,
  `no more ${MESSAGES}`,
  "(?:un ?subscribe|opt ?out)(?: me| us)?",
  "remove (?:me|my number)(?: from (?:the|this|your) list)?",
  `${FOR_ME}${NOUN} ${FOR_ME}(?:mat|na) ${SEND_OR_DO}`,
  `${FOR_ME}(?:mat|na) (?:bhejo|bhejiye|bhejna|bheje|karo) ${NOUN}`,
  `${FOR_ME}(?:${NOUN} )?(?:bhejna |karna )?bandh? ${END}`,
  `${FOR_ME}${NOUN} (?:nahi|nahin|nai) chahiye`,
  "स्टॉप",
  `${HINDI_FOR_ME}${HINDI_NOUN} ${HINDI_FOR_ME}(?:मत|न|ना) ${HINDI_SEND}`,
  `${HINDI_FOR_ME}(?:${HINDI_NOUN} )?(?:भेजना |करना )?बंद ${HINDI_END}`,
  `${HINDI_FOR_ME}${HINDI_NOUN} नहीं चाहिए`
].join("|")})$`, "u");
const START = /^(start|unstop|subscribe)$/;

// Any of these in a short message can mean "stop". Better one question too many.
const LIKE_STOP = new RegExp(
  "\\bstop|unsubscribe|opt ?out|\\b(?:do not|dont|don t|never|no more) (?:message|msg|text|send|contact|disturb|want)|" +
  `\\bbandh? ${END}|\\b(?:mat|na) (?:bhej|kar)|${NOUN} (?:nahi|nahin|nai)\\b|` +
  `स्टॉप|बंद ${HINDI_END}|मत (?:भेज|कर)|${HINDI_NOUN} नहीं`,
  "u"
);
const SHORT = 100;
// No request to stop is longer, and long texts would take these patterns too long.
const LONGEST_REQUEST = 200;

function inPlainWords(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    // Marks, emojis and line breaks. \p{M} belongs to the letters in Hindi.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Whether a message only says that messages must stop, or may start again. Null
 * for everything else: "Stop by at 5" is not a request to stop messages.
 */
export function permissionIn(text: string): boolean | null {
  if (text.length > LONGEST_REQUEST) return null;
  const plain = inPlainWords(text);
  const request = plain
    .replace(new RegExp(`^(?:(?:${POLITE}) )+`, "u"), "")
    .replace(new RegExp(`(?: (?:${POLITE}))+$`, "u"), "");
  if (STOP.test(request)) return false;
  return START.test(plain) ? true : null;
}

/** Whether a short message may ask for messages to stop, in words that are not certain. The agent has to decide. */
export function mayMeanStop(text: string): boolean {
  return text.length <= SHORT && permissionIn(text) === null && LIKE_STOP.test(inPlainWords(text));
}
