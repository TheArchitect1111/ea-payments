# EA visual product acceptance — launch gate
Baseline e78f3bd6153eb9183a4bcc3e32aa83e9a9f99ade. Isolated branch; no publication, payment, customer records or launch authorization.

## Verified intake gaps
- OfferingIntake.tsx accepts one PNG/JPEG file, not an asset collection. Browser limit 5 MB; downscales to at most 720 pixels and targets a data URL under 25,000 characters. render.ts normalizes again to JPEG at max 720 pixels, rejects encoded artwork above 32,000 characters or normalized bytes above 21,000. All serialized order inputs limited to 48,000 bytes. Do not use this representation for production-quality photos or print.
- All catalog inputs are treated as mandatory nonempty text, including labels that explicitly say optional or if available. QR is a separate instant path. Invitations, celebration collections and presentations require a logo in the API; headshots, media kits and memory books require a photo. These requirements need alignment with catalog promises.
- No general PDF, DOCX, XLSX, multi-photo, audio or video upload in this storefront intake. Existing asset storage elsewhere in EA must be audited for reuse before introducing new storage.
- Actual customer order submit requires authenticated active owner membership and offering access in Preview. Production product page and orders API return 404. Do not represent the current workflow as publicly launched.
- proofCopies emits HTML and reduced watermarked JPG previews, not the actual PDF pages; a PDF-only visual defect may not be apparent in customer proof. Files.tsx lists PDF size rather than rendering pages. Visual approval needs exact final-format page previews.
- Factory dispatch renders order data and creates a private draft with approval required; manufactureStorefrontDraft uses structured builders for websites/portfolio/portals, while other offerings return requires-specialized-builder. Rendering does not equal completed customer functionality.

## Acceptance work order
1. Generate baseline gallery from unchanged renderOrder for all 22 catalog entries. Show real rendered files, all PDF pages, desktop/mobile HTML screenshots, source sample inputs and precise gaps. Synthetic samples only. Headshot swatch is not identity or styling verification.
2. Separate product inputs into required and optional fields; define permitted asset types and counts per offering. Reuse private authorized asset storage with original resolution, controlled derivative generation, file/type/content validation, access isolation, retention/deletion and order/project binding. No customer files in public galleries or git.
3. Prove actual selected assets and source documents reach the renderer, not merely an upload receipt. Test multi-image and document handling for appropriate offerings; never require unnecessary file types. Add secure link/reference input where applicable.
4. Correct catalog-to-renderer mismatches; prioritize missing promised deliverables, professional layout, correct dimensions and actual editable formats where advertised. No visual approval based solely on existence of files. Do not promise unverified functionality.
5. Verify a phone-first customer flow: inputs, asset upload, preview of exact output, revision request, approval, private delivery. Use synthetic tenants and existing approval controls.
6. Obtain owner's visual approval and independent functional/security review of the revised products before production release.

## Evidence
Generator: scripts/ea-visual-output-review.mts. Workflow: .github/workflows/ea-visual-output-review.yml. Baseline artifacts include raw files, screenshots, index.html and manifest. A completed render is not visual acceptance. Actual hosted delivery, paid transactions, full customer workflows and real portraits require separate evidence.

User-facing design decisions on specific product aesthetics remain open pending baseline visual review. No production changes in this audit.
