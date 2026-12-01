import { courtShareLink, courtSharePreviewSystem, parseCourtShareHash, publishableCourt } from '../court-sharing';
import { newCourtBoard } from '../visual-court-editor';
import { buildSimulatedReceptionRotationPreset } from '../court-simulation-sequence';
import { configureCourtSimulation } from '../court-simulation';

const id = '11111111-1111-4111-8111-111111111111';
const code = 'ff'.repeat(32);

describe('court sharing', () => {
  it('preserves animation and simulation without publishing personal links or mutating the editor', () => {
    const source = configureCourtSimulation(newCourtBoard('Ataque'), 0, { mode: 'attack' });
    const id = source.actors[0].id;
    source.editor!.actorMeta[id] = { ...source.editor!.actorMeta[id], studentId: 'private-student' };
    source.editor!.lessonLink = { date: '2026-10-27', block: 'private', revision: 'private' };
    source.editor!.folder = 'private-folder';
    const shared = publishableCourt(source);
    expect(shared.editor!.actorMeta[id].studentId).toBeUndefined();
    expect(shared.editor!.lessonLink).toBeUndefined();
    expect(shared.editor!.folder).toBe('');
    expect(shared.timeline.steps[0].simulation).toEqual(source.timeline.steps[0].simulation);
    expect(source.editor!.actorMeta[id].studentId).toBe('private-student');
    expect(shared.actors.map(actor => actor.id)).toEqual(source.actors.map(actor => actor.id));
  });
  it.each(['5-1', '4-2', '6-2', '6-0'] as const)('uses the matching card for the %s model', (key) => {
    const system = buildSimulatedReceptionRotationPreset(key);
    expect(courtSharePreviewSystem(system)).toBe(key);
    expect(courtSharePreviewSystem(publishableCourt(system))).toBe(key);
    expect(new URL(courtShareLink(id, code, key)).pathname).toBe(`/q/${key.replace('-', 'x')}`);
  });

  it('keeps the standard link when the system opening or rotations differ', () => {
    const system = buildSimulatedReceptionRotationPreset('5-1');
    expect(courtSharePreviewSystem(newCourtBoard())).toBeUndefined();
    expect(courtSharePreviewSystem({ ...system, timeline: { steps: system.timeline.steps.slice(0, 5) } })).toBeUndefined();

    const changed = publishableCourt(system);
    const firstStep = changed.timeline.steps[0];
    const actorId = firstStep.simulation!.actorIds[0];
    firstStep.actorPositions[actorId] = { x: .5, y: .5 };
    expect(courtSharePreviewSystem(changed)).toBeUndefined();
  });

  it('keeps the access code in the fragment and rejects malformed access', () => {
    const url = new URL(courtShareLink(id, code));
    expect(url.origin).toBe('https://goatleta.com');
    expect(url.pathname).toBe('/court/shared');
    expect(url.search).toBe('');
    expect(parseCourtShareHash(url.hash)).toEqual({ id, code });
    const preview = new URL(courtShareLink(id, code, '5-1'));
    expect(preview.origin).toBe(url.origin);
    expect(preview.pathname).toBe('/q/5x1');
    expect(preview.search).toBe('');
    expect(preview.hash).toBe(url.hash);
    expect(preview.hash).toMatch(/^#[A-Za-z0-9_-]{64}$/);
    expect(preview.href.length).toBeLessThan(92);
    expect(parseCourtShareHash(`#id=${id}&code=${code}`)).toEqual({ id, code });
    expect(parseCourtShareHash(preview.hash.slice(0, -1))).toBeNull();
    expect(parseCourtShareHash(preview.hash + 'A')).toBeNull();
    expect(parseCourtShareHash('#id=bad&code=bad')).toBeNull();
  });
});
