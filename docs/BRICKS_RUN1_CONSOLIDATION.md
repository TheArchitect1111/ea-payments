# Bricks Run 1 consolidation

Base: 4623e0045b4a19893c98ed9062fc33bef79ab5bf. Static QR and Agent Manager source: fdb428b63b07a2cdae8c6f21e59a32a009e07975. Amplifi source: ceca8c085d4e2fe799fd46d23fea5a5652422f8d.

Selective integration only. QR/Agent branch diverged by 162 base-side commits and included unrelated client changes; those are deliberately excluded. Amplifi source diverged by 44 base-side commits. Shared changes to creative-studio import, simple portal text and chassis test cleanup preserve newer integrated baseline. Equivalent or superseding campaign, analytics, and publishing fixes are included. Original commercial certification branch remains isolated to its reserved storage/identity and destination. Consolidated candidate Stripe webhook rejects requests until a separately isolated hosted integration is verified. No production change or promotion is authorized.

The old 14-adapter gate remains for compatibility and is not proof of 23-module readiness. The separate 23-module inventory record is fail-closed and explicitly pending operational certification. Run 1 requires a successful build, complete regression evidence and deployment verification on the combined commit. Run 2 requires hosted two-tenant lifecycles and provider certification. Static QR is not dynamic campaign redirection. Agent Manager public launcher is not the private executor.

Run 1 CI explicitly includes the isolated Amplifi payment, draft and scheduling regression suites. The candidate also adds a fail-closed stop to the legacy promotion workflow until Run 2 supplies an independent 23-module operational verifier. This does not change the live master workflow or guarantee that Vercel auto-deploy is gated; Run 3 must verify the actual promotion controls.
