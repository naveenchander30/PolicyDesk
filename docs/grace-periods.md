# How long a premium can be paid late

The usual rules that PolicyDesk starts from, looked up on 28 December 2026. They
are guidance for the agent and no promise of cover: the policy document and the
insurer decide. An agent can set other days for a policy (`policies.grace_days`).

| Kind | Paid monthly | Quarterly, half-yearly, yearly | Single premium |
|---|---|---|---|
| Life | 15 days | 30 days | no rule |
| Health | 15 days | 30 days | no rule |
| Motor | none | none | none |
| Other, or not known | no rule | no rule | no rule |

"No rule" means that PolicyDesk says it does not know, instead of showing a
number. The days count from the due date of the oldest premium that is not paid,
so a premium due on 1 December with 15 days can usually be paid up to and
including 16 December.

## Sources

- **Life:** the policyholder site of the regulator IRDAI,
  <https://www.policyholder.gov.in/web/guest/life3>: 15 days for monthly and 30
  days for yearly, half-yearly and quarterly payment, from the first unpaid
  premium. Read directly. The policies of LIC say "one month but not less than 30
  days" for the longer frequencies, so a premium can have a day more there.
  PolicyDesk shows 30 days, the shorter of the two.
- **Health:** IRDAI, Master Circular on Health Insurance Business of 29 May 2024:
  15 days for monthly and 30 days for quarterly, half-yearly and annual
  instalments. Cover goes on in that time when the premium is paid in
  instalments during the policy period. Otherwise the policy decides. The
  regulator's site refused the download, so this is from a search excerpt of the
  circular, and [Star Health](https://www.starhealth.in/health-insurance/grace-period-in-health-insurance/)
  gives the same days. Insurers differ on what is covered in between, which is
  why no text in PolicyDesk speaks about cover in the grace period.
- **Motor:** cover ends with the policy. A no-claim bonus is lost when the policy
  is not renewed within 90 days, and a late renewal can need an inspection:
  <https://www.tataaig.com/disclaimers/motor>. Read directly.

Somebody who knows the business should confirm this table before agents rely on
it. It lives in one place: `usualGraceDays()` in `packages/shared/src/grace.ts`.
