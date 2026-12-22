// The configured provider label is not connector evidence. No live operations are wired here.
const unavailable = () => ({
  status: 'unavailable' as const,
  provider: 'google-calendar',
  live: false as const,
  brick: 'calendar',
  level: 'unverified',
  reason: 'PROVIDER_BINDING_UNVERIFIED',
});

export const calendarAdapter = {
  async health() { return unavailable(); },
  async price(_input: unknown) { return unavailable(); },
  async checkout(_input: unknown) { return unavailable(); },
  async welcome(_input: unknown) { return unavailable(); },
  async attach(_target: string) { return unavailable(); },
};

export default calendarAdapter;
