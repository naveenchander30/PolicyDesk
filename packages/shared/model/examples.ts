// Invents spreadsheets as agents in India might keep them, for the network to learn from. No real sheet and no real
// person is in here. To teach it a new way of writing a heading, add it to a list below and run the training again.
import type { Class } from "../src/column-model";
import type { ImportKind } from "../src/import-fields";
import type { Cell } from "../src/import-values";

export type Example = { kind: ImportKind; headings: Cell[]; rows: Cell[][]; meanings: Class[] };

export type Random = () => number;
/** The same start always gives the same sheets (mulberry32). */
export const randomFrom = (seed: number): Random => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const rupees = new Intl.NumberFormat("en-IN");
let random: Random = Math.random;
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
const chance = (part: number) => random() < part;
const between = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));

// "a|b" are alternatives, and one that is empty leaves the word out: "policy|pol no|number" is four headings.
const S: Record<string, string> = {
  POLICY: "policy|policy|policy|pol|pol.|plcy|insurance|ins",
  NO: "no|no.|number|num|nos|#|nbr",
  DATE: "date|date|date|dt|dt.|on|day",
  PREM: "premium|premium|premium|prem|prem.|prm|premium amount|premium amt|prem amt",
  AMT: "amount|amount|amt|amt.|rs|value|sum",
  NAME: "name|name|nm",
  CLIENT: "client|customer|cust|cust.|party|insured|policy holder|policyholder|proposer|holder|member|assured|life assured|person|account holder|owner",
  PHONE: "phone|mobile|mobile|mob|mob.|cell|contact|contact|whatsapp|whats app|wa|tel|telephone|ph|ph.|calling",
  VEH: "vehicle|veh|veh.|car|registration|regn|regn.|reg|reg.|rto|bike|gaadi",
  COMPANY: "company|company|co|co.|insurer|insurance company|ins company|ins co|provider|carrier"
};

const HEADINGS: Record<Exclude<Class, "other">, string[]> = {
  clientName: ["CLIENT NAME", "CLIENT NAME", "NAME", "CLIENT", "NAME of|of the CLIENT", "CLIENT's NAME", "full|complete NAME", "NAME as per policy|aadhaar|record", "CLIENT full NAME", "CLIENT / proposer NAME", "first and last NAME", "NAME & surname", "who", "in the name of", "CLIENT details", "CLIENT (NAME)", "names", "NAME of person insured", "CLIENTs"],
  phone: ["PHONE NO", "PHONE NO", "PHONE", "CLIENT PHONE", "CLIENT PHONE NO", "PHONE NO of CLIENT", "PHONE details|info", "PHONE NO (whatsapp)", "contact PHONE", "PHONE 1", "NO to call", "registered PHONE NO", "primary PHONE", "PHONE / PHONE NO", "10 digit no", "call on", "PHONE (10 digit)", "phone nos"],
  email: ["email", "e-mail", "e mail id", "mail id", "email address", "CLIENT email", "email id", "mail", "mail address", "gmail", "gmail id", "email of CLIENT", "e-mail address", "contact email", "registered email"],
  notes: ["notes", "remarks", "remark", "comments", "note", "any remarks", "special notes", "other info|information|details", "additional info|remarks", "extra", "misc", "observation", "about CLIENT", "my notes", "things to remember", "comment if any", "description", "follow up notes", "rmks", "details"],
  insuranceType: ["POLICY type", "type of POLICY", "type", "category", "POLICY category", "product", "product type|name", "plan", "plan type|name", "scheme", "line of business", "lob", "class of insurance|business", "kind of POLICY", "segment", "cover type", "type of cover|insurance|business", "coverage", "POLICY product", "nature of POLICY", "insurance for", "what insurance", "risk type", "department", "dept", "POLICY kind", "business type", "which policy", "POLICY"],
  insurer: ["COMPANY", "COMPANY NAME", "NAME of COMPANY", "COMPANY NAME", "insurer", "insurer NAME", "insurance COMPANY", "insured with", "underwriter", "which COMPANY", "policy COMPANY", "COMPANY (insurer)", "issued by", "from which COMPANY", "ins COMPANY NAME", "insurance from", "principal", "insurance provider"],
  vehicleNumber: ["VEH NO", "VEH NO", "VEH registration NO", "VEH reg|regn NO", "NO plate", "number plate", "VEH plate NO", "registration mark", "VEH", "VEH (NO)", "rc NO", "NO of vehicle", "regn NO of vehicle", "vehicle details", "car|bike NO"],
  policyNumber: ["POLICY NO", "POLICY NO", "POLICY NO", "NO of POLICY", "POLICY id|code|ref", "certificate|cert|cert. NO", "POLICY / certificate NO", "POLICY doc|document NO", "contract NO", "POLICY reference|ref NO", "current POLICY NO", "POLICY", "POLICY NO.(full)", "pno", "bond NO", "new POLICY NO"],
  signedOn: ["issue DATE", "DATE of issue|issuance", "issued on", "POLICY issue|issued DATE", "sign|signing|signature DATE", "signed on", "proposal|login DATE", "DATE of proposal", "booking DATE", "booked on", "purchase|bought DATE", "DATE of purchase", "policy taken on", "sold on", "date policy made", "POLICY made on", "done on", "POLICY DATE", "logged in on"],
  startsOn: ["start DATE", "POLICY start DATE", "from", "from DATE", "DATE from", "valid from", "risk start DATE", "risk commencement DATE", "commencement DATE", "DATE of commencement", "doc", "inception DATE", "POLICY inception", "cover starts|start|begins", "cover from", "effective DATE|from", "w.e.f.", "wef", "begin DATE", "POLICY begins", "starting DATE", "POLICY period from", "start", "period start", "starts on", "rcd", "in force since"],
  expiresOn: ["expiry DATE", "expiry", "expires on", "POLICY expiry DATE", "exp DATE", "POLICY exp DATE", "DATE of expiry", "end DATE", "POLICY end DATE", "ends on", "valid till|upto|to|until", "validity", "validity upto", "to", "to DATE", "till", "renewal DATE", "DATE of renewal", "renewal", "renew on|by", "next renewal DATE", "renewal due DATE", "renewal due on", "maturity DATE", "DATE of maturity", "matures on", "maturity", "dom", "cover till|ends|upto", "POLICY period to", "insured upto|till", "lapses on", "finish DATE", "last DATE of policy|cover", "risk end DATE", "closing DATE", "expiring on", "POLICY valid till"],
  premium: ["PREM", "PREM", "PREM (rs)", "total PREM", "net PREM", "gross PREM", "final PREM", "PREM incl gst|tax", "PREM payable", "PREM with gst", "annual|yearly|monthly PREM", "installment|instalment PREM", "installment AMT", "PREM per year|month", "PREM AMT", "POLICY AMT", "POLICY PREM", "PREM to pay", "sum of PREM", "how much", "PREM each time", "PREM / installment", "renewal PREM", "PREM total", "AMT of premium", "PREM collected", "modal PREM", "AMT", "PREM inr", "emi"],
  frequency: ["mode", "frequency", "freq", "freq.", "payment mode|frequency|freq", "PREM mode|frequency|freq", "mode of payment|premium", "how often", "paid every", "payment term|cycle|interval", "PREM paying mode", "paying mode", "installment type|mode", "pay mode", "periodicity", "yly/hly/qly", "monthly/yearly", "PREM cycle", "billing cycle", "schedule", "frequency of payment|premium"],
  dueDate: ["due DATE", "due", "next due", "next due DATE", "PREM due DATE", "next PREM DATE", "next PREM due", "due on", "DATE due", "PREM due on", "next payment DATE", "next installment DATE", "installment due DATE", "payment due DATE|by", "fup", "pay by", "to be paid by|on", "upcoming due", "next payable on", "due for payment", "DATE of next premium|payment", "PREM next due", "due dt.", "collect on|by", "installment date"],
  lastPremiumOn: ["last PREM DATE", "last PREM due", "last PREM on", "DATE of last premium", "PREM end DATE", "PREM paying till", "pay till|until", "PREM payable till|upto", "final PREM DATE", "final installment DATE", "last installment DATE", "last due DATE", "PREM ends on", "PREM stops on", "premiums upto|till", "ppt end DATE", "payment end DATE", "PREM ceasing DATE", "end of PREM payment", "last payment due"],
  policyStatus: ["status", "POLICY status", "current status", "state", "status of POLICY", "active/lapsed", "inforce?", "live or lapsed", "is active", "active", "POLICY condition|position", "in force", "present status", "running/closed", "active?", "stat"],
  amountDue: ["AMT due", "due AMT", "AMT", "AMT payable", "PREM", "PREM due", "installment AMT", "to pay", "AMT to pay|collect", "bill AMT", "demand AMT", "payable AMT", "payable", "PREM payable", "collectable", "PREM AMT", "installment", "due (rs)", "expected AMT", "AMT to be paid|collected", "total due", "how much due", "receivable AMT"],
  paymentStatus: ["status", "payment status", "paid?", "paid", "paid or not", "paid y/n", "paid / pending", "payment done?", "received?", "status of payment", "collection status", "pymt status", "paid/unpaid", "is paid", "cleared?", "payment", "premium status", "done?", "pending/received"],
  amountPaid: ["AMT paid", "paid AMT", "AMT received", "received AMT", "recd AMT", "AMT recd", "rcvd AMT", "collected AMT", "AMT collected", "received", "collected", "PREM received|paid|collected", "actually paid", "paid (rs)", "rs received", "amount got", "deposit AMT", "collection AMT", "collection", "AMT cleared", "cash received", "how much paid"],
  paidOn: ["paid on", "paid DATE", "DATE paid", "payment DATE", "DATE of payment", "receipt DATE", "received on", "received DATE", "recd on|DATE", "collection DATE", "collected on", "DATE of collection|receipt", "DATE received", "deposit DATE", "PREM paid on|DATE", "when paid", "pymt DATE", "transaction|txn DATE", "actual payment DATE", "cleared on", "gave money on"]
};

type Values = () => Cell[];
const FIRST = "Aarav Meena Suresh Lakshmi Imran Divya Karthik Farida Joseph Gurpreet Nandini Ramesh Kavya Prakash Sunita Vikram Anjali Mohan Rekha Deepak Shalini Ganesh Priya Arjun Usha Harish Bhavna Nitin Zoya Manoj Revathi Dinesh Selvi Rahul Geeta".split(" ");
const LAST = "Patil Iyer Khan Reddy Nair Gupta Das Fernandes Singh Mehta Kulkarni Pillai Bose Shetty Yadav Chauhan Joshi Menon Rao Sharma Naidu Verma Ansari Gowda K. S. R. M.".split(" ");
const name = () => {
  const base = `${pick(FIRST)}${chance(0.9) ? ` ${pick(LAST)}` : ""}${chance(0.1) ? ` ${pick(LAST)}` : ""}`;
  return `${chance(0.12) ? pick(["Mr. ", "Mrs. ", "Smt ", "Dr. ", "M/s ", "Shri "]) : ""}${base}${chance(0.04) ? pick([" Traders", " & Sons", " Enterprises"]) : ""}`;
};
const digits = (count: number) => Array.from({ length: count }, () => between(0, 9)).join("");
const code = () => pick([() => digits(between(8, 16)), () => `${pick(["OG", "P", "HL", "TW", "MOT"])}/${digits(4)}/${digits(6)}`, () => `${digits(4)}-${digits(4)}-${digits(5)}`, () => `${pick(["H", "LX", "GC", "POL"])}${digits(8)}`]);
const list = (one: () => Cell) => (): Cell[] => Array.from({ length: SIZE }, one);
const SIZE = 10;
const words = (text: string) => text.split("|");

/** Styles are kept within a column, as people do. */
const phones: Values = () => {
  const style = pick([(n: string) => n, (n: string) => Number(n), (n: string) => `${n.slice(0, 5)} ${n.slice(5)}`, (n: string) => `+91 ${n}`, (n: string) => `+91-${n.slice(0, 5)}-${n.slice(5)}`, (n: string) => `0${n}`, (n: string) => `91${n}`]);
  return list(() => style(`${between(6, 9)}${digits(9)}`))();
};
const amounts = (from: number, to: number, step = 1): Values => () => {
  const top = from * Math.pow(to / from, 0.3 + random() * 0.7);
  const style = pick([(n: number) => n, (n: number) => n, (n: number) => rupees.format(n), (n: number) => `Rs. ${rupees.format(n)}`, (n: number) => `${n}/-`, (n: number) => `₹${rupees.format(n)}`, (n: number) => String(n)]);
  return list(() => style(Math.max(1, Math.round((from + (top - from) * random()) / step) * step)))();
};
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateStyle = () => {
  const two = (n: number) => String(n).padStart(2, "0");
  return pick<(d: Date) => Cell>([
    (d) => ({ day: d.toISOString().slice(0, 10) }), (d) => ({ day: d.toISOString().slice(0, 10) }),
    (d) => `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`,
    (d) => `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${String(d.getUTCFullYear()).slice(2)}`,
    (d) => `${two(d.getUTCDate())}-${MONTHS[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`,
    (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  ]);
};
/** Days after the start of the policy in the same row. */
const dates = (starts: number[], from: number, to: number): Values => () => {
  const style = dateStyle();
  const same = between(from, to);
  const isSame = chance(0.4);
  return starts.map((start) => style(new Date(start + (isSame ? same : between(from, to)) * DAY)));
};
const choices = (sets: string[]): Values => () => {
  const set = words(pick(sets));
  const write = pick([(t: string) => t, (t: string) => t, (t: string) => t.toUpperCase(), (t: string) => t.toLowerCase()]);
  return list(() => write(pick(set)))();
};

const TYPES = ["Motor|Health|Life", "Term life|Endowment|ULIP|Money back|Pension", "Car|Bike|Health|Travel", "Private Car|Two Wheeler|Commercial Vehicle", "Mediclaim|Personal Accident|Family Floater", "Fire|Marine|Shop|Burglary|Motor", "Comprehensive|Third Party|Health", "Jeevan Anand|Jeevan Labh|New Endowment|Term life", "Motor", "Health", "Life"];
const COMPANIES = ["LIC|HDFC Ergo|ICICI Lombard|Star Health", "New India|National|Oriental|United India", "LIC", "Bajaj Allianz|Tata AIG|Digit|Acko", "SBI Life|HDFC Life|Max Life|LIC of India", "New India Assurance Co. Ltd.|Star Health Insurance|Reliance General", "Niva Bupa|Care|Star|ManipalCigna", "Chola MS|Royal Sundaram|Kotak|Iffco Tokio"];
const MODES = ["Yearly|Half yearly|Quarterly|Monthly", "YLY|HLY|QLY|MLY|SSS", "Annual|Monthly|Single", "Y|H|Q|M", "Yearly|Monthly", "annually|quarterly|half-yearly"];
const STATES = ["Active|Lapsed", "Inforce|Lapsed|Matured", "Live|Closed|Surrendered", "Active|Active|Active|Expired", "Running|Cancelled", "Yes|No", "Active", "In force|Paid up|Lapsed"];
const PAID = ["Paid|Pending", "Paid|Unpaid", "Yes|No", "Y|N", "Received|Due", "Done|Pending|Overdue", "paid", "Collected|Not paid", "Cleared|Outstanding"];
const REMARKS = "Call after 6 pm|Prefers WhatsApp|Son handles payments|Referred by neighbour|Will pay by cheque|Shifted to new house|Asked for health quote|Wants to add wife|Claim done last year|Old client|NCB 20%|Send copy by courier|Not reachable|Busy in mornings".split("|");
const CITIES = "Mysuru|Pune|Hubli|Salem|Nagpur|Kochi|Surat|Indore|Udupi|Thane".split("|");

type OtherColumn = [headings: string[], values: Values];
/** What is often there and must not be taken for something else. `starts` are the first days of the policies. */
const others = (starts: number[]): OtherColumn[] => [
  [["s.no", "sr no", "sl no", "sno", "sr.", "serial NO", "#", "no", "no.", "sl", "id", "index"], () => { const from = chance(0.8) ? 1 : between(2, 300); return Array.from({ length: SIZE }, (_, i) => from + i); }],
  [["address", "CLIENT address", "full address", "residence", "addr", "home address", "area", "location", "place"], list(() => `${between(1, 200)}, ${pick(["MG Road", "Gandhi Nagar", "2nd Cross", "Station Rd", "Lake View"])}, ${pick(CITIES)}`)],
  [["city", "town", "place", "area", "location", "branch", "branch NAME", "district", "village", "state"], list(() => pick(CITIES))],
  [["pin", "pincode", "pin code", "postal code", "zip"], list(() => Number(`${between(1, 8)}${digits(5)}`))],
  [["dob", "DATE of birth", "birth DATE", "d.o.b", "birthday", "CLIENT dob", "born on"], () => dates(starts, -25000, -7500)()],
  [["anniversary", "wedding DATE", "marriage anniversary"], () => dates(starts, -12000, -300)()],
  [["age", "age of CLIENT", "entry age", "age (yrs)"], list(() => between(18, 75))],
  [["gender", "sex", "m/f"], choices(["Male|Female", "M|F"])],
  [["nominee", "nominee NAME", "NAME of nominee", "nominee details", "nominee / appointee"], list(name)],
  [["relation", "relationship", "nominee relation", "relation with CLIENT"], choices(["Wife|Son|Daughter|Husband|Mother"])],
  [["father NAME", "father's NAME", "husband NAME", "s/o", "spouse", "wife name", "family member", "family head"], list(name)],
  [["agent", "agent NAME", "agent code", "sub agent", "referred by", "reference", "sourced by", "sales person", "executive", "rm NAME", "handled by", "staff", "collected by", "advisor", "introducer", "surveyor"], () => (chance(0.7) ? list(name)() : list(() => `AG${digits(4)}`)())],
  [["sum assured", "sum insured", "s.a.", "sa", "si", "cover AMT", "coverage AMT", "sum assured (rs)", "insured AMT", "idv", "idv value", "life cover", "cover value", "risk cover", "sum insured lakhs"], () => amounts(50_000, 20_000_000, 50_000)()],
  [["commission", "comm", "comm.", "commission AMT", "my commission", "brokerage", "agent commission", "payout", "incentive", "comm rs", "commission earned", "earning"], () => amounts(100, 15_000)()],
  [["commission %", "comm %", "rate", "ncb", "ncb %", "discount", "discount %", "gst %", "tax rate"], list(() => pick([0, 5, 10, 12, 15, 18, 20, 25, 35, 50]))],
  [["gst", "gst AMT", "tax", "service tax", "s.tax", "taxes", "igst", "cgst", "gst (18%)", "discount AMT", "late fee", "interest", "penalty"], () => amounts(50, 9_000)()],
  [["od PREM", "own damage PREM", "tp PREM", "third party PREM", "addon PREM", "basic PREM", "base PREM", "PREM before tax", "PREM without|excl gst", "last year PREM", "previous|old PREM", "rider PREM", "first year PREM", "PREM paid so far", "total PREM paid till date"], () => amounts(500, 90_000)()],
  [["maturity AMT", "maturity value", "bonus", "surrender value", "loan AMT", "loan", "claim AMT", "fund value", "refund", "cash back", "balance", "balance AMT", "bal", "advance", "short AMT", "excess", "excess AMT", "previous balance", "outstanding"], () => amounts(1_000, 5_000_000)()],
  [["term", "POLICY term", "tenure", "ppt", "PREM paying term", "years", "duration", "period", "POLICY period", "no of years", "term (yrs)", "installment no", "no of installments", "no of lives|members", "members", "days left", "grace days", "days to expiry"], list(() => pick([1, 2, 3, 4, 5, 10, 12, 15, 16, 20, 21, 25, 30]))],
  [["gst no", "gstin", "pan", "pan NO", "pan card", "CLIENT pan", "kyc NO"], list(() => `${pick(["AB", "BX", "CQ"])}${pick(["CPK", "FPR", "HPS"])}${digits(4)}${pick(["K", "L", "M"])}`)],
  [["aadhar", "aadhaar NO", "aadhar card NO", "uid"], list(() => pick([`${digits(4)} ${digits(4)} ${digits(4)}`, digits(12)]))],
  [["customer id", "client id", "client code", "cust id", "account NO", "a/c no", "bank a/c", "folder NO", "file NO", "register NO", "page NO", "proposal NO", "application NO", "quote NO", "ref NO", "reference NO", "claim NO", "previous|old|last POLICY NO", "old policy", "loan NO", "invoice NO", "endorsement NO"], () => { const one = code(); return list(() => one())(); }],
  [["receipt NO", "cheque NO", "chq no", "cheque/dd no", "utr", "utr NO", "transaction id", "txn id", "transaction NO", "voucher NO", "bill NO", "rcpt no", "upi ref"], list(() => digits(6 + between(0, 6)))],
  [["bank", "bank NAME", "drawn on", "CLIENT bank", "financier", "hypothecation", "financed by", "bank & branch"], choices(["SBI|HDFC Bank|Canara Bank|Axis", "Bank of Baroda|ICICI|PNB"])],
  [["payment type", "paid by", "paid through|via", "payment method", "cash/cheque", "how paid", "pay type", "instrument", "mode", "payment mode", "mode of payment", "received by|through"], choices(["Cash|Cheque|UPI", "GPay|PhonePe|Cash", "Online|Cash|NEFT", "ECS|Cash|Card"])],
  [["make", "model", "make & model", "make/model", "vehicle make", "vehicle model", "VEH type|model", "car NAME", "variant", "vehicle name", "vehicle", "fuel", "fuel type"], choices(["Maruti Swift|Hyundai i20|Honda City", "Activa|Splendor|Pulsar 150", "Petrol|Diesel|CNG", "Tata Ace|Eicher|Bolero"])],
  [["engine NO", "chassis NO", "chasis no", "eng no", "engine/chassis"], list(() => `${pick(["MA3", "K12", "G4L"])}${digits(8)}`)],
  [["mfg year", "year of manufacture", "yom", "year", "reg year", "since", "client since", "fy", "financial year"], list(() => between(2005, 2026))],
  [["previous insurer", "old company", "last year COMPANY", "previous COMPANY", "prev insurer", "tpa", "employer", "office", "company working", "competitor quote from"], choices(COMPANIES)],
  [["occupation", "profession", "job", "business", "work", "designation", "education"], choices(["Farmer|Teacher|Shop owner|Driver", "Business|Service|Retired", "Engineer|Doctor|Housewife"])],
  [["documents", "docs", "kyc", "kyc done", "photo", "policy copy", "copy sent", "delivered", "courier", "reminder sent", "intimated", "called?", "informed", "bond received", "ecs", "nach", "auto debit", "claim", "claim status", "claim y/n", "married", "smoker", "whatsapp sent?", "policy received"], choices(["Yes|No", "Y|N", "Done|Pending", "OK", "Sent|Not sent"])],
  [["entry DATE", "DATE of entry", "last call", "last contacted", "called on", "follow up DATE", "follow up", "visit DATE", "last visit", "claim DATE", "reminder DATE", "cheque DATE", "dispatch DATE", "last paid DATE|on", "last payment DATE", "last renewal DATE", "last updated", "inspection DATE", "previous expiry", "old policy expiry", "registration DATE", "reg DATE", "delivery DATE", "loan DATE", "bill DATE", "letter DATE", "puc expiry", "fitness valid till", "dl expiry", "statement DATE", "DATE of joining", "medical DATE", "grace period ends", "grace DATE"], () => dates(starts, pick([-700, -90, 5]), pick([30, 200, 500]))()],
  [["month", "due month", "renewal month", "expiry month", "POLICY month"], choices(["Jan|Feb|Mar|Apr|May", "January|April|August", "Apr-26|May-26|Jun-26"])],
  [["blood group", "group", "grade", "priority", "language", "colour", "size", "zone", "code", "category of client", "source", "lead source", "height", "weight", "religion", "team", "item", "stock", "price list", "qty"], choices(["A|B|C", "High|Low", "Kannada|Hindi|Tamil", "East|West", "Red|Blue|Green"])],
  [["alternate|alt|second|2nd PHONE", "PHONE 2", "office PHONE", "landline", "nominee PHONE", "agent PHONE", "emergency PHONE", "residence PHONE", "PHONE (office)", "wife PHONE"], phones],
  [["agent email", "office email", "alternate email", "email 2"], list(() => `${pick(FIRST).toLowerCase()}@example.com`)]
];

/** Turns "policy|pol NO" into one heading. */
function heading(pattern: string): string {
  return pattern
    .split(" ")
    .map((word) => {
      const [, stem, rest] = /^([A-Z]{2,}(?=$|[^A-Z]))?(.*)$/.exec(word)!;
      return stem && S[stem] ? pick(words(S[stem])) + rest : pick(words(word));
    })
    .join(" ");
}

function misspell(text: string): string {
  const at = between(1, Math.max(1, text.length - 2));
  if (!/[a-z]/i.test(text[at] ?? "") || text.length < 4) return text;
  return pick([
    () => text.slice(0, at) + text.slice(at + 1),
    () => text.slice(0, at) + text[at] + text.slice(at),
    () => text.slice(0, at) + (text[at + 1] ?? "") + text[at] + text.slice(at + 2),
    () => text.slice(0, at) + pick([..."aeiourstn"]) + text.slice(at + 1)
  ])();
}

/** As people type: short forms, mistakes, capitals and signs. */
function typed(text: string): string {
  let result = text;
  if (chance(0.12)) result = result.split(" ").map((word) => (word.length > 5 && chance(0.6) ? word.slice(0, between(3, 5)) + pick(["", "."]) : word)).join(" ");
  if (chance(0.05)) result = result.split(" ").map((word) => (word.length > 5 && chance(0.5) ? word[0] + word.slice(1).replace(/[aeiou]/g, "") : word)).join(" ");
  if (chance(0.22)) result = misspell(result);
  if (chance(0.08)) result = result.replaceAll(" ", pick(["", "_", "-", "/", "\n"]));
  if (chance(0.08)) result += pick([" *", ":", " (rs)", ".", " ?", " -", " (if any)", " (dd/mm/yy)"]);
  return pick([
    (t: string) => t.replace(/(^|[\s/(_-])\p{L}/gu, (l) => l.toUpperCase()), (t: string) => t.replace(/(^|[\s/(_-])\p{L}/gu, (l) => l.toUpperCase()),
    (t: string) => t.toUpperCase(), (t: string) => t, (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
  ])(result);
}

const IN_KIND: Record<ImportKind, [Class, number][]> = {
  clients: [["clientName", 1], ["phone", 0.97], ["email", 0.5], ["notes", 0.55]],
  policies: [
    ["clientName", 0.98], ["phone", 0.75], ["email", 0.25], ["insuranceType", 0.9], ["insurer", 0.6], ["policyNumber", 0.8], ["vehicleNumber", 0.35], ["signedOn", 0.3], ["startsOn", 0.45],
    ["expiresOn", 0.6], ["premium", 0.85], ["frequency", 0.4], ["dueDate", 0.45], ["lastPremiumOn", 0.25], ["policyStatus", 0.35]
  ],
  payments: [
    ["clientName", 0.85], ["phone", 0.4], ["policyNumber", 0.7], ["insuranceType", 0.35], ["dueDate", 0.95], ["amountDue", 0.97], ["paymentStatus", 0.65], ["amountPaid", 0.5], ["paidOn", 0.6]
  ]
};

export function inventSheet(source: Random): Example {
  random = source;
  const kind = pick(["clients", "policies", "policies", "policies", "payments"] as const);
  const starts = Array.from({ length: SIZE }, () => Date.UTC(between(2015, 2026), between(0, 11), between(1, 28)));
  const isLong = chance(0.4);
  const values: Record<Exclude<Class, "other">, Values> = {
    clientName: list(name), phone: phones, email: list(() => `${pick(FIRST).toLowerCase()}${between(1, 99)}@example.com`), notes: list(() => pick(REMARKS)),
    insuranceType: choices(TYPES), insurer: choices(COMPANIES),
    vehicleNumber: () => { const gap = pick(["", " ", "-"]); return list(() => ["KA", between(1, 60), pick(["AB", "MC", "F"]), digits(4)].join(gap))(); },
    policyNumber: () => { const one = code(); return list(() => one())(); },
    signedOn: dates(starts, -20, 0), startsOn: dates(starts, 0, 0), expiresOn: isLong ? dates(starts, 3600, 9000) : dates(starts, 364, 365),
    premium: amounts(500, 150_000), frequency: choices(MODES), dueDate: dates(starts, 30, 400), lastPremiumOn: isLong ? dates(starts, 2500, 8500) : dates(starts, 330, 700),
    policyStatus: choices(STATES), amountDue: amounts(500, 150_000), paymentStatus: choices(PAID), amountPaid: amounts(500, 150_000), paidOn: dates(starts, 20, 420)
  };

  type Column = { heading: string; meaning: Class; cells: Cell[] };
  const columns: Column[] = IN_KIND[kind].filter(([, often]) => chance(often)).map(([meaning]) => {
    const known = meaning as Exclude<Class, "other">;
    let pattern = pick(HEADINGS[known]);
    // "Policy" alone is the number or the type, which only the values tell. They are never left empty then.
    if (kind === "clients" && known === "notes" && chance(0.3)) pattern = "remarks";
    return { heading: heading(pattern), meaning, cells: values[known]() };
  });
  const has = (meaning: Class) => columns.some((column) => column.meaning === meaning);
  const pool = others(starts);
  for (let i = between(0, 6); i > 0; i--) {
    const [headings, cells] = pick(pool);
    columns.push({ heading: heading(pick(headings)), meaning: "other", cells: cells() });
  }
  // Only a list of clients has a place for notes.
  if (kind !== "clients" && chance(0.4)) columns.push({ heading: heading(pick(HEADINGS.notes)), meaning: "other", cells: values.notes() });
  if (has("phone") && chance(0.1)) columns.push({ heading: heading("alternate|other PHONE"), meaning: "other", cells: phones() });

  for (let i = columns.length - 1; i > 0; i--) if (chance(0.5)) { const j = between(0, i); [columns[i], columns[j]] = [columns[j], columns[i]]; }

  const gaps = pick([0, 0, 0.1, 0.4]);
  const isEmpty = columns.map(({ heading }) => chance(0.05) && !/^(policy|pol\.?|plcy|insurance|ins|status|mode|amount)$/i.test(heading));
  return {
    kind,
    headings: columns.map(({ heading }) => typed(heading)),
    meanings: columns.map(({ meaning }) => meaning),
    rows: Array.from({ length: SIZE }, (_, row) => columns.map(({ cells }, i) => (isEmpty[i] || chance(gaps) ? null : cells[row])))
  };
}
