/** Type-only adapter contract recovered from the historical gateway. No gateway execution or network authorization is restored. */
export const INTELLIGENCE_CAPABILITIES = [
  "INTEL.WEBSITE",
  "INTEL.PROFILE",
  "INTEL.POSTS",
  "INTEL.VIDEO",
  "INTEL.COMMENTS",
  "INTEL.ENGAGEMENT",
  "INTEL.SEARCH",
  "INTEL.CHANGES",
] as const;

export type IntelligenceCapability = (typeof INTELLIGENCE_CAPABILITIES)[number];

export type IntelligenceConsumer =
  | "eva"
  | "amplifi"
  | "automated-builder"
  | "capacity-impact"
  | "proposal-engine"
  | "player-one"
  | "cpr"
  | "csap"
  | "monitoring";

export interface IntelligenceRequest {
  subjectId: string;
  consumer: IntelligenceConsumer;
  capability: IntelligenceCapability;
  target: string;
  purpose: string;
}

export interface IntelligenceObservation<T = unknown> {
  subjectId: string;
  consumer: IntelligenceConsumer;
  capability: IntelligenceCapability;
  sourceUrl: string;
  provider: string;
  collectedAt: string;
  observedAt?: string;
  payload: T;
  provenance: {
    source: "public";
    adapter: string;
  };
  retentionClass: "ephemeral" | "standard";
}

export interface IntelligenceAdapter {
  readonly id: string;
  supports(capability: IntelligenceCapability): boolean;
  collect(request: IntelligenceRequest): Promise<IntelligenceObservation[]>;
}

