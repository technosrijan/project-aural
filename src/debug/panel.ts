import GUI from 'lil-gui';
import { defaultTuning, mergeKnown, resetStoredTuning, saveTuningSoon, type Tuning } from '../config/tuning';

export interface PanelHooks {
  layoutChanged(): void;      // HUD, px/cm, safe area
  renderChanged(): void;      // DPR cap, FOV
  requestGyro(): Promise<string>;
  editHud(): void;
  runBenchmark(): void;
  respawn(): void;
  setOverlay(v: boolean): void;
  pxPerCmInfo(): string;
}

/**
 * Live tuning panel. Every control edits the shared tuning object in place, so
 * changes apply on the next frame, and every change is saved locally.
 * Data > Export gives the whole tuning as JSON to paste back to me.
 */
export class TuningPanel {
  readonly gui: GUI;
  private readonly io: HTMLTextAreaElement;
  private status: { msg: string } = { msg: '' };

  constructor(t: Tuning, hooks: PanelHooks) {
    const gui = new GUI({ title: 'Settings and tuning', width: 320 });
    this.gui = gui;
    gui.domElement.classList.add('panel');
    gui.onChange(() => saveTuningSoon(t));

    const actions = {
      close: () => this.hide(),
      editHud: () => { this.hide(); hooks.editHud(); },
      bench: () => { this.hide(); hooks.runBenchmark(); },
      respawn: () => { hooks.respawn(); this.hide(); },
    };
    gui.add(actions, 'close').name('Close and play');
    gui.add(actions, 'editHud').name('Edit button layout');
    gui.add(actions, 'bench').name('Run 60 s benchmark');
    gui.add(actions, 'respawn').name('Back to spawn');

    const look = gui.addFolder('Look');
    look.add(t.look, 'sensitivity', 2, 80, 0.5).name('sensitivity (deg/cm)');
    look.add(t.look, 'verticalMult', 0.3, 1.5, 0.01).name('vertical multiplier');
    look.add(t.look, 'adsMult', 0.2, 1.5, 0.01).name('aiming multiplier');
    look.add(t.look, 'curveExponent', 1, 2, 0.01).name('curve (1 = linear)');
    look.add(t.look, 'curveRefSpeed', 2, 40, 0.5).name('curve 1x speed (cm/s)');
    look.add(t.look, 'curveMinGain', 0.2, 1, 0.01).name('curve min gain');
    look.add(t.look, 'curveMaxGain', 1, 4, 0.05).name('curve max gain');
    look.add(t.look, 'invertY').name('invert vertical');
    look.add(t.look, 'mouseSens', 0.01, 0.5, 0.005).name('mouse deg/px (desktop)');

    const fire = gui.addFolder('Fire button');
    fire.add(t.fire, 'dragMult', 0.3, 2, 0.01).name('drag-to-aim multiplier');
    fire.add(t.fire, 'leftFireButton').name('left fire button').onChange(() => hooks.layoutChanged());
    fire.add(t.fire, 'sprintToFireMs', 0, 500, 5).name('sprint to fire delay (ms)');

    const joy = gui.addFolder('Joystick');
    joy.add(t.joystick, 'radius', 0.6, 3, 0.05).name('radius (cm)');
    joy.add(t.joystick, 'deadzone', 0, 0.4, 0.01);
    joy.add(t.joystick, 'follow').name('base follows thumb');
    joy.add(t.joystick, 'zoneWidth', 0.2, 0.6, 0.01).name('zone width (screen)');
    joy.add(t.joystick, 'sprintPull', 0, 1.5, 0.05).name('sprint lock pull (x radius, 0 = off)');

    const gyro = gui.addFolder('Gyro');
    const gyroActions = { allow: async () => { this.status.msg = await hooks.requestGyro(); statusCtl.updateDisplay(); } };
    gyro.add(gyroActions, 'allow').name('Allow motion access');
    const statusCtl = gyro.add(this.status, 'msg').name('status').disable();
    gyro.add(t.gyro, 'mode', ['off', 'always', 'ads']).name('mode');
    gyro.add(t.gyro, 'sensitivity', 0.1, 4, 0.05).name('sensitivity (deg/deg)');
    gyro.add(t.gyro, 'verticalMult', 0.2, 2, 0.01).name('vertical multiplier');
    gyro.add(t.gyro, 'deadzone', 0, 6, 0.1).name('deadzone (deg/s)');
    gyro.add(t.gyro, 'invertX').name('invert horizontal');
    gyro.add(t.gyro, 'invertY').name('invert vertical');
    gyro.close();

    const aa = gui.addFolder('Aim assist (slowdown only)');
    aa.add(t.aimAssist, 'enabled');
    aa.add(t.aimAssist, 'strength', 0, 0.9, 0.01);
    aa.add(t.aimAssist, 'innerScale', 0.5, 3, 0.05).name('full-strength cone (x target)');
    aa.add(t.aimAssist, 'outerScale', 1, 6, 0.05).name('fade-out cone (x target)');
    aa.add(t.aimAssist, 'maxDistance', 5, 80, 1).name('max distance (m)');
    aa.close();

    const cam = gui.addFolder('Camera');
    cam.add(t.camera, 'hfov', 70, 120, 1).name('horizontal FOV').onChange(() => hooks.renderChanged());
    cam.add(t.camera, 'adsZoom', 1, 2.5, 0.05).name('aim zoom');
    cam.close();

    const mv = gui.addFolder('Movement');
    mv.add(t.movement, 'walkSpeed', 1, 6, 0.05).name('walk speed (m/s)');
    mv.add(t.movement, 'runSpeed', 2, 9, 0.05).name('run speed (m/s)');
    mv.add(t.movement, 'sprintSpeed', 3, 10, 0.05).name('sprint speed (m/s)');
    mv.add(t.movement, 'walkZone', 0.1, 0.9, 0.01).name('walk below stick push');
    mv.add(t.movement, 'groundAccel', 5, 120, 1).name('acceleration (m/s²)');
    mv.add(t.movement, 'groundDecel', 5, 120, 1).name('stopping (m/s², lower = glide)');
    mv.add(t.movement, 'airAccel', 0, 10, 0.1).name('air control');
    mv.add(t.movement, 'gravity', 5, 40, 0.5);
    mv.add(t.movement, 'jumpSpeed', 2, 10, 0.05);
    mv.add(t.movement, 'stepHeight', 0, 0.5, 0.01);
    mv.add(t.movement, 'maxSlopeDeg', 20, 60, 1).name('max slope (deg)');
    mv.add(t.movement, 'accurateBelow', 0, 3, 0.05).name('accurate below (m/s)');
    mv.close();

    const fl = gui.addFolder('Feel');
    fl.add(t.feel, 'headBob', 0, 2, 0.05).name('head bob (0 = off)');
    fl.add(t.feel, 'landingDip', 0, 2, 0.05).name('landing dip (0 = off)');
    fl.add(t.feel, 'sprintFov', 0, 20, 0.5).name('sprint FOV widening (deg)');
    fl.add(t.feel, 'viewmodel').name('show gun');
    fl.add(t.feel, 'viewmodelFov', 35, 80, 1).name('gun FOV (vertical)');
    fl.add(t.feel, 'viewmodelSway', 0, 2, 0.05).name('gun sway (0 = off)');
    fl.add(t.feel, 'footsteps');

    const rd = gui.addFolder('Render');
    rd.add(t.render, 'dynamicResolution').name('dynamic resolution');
    rd.add(t.render, 'renderScale', 0.4, 1, 0.01).name('fixed scale (when off)');
    rd.add(t.render, 'minScale', 0.4, 1, 0.01).name('lowest scale');
    rd.add(t.render, 'maxDpr', 1, 3, 0.25).name('max pixel ratio').onChange(() => hooks.renderChanged());
    rd.add(t.render, 'msaa').name('MSAA (after reload)');
    rd.close();

    const hud = gui.addFolder('HUD');
    const pxInfo = { info: hooks.pxPerCmInfo() };
    hud.add(pxInfo, 'info').name('px per cm').disable();
    hud.add(t.device, 'pxPerCmOverride', 0, 120, 0.1).name('px/cm override (0 = auto)')
      .onChange(() => { pxInfo.info = hooks.pxPerCmInfo(); hooks.layoutChanged(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); });
    for (const id of Object.keys(t.hud)) {
      if (id === 'fireLeft') continue;
      hud.add(t.hud[id], 'visible').name(`show ${id}`).onChange(() => hooks.layoutChanged());
    }
    hud.close();

    const dbg = gui.addFolder('Debug');
    dbg.add(t.debug, 'overlay').name('show overlay').onChange((v: boolean) => hooks.setOverlay(v));
    dbg.close();

    const data = gui.addFolder('Data');
    this.io = document.createElement('textarea');
    this.io.className = 'panel-io';
    this.io.placeholder = 'Exported JSON appears here. Paste JSON here and press Import.';
    const dataActions = {
      export: async () => {
        this.io.value = JSON.stringify(t, null, 1);
        try { await navigator.clipboard.writeText(this.io.value); this.io.placeholder = 'Copied.'; } catch { /* clipboard blocked: the text is in the box */ }
        this.io.select();
      },
      import: () => {
        try {
          mergeKnown(t, JSON.parse(this.io.value));
          saveTuningSoon(t);
          gui.controllersRecursive().forEach((c) => c.updateDisplay());
          hooks.layoutChanged(); hooks.renderChanged();
          this.io.value = 'Imported.';
        } catch (e) { this.io.value = 'Could not read that JSON: ' + (e as Error).message; }
      },
      reset: () => {
        resetStoredTuning();
        mergeKnown(t, defaultTuning());
        saveTuningSoon(t);
        gui.controllersRecursive().forEach((c) => c.updateDisplay());
        hooks.layoutChanged(); hooks.renderChanged();
      },
    };
    data.add(dataActions, 'export').name('Export JSON (copies it)');
    data.add(dataActions, 'import').name('Import JSON from the box');
    data.add(dataActions, 'reset').name('Reset everything to defaults');
    (data.domElement.querySelector('.lil-children') ?? data.domElement).appendChild(this.io);

    this.hide();
  }

  get open(): boolean { return this.gui.domElement.style.display !== 'none'; }
  show(): void { this.gui.domElement.style.display = ''; }
  hide(): void { this.gui.domElement.style.display = 'none'; }
  toggle(): void { if (this.open) this.hide(); else this.show(); }
}
