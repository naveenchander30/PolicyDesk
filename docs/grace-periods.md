# How long a premium can be paid late

The rules PolicyDesk starts from. The policy document decides, so an agent can set other days for a policy
(`policies.grace_days`).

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

IRDAI is the regulator of insurance in India. "The circular" is its Master Circular on Protection of Policyholders'
Interests, 2024 (Ref. IRDAI/PP&GR/CIR/MISC/117/9/2024, 5 September 2024;
[copy of the text](https://taxguru.in/wp-content/uploads/2024/09/IRDAI-Strengthens-measures-to-empower-the-Policyholders.pdf)).

- **Life:** the circular, Section 1, Part A "Life Insurance Policies", "Grace Period for payment of premium": 15 days
  from the due date for monthly instalments, 30 days for quarterly, half-yearly and annual ones, in policies that are
  not paid with a single premium. The policies of LIC say "one month but not less than 30 days" for the longer
  frequencies, so a premium can have a day more there. PolicyDesk shows 30 days, the shorter of the two.
- **Health:** the circular, Section 1, Part B "Health Insurance Policies", under the same heading: the same days. When
  the premium is paid in instalments during the policy period, cover goes on in that time. Otherwise it follows the
  terms of the policy, which is why no text in PolicyDesk speaks about cover in the grace period.
- **Motor:** cover ends with the policy. A no-claim bonus is lost when the policy
  is not renewed within 90 days, and a late renewal can need an inspection:
  <https://www.tataaig.com/disclaimers/motor>.

The table lives in one place in the code: `usualGraceDays()` in `packages/shared/src/grace.ts`.
