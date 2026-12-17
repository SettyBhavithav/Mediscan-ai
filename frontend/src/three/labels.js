import { BODY_OFFSET, KNEE_XYZ, LIVER_XYZ } from './points'

// positions are plain [x, y, z] arrays (metres), turned into vectors by LabelProjector
const v = (x, y, z) => [x, y + BODY_OFFSET, z]

// Anatomical callouts per view. Points are in atlas coordinates (metres).
// side: which side the label sits on; dy: preferred vertical offset of the label (px).
// Labels on the same side are pushed apart automatically so they never overlap.
export const LABELS = {
  home: [
    { id: 'h-liver', title: 'Liver', sub: 'Blood-panel analysis', to: '/liver', tone: 'red', side: 'right', dy: -10, pos: LIVER_XYZ },
    { id: 'h-knee', title: 'Knee joint', sub: 'X-ray grading', to: '/knee', tone: 'teal', side: 'right', dy: 10, pos: KNEE_XYZ },
  ],
  liver: [
    { id: 'l-right', title: 'Right lobe', sub: 'largest lobe', tone: 'red', side: 'left', dy: -40, pos: v(-0.105, 0.37, 0.03) },
    { id: 'l-falciform', title: 'Falciform ligament', sub: 'divides the two lobes', tone: 'red', side: 'left', dy: 70, pos: v(-0.017, 0.365, 0.112) },
    { id: 'l-left', title: 'Left lobe', sub: 'crosses the midline', tone: 'red', side: 'right', dy: -50, pos: v(0.03, 0.405, 0.07) },
  ],
  knee: [
    { id: 'k-femur', title: 'Femur', sub: 'thigh bone', tone: 'teal', side: 'left', dy: -10, pos: v(-0.13, -0.35, 0.01) },
    { id: 'k-meniscus', title: 'Joint space', sub: 'what KL grading measures', tone: 'teal', side: 'left', dy: 0, pos: v(-0.178, -0.423, -0.01) },
    { id: 'k-tibia', title: 'Tibia', sub: 'shin bone', tone: 'teal', side: 'left', dy: 20, pos: v(-0.16, -0.53, -0.02) },
    { id: 'k-patella', title: 'Patella', sub: 'kneecap', tone: 'teal', side: 'right', dy: -30, pos: v(-0.14, -0.383, 0.054) },
    { id: 'k-fibula', title: 'Fibula', sub: 'calf bone', tone: 'teal', side: 'right', dy: 30, pos: v(-0.205, -0.52, -0.066) },
  ],
}
