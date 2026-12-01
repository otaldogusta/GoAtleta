import type { CourtVisualPayload } from './visual-court';
import { frameDrawings, parseEditorImport } from './visual-court-editor';
import type { CourtSimulation } from './court-simulation-model';
import { getCourtSimulation } from './court-simulation';
import { buildSimulatedReceptionRotationPreset } from './court-simulation-sequence';

export const courtShareCodePattern = /^[a-f0-9]{64}$/;
export function publishableCourt(payload: CourtVisualPayload): CourtVisualPayload {
  const parsed = parseEditorImport(JSON.stringify({ format: 'goatleta-court', version: 1, payload }));
  return { ...parsed, editor: { ...parsed.editor!, folder: '', tags: '', favorite: false, lessonLink: undefined,
    actorMeta: Object.fromEntries(Object.entries(parsed.editor!.actorMeta).map(([id, meta]) => [id, {
      team: meta.team, locked: meta.locked, ...(typeof meta.hidden === "boolean" ? { hidden: meta.hidden } : {}), simulationSupport: meta.simulationSupport,
    }])) } };
}
function openingFormation(payload: CourtVisualPayload) {
  const step = payload.timeline.steps[0];
  const simulation = getCourtSimulation(payload, 0);
  if (!simulation || simulation.mode !== 'receive' || simulation.rotation !== 0 ||
      payload.markers.length || step.highlights?.length ||
      frameDrawings(payload, 0).some(drawing => drawing.id !== simulation.ballId)) return null;

  return JSON.stringify({
    serve: [simulation.serve, simulation.seam, simulation.format, simulation.landingOverride],
    actors: simulation.actorIds.map(id => {
      const actor = payload.actors.find(item => item.id === id);
      const position = step.actorPositions[id];
      return [actor?.label, actor?.color, actor?.baseColor, position?.x, position?.y, payload.editor?.actorMeta[id]?.hidden === true];
    }),
  });
}

export function courtSharePreviewSystem(payload: CourtVisualPayload): CourtSimulation['system'] | undefined {
  const rotations = payload.timeline.steps.flatMap((step, index) =>
    step.simulation?.mode === 'defense' ? [] : [getCourtSimulation(payload, index)]);
  const system = rotations[0]?.system;
  if (!system || rotations.length !== 6 || rotations.some(rotation => rotation?.system !== system) ||
      new Set(rotations.map(rotation => rotation?.rotation)).size !== 6) return;
  const formation = openingFormation(payload);
  if (formation !== null && formation === openingFormation(buildSimulatedReceptionRotationPreset(system))) return system;
}

export function courtShareLink(id: string, code: string, previewSystem?: CourtSimulation['system']) {
  const path = previewSystem ? `/court-${previewSystem.replace('-', 'x')}.html` : '/court/shared';
  return `https://goatleta.com${path}#${new URLSearchParams({ id, code })}`;
}
export function parseCourtShareHash(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const id = params.get('id') || '', code = params.get('code') || '';
  return /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) && courtShareCodePattern.test(code) ? { id, code } : null;
}
