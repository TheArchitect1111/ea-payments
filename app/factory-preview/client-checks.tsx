'use client';

import { useEffect } from 'react';
import { runChecks } from './run-client-checks.mjs';

export function ClientChecks({origin, deployment, commit, branch}: {
  origin: string; deployment: string; commit: string; branch: string;
}) {
  useEffect(() => {
    if (window.top === window && location.origin === origin) {
      void runChecks({origin, deployment, commit, branch});
    }
  }, [origin, deployment, commit, branch]);
  return null;
}
