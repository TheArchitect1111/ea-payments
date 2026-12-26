# Studio-first enforcement: issue 679

Owner approval: December 26, 2026. Governance proposal: ea-operating-system PR 40.

## Scope
Require Studio-first instructions in the primary EA application repository and harden the existing Design Studio quality evaluation/API. No changes to approved client designs, tenant access, payment, production deployment, or publishing authority.

## Acceptance
- Explicit evidence for every applicable hard check; missing, invalid or nonfinite scores, generic AI output, absent originality/composition/reference evidence, invalid counts and blocked briefs must fail.
- Caller-submitted evidence is preliminary only. The existing HTTP endpoint cannot certify or authorize delivery, even when every claimed check passes.
- No approval without server-verified, artifact-bound Studio origin and independent reviewer evidence through existing Guard/commissioning controls.
- Keep plan and draft production available; preserve existing noncreative paths.
- Add regression tests covering valid claims, omitted checks, invalid inputs, low scores, direct approval attempts and live review failures.
- Verify source and targeted tests before review; do not promote or deploy. Roll back by reverting the branch commits if necessary.

## Remaining integration
The current API lacks trusted render/review persistence and the code search identified no caller of the quality route. The initial containment change is not system-wide enforcement. Inventory and wire every creative delivery path to existing server-side review/Guard records, then prove real routing and rejection of bypasses. Do not invent a parallel approval store or count caller-provided IDs as proof. Brunson Invitational remains a private, unapproved demonstration until actual Studio render and review evidence exist.
