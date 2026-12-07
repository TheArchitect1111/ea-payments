import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateFactoryPrincipal} from '../lib/factory-principal-policy.mjs';
const cases = [
  [
    "allowed",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "planning"
    },
    "proposed"
  ],
  [
    "production",
    {
      "environment": "production"
    },
    "blocked"
  ],
  [
    "missing grant",
    {
      "environment": "preview"
    },
    "blocked"
  ],
  [
    "wrong project",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p2",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "planning"
    },
    "blocked"
  ],
  [
    "non-synthetic",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": false,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "planning"
    },
    "blocked"
  ],
  [
    "unknown capability",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "shell"
    },
    "blocked"
  ],
  [
    "not granted",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "production"
    },
    "blocked"
  ],
  [
    "publish",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "publishing"
    },
    "review-required"
  ],
  [
    "notify",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "notification"
    },
    "review-required"
  ],
  [
    "idle",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": null
    },
    "idle"
  ],
  [
    "failed project",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "FAILED"
      },
      "capabilityId": "planning"
    },
    "blocked"
  ],
  [
    "wrong mode",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "execute",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "DISCOVERING"
      },
      "capabilityId": "planning"
    },
    "blocked"
  ],
  [
    "unknown status",
    {
      "environment": "preview",
      "grant": {
        "principal": "factory",
        "mode": "inspect",
        "synthetic": true,
        "projectId": "p1",
        "capabilities": [
          "planning"
        ]
      },
      "context": {
        "projectId": "p1",
        "pipelineStatus": "UNKNOWN"
      },
      "capabilityId": "planning"
    },
    "blocked"
  ]
];
for (const [name,input,expected] of cases) test(name,()=>{const result=evaluateFactoryPrincipal(input);assert.equal(result.status,expected);assert.equal(result.dispatch,false);});
