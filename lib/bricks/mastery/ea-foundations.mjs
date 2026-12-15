/* Repository-grounded introductory course; no production readiness claims. */
export const eaFoundations = {
  "id": "ea-foundations",
  "revision": "20261215-1",
  "title": "EA Mastery: Portal foundations",
  "nodes": [
    {
      "id": "modules",
      "title": "What is an EA module?",
      "requires": [],
      "lesson": "The module registry defines named portal capabilities and their route segments. The training module is the existing learning area. Defining a module does not by itself prove that a tenant is admitted or that its features are ready.",
      "sources": [
        {
          "label": "lib/modules/registry.ts",
          "reference": "https://github.com/TheArchitect1111/ea-payments/blob/fd60cbf22f6b3a9d069b08e08331607749ef2540/lib/modules/registry.ts"
        }
      ],
      "questions": [
        {
          "id": "modules-baseline",
          "prompt": "What does the module registry describe?",
          "options": [
            {
              "id": "a",
              "text": "Every customer's private learning results"
            },
            {
              "id": "b",
              "text": "Named portal capabilities and their route segments"
            }
          ],
          "correct": "b"
        },
        {
          "id": "modules-practice-1",
          "prompt": "A client needs a learning area. Which existing module is relevant?",
          "options": [
            {
              "id": "a",
              "text": "Billing"
            },
            {
              "id": "b",
              "text": "Training"
            }
          ],
          "correct": "b"
        },
        {
          "id": "modules-practice-2",
          "prompt": "A route is listed in the module registry. What can you conclude?",
          "options": [
            {
              "id": "a",
              "text": "Every tenant has unrestricted access"
            },
            {
              "id": "b",
              "text": "A capability is defined; admission still needs checking"
            }
          ],
          "correct": "b"
        }
      ]
    },
    {
      "id": "access",
      "title": "Tenant access and membership",
      "requires": [
        "modules"
      ],
      "lesson": "EA's Brick guard checks portal authentication, the organization, active membership, role and module enablement. A URL alone does not authorize access. These checks are distinct from learning progress.",
      "sources": [
        {
          "label": "lib/bricks/access.ts",
          "reference": "https://github.com/TheArchitect1111/ea-payments/blob/fd60cbf22f6b3a9d069b08e08331607749ef2540/lib/bricks/access.ts"
        }
      ],
      "questions": [
        {
          "id": "access-baseline",
          "prompt": "Does possession of a portal URL authorize a learner?",
          "options": [
            {
              "id": "a",
              "text": "Yes, a URL grants all rights"
            },
            {
              "id": "b",
              "text": "No, session and tenant permissions still matter"
            }
          ],
          "correct": "b"
        },
        {
          "id": "access-practice-1",
          "prompt": "A signed-in learner requests another organization's portal. What should happen?",
          "options": [
            {
              "id": "a",
              "text": "Allow because they are signed in"
            },
            {
              "id": "b",
              "text": "Deny access unless tenant and membership checks are satisfied"
            }
          ],
          "correct": "b"
        },
        {
          "id": "access-practice-2",
          "prompt": "An active member lacks the training entitlement. What should the guard do?",
          "options": [
            {
              "id": "a",
              "text": "Allow all modules to active members"
            },
            {
              "id": "b",
              "text": "Deny the disabled module"
            }
          ],
          "correct": "b"
        }
      ]
    },
    {
      "id": "durability",
      "title": "Durable records and verification",
      "requires": [
        "access"
      ],
      "lesson": "The existing Brick persistence helper validates tenant association, writes a record and checks its saved contents. Read-back establishes that the intended record was stored, but does not by itself provide atomic concurrent updates.",
      "sources": [
        {
          "label": "lib/bricks/durable.ts",
          "reference": "https://github.com/TheArchitect1111/ea-payments/blob/fd60cbf22f6b3a9d069b08e08331607749ef2540/lib/bricks/durable.ts"
        }
      ],
      "questions": [
        {
          "id": "durability-baseline",
          "prompt": "What does durable read-back check?",
          "options": [
            {
              "id": "a",
              "text": "Whether the customer remembers the lesson"
            },
            {
              "id": "b",
              "text": "Whether the saved record matches the intended record"
            }
          ],
          "correct": "b"
        },
        {
          "id": "durability-practice-1",
          "prompt": "A write reports success but a subsequent read differs. What should the system do?",
          "options": [
            {
              "id": "a",
              "text": "Declare the progress saved"
            },
            {
              "id": "b",
              "text": "Report a persistence failure"
            }
          ],
          "correct": "b"
        },
        {
          "id": "durability-practice-2",
          "prompt": "Two simultaneous updates read the same version. What additional guarantee is needed?",
          "options": [
            {
              "id": "a",
              "text": "A longer lesson"
            },
            {
              "id": "b",
              "text": "Atomic version-checked updates"
            }
          ],
          "correct": "b"
        }
      ]
    }
  ]
};
