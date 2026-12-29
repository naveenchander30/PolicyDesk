// Every text that this package produces, in one place, so that a translation only
// needs a second object of the same shape. "{name}" is a gap that fill() fills in.
export const TEXTS = {
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  amountHelp: "Enter an amount in rupees, like 15000 or 15,000.50.",
  error: {
    alreadyPaid: "This payment was already marked as paid.",
    savedDifferently: "This was already saved when you pressed the button before, with other details. Go back to see it.",
    notResponding: "The server is not responding. Try again in a few minutes.",
    sessionEnded: "Your session has ended. Sign in again.",
    linked: "A linked record is missing or still in use.",
    notAllowed: "One of the values is not allowed. Check the amounts and dates.",
    noAccess: "You do not have access to this record.",
    unknown: "Something went wrong. Please try again.",
    offline: "Could not reach the server. Check your connection and try again."
  },
  rosette: {
    noDueDate: "No due date",
    oneDayLate: "1 day late",
    daysLate: "{days} days late",
    dueToday: "Due today",
    due: "Due {day}",
    noYear: "No full year recorded yet, only a dot in the middle.",
    oneYear: "1 year paid, one band each.",
    years: "{years} years paid, one band each.",
    single: "One premium for the whole policy.",
    singlePaid: "One premium, paid for the whole policy.",
    noPayments: "No payments recorded.",
    closed: "The outer ring is closed: {amount} is paid.",
    open: "The open ring is {amount}, {when}.",
    noAmount: "a payment without an amount"
  },
  ribbon: {
    title: "Money due by day.",
    nothing: "Money due by day. Nothing is due.",
    late: "late",
    ahead: "coming up",
    none: "Nothing is {when}.",
    oneDay: "{amount} is {when}, due on {day}.",
    severalDays: "{amount} is {when}, due on {days} days, most of it on {day} ({most})."
  },
  payment: {
    amountMissing: "Enter the amount that is due.",
    dueDateMissing: "Enter the day it is due.",
    dateWrong: "This is not a day in the calendar.",
    receivedMissing: "Enter the amount that was received.",
    paidOnMissing: "Enter the day it was paid.",
    paidOnLater: "The day it was paid cannot be after today."
  },
  frequency: {
    monthly: "Monthly",
    quarterly: "Quarterly",
    half_yearly: "Half-yearly",
    yearly: "Yearly",
    single: "Single premium"
  },
  policy: {
    premiumMissing: "Enter the premium, so that the instalments have an amount.",
    frequencyMissing: "Choose how often the premium is paid.",
    firstDayMissing: "Enter the day the first instalment is due.",
    endBeforeStart: "The policy ends before it starts.",
    firstDayAfterEnd: "The first instalment is due after the policy ends.",
    lastDayBeforeFirst: "The last premium is due before the first one."
  },
  renewal: {
    message: "Hello {name}, your {policy} ends on {day}. Shall we renew it? Please reply, so that we can renew it in time.",
    messageEnded: "Hello {name}, your {policy} ended on {day}. If it was not renewed, please contact me soon.",
    policy: "{type} policy",
    policyWithNumber: "{type} policy {number}"
  },
  grace: {
    daysLeft: "Usually {days} days left to pay, until {day}.",
    oneDayLeft: "Usually 1 day left to pay, until {day}.",
    lastDay: "Today is usually the last day to pay.",
    over: "The usual extra time to pay ended on {day}. The policy may have lapsed. Ask the insurer.",
    none: "There is usually no extra time to pay. The policy may have lapsed on {day}. Ask the insurer.",
    unknown: "PolicyDesk does not know the extra time to pay for this policy. Look in the policy document.",
    help: "These are the usual rules in India, and no promise of cover. The policy document and the insurer decide."
  },
  commission: {
    rateWrong: "Enter a percentage from 0 to 100.",
    monthMissing: "Choose the month that was paid for.",
    dayMissing: "Enter the day the money came in.",
    dayLater: "The day the money came in cannot be after today.",
    amountMissing: "Enter the commission before TDS. Use a minus when the insurer took money back.",
    tdsWrong: "TDS cannot be below zero or more than the commission.",
    insurerMissing: "Choose the insurer.",
    missingInsurer: "The policy has no insurer.",
    missingRate: "There is no rate for this insurer.",
    missingStart: "The policy has no start date, and the first year has another rate.",
    missingOutdated: "Everything is known now. Update the commission.",
    even: "As expected",
    less: "{amount} less than expected",
    more: "{amount} more than expected"
  },
  due: {
    title: "Payments due from {from} to {until}",
    titleOverdue: "Payments due until {until}, with everything overdue",
    none: "No payment is due from {from} to {until}.",
    line: "{day}: {name}, {policy}, {amount}, {phone}",
    overdue: "{line} (overdue)",
    total: "Together {amount} in {count} payments",
    totalOne: "Together {amount} in 1 payment",
    part: "Part {part} of {parts}",
    hello: "Hello {name}, these insurance payments are due:",
    helloOne: "Hello {name}, this insurance payment is due:",
    item: "- {policy}: {amount}, due {day}",
    itemFor: "- {name}, {policy}: {amount}, due {day}",
    thanks: "If you have already paid, please tell me."
  },
  file: {
    wrongType: "PolicyDesk keeps PDF files only. Choose the PDF of the policy.",
    tooLarge: "This file is larger than 10 MB. Save it smaller, or scan fewer pages.",
    empty: "This file is empty.",
    policyGone: "This policy was deleted in the meantime, so the file was not kept."
  },
  category: { life: "Life", health: "Health", motor: "Motor", other: "Other" },
  policyStatus: { active: "Active", inactive: "Inactive" },
  paymentStatus: { paid: "Paid", pending: "Unpaid" },
  importFields: {
    clientName: "Client name",
    phone: "Phone",
    email: "Email",
    notes: "Notes",
    insuranceType: "Insurance type",
    policyNumber: "Policy number",
    insurer: "Insurer",
    vehicleNumber: "Vehicle number",
    signedOn: "Signed on",
    startsOn: "Start date",
    expiresOn: "End date",
    premium: "Premium",
    frequency: "Frequency",
    dueDate: "Due date",
    lastPremiumOn: "Last premium on",
    policyStatus: "Policy status",
    amountDue: "Amount due",
    paymentStatus: "Payment status",
    amountPaid: "Amount received",
    paidOn: "Paid on",
    clientId: "PolicyDesk client ID",
    policyId: "PolicyDesk policy ID",
    paymentId: "PolicyDesk payment ID"
  },
  import: {
    missing: "{field} is missing.",
    tooLong: "{field} is longer than {most} characters.",
    dateUnreadable: '"{text}" is not a date like 15/12/2026.',
    dateNotReal: '"{text}" is not a day in the calendar. Dates are read as day/month/year.',
    dateMonthFirst: '"{text}" has the month first. If all dates in this column do, choose "month first" for this sheet.',
    dateUnclear: '"{text}" can mean two different days, because other dates in this column have the month first. Choose the order for this sheet.',
    dateMaybeSwapped:
      "Excel shows {day} here, but other dates in this column are only text. Excel may have swapped day and month. Say for this sheet whether Excel's dates are right.",
    dateFromNumber: 'The plain number {text} was read as the date {day}.',
    dateFarAway: "{day} is too far in the past or the future.",
    amountUnreadable: '"{text}" is not an amount like 15000 or 1,50,000.',
    noResult: "{field} is a formula, and the file does not hold its result. Open the file in Excel and save it again, or enter the value.",
    numberShortened: 'The spreadsheet program shortened this number to "{text}", and the last digits are lost. Format the column as text and enter it again.',
    frequencyUnknown: '"{text}" is not a known frequency. Use monthly, quarterly, half-yearly, yearly or single.',
    statusUnknown: '"{text}" is not a known status.',
    endBeforeStart: "The policy ends before it starts.",
    paidWithoutDay: "This payment is marked as paid, but the day it was paid is missing.",
    unpaidWithDay: "This payment is not paid, but there is a day it was paid. Correct one of the two.",
    paidLater: "The day it was paid is after today.",
    receivedAssumed: "The amount received is empty, so it is taken to be the amount due.",
    paidAssumed: "The status is empty, but there is a day it was paid, so it counts as paid.",
    noDueDate: "There is no due date, so this payment never shows as overdue.",
    phoneUnusable: "WhatsApp cannot use this phone number. It is saved as written.",
    emailOdd: "This does not look like an email address. It is saved as written.",
    samePhone: "{name} has the same phone number. This becomes a separate client.",
    clientThere: "This client is already in PolicyDesk and is not changed.",
    clientInFile: "This is the same client as in row {row}.",
    clientByName: "Found by name only: {name}, {phone}.",
    clientSeveral: "There are several clients called {name}. Add the phone number.",
    clientNew: "New client",
    phoneForNew: "There is no client called {name} yet. A new one needs a phone number.",
    typeNew: 'New insurance type "{name}".',
    insurerNew: 'New insurer "{name}".',
    policyThere: "This policy is already in PolicyDesk and is not changed.",
    policyThereDiffers: "This policy is already in PolicyDesk and is not changed. Different there: {fields}.",
    policyElsewhere: "Policy {number} already belongs to {name}.",
    policyInFile: "The same policy is in row {row}.",
    policyNoNumber: "Without a policy number, PolicyDesk recognises this policy only while its details stay the same.",
    policyMissing: "Enter the policy number, so that it is clear which policy this payment belongs to.",
    policyUnknown: "There is no policy {number}. Import the policy first, or correct the number.",
    policySeveral: "Several policies fit. Add the policy number and the client.",
    policyByClient: "Found by client: the only policy of {name}.",
    paymentThere: "This payment is already in PolicyDesk and is not changed.",
    paymentThereDiffers: "This payment is already in PolicyDesk and is not changed. Different there: {fields}.",
    paymentDiffers: "There is already a payment of {amount} due on {day} for this policy.",
    paymentTwice: "This payment is in the file twice.",
    paymentInFile: "The same payment is in row {row}.",
    dependsOnRow: "This belongs to row {row}, which cannot be imported.",
    leftOut: "Left out by you."
  }
} as const;

/** Puts values into the gaps of a text. A gap without a value is a mistake in the program. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, gap: string) => {
    if (values[gap] === undefined) throw new Error(`Nothing to fill in for "${gap}".`);
    return String(values[gap]);
  });
}
