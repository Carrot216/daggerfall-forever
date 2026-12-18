// Zero-import leaf tracking whether the third-person camera is currently orbiting or easing back,
// allowing HUD and world-plaque surfaces to hide the reticle without importing mwView.js.
let _orbiting = false;
export const isCameraOrbiting = () => _orbiting;
export const setCameraOrbiting = (v) => {
  _orbiting = !!v;
};
