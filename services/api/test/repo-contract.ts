import { describe, expect, it } from 'vitest';
import type { Alert, Prediction } from '@pala/core';
import type { Repo, StoredReading } from '../src/repo/repo';

/**
 * One behavioural suite that every Repo implementation must pass, so the in-memory and
 * DynamoDB repositories cannot drift apart.
 */
export function repoContract(name: string, makeRepo: () => Promise<Repo>): void {
  const reading = (deviceId: string, ts: string, tempC = 5): StoredReading => ({
    v: 1,
    deviceId,
    ts,
    seq: 1,
    tempC,
    heightCm: 50,
    fwVersion: '1.0.0',
    source: 'sensor',
    quality: [],
    receivedAt: '2026-12-19T12:00:00.000Z',
  });

  const prediction = (fieldId: string, predictedAtTs: string, predictedMinC: number): Prediction => ({
    fieldId,
    predictedAtTs,
    predictedMinC,
    bandLowC: predictedMinC - 1,
    bandHighC: predictedMinC + 1,
    minAtTs: '2026-12-20T00:30:00.000Z',
    modelId: 'M2',
    risk: 'WATCH',
    reasons: ['test'],
    degraded: false,
    inputsHash: 'abcdef0123456789',
    inputs: { readingCount: 10, hoursSinceSunset: 2, forecastAvailable: true, sunsetTs: '2026-12-19T12:00:00.000Z', sunriseTs: '2026-12-20T01:40:00.000Z' },
  });

  const alert = (fieldId: string, ts: string): Alert => ({
    fieldId,
    ts,
    severity: 'DANGER',
    headlineHi: 'पाला',
    bodyHi: 'हल्की सिंचाई करें।',
    headlineEn: 'Frost',
    bodyEn: 'Light irrigation.',
    advisoryIds: [],
    predictionInputsHash: 'abcdef0123456789',
    delivery: 'pending',
  });

  describe(`Repo contract: ${name}`, () => {
    it('stores a reading once and reports duplicates', async () => {
      const repo = await makeRepo();
      const r = reading('dev-a', '2026-12-19T13:00:00.000Z');
      expect(await repo.putReadingIdempotent(r)).toBe(true);
      expect(await repo.putReadingIdempotent({ ...r, tempC: 99 })).toBe(false);
      const stored = await repo.latestReadings('dev-a', 10);
      expect(stored).toEqual([r]);
    });

    it('queries an inclusive window in ascending order with a limit', async () => {
      const repo = await makeRepo();
      for (const m of [5, 1, 3, 2, 4]) await repo.putReadingIdempotent(reading('dev-b', `2026-12-19T13:0${m}:00.000Z`, m));
      const window = await repo.queryReadings('dev-b', '2026-12-19T13:02:00.000Z', '2026-12-19T13:04:00.000Z', 100);
      expect(window.map((r) => r.tempC)).toEqual([2, 3, 4]);
      const limited = await repo.queryReadings('dev-b', '2026-12-19T13:00:00.000Z', '2026-12-19T13:59:00.000Z', 2);
      expect(limited.map((r) => r.tempC)).toEqual([1, 2]);
    });

    it('grants an alert claim once, so two concurrent runs cannot both send the same alert', async () => {
      const repo = await makeRepo();
      const results = await Promise.all([repo.claimAlert('field-c', '2026-12-19|alert|WATCH|2026-12-19T15:00'), repo.claimAlert('field-c', '2026-12-19|alert|WATCH|2026-12-19T15:00')]);
      expect(results.sort()).toEqual([false, true]);
      expect(await repo.claimAlert('field-c', '2026-12-19|escalation|DANGER|2026-12-19T16:00')).toBe(true);
      expect(await repo.claimAlert('field-d', '2026-12-19|alert|WATCH|2026-12-19T15:00')).toBe(true);
      expect(await repo.listAlerts('field-c', 10)).toEqual([]); // claims are not alerts
      await repo.releaseAlertClaim('field-c', '2026-12-19|alert|WATCH|2026-12-19T15:00');
      expect(await repo.claimAlert('field-c', '2026-12-19|alert|WATCH|2026-12-19T15:00')).toBe(true);
    });

    it('returns no readings for an empty window (from after to), as a daytime run before sunset asks', async () => {
      const repo = await makeRepo();
      await repo.putReadingIdempotent(reading('dev-e', '2026-12-19T13:01:00.000Z', 1));
      expect(await repo.queryReadings('dev-e', '2026-12-19T13:05:00.000Z', '2026-12-19T13:00:00.000Z', 100)).toEqual([]);
    });

    it('returns the newest N readings in ascending order and isolates devices', async () => {
      const repo = await makeRepo();
      for (const m of [1, 2, 3]) await repo.putReadingIdempotent(reading('dev-c', `2026-12-19T13:0${m}:00.000Z`, m));
      await repo.putReadingIdempotent(reading('dev-other', '2026-12-19T13:09:00.000Z', 9));
      expect((await repo.latestReadings('dev-c', 2)).map((r) => r.tempC)).toEqual([2, 3]);
      expect(await repo.latestReadings('dev-none', 5)).toEqual([]);
    });

    it('creates device metadata on first sight and moves lastSeenTs only forward', async () => {
      const repo = await makeRepo();
      const base = { deviceId: 'dev-d', fwVersion: '1.0.0', heightCm: 50, defaultFieldId: 'field-1' };
      await repo.recordDeviceSeen({ ...base, ts: '2026-12-19T14:00:00.000Z', receivedAt: '2026-12-19T14:00:01.000Z' });
      await repo.recordDeviceSeen({ ...base, ts: '2026-12-19T13:00:00.000Z', receivedAt: '2026-12-19T14:00:05.000Z' });
      expect(await repo.getDevice('dev-d')).toEqual({
        deviceId: 'dev-d',
        fieldId: 'field-1',
        heightCm: 50,
        calibrationOffsetC: 0,
        fwVersion: '1.0.0',
        lastSeenTs: '2026-12-19T14:00:00.000Z',
        lastReceivedAt: '2026-12-19T14:00:05.000Z',
      });
    });

    it('keeps a configured calibration offset and field when the device is seen again', async () => {
      const repo = await makeRepo();
      await repo.putDevice({ deviceId: 'dev-e', fieldId: 'field-9', heightCm: 30, calibrationOffsetC: -0.3 });
      await repo.recordDeviceSeen({ deviceId: 'dev-e', ts: '2026-12-19T14:00:00.000Z', receivedAt: '2026-12-19T14:00:01.000Z', fwVersion: '1.0.1', heightCm: 50, defaultFieldId: 'field-1' });
      expect(await repo.getDevice('dev-e')).toMatchObject({ fieldId: 'field-9', heightCm: 30, calibrationOffsetC: -0.3, fwVersion: '1.0.1' });
    });

    it('returns undefined for an unknown device and no prediction', async () => {
      const repo = await makeRepo();
      expect(await repo.getDevice('nobody')).toBeUndefined();
      expect(await repo.latestPrediction('field-none')).toBeUndefined();
    });

    it('returns the latest prediction for a field', async () => {
      const repo = await makeRepo();
      await repo.putPrediction(prediction('field-p', '2026-12-19T14:00:00.000Z', 3));
      await repo.putPrediction(prediction('field-p', '2026-12-19T15:00:00.000Z', 1));
      await repo.putPrediction(prediction('field-p', '2026-12-19T14:30:00.000Z', 2));
      expect((await repo.latestPrediction('field-p'))?.predictedMinC).toBe(1);
    });

    it('lists alerts newest first with a limit', async () => {
      const repo = await makeRepo();
      for (const h of [14, 16, 15]) await repo.putAlert(alert('field-a', `2026-12-19T${h}:00:00.000Z`));
      expect((await repo.listAlerts('field-a', 2)).map((a) => a.ts)).toEqual(['2026-12-19T16:00:00.000Z', '2026-12-19T15:00:00.000Z']);
    });

    it('round-trips Telegram receipts, and loads alerts stored without them', async () => {
      const repo = await makeRepo();
      const receipts = {
        text: { messageId: 4, sentAt: '2026-12-19T14:00:02.000Z' },
        voice: { messageId: 5, sentAt: '2026-12-19T14:00:04.000Z', method: 'voice-mp3' },
      };
      await repo.putAlert({ ...alert('field-r', '2026-12-19T14:00:00.000Z'), delivery: 'delivered', channels: { text: 'sent', voice: 'sent' }, receipts });
      await repo.putAlert(alert('field-r', '2026-12-19T13:00:00.000Z'));
      const [withReceipts, older] = await repo.listAlerts('field-r', 5);
      expect(withReceipts!.receipts).toEqual(receipts);
      expect(older!.receipts).toBeUndefined();
    });

    it('stores and replaces the risk tracker state per field', async () => {
      const repo = await makeRepo();
      expect(await repo.getRiskState('field-r')).toBeUndefined();
      await repo.putRiskState('field-r', { confirmed: 'WATCH', pending: 'DANGER', pendingCount: 1, evening: '2017-01-11', updatedTs: '2017-01-11T16:00:00.000Z' });
      await repo.putRiskState('field-r', { confirmed: 'DANGER', pendingCount: 0, evening: '2017-01-11', updatedTs: '2017-01-11T16:30:00.000Z' });
      expect(await repo.getRiskState('field-r')).toEqual({ confirmed: 'DANGER', pendingCount: 0, evening: '2017-01-11', updatedTs: '2017-01-11T16:30:00.000Z' });
    });

    it('does not let callers mutate stored state through returned objects', async () => {
      const repo = await makeRepo();
      await repo.putReadingIdempotent(reading('dev-f', '2026-12-19T13:00:00.000Z', 5));
      const [first] = await repo.latestReadings('dev-f', 1);
      first!.tempC = 42;
      expect((await repo.latestReadings('dev-f', 1))[0]!.tempC).toBe(5);
    });
  });
}
