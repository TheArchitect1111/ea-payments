# Class Brick learning delivery domain

Development only. Reuses course and enrollment state from the Class Brick core. Course owners define immutable delivery and assessment policies. Active students may retrieve a prepared welcome kit, and completion certificates require every lesson and every configured assessment to pass. Only instructors with course ownership or an authorized admin may record assessment scores. Evidence IDs and certificate issuance are idempotent. Post-issuance score corrections need a reviewed process. Revoked enrollments deny certificate access. A certificate of completion is not an accredited credential.

Outstanding: wire approved curriculum and legal policy versions; separate pre-class assessments from graded completion criteria; use real authenticated membership and transaction adapter; course materials and assignments; secure evidence uploads; actual email, PDF rendering and delivery; cohort reporting; audit log and correction workflow; instructor-authorized certificate policy and assessment provenance. No email was sent, no PDF issued, no production changes. 
Run: node scripts/test-class-brick-learning-delivery.mjs.
