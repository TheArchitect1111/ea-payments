import 'server-only';

export type PortalCalendarEvent = {
  id: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
};

type NylasEvent = {
  id?: string;
  title?: string;
  description?: string;
  location?: string;
  when?: {
    object?: string;
    start_time?: number;
    end_time?: number;
    date?: string;
    start_date?: string;
    end_date?: string;
  };
};

function eventToPortal(event: NylasEvent): PortalCalendarEvent | null {
  const when = event.when;
  if (!event.id || !when) return null;
  const allDay = when.object === 'date' || when.object === 'datespan';
  const start = allDay
    ? when.date || when.start_date
    : when.start_time
      ? new Date(when.start_time * 1000).toISOString()
      : undefined;
  const end = allDay
    ? when.end_date
    : when.end_time
      ? new Date(when.end_time * 1000).toISOString()
      : undefined;
  if (!start) return null;
  return {
    id: event.id,
    title: event.title?.trim() || 'Calendar event',
    start,
    end,
    allDay,
    location: event.location?.trim() || undefined,
    description: event.description?.trim() || undefined,
  };
}

export async function listPortalNylasEvents(input: {
  grantId: string;
  calendarId: string;
  start: Date;
  end: Date;
}): Promise<PortalCalendarEvent[]> {
  const apiKey = process.env.NYLAS_API_KEY?.trim();
  if (!apiKey) throw new Error('NYLAS_API_KEY is not configured.');

  const base = process.env.NYLAS_API_URI?.trim() || 'https://api.us.nylas.com';
  const url = new URL(`/v3/grants/${encodeURIComponent(input.grantId)}/events`, base);
  url.searchParams.set('calendar_id', input.calendarId);
  url.searchParams.set('start', String(Math.floor(input.start.getTime() / 1000)));
  url.searchParams.set('end', String(Math.floor(input.end.getTime() / 1000)));
  url.searchParams.set('limit', '200');

  // The provider returns at most one page per request. Never report a partial
  // calendar as complete. Bound request count and use one overall timeout.
  const maxPages = 10;
  const signal = AbortSignal.timeout(15_000);
  const seenCursors = new Set<string>();
  const events: PortalCalendarEvent[] = [];
  for (let page = 0; page < maxPages; page++) {
    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
      signal,
    });
    if (!response.ok) {
      console.error('[portal-calendar] Nylas list failed', { status: response.status });
      throw new Error('Nylas calendar request failed.');
    }
    const payload = (await response.json()) as { data?: NylasEvent[]; next_cursor?: string | null };
    if (!Array.isArray(payload.data)) throw new Error('Incomplete Nylas calendar response.');
    for (const item of payload.data) {
      const event = eventToPortal(item);
      if (!event) throw new Error('Unusable Nylas calendar event.');
      events.push(event);
    }
    const cursor = payload.next_cursor;
    if (cursor == null) return events;
    if (typeof cursor !== 'string' || !cursor.trim() || seenCursors.has(cursor))
      throw new Error('Invalid Nylas calendar pagination.');
    seenCursors.add(cursor);
    url.searchParams.set('page_token', cursor);
  }
  throw new Error('Nylas calendar result exceeds the safe page limit.');
}
