import { describe, expect, it } from 'vitest';
import { READING_FIXTURES, readingFixture } from '../src/fixtures';
import { AlertSchema, PredictionSchema, ReadingSchema } from '../src/types';
import { addMinutes, formatIst, formatIstClock, hoursBetween, toUtcIso } from '../src/time';

describe('ReadingSchema fixtures', () => {
  it('has ten fixtures covering valid and invalid payloads', () => {
    expect(READING_FIXTURES).toHaveLength(10);
    expect(READING_FIXTURES.some((f) => f.valid)).toBe(true);
    expect(READING_FIXTURES.some((f) => !f.valid)).toBe(true);
  });

  for (const fixture of READING_FIXTURES) {
    it(`${fixture.name} is ${fixture.valid ? 'accepted' : 'rejected'}`, () => {
      expect(ReadingSchema.safeParse(fixture.payload).success).toBe(fixture.valid);
    });
  }

  it('round-trips valid fixtures through parse and serialise unchanged', () => {
    for (const fixture of READING_FIXTURES.filter((f) => f.valid)) {
      const once = ReadingSchema.parse(fixture.payload);
      const twice = ReadingSchema.parse(JSON.parse(JSON.stringify(once)));
      expect(twice).toEqual(once);
    }
  });

  it('normalises timestamps so equivalent instants share one idempotency key', () => {
    const a = ReadingSchema.parse(readingFixture('normal-evening').payload);
    const b = ReadingSchema.parse({ ...readingFixture('normal-evening').payload, ts: '2026-12-19T12:30:00.000Z' });
    expect(a.ts).toBe('2026-12-19T12:30:00.000Z');
    expect(`${a.deviceId}#${a.ts}`).toBe(`${b.deviceId}#${b.ts}`);
  });

  it('defaults quality flags to an empty list', () => {
    expect(ReadingSchema.parse(readingFixture('missing-humidity').payload).quality).toEqual([]);
  });

  it('rejects an unknown payload version', () => {
    expect(ReadingSchema.safeParse({ ...readingFixture('normal-evening').payload, v: 2 }).success).toBe(false);
  });
});

const prediction = {
  fieldId: 'field-1',
  predictedAtTs: '2026-12-19T15:30:00Z',
  predictedMinC: 0.5,
  bandLowC: -0.8,
  bandHighC: 1.7,
  minAtTs: '2026-12-20T00:10:00Z',
  modelId: 'M3',
  risk: 'DANGER',
  reasons: ['clear sky and calm wind forecast'],
  degraded: false,
  inputsHash: 'a1b2c3d4e5f60718',
  inputs: {
    readingCount: 120,
    hoursSinceSunset: 2,
    forecastAvailable: true,
    sunsetTs: '2026-12-19T12:00:00Z',
    sunriseTs: '2026-12-20T01:40:00Z',
  },
};

describe('PredictionSchema', () => {
  it('accepts a coherent prediction and round-trips it', () => {
    const parsed = PredictionSchema.parse(prediction);
    expect(PredictionSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it('rejects a band that does not contain the point estimate', () => {
    expect(PredictionSchema.safeParse({ ...prediction, bandLowC: 1.0 }).success).toBe(false);
  });

  it('allows null numbers only for UNKNOWN risk', () => {
    const unknown = { ...prediction, risk: 'UNKNOWN', predictedMinC: null, bandLowC: null, bandHighC: null, minAtTs: null };
    expect(PredictionSchema.safeParse(unknown).success).toBe(true);
    expect(PredictionSchema.safeParse({ ...unknown, risk: 'GREEN' }).success).toBe(false);
  });
});

describe('AlertSchema', () => {
  it('defaults delivery status to pending', () => {
    const alert = AlertSchema.parse({
      fieldId: 'field-1',
      ts: '2026-12-19T15:35:00Z',
      severity: 'DANGER',
      headlineHi: 'आज रात पाला पड़ सकता है',
      bodyHi: 'हल्की सिंचाई करें।',
      headlineEn: 'Frost likely tonight',
      bodyEn: 'Give light irrigation.',
      advisoryIds: ['potato-light-irrigation-smoke-wup'],
      predictionInputsHash: 'a1b2c3d4e5f60718',
    });
    expect(alert.delivery).toBe('pending');
  });

  const base = {
    fieldId: 'field-1',
    ts: '2026-12-19T15:35:00Z',
    severity: 'DANGER',
    headlineHi: 'आज रात पाला पड़ सकता है',
    bodyHi: 'हल्की सिंचाई करें।',
    headlineEn: 'Frost likely tonight',
    bodyEn: 'Give light irrigation.',
    advisoryIds: ['potato-light-irrigation-smoke-wup'],
    predictionInputsHash: 'a1b2c3d4e5f60718',
  };

  it('loads an older record that has no delivery receipts', () => {
    const alert = AlertSchema.parse({ ...base, delivery: 'delivered', channels: { text: 'delivered', voice: 'delivered' } });
    expect(alert.receipts).toBeUndefined();
  });

  it('keeps Telegram message ids and send times', () => {
    const alert = AlertSchema.parse({
      ...base,
      delivery: 'delivered',
      receipts: {
        text: { messageId: 4, sentAt: '2026-12-19T15:35:02.000Z' },
        voice: { messageId: 5, sentAt: '2026-12-19T15:35:04.000Z', method: 'voice-mp3' },
      },
    });
    expect(alert.receipts?.text?.messageId).toBe(4);
    expect(alert.receipts?.voice).toEqual({ messageId: 5, sentAt: '2026-12-19T15:35:04.000Z', method: 'voice-mp3' });
  });

  it('rejects a malformed message id', () => {
    const bad = { ...base, receipts: { text: { messageId: -1, sentAt: '2026-12-19T15:35:02.000Z' } } };
    expect(AlertSchema.safeParse(bad).success).toBe(false);
  });

  it('keeps a known failure reason per channel and rejects an unknown one', () => {
    expect(AlertSchema.parse({ ...base, delivery: 'failed', failures: { text: 'blocked', voice: 'blocked' } }).failures).toEqual({ text: 'blocked', voice: 'blocked' });
    expect(AlertSchema.safeParse({ ...base, failures: { text: 'gremlins' } }).success).toBe(false);
  });

  it('drops a chat id or token that slipped into a receipt', () => {
    const alert = AlertSchema.parse({
      ...base,
      receipts: { text: { messageId: 4, sentAt: '2026-12-19T15:35:02.000Z', chatId: '123', token: 'x' } },
    });
    expect(alert.receipts?.text).toEqual({ messageId: 4, sentAt: '2026-12-19T15:35:02.000Z' });
  });
});

describe('time helpers', () => {
  it('renders IST (UTC+5:30) without daylight saving', () => {
    expect(formatIst('2026-12-19T18:30:00.000Z')).toBe('2026-12-20 00:00');
    expect(formatIstClock('2026-12-20T00:10:00Z')).toBe('5:40 AM');
    expect(formatIstClock('2026-12-19T06:30:00Z')).toBe('12:00 PM');
    expect(formatIstClock('2026-12-19T18:30:00Z')).toBe('12:00 AM');
  });

  it('computes hours and offsets in UTC', () => {
    expect(hoursBetween('2026-12-19T12:00:00Z', '2026-12-19T14:30:00Z')).toBe(2.5);
    expect(addMinutes('2026-12-19T23:50:00.000Z', 20)).toBe('2026-12-20T00:10:00.000Z');
  });

  it('rejects invalid timestamps', () => {
    expect(() => toUtcIso('not a date')).toThrow(RangeError);
  });
});
