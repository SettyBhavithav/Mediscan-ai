// Plain coordinates (no three.js import) so the DOM labels can use them without
// pulling the 3D library into the first download.
export const BODY_OFFSET = 0.915 // the atlas body is centred on y = 0; lift it so the feet stand on the floor
export const LIVER_XYZ = [-0.038, 0.367 + BODY_OFFSET, 0.012]
export const KNEE_XYZ = [-0.138, -0.418 + BODY_OFFSET, -0.012]
