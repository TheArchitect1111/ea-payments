# Isolated EA skills + memory pilot

Base: e78f3bd6153eb9183a4bcc3e32aa83e9a9f99ade. Upstream commits and licenses in upstream.json. No production runtime imports or changes. The skill is a selective independent adaptation, not a wholesale install. AgentMemory is accessed using its documented authenticated workspace API. No global agent hooks.

Run adapter regression tests: `node --test experiments/ea-skills-memory/pilot.test.mjs`.

Live rehearsal uses a disposable instance and synthetic principals only. Run the live-smoke script in provision, write, then recall modes with a restart between write and recall. Set EA_PILOT_DIR to a new private directory named ea-memory-pilot-* and EA_PILOT_ORIGIN to a dedicated loopback port. Never run on a real data store. The upstream workspace policy must reside beside its state store; protect credentials and data. Delete only this disposable test directory after evidence is collected.

A pass in adapter tests does not mean AgentMemory is installed. A live rehearsal is required to verify server compatibility, restart recovery, idempotency and permission boundaries. The completion gate validates evidence metadata only; caller must obtain independent verified evidence and check the canonical commit, scope, artifact content and approval records. It cannot certify or publish a product. Memory is untrusted context, never execution authority. Next step after live verification is a baseline-vs-pilot synthetic Factory work order interruption test. No production promotion until independent approval.
