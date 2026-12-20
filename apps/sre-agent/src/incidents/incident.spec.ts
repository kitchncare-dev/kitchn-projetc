import type { NormalizedAlert } from '../ingestion/event-parser.js';
import { applyAlert, incidentId } from './incident.js';

const alert = (state: 'FIRING' | 'RESOLVED', at: string): NormalizedAlert => ({
  sourceIncidentId: '0.abc',
  state,
  project: 'kitchn-dev-515310',
  policyName: 'p',
  conditionName: 'c',
  severity: null,
  summary: null,
  resourceType: 'cloud_run_revision',
  resourceLabels: {},
  documentation: null,
  occurredAt: new Date(at),
});
const now = new Date('2026-12-19T12:00:00Z');

describe('incident', () => {
  it('donne un identifiant stable par projet et incident Monitoring', () => {
    expect(incidentId('a', '1')).toBe(incidentId('a', '1'));
    expect(incidentId('a', '1')).not.toBe(incidentId('b', '1'));
    expect(incidentId('a', '1')).toMatch(/^inc-[0-9a-f]{24}$/);
  });

  it('ouvre, résout puis rouvre', () => {
    const opened = applyAlert(null, alert('FIRING', '2026-12-19T10:00:00Z'), now);
    expect(opened.transition).toBe('opened');
    const resolved = applyAlert(opened.record, alert('RESOLVED', '2026-12-19T10:10:00Z'), now);
    expect(resolved.transition).toBe('resolved');
    expect(resolved.record.resolvedAt?.toISOString()).toBe('2026-12-19T10:10:00.000Z');
    const reopened = applyAlert(resolved.record, alert('FIRING', '2026-12-19T10:20:00Z'), now);
    expect(reopened.transition).toBe('reopened');
    expect(reopened.record).toMatchObject({ state: 'FIRING', resolvedAt: null, reopenCount: 1, eventCount: 3 });
  });

  it("ignore un événement plus ancien que le dernier connu (désordre)", () => {
    const resolved = applyAlert(null, alert('RESOLVED', '2026-12-19T10:10:00Z'), now);
    const late = applyAlert(resolved.record, alert('FIRING', '2026-12-19T10:00:00Z'), now);
    expect(late.transition).toBe('stale');
    expect(late.record.state).toBe('RESOLVED');
    expect(late.record.eventCount).toBe(2);
  });

  it('reste en observation seulement', () => {
    expect(applyAlert(null, alert('FIRING', '2026-12-19T10:00:00Z'), now).record.decision).toBe('observation_only');
  });
});
