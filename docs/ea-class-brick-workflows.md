# Class Brick workflow foundations

Preview-only, not connected to routes or real services.

- Intake validates separate individual and institutional pathways, explicit consent, allowlisted fields, approved course identifiers and group size. Produces a draft only; persistence, retention, accessible intake UX and review queue remain to be wired.
- Commercial quote uses approved versioned offer configuration in minor currency units. No Academy price schedule is committed to this public repository. It never enables payments or finalizes a quote; discount/deposit/refund policies and trusted Stripe fulfillment remain outstanding.
- Outcomes summary separates evidence categories, period, metric, units and synthetic vs observed provenance. It does not create measurements, imply accreditation or infer causation. Authenticity of source references, report authorizations, assessments, cohort membership, certificate eligibility and PDF delivery must be verified in the integrated system.
- Optimistic transaction wrapper requires tenant-scoped reads and atomic compare-and-swap supplied by a durable trusted adapter. It is not a database implementation. Callbacks must be deterministic and free of external side effects because conflicts can replay them. Membership must be verified in the actual runtime. The synthetic adapter is used only by tests.

Run: node scripts/test-class-brick-workflows.mjs

No production migrations, checkout, legal publication or hosted tenant modifications.
