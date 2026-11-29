import React, { useEffect, useState } from 'react';
import { registerRootComponent } from 'expo';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider } from '../src/ui/app-theme';
import { SaveToastProvider } from '../src/ui/save-toast';
import { CourtWorkspaceView } from '../src/components/visual-court/CourtWorkspaceView';
import { buildCourtSystemTemplates, COURT_SYSTEMS } from '../src/components/visual-court/court-library';
import { StandaloneCourtWorkspace } from '../src/components/visual-court/StandaloneCourtWorkspace';
import { useCourtReadOnlyController } from '../src/components/visual-court/useCourtReadOnlyController';
import { newCourtBoard, parseEditorImport } from '../src/core/visual-court-editor';
import { configureCourtSimulation, sampleCourtSimulation, updateCourtSimulationHandle } from '../src/core/court-simulation';
import { attackFormation } from '../src/core/court-simulation/attack-motion.js';
import defenseSnapshot from './court-defense-qa-snapshot.json';

function initialBoard(useZone4Snapshot: boolean) {
  if (useZone4Snapshot) return parseEditorImport(JSON.stringify(defenseSnapshot));
  const payload = newCourtBoard('Materiais e luz · ensaio fictício');
  payload.actors = [{id:'height-player',label:'A',role:'outside',color:'#19c87b',representation:'person',initialPosition:{x:.25,y:.65}},{id:'circle-player',label:'B',role:'outside',color:'#3b82f6',representation:'circle',initialPosition:{x:.52,y:.2}}];
  payload.timeline.steps[0].actorPositions = {'height-player':{x:.25,y:.65},'circle-player':{x:.52,y:.2}};
  payload.timeline.steps[0].visibleActorIds = ['height-player','circle-player'];
  payload.editor.drawings[payload.timeline.steps[0].id] = [
    { id:'anchor-arrow-a', kind:'arrow', points:[{x:.7,y:.35},{x:.3,y:.75}], startBallId:'anchor-ball', color:'#19c87b', size:32, rotation:0, dashed:true },
    { id:'anchor-arrow-b', kind:'arrow', points:[{x:.7,y:.35},{x:.8,y:.85}], startBallId:'anchor-ball', color:'#ffdc53', size:32, rotation:0, dashed:true },
    { id:'anchor-curve', kind:'curve', points:[{x:.7,y:.35},{x:.45,y:.35},{x:.2,y:.65}], curveMode:'through-point', startBallId:'anchor-ball', color:'#fb7185', size:32, rotation:0, dashed:false },
    { id:'anchor-ball', kind:'ball', points:[{x:.7,y:.35}], color:'#ffdc53', size:32, rotation:0, elevation:1.5 },
    { id:'ground-ball', kind:'ball', points:[{x:.38,y:.6}], color:'#ffdc53', size:32, rotation:0 },
    { id:'height-cone', kind:'cone', points:[{x:.75,y:.7}], color:'#fb923c', size:32, rotation:35 },
    { id:'height-target', kind:'target', points:[{x:.3,y:.25}], color:'#38bdf8', size:32, rotation:0 },
    { id:'height-ladder', kind:'ladder', points:[{x:.5,y:.8}], color:'#ffdc53', size:32, rotation:25 },
    { id:'hover-area', kind:'area', points:[{x:.12,y:.1},{x:.4,y:.1},{x:.12,y:.35}], color:'#fb7185', size:32, rotation:0 },
    { id:'hover-pen', kind:'pen', points:[{x:.8,y:.1},{x:.85,y:.18},{x:.9,y:.1}], color:'#a78bfa', size:32, rotation:0 },
    { id:'hover-text', kind:'text', points:[{x:.7,y:.55}], color:'#ffffff', size:32, rotation:0, text:'Anotação' },
  ];
  return payload;
}
const defenseSessionKey = 'goatleta:local-qa:defense-zone4-20261112';
function Fixture() {
  const search = typeof window === 'undefined' ? '' : window.location.search;
  const params = new URLSearchParams(search);
  const attack3d = params.has('attack3d');
  const requestedPreset = params.get('preset');
  const attackPreset = requestedPreset && ['5', 'pipe', 'bic', 'tempo-costas', 'china', 'metro', 'fundo-1'].includes(requestedPreset) ? requestedPreset : undefined;
  const defense = !attack3d && /trajectory-lateral|defense/.test(search);
  const [openRevision, setOpenRevision] = useState(0);
  const [documents] = useState(() => buildCourtSystemTemplates('fixture-local-only'));
  const [history, setHistory] = useState(() => {
    const payload = initialBoard(attack3d || defense);
    const mode = attack3d ? 'attack' : 'defense';
    let current = { payload, stepIndex: attack3d || defense ? Math.max(0, payload.timeline.steps.findIndex(step => step.simulation?.mode === mode)) : 0 };
    if (attack3d && (attackPreset || params.get('blockers') === '2')) {
      current = { ...current, payload: configureCourtSimulation(payload, current.stepIndex, {
        ...(attackPreset ? { preset: attackPreset } : {}),
        ...(params.get('blockers') === '2' ? { blockers: 2 } : {}),
      }, { resetFormation: true }) };
    } else if (attack3d) {
      const [x, , z] = attackFormation()[3];
      current = { ...current, payload: updateCourtSimulationHandle(payload, current.stepIndex, {
        kind: 'approach-start', point: { x: .5 + x / 9, y: .5 + z / 18 },
      }) };
    }
    if (defense) try {
      const saved = JSON.parse(sessionStorage.getItem(defenseSessionKey) || 'null');
      if (saved) { const payload = parseEditorImport(JSON.stringify({ format: 'goatleta-court', version: 1, payload: saved.payload })); current = { payload, stepIndex: Math.max(0, Math.min(saved.stepIndex || 0, payload.timeline.steps.length - 1)) }; }
    } catch { /* Keep the preserved formation if the local rehearsal is invalid. */ }
    return { ...current, documentId: null, past: [], future: [] };
  });
  // On this play the setter touches the ball during the attacker's first step.
  const [initialView] = useState(() => attack3d ? {
    mode: '3d' as const,
    progress: sampleCourtSimulation(history.payload, history.stepIndex, 0)?.setContact,
  } : undefined);
  useEffect(() => {
    if (defense) try { sessionStorage.setItem(defenseSessionKey, JSON.stringify({ payload: history.payload, stepIndex: history.stepIndex })); } catch { /* This fixture never writes remotely. */ }
  }, [defense, history.payload, history.stepIndex]);
  const base = useCourtReadOnlyController(history.payload);
  const snapshot = ({payload,stepIndex,documentId}) => ({payload,stepIndex,documentId});
  const editor = {...base, cls:{id:'fixture-local-only',name:'Equipe fictícia'}, documents, activeDocumentId:history.documentId, payload:history.payload, stepIndex:history.stepIndex, canUndo:history.past.length>0, canRedo:history.future.length>0,
    open:async (payload, documentId = null) => {
      const stepIndex = documentId ? 0 : Math.max(0,payload.timeline.steps.findIndex(step=>step.simulation?.mode===(attack3d ? 'attack' : 'defense')));
      setHistory(h=>({ payload, stepIndex, documentId, past:[...h.past,snapshot(h)], future:[] }));
      if (!documentId) setOpenRevision(value=>value+1);
      return true;
    },
    selectStep:(index) => setHistory(h=>({...h,stepIndex:Math.max(0,Math.min(index,h.payload.timeline.steps.length-1))})),
    commit:(update,index) => setHistory(h=>({...h,payload:update(h.payload),stepIndex:index??h.stepIndex,past:[...h.past,snapshot(h)],future:[]})),
    undo:()=>setHistory(h=>h.past.length?{...h.past[h.past.length-1],past:h.past.slice(0,-1),future:[snapshot(h),...h.future]}:h),
    redo:()=>setHistory(h=>h.future.length?{...h.future[0],past:[...h.past,snapshot(h)],future:h.future.slice(1)}:h),
  };
  return <View style={{flex:1}}><CourtWorkspaceView key={openRevision} classId="fixture-local-only" editor={editor} initialView={openRevision === 0 ? initialView : undefined} onBack={()=>{}} /></View>;
}
function StandaloneFixture() {
  const params = new URLSearchParams(window.location.search);
  const model = COURT_SYSTEMS.find(option => option.value === params.get('system'));
  return <StandaloneCourtWorkspace documentId={model?.id} initialView={params.has('3d') ? {mode:'3d'} : undefined} onBack={()=>{}} />;
}
function App() {
  const params = new URLSearchParams(window.location.search);
  // The provider-free preview uses the app's default light palette without saving a preference.
  const Theme = params.get('theme') === 'light' ? React.Fragment : AppThemeProvider;
  return <SafeAreaProvider><Theme><SaveToastProvider>
    {params.has('standalone') ? <StandaloneFixture /> : <Fixture />}
  </SaveToastProvider></Theme></SafeAreaProvider>;
}
registerRootComponent(App);
