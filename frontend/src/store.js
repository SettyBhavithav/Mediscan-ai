import { create } from 'zustand'

// One small global store shared by the DOM pages and the 3D scene.
// The 3D scene reads it every frame with useStore.getState() (no re-renders).
export const useStore = create((set) => ({
  view: 'home',          // 'home' | 'liver' | 'knee' | 'about'  (drives the camera)
  scroll: 0,             // 0..1 scroll progress on the home page
  introDone: false,
  liverRisk: null,       // null = no result yet, else probability of liver disease 0..1
  kneeGrade: null,       // null | 0 Healthy | 1 Moderate | 2 Severe
  scanning: null,        // 'liver' | 'knee' | null  (organ pulses while the API works)
  hovered: null,         // organ hovered on the home page
  aiExplain: null,       // latest AI explanation { page, data } for the PDF report
  assistantContext: null, // latest result, shared with the Ask MediScan assistant

  setView: (view) => set({ view }),
  setScroll: (scroll) => set({ scroll }),
  setIntroDone: () => set({ introDone: true }),
  setLiverRisk: (liverRisk) => set({ liverRisk }),
  setKneeGrade: (kneeGrade) => set({ kneeGrade }),
  setScanning: (scanning) => set({ scanning }),
  setHovered: (hovered) => set({ hovered }),
  setAssistantContext: (assistantContext) => set({ assistantContext }),
}))

// debugging handle (development only)
if (import.meta.env.DEV) window.__store = useStore
