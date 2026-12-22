import '../modsOff.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
  createMwCamera, mwCamera, MW_UNITS_PER_METER, FOCAL_HEIGHT, MIN_DISTANCE, PITCH_LIMIT,
  SHOULDER_OFFSET,
} from '../../src/player/mwCamera.js';
import {
  mwViewFrame, mwViewStepOrbitInput, mwViewOrbitDelta, mwViewOrbitHeld, mwViewOrbiting,
  mwViewResetOrbit, mwViewFirstPerson, mwViewLoadPose, mwViewNewGame, ORBIT_HOLD_S,
} from '../../src/player/mwView.js';
import { fpArm } from '../../src/combat/fpArm.js';
import { getPref, setPref } from '../../src/systems/uiPrefs.js';
import { ACTIONS, PORT_ACTIONS, DEFAULT_BINDINGS, ACTION_GROUPS } from '../../src/systems/inputActions.js';

const U = MW_UNITS_PER_METER;
const near = (a, b, eps = 1e-5) => Math.abs(a - b) < eps;

function thirdCam() {
  const c = createMwCamera();
  c.wheel(-1);
  c.wheel(-10);
  assert.equal(c.mode(), 'third');
  return c;
}

test('mwCamera.eye: 360-degree orbit placement, pitch clamp, shoulder centering, and obstacle spherecast', () => {
  const feet = [10, 0, 20];
  const c = thirdCam();
  const base = c.eye({ fpEye: [10, 1.7, 20], feet, yaw: 0, pitch: 0 });
  const front = c.eye({ fpEye: [10, 1.7, 20], feet, yaw: 0, pitch: 0, orbitYaw: Math.PI });
  // yaw = 0 faces +Z, so default behind-camera is at z < 20; orbitYaw = PI puts camera in front at z > 20
  assert.ok(base.eye[2] < feet[2]);
  assert.ok(front.eye[2] > feet[2]);
  assert.ok(near(front.eye[2] - feet[2], feet[2] - base.eye[2]), 'symmetric distance in front of hero');

  // Pitch clamps to +/- PITCH_LIMIT
  const up = c.eye({ fpEye: [10, 1.7, 20], feet, yaw: 0, pitch: 0, orbitPitch: 10 });
  assert.ok(up.eye[1] < up.focal[1], 'looking straight up places camera below focal');
  const dist = up.distance;
  assert.ok(near(up.focal[1] - up.eye[1], dist * Math.sin(PITCH_LIMIT), 1e-4));

  // Shoulder centering via orbitCenter
  c.setShoulder('right');
  c.stepShoulder(1 / 60, null);
  const offShoulder = c.eye({ fpEye: [10, 1.7, 20], feet, yaw: 0, pitch: 0, orbitCenter: 0 });
  const centered = c.eye({ fpEye: [10, 1.7, 20], feet, yaw: 0, pitch: 0, orbitCenter: 1 });
  assert.ok(near(offShoulder.focal[0] - feet[0], SHOULDER_OFFSET[0] / U, 1e-4));
  assert.ok(near(centered.focal[0], feet[0], 1e-6), 'orbitCenter=1 centers focal on hero');

  // Obstacle spherecast pulls camera in along orbited ray
  const blocked = c.eye({
    fpEye: [10, 1.7, 20],
    feet,
    yaw: 0,
    pitch: 0,
    orbitYaw: Math.PI / 2,
    orbitCenter: 1,
    spherecast: () => 0.75,
  });
  assert.ok(near(blocked.distance, 0.75, 1e-6));
  assert.ok(near(blocked.eye[0], feet[0] - 0.75, 1e-4), 'orbitYaw=+PI/2 looks +X, camera pulled in along -X');
});

test('mwCamera.wheel: allowFirstPerson=false keeps camera in third person at MIN_DISTANCE', () => {
  const c = createMwCamera();
  c.wheel(-1);
  assert.equal(c.mode(), 'third');
  assert.equal(c.baseDistance(), MIN_DISTANCE);
  c.eye({ fpEye: [0, 1.7, 0], feet: [0, 0, 0], yaw: 0, pitch: 0 });
  c.wheel(1, { allowFirstPerson: false });
  assert.equal(c.mode(), 'third');
  assert.equal(c.baseDistance(), MIN_DISTANCE);
  c.wheel(1, { allowFirstPerson: true });
  assert.equal(c.mode(), 'first');
});

test('mwView orbit state machine: hybrid TogglePerspective, CameraOrbit key, ease-back, and resets', () => {
  const origTp = getPref('mwPlayerTp');
  const savedReady = fpArm.ready;
  const savedCanThird = fpArm.canThirdPerson;
  const savedSetViewMode = fpArm.setViewMode;
  const savedUpperReady = fpArm.upperBodyReady;
  const savedState = mwCamera.state();
  try {
    setPref('mwPlayerTp', '3d');
    fpArm.ready = () => true;
    fpArm.canThirdPerson = () => true;
    fpArm.setViewMode = () => true;
    fpArm.upperBodyReady = () => true;
    mwViewResetOrbit();
    mwCamera.restore({ firstPerson: true, baseDistance: 192 });

    // Press TogglePerspective in 1P -> immediately switches to 3P without entering orbit on subsequent held frames
    mwViewStepOrbitInput({ toggleHeld: true, dt: 0 });
    assert.equal(mwCamera.thirdPerson(), true);
    assert.equal(mwViewOrbitHeld(), false);
    mwViewStepOrbitInput({ toggleHeld: true, dt: 1 / 60 });
    assert.equal(mwViewOrbitHeld(), false, 'frame 2 of a 1P->3P tap must not enter orbit');
    assert.equal(mwViewOrbiting(), false);
    mwViewStepOrbitInput({ toggleHeld: false, dt: 1 / 60 });
    assert.equal(mwCamera.thirdPerson(), true, 'release after 1P->3P press does not toggle back');

    // Quick tap TogglePerspective in 3P (< ORBIT_HOLD_S) -> switches to 1P on release
    mwViewStepOrbitInput({ toggleHeld: true, dt: 0 });
    mwViewStepOrbitInput({ toggleHeld: true, dt: ORBIT_HOLD_S * 0.5 });
    assert.equal(mwViewOrbitHeld(), false);
    mwViewStepOrbitInput({ toggleHeld: false, dt: 1 / 60 });
    assert.equal(mwCamera.thirdPerson(), false, 'short tap in 3P toggles back to 1P');

    // Put back in 3P and hold TogglePerspective >= ORBIT_HOLD_S -> enters orbit, release does NOT toggle 1P
    mwCamera.restore({ firstPerson: false, baseDistance: 192 });
    mwViewStepOrbitInput({ toggleHeld: true, dt: 0 });
    mwViewStepOrbitInput({ toggleHeld: true, dt: ORBIT_HOLD_S + 0.02 });
    assert.equal(mwViewOrbitHeld(), true);
    assert.equal(mwViewOrbitDelta(Math.PI / 2, 0.2), true);
    mwViewStepOrbitInput({ toggleHeld: false, dt: 1 / 60 });
    assert.equal(mwViewOrbitHeld(), false);
    assert.equal(mwCamera.thirdPerson(), true, 'releasing after orbit keeps 3P');
    assert.equal(mwViewOrbiting(), true, 'ease-back active after release');

    // Frame updates ease-back smoothly to 0
    for (let i = 0; i < 60; i++) {
      mwViewFrame({ fpEye: [0, 1.7, 0], feet: [0, 0, 0], yaw: 0, pitch: 0, dt: 1 / 60 });
    }
    assert.equal(mwViewOrbiting(), false, 'ease-back completes to 0');

    // Dedicated CameraOrbit key engages immediately in 3P
    mwViewStepOrbitInput({ orbitKeyHeld: true, dt: 0 });
    assert.equal(mwViewOrbitHeld(), true);
    assert.equal(mwViewOrbitDelta(1.0, 0.1), true);
    const out = mwViewFrame({ fpEye: [0, 1.7, 0], feet: [0, 0, 0], yaw: 0, pitch: 0, dt: 1 / 60 });
    assert.equal(out.orbiting, true);
    assert.ok(Array.isArray(out.look) && out.look.length === 3);
    assert.ok(Math.abs(out.viewYaw - 1.0) < 1e-6);

    // Blocked state drops hold
    mwViewStepOrbitInput({ orbitKeyHeld: true, blocked: true, dt: 1 / 60 });
    assert.equal(mwViewOrbitHeld(), false);

    // Instant resets on 1P / LoadPose / NewGame
    mwViewStepOrbitInput({ orbitKeyHeld: true, dt: 0 });
    mwViewOrbitDelta(0.8, 0.1);
    mwViewFirstPerson();
    assert.equal(mwViewOrbiting(), false);

    mwCamera.restore({ firstPerson: false, baseDistance: 192 });
    mwViewStepOrbitInput({ orbitKeyHeld: true, dt: 0 });
    mwViewOrbitDelta(0.8, 0.1);
    mwViewLoadPose({ firstPerson: false, baseDistance: 192 });
    assert.equal(mwViewOrbiting(), false);

    mwViewStepOrbitInput({ orbitKeyHeld: true, dt: 0 });
    mwViewOrbitDelta(0.8, 0.1);
    mwViewNewGame(false);
    assert.equal(mwViewOrbiting(), false);
  } finally {
    mwViewResetOrbit();
    mwCamera.restore(savedState);
    fpArm.ready = savedReady;
    fpArm.canThirdPerson = savedCanThird;
    fpArm.setViewMode = savedSetViewMode;
    fpArm.upperBodyReady = savedUpperReady;
    setPref('mwPlayerTp', origTp);
  }
});

test('CameraOrbit action registration and 26-language localization', () => {
  assert.ok(ACTIONS.includes('CameraOrbit'));
  assert.ok(PORT_ACTIONS.includes('CameraOrbit'));
  assert.deepEqual(DEFAULT_BINDINGS.filter(([, a]) => a === 'CameraOrbit'), [['AltRight', 'CameraOrbit']]);
  assert.ok(ACTION_GROUPS.find((g) => g.title === 'Movement').rows.some((r) => r.action === 'CameraOrbit'));

  const locales = readdirSync(new URL('../../locales', import.meta.url));
  assert.equal(locales.length, 26);
  for (const loc of locales) {
    const csvPath = new URL(`../../locales/${loc}/Port_Strings.csv`, import.meta.url);
    assert.ok(existsSync(csvPath), `${loc} Port_Strings.csv exists`);
    const csv = readFileSync(csvPath, 'utf8');
    assert.ok(csv.includes('input.action.cameraOrbit,'), `${loc} has input.action.cameraOrbit`);
  }
});
