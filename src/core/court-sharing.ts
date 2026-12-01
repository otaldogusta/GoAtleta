import type { CourtVisualPayload } from './visual-court';
import { frameDrawings, parseEditorImport } from './visual-court-editor';
import type { CourtSimulation } from './court-simulation-model';
import { getCourtSimulation } from './court-simulation';
import { buildSimulatedReceptionRotationPreset } from './court-simulation-sequence';

export const courtShareCodePattern = /^[a-f0-9]{64}$/;
const courtShareIdPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const compactCourtSharePattern = /^[A-Za-z0-9_-]{64}$/;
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
  if (!courtShareIdPattern.test(id) || !courtShareCodePattern.test(code)) throw new Error('Link inválido.');
  const path = previewSystem ? `/q/${previewSystem.replace('-', 'x')}` : '/court/shared';
  // The UUID and the original 256-bit proof occupy 48 bytes together.
  const hex = id.replace(/-/g, '') + code;
  const bytes = hex.replace(/../g, byte => String.fromCharCode(Number.parseInt(byte, 16)));
  const token = btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_');
  return `https://goatleta.com${path}#${token}`;
}

export function parseCourtShareHash(hash: string) {
  const fragment = hash.replace(/^#/, '');
  if (compactCourtSharePattern.test(fragment)) {
    const bytes = atob(fragment.replace(/-/g, '+').replace(/_/g, '/'));
    const hex = Array.from(bytes, byte => byte.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    const uuid = hex.slice(0, 32);
    const id = `${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20)}`;
    return { id, code: hex.slice(32) };
  }
  const params = new URLSearchParams(fragment);
  const id = params.get('id') || '', code = params.get('code') || '';
  return courtShareIdPattern.test(id) && courtShareCodePattern.test(code) ? { id, code } : null;
}
