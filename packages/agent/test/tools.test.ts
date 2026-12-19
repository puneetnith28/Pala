import { describe, expect, it } from 'vitest';
import { loadAdvisories } from '../src/advisories';
import { AdvisoryLookupIn, createToolSpecs } from '../src/tools';
import { prediction, snapshot } from './fixtures';

const table = loadAdvisories();

describe('agent tools', () => {
  const tools = createToolSpecs(snapshot(), table);

  it('get_field_state reports crop, region, data source and sensor status', () => {
    expect(tools.getFieldState.run({})).toEqual({
      fieldId: 'field-1',
      siteName: 'Farrukhabad, Uttar Pradesh',
      crop: 'potato',
      region: 'Western Uttar Pradesh',
      dataSource: 'SIMULATED',
      sensorStatus: 'ok',
      lastSeenTs: '2026-12-19T16:29:00.000Z',
    });
  });

  it('get_prediction exposes the numbers, confirmed risk and reasons', () => {
    expect(tools.getPrediction.run({})).toMatchObject({ available: true, predictedMinC: 1.2, bandLowC: 0.1, confirmedRisk: 'DANGER', thresholdsVerified: false });
  });

  it('get_forecast_context reports the radiation-frost gate', () => {
    expect(tools.getForecastContext.run({})).toEqual({ radiationGate: 'radiation-like', forecastAvailable: true });
  });

  it('lookup_advisories returns cited actions for the field’s own crop and region', () => {
    const out = tools.lookupAdvisories.run({ risk: 'DANGER' });
    expect(out.count).toBe(1);
    expect(out.advisories[0]!.id).toBe('potato-smoke-light-irrigation-wup');
    expect(out.advisories[0]!.source).toMatch(/ICAR-CRIDA.*Western Uttar Pradesh/);
  });

  it('an unknown crop yields an explicit KVK fallback, never improvised advice', () => {
    const mango = createToolSpecs(snapshot({ field: { ...snapshot().field, crop: 'mango' } }), table);
    expect(mango.lookupAdvisories.run({ risk: 'DANGER' })).toEqual({ count: 0, fallback: 'ask-kvk', advisories: [] });
  });

  it('GREEN nights need no actions and no fallback', () => {
    expect(tools.lookupAdvisories.run({ risk: 'GREEN' })).toEqual({ count: 0, fallback: 'none', advisories: [] });
  });

  it('the model cannot choose another crop or region: extra input is rejected', () => {
    expect(AdvisoryLookupIn.safeParse({ risk: 'DANGER', region: 'Jharkhand' }).success).toBe(false);
    expect(AdvisoryLookupIn.safeParse({ risk: 'DANGER', crop: 'mango' }).success).toBe(false);
  });

  it('reports an unavailable prediction honestly', () => {
    const unknown = createToolSpecs(
      snapshot({ prediction: prediction({ risk: 'UNKNOWN', predictedMinC: null, bandLowC: null, bandHighC: null, minAtTs: null }), confirmedRisk: 'UNKNOWN' }),
      table,
    );
    expect(unknown.getPrediction.run({})).toMatchObject({ available: false, predictedMinC: null, confirmedRisk: 'UNKNOWN' });
  });
});
