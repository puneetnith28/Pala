import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findSite, parseSites } from '../src/sites';

const sitesJson = JSON.parse(readFileSync(fileURLToPath(new URL('../../../data/sites.json', import.meta.url)), 'utf8'));

describe('sites', () => {
  it('the committed sites file is valid with one primary potato site', () => {
    const sites = parseSites(sitesJson);
    const primary = sites.filter((s) => s.role === 'primary');
    expect(primary.map((s) => s.id)).toEqual(['farrukhabad']);
    expect(primary[0]!.crop).toBe('potato');
  });

  it('rejects files without exactly one primary or with duplicate ids', () => {
    const s = { id: 'a', name: 'A', role: 'primary', crop: 'potato', lat: 27, lon: 79, tz: 'Asia/Kolkata', fieldId: 'f', advisoryRegion: 'Western Uttar Pradesh' };
    expect(() => parseSites({ sites: [s, { ...s, id: 'b' }] })).toThrow(/primary/);
    expect(() => parseSites({ sites: [s, { ...s, role: 'secondary' }] })).toThrow(/unique/);
  });

  it('finds a site by id or explains what exists', () => {
    const sites = parseSites(sitesJson);
    expect(findSite(sites, 'agra').lat).toBe(27.18);
    expect(() => findSite(sites, 'nowhere')).toThrow(/farrukhabad/);
  });
});
