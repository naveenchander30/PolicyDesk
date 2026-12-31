// Which column of a spreadsheet means what. A heading that fits two fields, or two
// headings that fit one field, are left to the agent.
import { type Cell, keyOf, textOf } from "./import-values";
import type { TEXTS } from "./texts";

export type ImportKind = "clients" | "policies" | "payments";
export type Field = keyof typeof TEXTS.importFields;

/** Headings that are in use in India, in small letters without spaces and signs. */
const HEADINGS: Record<Field, string> = {
  clientName:
    "clientname name client customer customername party partyname insured insuredname nameofinsured policyholder policyholdername nameofpolicyholder proposer proposername holdername lifeassured nameoflifeassured fullname assuredname nameofclient नाम ग्राहक ग्राहककानाम",
  phone:
    "phone mobile mobileno mobilenumber mobno mob phoneno phonenumber contact contactno contactnumber cell cellno whatsapp whatsappno whatsappnumber telephone tel ph phno मोबाइल मोबाइलनंबर फोन फोननंबर",
  email: "email emailid emailaddress mail mailid ईमेल",
  notes: "notes note remark remarks comment comments टिप्पणी",
  insuranceType:
    "insurancetype type policytype typeofinsurance typeofpolicy category lineofbusiness lob class segment producttype typeofins instype बीमाप्रकार प्रकार",
  insurer: "insurer insurername insurancecompany insurancecompanyname company companyname insuranceco coname co inscompany insco बीमाकंपनी कंपनी",
  vehicleNumber:
    "vehiclenumber vehicleno vehicleregno vehicleregistrationno vehicleregistrationnumber registrationnumber registrationno regno regnno rcno vehno vehregno vehregnno गाड़ीनंबर वाहननंबर",
  policyNumber: "policynumber policyno polno policy policynum policycertificateno certificateno policyid पॉलिसीनंबर पॉलिसीसंख्या",
  signedOn:
    "signedon signingdate datesigned issuedate issuedon policydate dateofissue proposaldate",
  startsOn:
    "startson startdate doc dateofcommencement commencementdate policystartdate riskstartdate riskdate inceptiondate from fromdate validfrom प्रारंभतिथि",
  expiresOn:
    "enddate expirydate expiry policyenddate riskenddate expireson maturitydate dom dateofmaturity dateofexpiry renewaldate to todate validto validupto validtill policyexpirydate अंतिमतिथि समाप्तितिथि",
  premium:
    "premium premiumamount premiumamt prem premamt grosspremium totalpremium premiumrs premiuminr installmentpremium instalmentpremium modalpremium premiumincgst premiuminclgst प्रीमियम प्रीमियमराशि",
  frequency: "frequency mode paymentmode modeofpayment premiummode paymentfrequency premiumfrequency paymentterm मोड आवृत्ति",
  dueDate:
    "duedate due nextdue nextduedate premiumduedate dueon fup nextpremiumdue installmentdate instalmentdate installmentduedate instalmentduedate देयतिथि",
  lastPremiumOn: "lastpremiumon lastpremiumdate lastpremium premiumenddate",
  policyStatus: "policystatus status स्थिति",
  amountDue: "amountdue amount dueamount amt premium premiumamount installmentamount instalmentamount amountpayable amountrs राशि",
  paymentStatus: "paymentstatus status paid paidunpaid स्थिति",
  amountPaid: "amountreceived amountpaid paidamount receivedamount received collected",
  paidOn: "paidon paiddate paymentdate dateofpayment receiptdate receivedon collectiondate datepaid भुगतानतिथि",
  clientId: "policydeskclientid",
  policyId: "policydeskpolicyid",
  paymentId: "policydeskpaymentid"
};

export const FIELDS: Record<ImportKind, Field[]> = {
  clients: ["clientName", "phone", "email", "notes", "clientId"],
  policies: [
    "clientName", "phone", "email", "insuranceType", "insurer", "policyNumber", "vehicleNumber", "signedOn", "startsOn",
    "expiresOn", "premium", "frequency", "dueDate", "lastPremiumOn", "policyStatus", "clientId", "policyId"
  ],
  payments: [
    "clientName", "phone", "policyNumber", "insuranceType", "dueDate", "amountDue", "paymentStatus", "amountPaid", "paidOn",
    "policyId", "paymentId"
  ]
};

const FIELDS_IN = (field: Field) => (Object.keys(FIELDS) as ImportKind[]).filter((kind) => FIELDS[kind].includes(field));

/** Without these columns nothing can be imported. */
export const REQUIRED: Record<ImportKind, Field[]> = {
  clients: ["clientName", "phone"],
  policies: ["clientName", "insuranceType"],
  payments: ["amountDue", "dueDate"]
};

/** The position of the column for each field. */
export type Columns = Partial<Record<Field, number>>;

export type ColumnMatch = {
  columns: Columns;
  /** Fields that several columns fit. The agent has to choose. */
  unsure: Field[];
};

const keysOf = Object.fromEntries(
  Object.entries(HEADINGS).map(([field, headings]) => [field, new Set(headings.split(" ").map(keyOf))])
) as Record<Field, Set<string>>;

/** Longer texts are no headings, and are not looked at any closer. */
const LONGEST_HEADING = 200;

/** "Premium (Rs.)*" and "PREMIUM" are the same heading. */
const headingKeys = (cell: Cell | undefined) => {
  if (typeof cell === "string" && cell.length > LONGEST_HEADING) return [];
  const text = textOf(cell);
  const keys = [keyOf(text), keyOf(text.replace(/[([][^()[\]]*[)\]]/g, ""))].filter(Boolean);
  // "Due Dt." and "Dt. of Issue".
  return [...keys, ...keys.map((key) => key.replace(/dt$/, "date").replace(/^dt(?=of)/, "date"))];
};

const fits = (field: Field, cell: Cell | undefined) => headingKeys(cell).some((key) => keysOf[field].has(key));

export function matchColumns(headings: Cell[], kind: ImportKind): ColumnMatch {
  const columns: Columns = {};
  const unsure: Field[] = [];

  for (const field of FIELDS[kind]) {
    const fitting = headings.flatMap((heading, i) => (fits(field, heading) ? [i] : []));
    if (fitting.length === 1) columns[field] = fitting[0];
    else if (fitting.length > 1) unsure.push(field);
  }

  // One column cannot be two things.
  for (const field of FIELDS[kind]) {
    const rivals = FIELDS[kind].filter((other) => columns[other] !== undefined && columns[other] === columns[field]);
    if (rivals.length > 1) rivals.forEach((rival) => (delete columns[rival], unsure.push(rival)));
  }
  return { columns, unsure };
}

/** The row with the headings: the first of the top rows that has at least two known ones. Titles often stand above it. */
export function findHeadingRow(rows: { cells: Cell[] }[]): number {
  const known = (cells: Cell[]) =>
    cells.filter((cell) => (Object.keys(HEADINGS) as Field[]).some((field) => fits(field, cell))).length;
  return Math.max(0, rows.slice(0, 15).findIndex(({ cells }) => known(cells) >= 2));
}

/**
 * What a sheet seems to be about, from its name and its headings. Null when that is not clear. `match` says which columns
 * it has for each kind: those with known headings, or also those that the network recognised.
 */
export function guessKind(sheetName: string, headings: Cell[], match = (kind: ImportKind) => matchColumns(headings, kind)): ImportKind | null {
  const byName = (["clients", "policies", "payments"] as const).find((kind) => keyOf(sheetName) === kind);
  const complete = (["payments", "policies", "clients"] as const).filter((kind) => {
    const { columns, unsure } = match(kind);
    return REQUIRED[kind].every((field) => columns[field] !== undefined || unsure.includes(field));
  });
  if (byName && complete.includes(byName)) return byName;

  const has = (field: Field) =>
    headings.some((heading) => fits(field, heading)) || FIELDS_IN(field).some((kind) => match(kind).columns[field] !== undefined);
  if (complete.includes("payments") && (has("paidOn") || has("amountPaid") || has("paymentId"))) return "payments";
  if (complete.includes("policies")) return "policies";
  if (complete.includes("clients") && !has("policyNumber")) return "clients";
  return null;
}
