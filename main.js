/* ============================================================
   Hand Gesture Application Engine
   Consolidated interactive hand gesture experience
   ============================================================ */

// ── State ──────────────────────────────────────────────────────
const state = {
  currentProject: 'air-draw',
  isReady: false,
  webcamStream: null,
  handsDetector: null,
  cameraTracker: null,
  isModalOpen: true,
  showCamera: true,
  cameraOpacity: 0.35,
  width: window.innerWidth,
  height: window.innerHeight,
  
  // MediaPipe results cache
  latestLandmarks: [],
  latestHandedness: [],
  fps: 0,
  handVelocities: 0,
  
  // Audio Engine
  audioCtx: null,
  humOsc: null,
  humGain: null,

  // Visited onboarding flags (to show once per project)
  visitedOnboarding: {
    'air-draw': true, // shown initially
    'naruto': false,
    'fire-ice': false,
    'neon-lights': false,
    'blooming': false
  }
};

// ── DOM Elements ───────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const loadingScreen = $('loading-screen');
const appEl = $('app');
const webcamEl = $('webcam');
const cameraCanvas = $('camera-canvas');
const drawingCanvas = $('drawing-canvas');
const uiCanvas = $('ui-canvas');
const cameraCtx = cameraCanvas.getContext('2d');
const drawingCtx = drawingCanvas.getContext('2d');
const uiCtx = uiCanvas.getContext('2d');
const gestureHud = $('gesture-hud');
const gestureIcon = $('gesture-icon');
const gestureLabel = $('gesture-label');
const onboardingModal = $('onboarding-modal');
const btnStart = $('btn-start');
const btnHelp = $('btn-help');
const projectSelectorContainer = $('project-selector-container');
const projectSelectorBtn = $('project-selector-btn');
const projectMenu = $('project-menu');
const cameraModeText = $('camera-mode-text');
const cameraModeIndicator = $('camera-mode-indicator');
const toolbarTitle = $('toolbar-title');

// Naruto specific videos
const nVideo = $('n');
const sVideo = $('s');

// ── Onboarding Configurations ──────────────────────────────────
const onboardingData = {
  'air-draw': {
    title: "Air Draw — Instructions",
    icon: "☝️",
    items: [
      { icon: "☝️", title: "Draw", desc: "Point index finger to draw glowing lines." },
      { icon: "✋", title: "Erase", desc: "Sweep open palm to erase drawing segments." },
      { icon: "🤏", title: "Move", desc: "Pinch index and thumb to grab & drag strokes." },
      { icon: "✊", title: "Idle", desc: "Close fist to rest without drawing." }
    ]
  },
  'naruto': {
    title: "Naruto Aura — Instructions",
    icon: "🦊",
    items: [
      { icon: "✋", title: "Rasengan", desc: "Open your RIGHT hand to charge Rasengan (blue)." },
      { icon: "✋", title: "Chidori", desc: "Open your LEFT hand to charge Chidori (lightning)." },
      { icon: "✊", title: "Idle", desc: "Close hands to power down auras." },
      { icon: "⚡", title: "Aura Follow", desc: "Auras snap to the knuckle centers of your active hands." }
    ]
  },
  'fire-ice': {
    title: "Fire & Ice — Instructions",
    icon: "🔥",
    items: [
      { icon: "✋", title: "Burst Spark", desc: "Open hands to cast elemental fire & ice particles." },
      { icon: "🤏", title: "Draw Trails", desc: "Pinch fingers to draw streams of fire & ice." },
      { icon: "⚡", title: "Lightning Mode", desc: "Toggle Mode 2 to shoot lightning from open fingertips." },
      { icon: "🔵", title: "Red & Blue", desc: "Toggle Mode 3 to emit high-energy particle rays." }
    ]
  },
  'neon-lights': {
    title: "Neon Lights — Instructions",
    icon: "💡",
    items: [
      { icon: "🖐️", title: "Neon Aura", desc: "Move hands to trace glowing neon skeletons." },
      { icon: "🤏", title: "Shockwave Zap", desc: "Pinch fingers to trigger a sonic shockwave and spark blast." },
      { icon: "⚡", title: "Electric Arc", desc: "Bring both hands close to shoot electricity between tips." },
      { icon: "🌀", title: "Mandala", desc: "Hold both hands open to spin a sacred mandala at center." }
    ]
  },
  'blooming': {
    title: "Blooming Flower — Instructions",
    icon: "🌸",
    items: [
      { icon: "🤏", title: "Grow Stems", desc: "Pinch/unpinch LEFT hand to change number of stems (1-6)." },
      { icon: "🤏", title: "Bloom Scale", desc: "Pinch/unpinch RIGHT hand to grow/shrink flowers (0.2-1.5)." },
      { icon: "🌸", title: "Flower Types", desc: "Select Default, Rose, or Sunflower in the controls panel." },
      { icon: "⌨️", title: "Shortcuts", desc: "Press D, R, or S keys to quickly switch species." }
    ]
  }
};

// ── Audio Engine (Subtle cues & Synthesizers) ─────────────────
function getAudioCtx() {
  if (!state.audioCtx) {
    state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (state.audioCtx.state === 'suspended') {
    state.audioCtx.resume();
  }
  return state.audioCtx;
}

function playTone(freq, duration, type = 'sine', volume = 0.06) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) { /* audio blocked */ }
}

function playModeSwitch() { playTone(980, 0.08, 'sine', 0.04); }

// Neon Lights Hum/Zap Synth
function initNeonAudio() {
  try {
    const ctx = getAudioCtx();
    if (state.humOsc) return; // already initialized
    state.humOsc = ctx.createOscillator();
    state.humGain = ctx.createGain();
    state.humOsc.type = 'sine';
    state.humOsc.frequency.value = 100;
    state.humGain.gain.value = 0; // muted by default
    state.humOsc.connect(state.humGain);
    state.humGain.connect(ctx.destination);
    state.humOsc.start();
  } catch(e) { console.error("Neon Audio init failed", e); }
}

function stopNeonAudio() {
  if (state.humGain) {
    state.humGain.gain.setTargetAtTime(0, state.audioCtx?.currentTime || 0, 0.05);
  }
}

function updateNeonHum(activeHandsCount, leftHand, rightHand) {
  if (!state.humGain || !state.humOsc || activeHandsCount < 2 || !leftHand || !rightHand) {
    if (state.humGain) state.humGain.gain.setTargetAtTime(0, state.audioCtx?.currentTime || 0, 0.1);
    return;
  }
  try {
    const ctx = getAudioCtx();
    const dx = leftHand[8].x - rightHand[8].x;
    const dy = leftHand[8].y - rightHand[8].y;
    const dist = Math.hypot(dx, dy);

    // The closer the hands, the higher pitch and volume
    const targetFreq = 100 + (1 - Math.min(dist, 0.8)) * 320;
    const targetVolume = 0.03 + (1 - Math.min(dist, 0.8)) * 0.15;

    state.humOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.1);
    state.humGain.gain.setTargetAtTime(targetVolume, ctx.currentTime, 0.1);
  } catch(e) {}
}

function triggerNeonZap() {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.12);
    
    gainNode.gain.setValueAtTime(0.4, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  } catch(e) {}
}

// ── Helpers ────────────────────────────────────────────────────
function getLandmarkPos(landmark) {
  return {
    x: (1 - landmark.x) * state.width,
    y: landmark.y * state.height
  };
}

function getHandLabel(handedness, index) {
  if (!handedness) return index === 0 ? "Left" : "Right";
  if (typeof handedness.label === "string") return handedness.label;
  const cat = handedness[0] || handedness.classification?.[0] || handedness.categories?.[0];
  return cat?.label || cat?.categoryName || (index === 0 ? "Left" : "Right");
}

function getDist(p1, p2) {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y);
}

// ============================================================
//  PROJECT IMPLEMENTATIONS
// ============================================================

// ──────────────────────────────────────────────────────────────
// 1. AIR DRAW PROJECT
// ──────────────────────────────────────────────────────────────
const AirDrawProject = {
  strokes: [],
  currentStroke: null,
  activeColor: '#00f0ff',
  thickness: 6,
  glowIntensity: 60,
  currentGesture: 'idle',
  previousGesture: 'none',
  gestureStableFrames: 0,
  gestureStartTime: 0,
  smoothPos: { x: 0, y: 0 },
  smoothFactor: 0.35,
  eraserRadius: 28,
  particles: [],

  init() {
    this.syncControls();
  },

  destroy() {
    this.currentStroke = null;
    this.particles = [];
  },

  syncControls() {
    // Sync slider DOM readouts
    $('thickness-slider').value = this.thickness;
    $('thickness-value').textContent = `${this.thickness}px`;
    $('glow-slider').value = this.glowIntensity;
    $('glow-value').textContent = `${this.glowIntensity}%`;
    
    // Activate currentSwatch
    document.querySelectorAll('.color-swatch').forEach(swatch => {
      swatch.classList.toggle('active', swatch.dataset.color === this.activeColor);
    });
  },

  detectGesture(landmarks) {
    if (!landmarks || landmarks.length === 0) return 'none';
    const lm = landmarks;
    const thumbTip = lm[4];
    const thumbIP = lm[3];
    const indexTip = lm[8];
    const indexPIP = lm[6];
    const middleTip = lm[12];
    const middlePIP = lm[10];
    const ringTip = lm[16];
    const ringPIP = lm[14];
    const pinkyTip = lm[20];
    const pinkyPIP = lm[18];

    const indexUp = indexTip.y < indexPIP.y - 0.02;
    const middleDown = middleTip.y > middlePIP.y;
    const ringDown = ringTip.y > ringPIP.y;
    const pinkyDown = pinkyTip.y > pinkyPIP.y;

    const middleUp = middleTip.y < middlePIP.y;
    const ringUp = ringTip.y < ringPIP.y;
    const pinkyUp = pinkyTip.y < pinkyPIP.y;
    const thumbOut = Math.abs(thumbTip.x - thumbIP.x) > 0.03 || thumbTip.y < thumbIP.y;

    const pinchDist = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y);
    const isPinching = pinchDist < 0.06;

    if (isPinching && !middleUp && !ringUp && !pinkyUp) return 'pinch';
    if (indexUp && middleUp && ringUp && pinkyUp && thumbOut) return 'open_palm';
    if (indexUp && middleDown && ringDown && pinkyDown) return 'index_finger';
    if (!indexUp && !middleUp && !ringUp && !pinkyUp) return 'fist';
    return 'idle';
  },

  stabilizeGesture(rawGesture) {
    if (rawGesture === this.currentGesture) {
      this.previousGesture = rawGesture;
      this.gestureStableFrames = 0;
      return this.currentGesture;
    }
    if (rawGesture === this.previousGesture) {
      this.gestureStableFrames++;
    } else {
      this.previousGesture = rawGesture;
      this.gestureStableFrames = 1;
    }
    const threshold = rawGesture === 'pinch' ? 3 : 4;
    if (this.gestureStableFrames >= threshold) {
      const oldGesture = this.currentGesture;
      this.currentGesture = rawGesture;
      this.gestureStableFrames = 0;
      this.gestureStartTime = Date.now();
      
      this.onGestureChange(oldGesture, rawGesture);
    }
    return this.currentGesture;
  },

  onGestureChange(from, to) {
    if (to === 'index_finger') playTone(880, 0.08, 'sine', 0.04);
    else if (to === 'open_palm') playTone(1200, 0.05, 'sine', 0.03);
    else if (to === 'pinch') playTone(660, 0.1, 'sine', 0.05);
    else if (from === 'index_finger') playTone(440, 0.1, 'sine', 0.03);

    // End current stroke
    if (from === 'index_finger' && this.currentStroke) {
      if (this.currentStroke.points.length > 1) {
        this.strokes.push({ ...this.currentStroke });
      }
      this.currentStroke = null;
    }

    // End grab
    if (from === 'pinch') {
      this.isGrabbing = false;
      this.nearestStrokeIdx = -1;
      this.redrawDrawingCanvas();
    }

    // Update HUD
    const hudMap = {
      'index_finger': { icon: '☝️', label: 'Drawing', cls: 'drawing' },
      'open_palm':    { icon: '✋', label: 'Erasing', cls: 'erasing' },
      'pinch':        { icon: '🤏', label: 'Grab', cls: 'grabbing' },
      'fist':         { icon: '✊', label: 'Idle', cls: '' },
      'idle':         { icon: '🖐️', label: 'Ready', cls: '' },
      'none':         { icon: '👋', label: 'Show hand', cls: '' }
    };
    const info = hudMap[to] || hudMap['idle'];
    gestureIcon.textContent = info.icon;
    gestureLabel.textContent = info.label;
    gestureHud.className = info.cls;
  },

  update(landmarksList, handednessList) {
    if (!landmarksList.length) {
      if (this.currentGesture !== 'none') {
        this.onGestureChange(this.currentGesture, 'none');
        this.currentGesture = 'none';
      }
      if (this.currentStroke) {
        if (this.currentStroke.points.length > 1) this.strokes.push({ ...this.currentStroke });
        this.currentStroke = null;
        this.redrawDrawingCanvas();
      }
      return;
    }

    const landmarks = landmarksList[0];
    const rawGesture = this.detectGesture(landmarks);
    const gesture = this.stabilizeGesture(rawGesture);

    if (state.isModalOpen) return;

    if (gesture === 'index_finger') {
      const pos = this.smoothPosition(getLandmarkPos(landmarks[8]));
      if (Date.now() - this.gestureStartTime > 300) {
        if (!this.currentStroke) {
          this.currentStroke = {
            points: [pos],
            color: this.activeColor,
            thickness: this.thickness,
            glow: this.glowIntensity
          };
        } else {
          this.currentStroke.points.push(pos);
        }
        this.emitParticles(pos.x, pos.y, this.activeColor);
        this.redrawDrawingCanvas();
      }
    } else if (gesture === 'open_palm') {
      // Erasing logic
      const wrist = landmarks[0];
      const middleMCP = landmarks[9];
      const palmCenter = {
        x: (1 - (wrist.x + middleMCP.x) / 2) * state.width,
        y: ((wrist.y + middleMCP.y) / 2) * state.height
      };
      
      let erased = false;
      const newStrokes = [];
      for (const stroke of this.strokes) {
        const segments = [];
        let currentSegment = [];
        for (const p of stroke.points) {
          const dist = Math.hypot(p.x - palmCenter.x, p.y - palmCenter.y);
          if (dist >= this.eraserRadius) {
            currentSegment.push(p);
          } else {
            erased = true;
            if (currentSegment.length >= 2) segments.push(currentSegment);
            currentSegment = [];
          }
        }
        if (currentSegment.length >= 2) segments.push(currentSegment);

        for (const seg of segments) {
          newStrokes.push({ ...stroke, points: seg });
        }
      }
      this.strokes = newStrokes;
      if (erased) playTone(200, 0.06, 'triangle', 0.03);
      this.redrawDrawingCanvas();

      // Draw eraser indicator
      uiCtx.beginPath();
      uiCtx.arc(palmCenter.x, palmCenter.y, this.eraserRadius, 0, Math.PI * 2);
      uiCtx.strokeStyle = 'rgba(255, 45, 107, 0.5)';
      uiCtx.lineWidth = 1.5;
      uiCtx.setLineDash([5, 5]);
      uiCtx.stroke();
      uiCtx.setLineDash([]);
      uiCtx.fillStyle = 'rgba(255, 45, 107, 0.05)';
      uiCtx.fill();

    } else if (gesture === 'pinch') {
      // Grab and drag logic
      const thumbTip = landmarks[4];
      const indexTip = landmarks[8];
      const pinchPos = {
        x: (1 - (thumbTip.x + indexTip.x) / 2) * state.width,
        y: ((thumbTip.y + indexTip.y) / 2) * state.height
      };

      if (!this.isGrabbing) {
        this.isGrabbing = true;
        this.grabStartPos = { ...pinchPos };
        this.grabOffset = { x: 0, y: 0 };
        this.nearestStrokeIdx = this.findNearestStroke(pinchPos);
      } else {
        const dx = pinchPos.x - this.grabStartPos.x;
        const dy = pinchPos.y - this.grabStartPos.y;
        
        if (this.nearestStrokeIdx >= 0 && this.nearestStrokeIdx < this.strokes.length) {
          const stroke = this.strokes[this.nearestStrokeIdx];
          const deltaDx = dx - this.grabOffset.x;
          const deltaDy = dy - this.grabOffset.y;

          for (const p of stroke.points) {
            p.x += deltaDx;
            p.y += deltaDy;
          }
          this.grabOffset = { x: dx, y: dy };
          this.redrawDrawingCanvas();
        }
      }

      // Draw grab visuals
      uiCtx.beginPath();
      uiCtx.arc(pinchPos.x, pinchPos.y, 18, 0, Math.PI * 2);
      uiCtx.strokeStyle = 'rgba(255, 215, 0, 0.7)';
      uiCtx.lineWidth = 2;
      uiCtx.stroke();
      uiCtx.fillStyle = 'rgba(255, 215, 0, 0.1)';
      uiCtx.fill();

      if (this.nearestStrokeIdx >= 0 && this.nearestStrokeIdx < this.strokes.length) {
        const stroke = this.strokes[this.nearestStrokeIdx];
        uiCtx.save();
        uiCtx.beginPath();
        uiCtx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length; i++) {
          uiCtx.lineTo(stroke.points[i].x, stroke.points[i].y);
        }
        uiCtx.strokeStyle = 'rgba(255, 215, 0, 0.3)';
        uiCtx.lineWidth = stroke.thickness + 12;
        uiCtx.lineCap = 'round';
        uiCtx.lineJoin = 'round';
        uiCtx.setLineDash([8, 8]);
        uiCtx.stroke();
        uiCtx.restore();
      }
    }
  },

  draw(ctx) {
    if (this.currentGesture === 'index_finger' && state.latestLandmarks.length > 0) {
      const pos = getLandmarkPos(state.latestLandmarks[0][8]);
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, this.thickness / 2 + 6, 0, Math.PI * 2);
      ctx.strokeStyle = this.activeColor;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.5;
      ctx.shadowColor = this.activeColor;
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = this.activeColor;
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.restore();
    }
    this.updateAndDrawParticles(ctx);
  },

  smoothPosition(rawPos) {
    this.smoothPos.x += (rawPos.x - this.smoothPos.x) * this.smoothFactor;
    this.smoothPos.y += (rawPos.y - this.smoothPos.y) * this.smoothFactor;
    return { x: this.smoothPos.x, y: this.smoothPos.y };
  },

  findNearestStroke(pos) {
    let minDist = Infinity;
    let nearestIdx = -1;
    for (let i = 0; i < this.strokes.length; i++) {
      for (const p of this.strokes[i].points) {
        const d = Math.hypot(p.x - pos.x, p.y - pos.y);
        if (d < minDist) {
          minDist = d;
          nearestIdx = i;
        }
      }
    }
    return minDist < 80 ? nearestIdx : -1;
  },

  redrawDrawingCanvas() {
    drawingCtx.clearRect(0, 0, state.width, state.height);
    for (const stroke of this.strokes) {
      this.drawGlowStroke(drawingCtx, stroke);
    }
    if (this.currentStroke && this.currentStroke.points.length > 1) {
      this.drawGlowStroke(drawingCtx, this.currentStroke);
    }
  },

  drawGlowStroke(ctx, stroke) {
    if (!stroke || stroke.points.length < 2) return;
    const pts = stroke.points;
    const color = stroke.color;
    const width = stroke.thickness;
    const glowMult = stroke.glow / 100;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Glow Passes
    if (glowMult > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 35 * glowMult;
      ctx.strokeStyle = color;
      
      // Outer
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        const mx = (pts[i-1].x + pts[i].x) / 2;
        const my = (pts[i-1].y + pts[i].y) / 2;
        ctx.quadraticCurveTo(pts[i-1].x, pts[i-1].y, mx, my);
      }
      ctx.lineTo(pts[pts.length-1].x, pts[pts.length-1].y);
      ctx.lineWidth = width * 3;
      ctx.globalAlpha = 0.1 * glowMult;
      ctx.stroke();

      // Mid
      ctx.lineWidth = width * 1.6;
      ctx.globalAlpha = 0.35 * glowMult;
      ctx.shadowBlur = 15 * glowMult;
      ctx.stroke();
    }

    // Core
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i-1].x + pts[i].x) / 2;
      const my = (pts[i-1].y + pts[i].y) / 2;
      ctx.quadraticCurveTo(pts[i-1].x, pts[i-1].y, mx, my);
    }
    ctx.lineTo(pts[pts.length-1].x, pts[pts.length-1].y);
    ctx.strokeStyle = this.lightenColor(color, 0.5);
    ctx.lineWidth = width;
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 6 * glowMult;
    ctx.stroke();

    ctx.restore();
  },

  lightenColor(hex, amount) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const nr = Math.min(255, Math.round(r + (255 - r) * amount));
    const ng = Math.min(255, Math.round(g + (255 - g) * amount));
    const nb = Math.min(255, Math.round(b + (255 - b) * amount));
    return `rgb(${nr}, ${ng}, ${nb})`;
  },

  emitParticles(x, y, color) {
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 3,
        vy: (Math.random() - 0.5) * 3,
        life: 1,
        decay: 0.02 + Math.random() * 0.03,
        size: 2 + Math.random() * 3,
        color
      });
    }
  },

  updateAndDrawParticles(ctx) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      p.size *= 0.97;

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.life * 0.7;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
};

// ──────────────────────────────────────────────────────────────
// 2. NARUTO PROJECT
// ──────────────────────────────────────────────────────────────
const NarutoProject = {
  pwr: [0, 0],
  wasOpen: [false, false],

  init() {
    nVideo.style.display = 'none';
    sVideo.style.display = 'none';
    this.pwr = [0, 0];
    this.wasOpen = [false, false];
  },

  destroy() {
    nVideo.style.display = 'none';
    sVideo.style.display = 'none';
    nVideo.pause();
    sVideo.pause();
  },

  checkOpen(pts) {
    let count = 0;
    const wrist = pts[0];
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    for (let i = 0; i < tips.length; i++) {
      const tip = pts[tips[i]];
      const pip = pts[pips[i]];
      if (Math.hypot(tip.x - wrist.x, tip.y - wrist.y) > Math.hypot(pip.x - wrist.x, pip.y - wrist.y)) count++;
    }
    return count >= 3;
  },

  update(landmarksList, handednessList) {
    let fL = false;
    let fR = false;

    nVideo.style.display = 'none';
    sVideo.style.display = 'none';

    landmarksList.forEach((pts, i) => {
      const label = getHandLabel(handednessList[i], i);
      const isR = label === 'Right';
      const idx = isR ? 1 : 0;

      const open = this.checkOpen(pts);
      this.pwr[idx] += open ? 0.05 : -0.15;
      this.pwr[idx] = Math.max(0, Math.min(1, this.pwr[idx]));

      if (open && !this.wasOpen[idx]) {
        const vid = isR ? nVideo : sVideo;
        vid.currentTime = 0;
        try { vid.play(); } catch(e){}
      }
      this.wasOpen[idx] = open;

      const wrist = pts[0];
      const knk = pts[9];

      if (this.pwr[idx] > 0.01) {
        if (isR) {
          fR = true;
          const dx = knk.x - wrist.x;
          const dy = knk.y - wrist.y;
          const tx = knk.x + (dx * 0.8);
          const ty = knk.y + (dy * 0.8);
          nVideo.style.left = `${(1 - tx) * window.innerWidth}px`;
          nVideo.style.top = `${(ty * window.innerHeight) - 120}px`;
          nVideo.style.display = 'block';
          nVideo.style.opacity = this.pwr[idx];
        } else {
          fL = true;
          const tx = (wrist.x + knk.x) / 2;
          const ty = (wrist.y + knk.y) / 2;
          sVideo.style.left = `${(1 - tx) * window.innerWidth}px`;
          sVideo.style.top = `${ty * window.innerHeight}px`;
          sVideo.style.display = 'block';
          sVideo.style.opacity = this.pwr[idx];
        }
      }

      // Draw custom Naruto glows for skeletons
      uiCtx.save();
      uiCtx.translate(state.width, 0);
      uiCtx.scale(-1, 1);
      uiCtx.shadowBlur = 15;
      uiCtx.shadowColor = isR ? '#00f0ff' : '#a000ff';
      drawConnectors(uiCtx, pts, HAND_CONNECTIONS, {color: isR ? '#00d4ff' : '#b400ff', lineWidth: 3.5});
      drawLandmarks(uiCtx, pts, {color: '#ffffff', lineWidth: 1.5, radius: 2.5});
      uiCtx.restore();
    });

    if (!fL) {
      this.pwr[0] = Math.max(0, this.pwr[0] - 0.15);
      if (this.pwr[0] > 0.01) { sVideo.style.display = 'block'; sVideo.style.opacity = this.pwr[0]; }
      this.wasOpen[0] = false;
    }
    if (!fR) {
      this.pwr[1] = Math.max(0, this.pwr[1] - 0.15);
      if (this.pwr[1] > 0.01) { nVideo.style.display = 'block'; nVideo.style.opacity = this.pwr[1]; }
      this.wasOpen[1] = false;
    }
  },

  draw(ctx) {
    // Drawn via HTML video styling
  }
};

// ──────────────────────────────────────────────────────────────
// 3. FIRE & ICE PROJECT
// ──────────────────────────────────────────────────────────────
const FireIceProject = {
  particles: [],
  lightningBolts: [],
  currentPower: 'fire_ice',
  lightningIntensity: 0,
  handIntensities: [0, 0],
  handSurges: [0, 0],
  lastHandOpenState: [false, false],
  startTime: null,

  init() {
    this.particles = [];
    this.lightningBolts = [];
    this.lightningIntensity = 0;
    this.handIntensities = [0, 0];
    this.handSurges = [0, 0];
    this.lastHandOpenState = [false, false];
    this.startTime = Date.now();
    this.syncControls();
  },

  destroy() {
    this.particles = [];
    this.lightningBolts = [];
  },

  syncControls() {
    document.querySelectorAll('#fire-ice-modes button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === this.currentPower);
    });
  },

  isHandOpen(landmarks) {
    let open = 0;
    const wrist = landmarks[0];
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    for (let i = 0; i < tips.length; i++) {
      const tip = landmarks[tips[i]];
      const pip = landmarks[pips[i]];
      const dTip = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
      const dPip = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
      if (dTip > dPip) open++;
    }
    return open >= 3;
  },

  isPinching(landmarks) {
    const thumb = landmarks[4];
    const index = landmarks[8];
    const dist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
    return dist < 0.05;
  },

  spawnFire(x, y, isDrawing = false) {
    if (!isDrawing && Math.random() > this.handIntensities[0]) return;
    let count = isDrawing ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        y: y + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        vx: isDrawing ? 0 : (Math.random() - 0.5) * 4,
        vy: isDrawing ? 0 : ((Math.random() * -10) - 4) - (this.handSurges[0] * 20),
        life: 1.0,
        decay: isDrawing ? 0.0055 : 0.06,
        size: isDrawing ? (Math.random() * 20 + 20) : (Math.random() * 22 + 8),
        type: 'fire'
      });
    }
  },

  spawnIce(x, y, isDrawing = false) {
    if (!isDrawing && Math.random() > this.handIntensities[1]) return;
    let count = isDrawing ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        y: y + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        vx: isDrawing ? 0 : (Math.random() - 0.5) * 4,
        vy: isDrawing ? 0 : ((Math.random() * -5) - 2) - (this.handSurges[1] * 15),
        life: 1.0,
        decay: isDrawing ? 0.0055 : 0.06,
        size: isDrawing ? (Math.random() * 20 + 20) : (Math.random() * 20 + 5),
        type: 'ice'
      });
    }
  },

  spawnRed(x, y, isDrawing = false) {
    if (!isDrawing && Math.random() > this.handIntensities[0]) return;
    let count = isDrawing ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        y: y + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        vx: isDrawing ? 0 : (Math.random() - 0.5) * 4,
        vy: isDrawing ? 0 : ((Math.random() * -10) - 4) - (this.handSurges[0] * 20),
        life: 1.0,
        decay: isDrawing ? 0.0055 : 0.06,
        size: isDrawing ? (Math.random() * 20 + 20) : (Math.random() * 22 + 8),
        type: 'red'
      });
    }
  },

  spawnBlue(x, y, isDrawing = false) {
    if (!isDrawing && Math.random() > this.handIntensities[1]) return;
    let count = isDrawing ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        y: y + (Math.random() - 0.5) * (isDrawing ? 10 : 15),
        vx: isDrawing ? 0 : (Math.random() - 0.5) * 4,
        vy: isDrawing ? 0 : ((Math.random() * -5) - 2) - (this.handSurges[1] * 15),
        life: 1.0,
        decay: isDrawing ? 0.0055 : 0.06,
        size: isDrawing ? (Math.random() * 20 + 20) : (Math.random() * 20 + 5),
        type: 'blue'
      });
    }
  },

  spawnLightning(x, y) {
    if (Math.random() > this.lightningIntensity) return;
    const bolt = [];
    let cx = x;
    let cy = y;
    for (let i = 0; i < 25; i++) {
      bolt.push({ x: cx, y: cy });
      cx += (Math.random() - 0.5) * 80;
      cy += (Math.random() - 0.8) * 80;
    }
    this.lightningBolts.push({
      path: bolt,
      life: 1.0,
      color: Math.random() > 0.5 ? '#e0ffff' : '#00bfff'
    });
  },

  update(landmarksList, handednessList) {
    if (state.isModalOpen) return;

    let anyHandOpen = false;
    landmarksList.forEach((landmarks) => {
      if (this.isHandOpen(landmarks)) anyHandOpen = true;
    });

    if (this.currentPower === 'lightning') {
      this.lightningIntensity += anyHandOpen ? 0.08 : -0.05;
    } else {
      this.lightningIntensity -= 0.1;
    }
    this.lightningIntensity = Math.max(0, Math.min(1, this.lightningIntensity));

    // Lightning Flash Effect
    if (this.lightningIntensity > 0.01) {
      if (Math.random() < 0.5 * this.lightningIntensity) {
        uiCtx.fillStyle = `rgba(200, 220, 255, ${0.25 * this.lightningIntensity})`;
        uiCtx.fillRect(0, 0, state.width, state.height);
      }
      landmarksList.forEach((landmarks) => {
        if (!this.isHandOpen(landmarks)) return;
        const tips = [4, 8, 12, 16, 20];
        tips.forEach(tipIdx => {
          const pt = getLandmarkPos(landmarks[tipIdx]);
          if (Math.random() < 0.07) this.spawnLightning(pt.x, pt.y);
        });
      });
    }

    // Process Hand intensities
    landmarksList.forEach((landmarks, index) => {
      const label = getHandLabel(handednessList[index], index);
      const isRightHand = label === 'Right';
      const targetIndex = isRightHand ? 1 : 0;

      const isOpen = this.isHandOpen(landmarks);
      const isPinch = this.isPinching(landmarks);

      if (this.currentPower === 'fire_ice' || this.currentPower === 'red_blue') {
        this.handIntensities[targetIndex] += (isOpen || isPinch) ? 0.05 : -0.15;
        if (isOpen && !this.lastHandOpenState[targetIndex]) {
          this.handSurges[targetIndex] = 1.0;
        }
      } else {
        this.handIntensities[targetIndex] -= 0.15;
      }
      this.lastHandOpenState[targetIndex] = isOpen;

      this.handSurges[targetIndex] *= 0.92;
      if (this.handSurges[targetIndex] < 0.01) this.handSurges[targetIndex] = 0;

      this.handIntensities[targetIndex] = Math.max(0, Math.min(1, this.handIntensities[targetIndex]));
      const intensity = this.handIntensities[targetIndex];
      if (intensity <= 0.01) return;

      const palm = landmarks[9];
      const pos = getLandmarkPos(palm);

      if (isPinch) {
        const indexTip = landmarks[8];
        const thumbTip = landmarks[4];
        const tx = (1 - (indexTip.x + thumbTip.x) / 2) * state.width;
        const ty = ((indexTip.y + thumbTip.y) / 2) * state.height;

        if (this.currentPower === 'fire_ice') {
          if (!isRightHand) this.spawnFire(tx, ty, true);
          else this.spawnIce(tx, ty, true);
        } else if (this.currentPower === 'red_blue') {
          if (!isRightHand) this.spawnRed(tx, ty, true);
          else this.spawnBlue(tx, ty, true);
        }
      }

      // Ambient emit glows
      if (this.currentPower === 'red_blue') {
        uiCtx.save();
        uiCtx.globalCompositeOperation = 'screen';
        let grad = uiCtx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 450 * intensity);
        if (!isRightHand) {
          grad.addColorStop(0, `rgba(255, 0, 0, ${0.45 * intensity})`);
          grad.addColorStop(0.5, `rgba(200, 0, 0, ${0.15 * intensity})`);
        } else {
          grad.addColorStop(0, `rgba(0, 0, 255, ${0.45 * intensity})`);
          grad.addColorStop(0.5, `rgba(0, 50, 255, ${0.15 * intensity})`);
        }
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        uiCtx.fillStyle = grad;
        uiCtx.fillRect(0, 0, state.width, state.height);
        uiCtx.restore();

        // Spawn particles along skeleton
        landmarks.forEach(pt => {
          const lpos = getLandmarkPos(pt);
          if (!isRightHand) this.spawnRed(lpos.x, lpos.y);
          else this.spawnBlue(lpos.x, lpos.y);
        });
      } else if (this.currentPower === 'fire_ice') {
        uiCtx.save();
        uiCtx.globalCompositeOperation = 'screen';
        let grad = uiCtx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 450 * intensity);
        if (!isRightHand) {
          grad.addColorStop(0, `rgba(255, 60, 0, ${0.45 * intensity})`);
          grad.addColorStop(0.5, `rgba(255, 30, 0, ${0.15 * intensity})`);
        } else {
          grad.addColorStop(0, `rgba(100, 200, 255, ${0.45 * intensity})`);
          grad.addColorStop(0.5, `rgba(0, 100, 255, ${0.15 * intensity})`);
        }
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        uiCtx.fillStyle = grad;
        uiCtx.fillRect(0, 0, state.width, state.height);
        uiCtx.restore();

        landmarks.forEach(pt => {
          const lpos = getLandmarkPos(pt);
          if (!isRightHand) this.spawnFire(lpos.x, lpos.y);
          else this.spawnIce(lpos.x, lpos.y);
        });
      }
    });
  },

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Particle rendering
    this.particles.forEach((p, idx) => {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;

      if (p.life <= 0) {
        this.particles.splice(idx, 1);
      } else {
        let grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        if (p.type === 'ice') {
          grad.addColorStop(0, `rgba(255, 255, 255, ${p.life})`);
          grad.addColorStop(0.3, `rgba(180, 240, 255, ${p.life * 0.8})`);
          grad.addColorStop(0.6, `rgba(0, 150, 255, ${p.life * 0.4})`);
        } else if (p.type === 'red') {
          grad.addColorStop(0, `rgba(255, 200, 200, ${p.life})`);
          grad.addColorStop(0.3, `rgba(255, 0, 0, ${p.life * 0.8})`);
          grad.addColorStop(0.6, `rgba(100, 0, 0, ${p.life * 0.4})`);
        } else if (p.type === 'blue') {
          grad.addColorStop(0, `rgba(200, 200, 255, ${p.life})`);
          grad.addColorStop(0.3, `rgba(0, 0, 255, ${p.life * 0.8})`);
          grad.addColorStop(0.6, `rgba(0, 0, 100, ${p.life * 0.4})`);
        } else {
          grad.addColorStop(0, `rgba(255, 255, 220, ${p.life})`);
          grad.addColorStop(0.2, `rgba(255, 180, 0, ${p.life * 0.8})`);
          grad.addColorStop(0.5, `rgba(255, 40, 0, ${p.life * 0.4})`);
        }
        grad.addColorStop(1, 'rgba(0,0,0,0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // Lightning Bolts rendering
    this.lightningBolts.forEach((b, idx) => {
      b.life -= 0.1;
      if (b.life <= 0) {
        this.lightningBolts.splice(idx, 1);
      } else {
        if (!b.path.length) return;
        ctx.beginPath();
        ctx.moveTo(b.path[0].x, b.path[0].y);
        for (let i = 1; i < b.path.length; i++) {
          ctx.lineTo(b.path[i].x, b.path[i].y);
        }

        ctx.save();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 18;
        ctx.globalAlpha = b.life * 0.35;
        ctx.shadowBlur = 30;
        ctx.shadowColor = b.color;
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 6;
        ctx.globalAlpha = b.life * 0.65;
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.globalAlpha = b.life;
        ctx.stroke();
        ctx.restore();
      }
    });

    ctx.restore();
  }
};

// ──────────────────────────────────────────────────────────────
// 4. NEON LIGHTS PROJECT
// ──────────────────────────────────────────────────────────────
const NeonLightsProject = {
  particles: [],
  ripples: [],
  currentTheme: 'Rainbow',
  themesMap: {
    'Rainbow':   (t, index, total) => `hsl(${(t * 100 + index * (360/total)) % 360}, 100%, 60%)`,
    'Cyberpunk': (t, index, total) => (index % 2 === 0) ? '#ff003c' : '#00f0ff',
    'Lava':      (t, index, total) => `hsl(${(10 + (index * 10)) % 40}, 100%, ${50 + Math.sin(t)*10}%)`,
    'Ocean':     (t, index, total) => `hsl(${180 + (index * 20)}, 100%, 60%)`,
    'Galaxy':    (t, index, total) => `hsl(${260 + Math.sin(t*2 + index)*40}, 100%, 65%)`
  },
  matrixColumns: [],
  fontSize: 16,
  maxColumns: 0,
  lastPinchState: [false, false],
  elapsed: 0,
  lastFrameTime: performance.now(),
  fps: 60,

  init() {
    this.particles = [];
    this.ripples = [];
    this.lastPinchState = [false, false];
    this.elapsed = 0;
    this.lastFrameTime = performance.now();
    this.resizeMatrix();
    initNeonAudio();
    this.syncControls();
  },

  destroy() {
    this.particles = [];
    this.ripples = [];
    stopNeonAudio();
  },

  syncControls() {
    document.querySelectorAll('#neon-themes button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === this.currentTheme);
    });
  },

  resizeMatrix() {
    this.maxColumns = Math.floor(state.width / this.fontSize);
    this.matrixColumns = new Array(this.maxColumns).fill(1).map(() => Math.random() * state.height/this.fontSize);
  },

  createParticles(pos, color, count = 3) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x,
        y: pos.y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8,
        life: 1.0,
        color: color,
        size: Math.random() * 3 + 1
      });
    }
  },

  createShockwave(pos, color) {
    this.ripples.push({
      x: pos.x,
      y: pos.y,
      radius: 0,
      maxRadius: 150 + Math.random() * 100,
      life: 1.0,
      color: color
    });
  },

  drawBg(cameraCtx, webcamEl) {
    if (state.isModalOpen) return;
    
    // Matrix Rain Effect mapping to hand speed
    const now = performance.now();
    const dt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    this.elapsed += dt;

    cameraCtx.globalCompositeOperation = 'destination-out';
    cameraCtx.fillStyle = `rgba(0, 0, 0, ${0.15 + Math.min(state.handVelocities * 10, 0.5)})`;
    cameraCtx.fillRect(0, 0, state.width, state.height);
    cameraCtx.globalCompositeOperation = 'source-over';

    cameraCtx.fillStyle = this.themesMap[this.currentTheme](this.elapsed, 1, 1);
    cameraCtx.font = this.fontSize + "px monospace";
    
    let speedMult = 1 + (state.handVelocities * 100);

    for (let i = 0; i < this.matrixColumns.length; i++) {
      if (Math.random() > 0.95) {
        const char = String.fromCharCode(0x30A0 + Math.random() * 96);
        cameraCtx.fillText(char, i * this.fontSize, this.matrixColumns[i] * this.fontSize);
      }
      this.matrixColumns[i] += Math.random() * speedMult;
      if (this.matrixColumns[i] * this.fontSize > state.height && Math.random() > 0.9) {
        this.matrixColumns[i] = 0;
      }
    }
  },

  update(landmarksList, handednessList) {
    if (state.isModalOpen) return;

    // Detect pinches
    landmarksList.forEach((hand, idx) => {
      const thumb = hand[4];
      const index = hand[8];
      const dist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
      const isPinching = dist < 0.05;

      if (isPinching && !this.lastPinchState[idx]) {
        const midpoint = {
          x: (thumb.x + index.x) / 2,
          y: (thumb.y + index.y) / 2
        };
        const canvasPos = getLandmarkPos(midpoint);
        const col = this.themesMap[this.currentTheme](this.elapsed, 1, 1);
        this.createShockwave(canvasPos, col);
        triggerNeonZap();
      }
      this.lastPinchState[idx] = isPinching;
    });

    // Update Neon Audio hum
    if (landmarksList.length >= 2) {
      updateNeonHum(2, landmarksList[0], landmarksList[1]);
    } else {
      updateNeonHum(landmarksList.length, null, null);
    }
  },

  draw(ctx) {
    // Skeletons, spark particles, shockwaves, mandala
    const activeTheme = this.themesMap[this.currentTheme];

    // Fading effect for trailing motion blur on UI canvas
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, 0, state.width, state.height);
    ctx.globalCompositeOperation = 'screen';

    // 1. Update/Draw Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      let r = this.ripples[i];
      r.radius += (r.maxRadius - r.radius) * 0.1;
      r.life -= 0.03;
      if (r.life <= 0) {
        this.ripples.splice(i, 1);
      } else {
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 4 * r.life;
        ctx.globalAlpha = r.life;
        ctx.stroke();
      }
    }

    // 2. Update/Draw Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      let p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.02;
      p.vy += 0.1;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.life;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1.0;

    const hands = state.latestLandmarks;
    if (hands.length > 0) {
      hands.forEach((hand, handIndex) => {
        const glowColor = activeTheme(this.elapsed, handIndex, 2);
        
        ctx.shadowBlur = 15;
        ctx.shadowColor = glowColor;
        
        // Draw skeleton connectors
        ctx.save();
        ctx.translate(state.width, 0);
        ctx.scale(-1, 1);
        drawConnectors(ctx, hand, HAND_CONNECTIONS, {
          color: glowColor,
          lineWidth: 2
        });
        ctx.restore();

        // Draw fingertip neon stars
        const tips = [4, 8, 12, 16, 20];
        tips.forEach((tIdx, idx) => {
          const pt = getLandmarkPos(hand[tIdx]);
          const tipCol = activeTheme(this.elapsed, idx, tips.length);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();

          if (Math.random() > 0.6) {
            this.createParticles(pt, tipCol, 1);
          }
        });
        ctx.shadowBlur = 0;
      });

      // Cross-Hand Interactions
      if (hands.length >= 2) {
        const h1 = hands[0];
        const h2 = hands[1];
        const tips = [4, 8, 12, 16, 20];

        tips.forEach((tIdx, idx) => {
          const pt1 = getLandmarkPos(h1[tIdx]);
          const pt2 = getLandmarkPos(h2[tIdx]);
          const dist = Math.hypot(pt1.x - pt2.x, pt1.y - pt2.y);
          const col = activeTheme(this.elapsed, idx, tips.length);

          if (dist < 150 && Math.random() > 0.5) {
            // Jagged electric arc lightning
            ctx.beginPath();
            ctx.moveTo(pt1.x, pt1.y);
            const midX = (pt1.x + pt2.x)/2 + (Math.random() - 0.5) * 50;
            const midY = (pt1.y + pt2.y)/2 + (Math.random() - 0.5) * 50;
            ctx.lineTo(midX, midY);
            ctx.lineTo(pt2.x, pt2.y);
            ctx.strokeStyle = '#ffffff';
            ctx.shadowBlur = 20;
            ctx.shadowColor = col;
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.shadowBlur = 0;
          }

          // Connecting flow line
          ctx.beginPath();
          ctx.moveTo(pt1.x, pt1.y);
          ctx.lineTo(pt2.x, pt2.y);
          let grad = ctx.createLinearGradient(pt1.x, pt1.y, pt2.x, pt2.y);
          grad.addColorStop(0, activeTheme(this.elapsed, idx, 5));
          grad.addColorStop(0.5, activeTheme(this.elapsed, idx + 1, 5));
          grad.addColorStop(1, activeTheme(this.elapsed, idx + 2, 5));
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3.5;
          ctx.stroke();
        });

        // Sacred Mandala Geometry
        let allTips = [];
        tips.forEach(t => allTips.push(getLandmarkPos(h1[t])));
        tips.forEach(t => allTips.push(getLandmarkPos(h2[t])));

        let cx = allTips.reduce((sum, p) => sum + p.x, 0) / 10;
        let cy = allTips.reduce((sum, p) => sum + p.y, 0) / 10;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(this.elapsed * 0.5);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const t1 = { x: allTips[i].x - cx, y: allTips[i].y - cy };
          const t2 = { x: allTips[(i + 3) % 10].x - cx, y: allTips[(i + 3) % 10].y - cy };
          ctx.moveTo(t1.x, t1.y);
          ctx.lineTo(t2.x, t2.y);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }
};

// ──────────────────────────────────────────────────────────────
// 5. BLOOMING FLOWER PROJECT
// ──────────────────────────────────────────────────────────────
const BloomingFlowerProject = {
  flowers: [],
  particles: [],
  flowerType: 'default',
  displayedStemCount: 1,
  displayedBloom: 0.2,
  cameraZoom: 1,
  lastParticleBloom: 0.2,
  handsState: {
    Left:  { target: 1, value: 1, lastSeen: 0, distance: null, normalized: 0, thumb: null, index: null },
    Right: { target: 0.2, value: 0.2, lastSeen: 0, distance: null, normalized: 0, thumb: null, index: null }
  },
  TAU: Math.PI * 2,
  MAX_STEMS: 6,
  PINCH_MIN: 0.025,
  PINCH_MAX: 0.23,
  HAND_LOSS_AFTER_MS: 260,
  defaultPalette: [
    { inner:"#FFF5E1", mid:"#FFD166", outer:"#F4A261", glow:"rgba(255,213,126,0.78)" },
    { inner:"#FFF5E1", mid:"#FF8FA3", outer:"#F4A261", glow:"rgba(255,143,163,0.72)" },
    { inner:"#FFF5E1", mid:"#F4A261", outer:"#FF8FA3", glow:"rgba(244,162,97,0.70)"  }
  ],

  init() {
    this.flowers = this.createFlowerModels();
    this.particles = [];
    this.displayedStemCount = 1;
    this.displayedBloom = 0.2;
    this.cameraZoom = 1;
    this.lastParticleBloom = 0.2;
    this.handsState.Left = { target: 1, value: 1, lastSeen: 0, distance: null, normalized: 0, thumb: null, index: null };
    this.handsState.Right = { target: 0.2, value: 0.2, lastSeen: 0, distance: null, normalized: 0, thumb: null, index: null };
    this.syncControls();
  },

  destroy() {
    this.flowers = [];
    this.particles = [];
  },

  syncControls() {
    document.querySelectorAll('#flower-types button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === this.flowerType);
    });
  },

  createFlowerModels() {
    const anchors = [
      [0.18,0.78,0.75],[0.32,0.66,1.03],[0.47,0.74,0.88],
      [0.62,0.62,1.16],[0.77,0.74,0.84],[0.56,0.48,0.68]
    ];
    return anchors.map(([x, baseY, depth], i) => ({
      x, baseY, depth,
      petals: 6 + (i % 4),
      phase: Math.random() * this.TAU,
      lean: (Math.random() - 0.5) * 0.3,
      bend: (Math.random() - 0.5) * 0.48,
      color: this.defaultPalette[i % this.defaultPalette.length],
      screenX: 0, screenY: 0, screenDepth: depth, visible: 0
    }));
  },

  particleColor(variant) {
    if (this.flowerType === "rose")
      return variant ? "255,77,109" : "255,143,163";
    if (this.flowerType === "sunflower")
      return variant ? "255,209,102" : "255,228,50";
    return variant ? "255,209,102" : "255,245,225";
  },

  lerp(a, b, t) { return a + (b - a) * t; },
  clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); },
  easeOutCubic(v) { return 1 - Math.pow(1 - v, 3); },
  mapRange(v, iLo, iHi, oLo, oHi) { return oLo + (v - iLo) / (iHi - iLo) * (oHi - oLo); },
  hexToRgba(hex, alpha) {
    const h = hex.replace("#","");
    return `rgba(${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)},${alpha})`;
  },

  update(landmarksList, handednessList) {
    const now = performance.now();
    let sawLeft = false, sawRight = false;

    landmarksList.forEach((landmarks, index) => {
      const label = getHandLabel(handednessList[index], index);
      if (label !== "Left" && label !== "Right") return;

      const hand = this.handsState[label];
      const thumb = landmarks[4];
      const indexTip = landmarks[8];
      const dx = thumb.x - indexTip.x;
      const dy = thumb.y - indexTip.y;
      const distance = Math.hypot(dx, dy);
      const normalized = this.clamp((distance - this.PINCH_MIN) / (this.PINCH_MAX - this.PINCH_MIN), 0, 1);

      hand.distance = distance;
      hand.normalized = normalized;
      hand.lastSeen = now;
      hand.thumb = { x: thumb.x, y: thumb.y };
      hand.index = { x: indexTip.x, y: indexTip.y };

      if (label === "Left") {
        hand.target = Math.round(this.mapRange(normalized, 0, 1, 1, this.MAX_STEMS));
        sawLeft = true;
      } else {
        hand.target = this.mapRange(normalized, 0, 1, 0.2, 1.5);
        sawRight = true;
      }
    });

    // Handle Hand loss decay
    const left = this.handsState.Left;
    const right = this.handsState.Right;

    if (now - left.lastSeen > this.HAND_LOSS_AFTER_MS) {
      left.target = this.lerp(left.target, 1, 0.035);
      left.distance = left.thumb = left.index = null;
    }
    if (now - right.lastSeen > this.HAND_LOSS_AFTER_MS) {
      right.target = this.lerp(right.target, 0.2, 0.035);
      right.distance = right.thumb = right.index = null;
    }

    left.value = this.lerp(left.value, left.target, 0.11);
    right.value = this.lerp(right.value, right.target, 0.11);

    this.displayedStemCount = this.clamp(left.value, 1, this.MAX_STEMS);
    this.displayedBloom = this.clamp(right.value, 0.2, 1.5);
    this.cameraZoom = this.lerp(this.cameraZoom, 1.012 + this.displayedBloom * 0.02, 0.008);

    // Update controls display values
    $('flower-stems').textContent = `${Math.round(this.displayedStemCount)} (${this.displayedStemCount.toFixed(2)})`;
    $('flower-bloom').textContent = this.displayedBloom.toFixed(2);
  },

  draw(ctx) {
    const elapsed = performance.now() * 0.001;

    // Ground shadow gradient
    ctx.save();
    const ground = ctx.createLinearGradient(0, state.height * 0.55, 0, state.height);
    ground.addColorStop(0, "rgba(0,0,0,0)");
    ground.addColorStop(1, "rgba(3,2,1,0.62)");
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, state.width, state.height);

    // Colored halo light
    const glowX = state.width * (0.5 + Math.sin(elapsed * 0.06) * 0.025);
    const glowY = state.height * 0.38;
    const glowRGB = this.flowerType === "rose" ? "255,77,109"
                  : this.flowerType === "sunflower" ? "255,209,102"
                  : "255,213,126";

    const halo = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, Math.max(state.width, state.height) * 0.62);
    halo.addColorStop(0, `rgba(${glowRGB},0.08)`);
    halo.addColorStop(0.44, `rgba(${glowRGB},0.03)`);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, state.width, state.height);
    ctx.restore();

    // Emit sparks
    const bloomIncrease = Math.max(0, this.displayedBloom - this.lastParticleBloom);
    if (bloomIncrease > 0.004) this.emitParticles(bloomIncrease);
    this.lastParticleBloom = this.displayedBloom;

    // Render flowers
    ctx.save();
    ctx.translate(state.width * 0.5, state.height * 0.57);
    ctx.scale(this.cameraZoom, this.cameraZoom);
    ctx.translate(-state.width * 0.5, -state.height * 0.57);

    for (let i = 0; i < this.flowers.length; i++) {
      const presence = this.clamp(this.displayedStemCount - i, 0, 1);
      if (presence > 0.01) this.drawFlower(ctx, this.flowers[i], i, presence, elapsed);
    }

    this.drawParticles(ctx, elapsed);
    ctx.restore();

    // Render detailed skeletons
    this.drawHandSkeletons(ctx);
  },

  drawFlower(ctx, flower, index, presence, elapsed) {
    const scale = Math.min(state.width, state.height) * 0.148 * flower.depth;
    const baseX = state.width * flower.x;
    const baseY = state.height * flower.baseY;
    const stemGrow = this.easeOutCubic(presence);
    const bloomScale = this.displayedBloom;
    const petalBloom = this.easeOutCubic(this.clamp((bloomScale - 0.2) / 1.3, 0, 1));
    const breathing = 1 + Math.sin(elapsed * 1.18 + flower.phase) * 0.04;
    const sway = Math.sin(elapsed * 0.82 + flower.phase) * scale * 0.08;
    const stemLength = scale * (1.22 + (flower.depth - 0.7) * 0.58);
    const headX = baseX + sway + flower.lean * scale * stemGrow;
    const headY = baseY - stemLength * stemGrow;
    const controlX = baseX + (headX - baseX) * 0.42 + flower.bend * scale + sway * 0.36;
    const controlY = baseY - stemLength * 0.54 * stemGrow;

    // ── Stem
    ctx.save();
    ctx.globalAlpha = (0.48 + flower.depth * 0.3) * presence;
    ctx.filter = flower.depth < 0.78 ? "blur(1.3px)" : "none";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.15, scale * 0.018);
    ctx.shadowBlur = 10 + 14 * stemGrow;
    ctx.shadowColor = "rgba(255,245,225,0.22)";

    const stemGrad = ctx.createLinearGradient(baseX, baseY, headX, headY);
    stemGrad.addColorStop(0, "rgba(244,162,97,0.1)");
    stemGrad.addColorStop(0.55, "rgba(255,209,102,0.4)");
    stemGrad.addColorStop(1, "rgba(255,245,225,0.56)");
    ctx.strokeStyle = stemGrad;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(controlX, controlY, headX, headY);
    ctx.stroke();
    ctx.restore();

    if (stemGrow <= 0.03) {
      flower.screenX = headX;
      flower.screenY = headY;
      flower.screenDepth = flower.depth;
      flower.visible = presence;
      return;
    }

    // ── Flower Head
    const flowerRadius = scale * (0.24 + bloomScale * 0.42) * breathing;

    ctx.save();
    ctx.translate(headX, headY);
    ctx.globalAlpha = (0.54 + petalBloom * 0.3) * presence;
    ctx.filter = flower.depth < 0.78 ? "blur(0.85px)" : "none";

    switch (this.flowerType) {
      case "rose":      this.drawRoseHead(ctx, flower, index, flowerRadius, petalBloom, elapsed); break;
      case "sunflower": this.drawSunflowerHead(ctx, flower, index, flowerRadius, petalBloom, elapsed); break;
      default:          this.drawDefaultHead(ctx, flower, index, flowerRadius, petalBloom, elapsed); break;
    }

    ctx.restore();

    flower.screenX = headX;
    flower.screenY = headY;
    flower.screenDepth = flower.depth;
    flower.visible = presence;
  },

  drawDefaultHead(ctx, flower, index, flowerRadius, petalBloom, elapsed) {
    const petalLength = flowerRadius * 1.08;
    const petalWidth  = flowerRadius * 0.43;

    ctx.rotate(Math.sin(elapsed * 0.34 + flower.phase) * 0.05);
    ctx.shadowBlur = 15 + 15 * petalBloom;
    ctx.shadowColor = flower.color.glow;

    for (let p = 0; p < flower.petals; p++) {
      const theta = (p / flower.petals) * this.TAU + Math.sin(elapsed * 0.26 + flower.phase) * 0.035;
      const pulse = (0.55 + petalBloom * 0.58) * (0.96 + Math.sin(elapsed * 0.9 + p + index) * 0.04);
      this.drawDefaultPetal(ctx, theta, petalLength * pulse, petalWidth * pulse, flower.color);
    }

    // Core
    ctx.shadowBlur = 16 + 12 * petalBloom;
    ctx.shadowColor = "rgba(255,245,225,0.88)";
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, flowerRadius * 0.23);
    core.addColorStop(0, "#FFF5E1");
    core.addColorStop(0.46, "#FFD166");
    core.addColorStop(1, "rgba(244,162,97,0.12)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(3, flowerRadius * 0.17), 0, this.TAU);
    ctx.fill();
  },

  drawDefaultPetal(ctx, theta, length, petalWidth, color) {
    ctx.save();
    ctx.rotate(theta);
    ctx.translate(length * 0.42, 0);
    ctx.scale(1, 0.82);
    const g = ctx.createRadialGradient(-length * 0.18, 0, 1, length * 0.2, 0, length * 0.96);
    g.addColorStop(0, this.hexToRgba(color.inner, 0.86));
    g.addColorStop(0.38, this.hexToRgba(color.mid, 0.80));
    g.addColorStop(1, this.hexToRgba(color.outer, 0.18));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, length * 0.5), Math.max(1, petalWidth), 0, 0, this.TAU);
    ctx.fill();
    ctx.restore();
  },

  drawRoseHead(ctx, flower, index, flowerRadius, petalBloom, elapsed) {
    const numLayers = Math.floor(2 + petalBloom * 7);
    ctx.shadowBlur = 24 + 14 * petalBloom;
    ctx.shadowColor = "rgba(255,60,100,0.60)";

    for (let layer = numLayers - 1; layer >= 0; layer--) {
      const t = numLayers > 1 ? layer / (numLayers - 1) : 0;
      const numPetals = 5 + Math.floor(t * 3);
      const layerRadius = flowerRadius * (0.18 + t * 0.82);
      const spiralRot = layer * (Math.PI * 0.618) + Math.sin(elapsed * 0.14 + flower.phase) * 0.06;
      const alpha = 0.58 + t * 0.38;

      ctx.save();
      ctx.rotate(spiralRot);

      for (let p = 0; p < numPetals; p++) {
        const theta = (p / numPetals) * this.TAU;
        const petalLen = layerRadius * (0.82 + t * 0.38);
        const petalW = layerRadius * (0.28 + t * 0.20);

        ctx.save();
        ctx.rotate(theta);
        ctx.translate(petalLen * 0.26, 0);

        const innerHex = t < 0.42 ? "#ae1f3a" : "#e8244f";
        const outerHex = t > 0.58 ? "#ffb3c6" : "#ff8fa3";

        const g = ctx.createRadialGradient(-petalLen * 0.08, 0, 1, petalLen * 0.28, 0, petalLen);
        g.addColorStop(0, this.hexToRgba(innerHex, alpha));
        g.addColorStop(0.40, this.hexToRgba("#ff4d6d", alpha * 0.90));
        g.addColorStop(1, this.hexToRgba(outerHex, alpha * 0.12));
        ctx.fillStyle = g;

        ctx.save();
        ctx.scale(1, 0.70 + t * 0.20);
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(1, petalLen * 0.54), Math.max(1, petalW), 0, 0, this.TAU);
        ctx.fill();
        ctx.restore();

        ctx.restore();
      }
      ctx.restore();
    }

    // Rose core
    ctx.shadowBlur = 18;
    ctx.shadowColor = "rgba(255,100,130,0.95)";
    const bud = ctx.createRadialGradient(0, 0, 0, 0, 0, flowerRadius * 0.21);
    bud.addColorStop(0, "#ffd6e0");
    bud.addColorStop(0.30, "#ff4d6d");
    bud.addColorStop(0.72, "#ae1f3a");
    bud.addColorStop(1, "rgba(80,8,22,0)");
    ctx.fillStyle = bud;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(3, flowerRadius * 0.19), 0, this.TAU);
    ctx.fill();
  },

  drawSunflowerHead(ctx, flower, index, flowerRadius, petalBloom, elapsed) {
    const numPetals = Math.floor(12 + petalBloom * 4);
    const petalLen = flowerRadius * (1.08 + petalBloom * 0.58);
    const petalW = flowerRadius * 0.25;
    const rotation = elapsed * 0.20 + flower.phase;

    // Petals outer
    ctx.save();
    ctx.rotate(rotation);
    ctx.shadowBlur = 22 + 16 * petalBloom;
    ctx.shadowColor = "rgba(255,220,50,0.72)";

    for (let p = 0; p < numPetals; p++) {
      const theta = (p / numPetals) * this.TAU;
      ctx.save();
      ctx.rotate(theta);
      ctx.translate(petalLen * 0.40, 0);

      const g = ctx.createLinearGradient(-petalLen * 0.38, 0, petalLen * 0.62, 0);
      g.addColorStop(0, "rgba(255,232,60,0.94)");
      g.addColorStop(0.32, "rgba(255,209,102,0.90)");
      g.addColorStop(0.70, "rgba(244,168,55,0.54)");
      g.addColorStop(1, "rgba(210,130,20,0.08)");
      ctx.fillStyle = g;

      ctx.save();
      ctx.scale(1, 0.62);
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1, petalLen * 0.52), Math.max(1, petalW), 0, 0, this.TAU);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
    ctx.restore();

    // Dark disc
    const cR = flowerRadius * 0.36;
    ctx.shadowBlur = 12;
    ctx.shadowColor = "rgba(0,0,0,0.75)";

    const discGrad = ctx.createRadialGradient(-cR * 0.12, -cR * 0.10, 0, 0, 0, cR);
    discGrad.addColorStop(0, "#9b6e42");
    discGrad.addColorStop(0.38, "#5a3e2b");
    discGrad.addColorStop(0.80, "#3d2a1a");
    discGrad.addColorStop(1, "#1e1008");
    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, cR), 0, this.TAU);
    ctx.fill();

    // Florets ring pattern
    const floretCount = Math.floor(10 + petalBloom * 6);
    for (let d = 0; d < floretCount; d++) {
      const angle = (d / floretCount) * this.TAU + elapsed * 0.16;
      const ring = d % 3;
      const dist = cR * (0.20 + ring * 0.22);
      const col = ring === 0 ? "110,72,40" : ring === 1 ? "75,50,28" : "55,36,18";
      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(${col},0.88)`;
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * dist, Math.sin(angle) * dist, Math.max(1, cR * 0.08), 0, this.TAU);
      ctx.fill();
    }
  },

  emitParticles(amount) {
    const visible = this.flowers.filter(f => f.screenX && f.visible > 0.3);
    const count = Math.min(10, Math.max(1, Math.round(amount * 62)));
    for (let i = 0; i < count && visible.length > 0; i++) {
      const flower = visible[Math.floor(Math.random() * visible.length)];
      const variant = Math.random() < 0.5 ? 0 : 1;
      this.particles.push({
        x: flower.screenX + (Math.random() - 0.5) * 10,
        y: flower.screenY + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 0.44,
        vy: -0.28 - Math.random() * 0.46,
        size: (1.2 + Math.random() * 1.6) * flower.screenDepth,
        life: 1.0,
        color: this.particleColor(variant)
      });
    }
  },

  drawParticles(ctx, elapsed) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx + Math.sin(elapsed + p.y * 0.01) * 0.09;
      p.y += p.vy;
      p.life -= 0.013;

      if (p.life <= 0 || p.y < -24 || p.x < -24 || p.x > state.width + 24) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.life * 0.60;
      ctx.shadowBlur = 20;
      ctx.shadowColor = `rgba(${p.color},${p.life})`;
      ctx.fillStyle = `rgba(${p.color},${p.life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, this.TAU);
      ctx.fill();
      ctx.restore();
    }
  },

  drawHandSkeletons(ctx) {
    const hands = state.latestLandmarks;
    if (!hands.length) return;

    const FINGERTIPS = new Set([4, 8, 12, 16, 20]);
    const KNUCKLES = new Set([0, 5, 9, 13, 17]);

    hands.forEach((hand, idx) => {
      const label = getHandLabel(state.latestHandedness[idx], idx);
      const isLeft = label === "Left";
      const hState = this.handsState[label];

      const lineColor = isLeft ? "rgba(255,180,50,0.80)" : "rgba(255,100,185,0.80)";
      const glowColor = isLeft ? "rgba(255,200,80,0.55)" : "rgba(255,80,170,0.55)";
      const dotColor = isLeft ? "#FFD166" : "#FF8FA3";

      ctx.save();
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowBlur = 10;
      ctx.shadowColor = glowColor;

      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = getLandmarkPos(hand[a]);
        const pb = getLandmarkPos(hand[b]);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.restore();

      // Dots
      hand.forEach((lm, i) => {
        const pt = getLandmarkPos(lm);
        ctx.save();
        if (FINGERTIPS.has(i)) {
          ctx.shadowBlur = 14;
          ctx.shadowColor = glowColor;
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6, 0, this.TAU);
          ctx.fill();
          ctx.fillStyle = dotColor;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, this.TAU);
          ctx.fill();
        } else if (KNUCKLES.has(i)) {
          ctx.shadowBlur = 8;
          ctx.shadowColor = glowColor;
          ctx.fillStyle = dotColor;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, this.TAU);
          ctx.fill();
        } else {
          ctx.shadowBlur = 5;
          ctx.shadowColor = glowColor;
          ctx.fillStyle = dotColor;
          ctx.globalAlpha = 0.75;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3, 0, this.TAU);
          ctx.fill();
        }
        ctx.restore();
      });

      // Pinch visual connector
      if (hState && hState.thumb && hState.index) {
        const thumbPt = getLandmarkPos({ x: hState.thumb.x, y: hState.thumb.y });
        const indexPt = getLandmarkPos({ x: hState.index.x, y: hState.index.y });
        const pinchT = 1 - this.clamp(hState.normalized, 0, 1);

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isLeft ? `rgba(255,220,80,${0.35 + pinchT*0.55})` : `rgba(255,120,200,${0.35 + pinchT*0.55})`;
        ctx.shadowBlur = 8 + pinchT * 12;
        ctx.shadowColor = glowColor;
        ctx.beginPath();
        ctx.moveTo(thumbPt.x, thumbPt.y);
        ctx.lineTo(indexPt.x, indexPt.y);
        ctx.stroke();
        ctx.restore();

        if (pinchT > 0.72) {
          const mx = (thumbPt.x + indexPt.x) * 0.5;
          const my = (thumbPt.y + indexPt.y) * 0.5;
          const pulse = (pinchT - 0.72) / 0.28;
          ctx.save();
          ctx.globalAlpha = pulse * 0.75;
          ctx.shadowBlur = 20;
          ctx.shadowColor = glowColor;
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(mx, my, 3 + pulse * 4, 0, this.TAU);
          ctx.fill();
          ctx.restore();
        }
      }

      // Wrist tags text
      const wrist = getLandmarkPos(hand[0]);
      const tx = wrist.x;
      const ty = wrist.y + 22;
      const textVal = isLeft ? `${Math.round(this.displayedStemCount)} stems` : `bloom ${this.displayedBloom.toFixed(2)}`;
      
      ctx.save();
      ctx.font = "bold 11px 'DM Sans', ui-sans-serif, sans-serif";
      ctx.textAlign = "center";
      ctx.shadowBlur = 8;
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.fillStyle = dotColor;
      ctx.fillText(textVal, tx, ty);
      
      ctx.font = "10px 'DM Sans', ui-sans-serif, sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.60)";
      const dVal = hState?.distance != null ? hState.distance.toFixed(3) : "--";
      ctx.fillText(`${label}: ${dVal}`, tx, ty + 14);
      ctx.restore();
    });
  }
};

// ============================================================
//  MAIN INTERFACE & MEDIA_PIPE LOOP
// ============================================================

const projects = {
  'air-draw': AirDrawProject,
  'naruto': NarutoProject,
  'fire-ice': FireIceProject,
  'neon-lights': NeonLightsProject,
  'blooming': BloomingFlowerProject
};

function getActiveProject() {
  return projects[state.currentProject];
}

// ── Render loop ───────────────────────────────────────────────
let framesThisSecond = 0;
let lastFpsTime = performance.now();

function renderLoop() {
  if (!state.isReady) {
    requestAnimationFrame(renderLoop);
    return;
  }

  // Draw Camera Feed (mirrored)
  cameraCtx.clearRect(0, 0, state.width, state.height);
  if (state.showCamera) {
    cameraCtx.save();
    cameraCtx.globalAlpha = state.cameraOpacity;
    cameraCtx.translate(state.width, 0);
    cameraCtx.scale(-1, 1);
    cameraCtx.drawImage(webcamEl, 0, 0, state.width, state.height);
    cameraCtx.restore();
  }

  // Draw Project-specific background
  const activeProj = getActiveProject();
  if (activeProj.drawBg) {
    activeProj.drawBg(cameraCtx, webcamEl);
  }

  // Clear UI overlay (unless project does custom clear like motion blur)
  if (state.currentProject !== 'neon-lights') {
    uiCtx.clearRect(0, 0, state.width, state.height);
  }

  // Draw Active Project visualizers
  activeProj.draw(uiCtx);

  // Update FPS count
  framesThisSecond++;
  const now = performance.now();
  if (now > lastFpsTime + 1000) {
    state.fps = framesThisSecond;
    framesThisSecond = 0;
    lastFpsTime = now;
    
    // Set text outputs for stats
    if ($('neon-fps')) $('neon-fps').textContent = state.fps;
  }

  requestAnimationFrame(renderLoop);
}

// ── MediaPipe Callback ─────────────────────────────────────────
let prevPos = null;
function onMediaPipeResults(results) {
  if (!state.isReady) return;

  state.latestLandmarks = results.multiHandLandmarks || [];
  state.latestHandedness = results.multiHandedness || [];

  // Calculate velocity
  if (state.latestLandmarks.length > 0) {
    const oldP = state.latestLandmarks[0][8];
    if (prevPos) {
      state.handVelocities = Math.hypot(oldP.x - prevPos.x, oldP.y - prevPos.y);
    }
    prevPos = { x: oldP.x, y: oldP.y };
  } else {
    state.handVelocities = 0;
    prevPos = null;
  }

  // Update Neon stats if active
  if (state.currentProject === 'neon-lights' && state.latestLandmarks.length > 0) {
    const MathDist = (p1, p2) => Math.hypot(p1.x - p2.x, p1.y - p2.y);
    const spreadVal = MathDist(state.latestLandmarks[0][8], state.latestLandmarks[0][20]);
    const spreadPct = Math.min(Math.round(spreadVal * 300), 100);
    if ($('neon-spread')) $('neon-spread').textContent = spreadPct + '%';
  }

  // Dispatch update logic
  const activeProj = getActiveProject();
  activeProj.update(state.latestLandmarks, state.latestHandedness);
}

// ── Switch Experience ──────────────────────────────────────────
function setProject(projName) {
  const previousProj = getActiveProject();
  if (previousProj) previousProj.destroy();

  state.currentProject = projName;
  const newProj = getActiveProject();
  newProj.init();

  // Update Selector Button
  const btnIcon = {
    'air-draw': '☝️', 'naruto': '🦊', 'fire-ice': '🔥', 'neon-lights': '💡', 'blooming': '🌸'
  }[projName];
  const btnName = {
    'air-draw': 'Air Draw', 'naruto': 'Naruto Aura', 'fire-ice': 'Fire & Ice', 'neon-lights': 'Neon Lights', 'blooming': 'Blooming Flower'
  }[projName];
  projectSelectorBtn.querySelector('.selector-icon').textContent = btnIcon;
  projectSelectorBtn.querySelector('.selector-title').textContent = btnName;

  // Toggle active class inside dropdown menu
  document.querySelectorAll('.menu-item').forEach(item => {
    item.classList.toggle('active', item.dataset.project === projName);
  });

  // Toggle sidebar panels
  document.querySelectorAll('.project-controls').forEach(panel => {
    panel.classList.toggle('hidden', panel.dataset.project !== projName);
  });
  
  // Update toolbar title text
  toolbarTitle.textContent = btnName;

  // Render dynamic onboarding instructions
  setupOnboardingInfo(projName);

  // If first time visiting this project, show onboarding modal
  if (!state.visitedOnboarding[projName]) {
    state.visitedOnboarding[projName] = true;
    showOnboarding();
  }
  
  playModeSwitch();
  
  // Clear drawings canvas on mode change
  drawingCtx.clearRect(0, 0, state.width, state.height);
  if (projName === 'air-draw') {
    AirDrawProject.redrawDrawingCanvas();
  }

  if (isMouseSimulating && state.updateSimulation) {
    state.updateSimulation();
  }
}

function setupOnboardingInfo(projName) {
  const info = onboardingData[projName];
  $('onboarding-title').textContent = info.title;
  document.querySelector('.onboarding-modal-icon').textContent = info.icon;
  
  const grid = $('onboarding-grid');
  grid.innerHTML = '';
  info.items.forEach(item => {
    const el = document.createElement('div');
    el.className = 'onboarding-item';
    el.innerHTML = `
      <div class="onboarding-icon">${item.icon}</div>
      <div class="onboarding-text">
        <strong>${item.title}</strong>
        <span>${item.desc}</span>
      </div>
    `;
    grid.appendChild(el);
  });
}

function showOnboarding() {
  onboardingModal.classList.remove('hidden');
  state.isModalOpen = true;
}

function hideOnboarding() {
  onboardingModal.classList.add('hidden');
  state.isModalOpen = false;
  getAudioCtx(); // warm up audio context on interaction
}

// ── Screen resize ──────────────────────────────────────────────
function resize() {
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  [cameraCanvas, drawingCanvas, uiCanvas].forEach(c => {
    c.width = state.width;
    c.height = state.height;
  });
  
  // Triggers resize inside blooming or neon
  if (BloomingFlowerProject.flowers.length) {
    BloomingFlowerProject.flowers = BloomingFlowerProject.createFlowerModels();
  }
  if (state.currentProject === 'neon-lights') {
    NeonLightsProject.resizeMatrix();
  }
  if (state.currentProject === 'air-draw') {
    AirDrawProject.redrawDrawingCanvas();
  }
}

// ── Event bindings ─────────────────────────────────────────────

// Selector Dropdown toggler
projectSelectorBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  projectSelectorContainer.classList.toggle('open');
  projectMenu.classList.toggle('hidden');
});

// Close dropdown on click outside
window.addEventListener('click', () => {
  projectSelectorContainer.classList.remove('open');
  projectMenu.classList.add('hidden');
});

// Selector Menu items switching
document.querySelectorAll('.menu-item').forEach(item => {
  item.addEventListener('click', () => {
    setProject(item.dataset.project);
  });
});

// Onboarding control
btnStart.addEventListener('click', hideOnboarding);
btnHelp.addEventListener('click', showOnboarding);

// Camera toggle functionality
$('btn-camera-toggle').addEventListener('click', () => {
  if (state.showCamera && state.cameraOpacity > 0.2) {
    state.cameraOpacity = 0.15;
    cameraModeText.textContent = 'Camera DIM';
    cameraModeIndicator.classList.remove('dark-mode');
  } else if (state.showCamera && state.cameraOpacity <= 0.2) {
    state.showCamera = false;
    state.cameraOpacity = 0;
    cameraModeText.textContent = 'Dark Canvas';
    cameraModeIndicator.classList.add('dark-mode');
    $('btn-camera-toggle').classList.remove('active');
  } else {
    state.showCamera = true;
    state.cameraOpacity = 0.35;
    cameraModeText.textContent = 'Camera ON';
    cameraModeIndicator.classList.remove('dark-mode');
    $('btn-camera-toggle').classList.add('active');
  }
  playModeSwitch();
});

cameraModeIndicator.addEventListener('click', () => {
  $('btn-camera-toggle').click();
});

// Dynamic event bindings for project toolbars
// Air Draw swatch
document.querySelectorAll('.color-swatch').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.color-swatch').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    AirDrawProject.activeColor = btn.dataset.color;
    playTone(1000, 0.05, 'sine', 0.03);
  });
});

$('thickness-slider').addEventListener('input', (e) => {
  AirDrawProject.thickness = parseInt(e.target.value);
  $('thickness-value').textContent = `${e.target.value}px`;
});

$('glow-slider').addEventListener('input', (e) => {
  AirDrawProject.glowIntensity = parseInt(e.target.value);
  $('glow-value').textContent = `${e.target.value}%`;
});

$('btn-undo').addEventListener('click', () => {
  if (AirDrawProject.strokes.length > 0) {
    AirDrawProject.strokes.pop();
    AirDrawProject.redrawDrawingCanvas();
    playTone(500, 0.08, 'sine', 0.03);
  }
});

$('btn-clear').addEventListener('click', () => {
  AirDrawProject.strokes = [];
  AirDrawProject.currentStroke = null;
  AirDrawProject.particles = [];
  AirDrawProject.redrawDrawingCanvas();
  playTone(300, 0.15, 'triangle', 0.04);
});

$('btn-save').addEventListener('click', () => {
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = state.width;
  exportCanvas.height = state.height;
  const exportCtx = exportCanvas.getContext('2d');

  exportCtx.fillStyle = '#07070d';
  exportCtx.fillRect(0, 0, state.width, state.height);
  exportCtx.drawImage(drawingCanvas, 0, 0);

  const link = document.createElement('a');
  link.download = `air-draw-${Date.now()}.png`;
  link.href = exportCanvas.toDataURL('image/png');
  link.click();
  playTone(800, 0.1, 'sine', 0.04);
});

// Fire & Ice modes
document.querySelectorAll('#fire-ice-modes button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#fire-ice-modes button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    FireIceProject.currentPower = btn.dataset.mode;
    playModeSwitch();
  });
});

// Neon themes
document.querySelectorAll('#neon-themes button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#neon-themes button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    NeonLightsProject.currentTheme = btn.dataset.theme;
    playModeSwitch();
  });
});

// Blooming flower types
document.querySelectorAll('#flower-types button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#flower-types button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    BloomingFlowerProject.flowerType = btn.dataset.type;
    BloomingFlowerProject.particles = [];
    playModeSwitch();
  });
});

// Keyboard listener for Blooming Flower quick switches (D, R, S)
window.addEventListener("keydown", e => {
  if (state.currentProject === 'blooming') {
    if (e.key === "d" || e.key === "D") BloomingFlowerProject.flowerType = "default";
    if (e.key === "r" || e.key === "R") BloomingFlowerProject.flowerType = "rose";
    if (e.key === "s" || e.key === "S") BloomingFlowerProject.flowerType = "sunflower";
    BloomingFlowerProject.syncControls();
  }
});

// ── Mouse Simulation Fallback ──────────────────────────────────
let isMouseSimulating = false;

function generateSimulatedHand(mx, my, gesture, isRight) {
  const sign = isRight ? 1 : -1;
  const landmarks = [];
  const pts = new Array(21);
  pts[0] = { x: 0, y: 0 };
  
  // Thumb
  pts[1] = { x: sign * 15, y: -15 };
  pts[2] = { x: sign * 30, y: -25 };
  pts[3] = { x: sign * 40, y: -32 };
  if (gesture === 'pinch') {
    pts[4] = { x: sign * 25, y: -45 };
  } else if (gesture === 'fist') {
    pts[4] = { x: sign * 15, y: -25 };
  } else {
    pts[4] = { x: sign * 50, y: -35 };
  }

  // Index
  pts[5] = { x: sign * 12, y: -35 };
  pts[6] = { x: sign * 15, y: -55 };
  pts[7] = { x: sign * 18, y: -70 };
  if (gesture === 'index_finger' || gesture === 'open_palm') {
    pts[8] = { x: sign * 20, y: -90 };
  } else if (gesture === 'pinch') {
    pts[8] = { x: sign * 23, y: -47 };
  } else {
    pts[8] = { x: sign * 12, y: -45 };
  }

  // Middle
  pts[9] = { x: 0, y: -38 };
  pts[10] = { x: 0, y: -58 };
  pts[11] = { x: 0, y: -73 };
  if (gesture === 'open_palm') {
    pts[12] = { x: 0, y: -95 };
  } else {
    pts[12] = { x: 0, y: -45 };
  }

  // Ring
  pts[13] = { x: -sign * 12, y: -35 };
  pts[14] = { x: -sign * 15, y: -55 };
  pts[15] = { x: -sign * 18, y: -70 };
  if (gesture === 'open_palm') {
    pts[16] = { x: -sign * 20, y: -90 };
  } else {
    pts[16] = { x: -sign * 12, y: -45 };
  }

  // Pinky
  pts[17] = { x: -sign * 24, y: -30 };
  pts[18] = { x: -sign * 28, y: -45 };
  pts[19] = { x: -sign * 30, y: -58 };
  if (gesture === 'open_palm') {
    pts[20] = { x: -sign * 32, y: -75 };
  } else {
    pts[20] = { x: -sign * 24, y: -40 };
  }

  for (let i = 0; i < 21; i++) {
    const px = mx + pts[i].x;
    const py = my + pts[i].y;
    landmarks.push({
      x: 1 - (px / state.width),
      y: py / state.height,
      z: 0
    });
  }
  return landmarks;
}

function setupMouseSimulation() {
  isMouseSimulating = true;
  
  // Set Sim Mode text in the indicator
  cameraModeText.textContent = 'Sim Mode';
  cameraModeIndicator.classList.add('dark-mode');
  
  let mouseX = state.width / 2;
  let mouseY = state.height / 2;
  let isMouseDown = false;
  let isShiftDown = false;
  let isCtrlDown = false;

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    updateSimulation();
  });

  window.addEventListener('mousedown', (e) => {
    if (e.target.closest('#toolbar') || e.target.closest('#project-selector-container') || e.target.closest('#onboarding-modal') || e.target.closest('#btn-help')) return;
    isMouseDown = true;
    updateSimulation();
  });

  window.addEventListener('mouseup', () => {
    isMouseDown = false;
    updateSimulation();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift') isShiftDown = true;
    if (e.key === 'Control') isCtrlDown = true;
    updateSimulation();
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift') isShiftDown = false;
    if (e.key === 'Control') isCtrlDown = false;
    updateSimulation();
  });

  function updateSimulation() {
    if (!state.isReady) return;

    const results = {
      multiHandLandmarks: [],
      multiHandedness: []
    };

    let gestureR = 'open_palm';
    let gestureL = 'open_palm';

    if (state.currentProject === 'air-draw') {
      if (isMouseDown) {
        gestureR = isCtrlDown ? 'pinch' : 'index_finger';
      } else if (isShiftDown) {
        gestureR = 'fist';
      } else {
        gestureR = 'open_palm';
      }
      results.multiHandLandmarks.push(generateSimulatedHand(mouseX, mouseY, gestureR, true));
      results.multiHandedness.push({ label: 'Right' });
    }
    else if (state.currentProject === 'naruto') {
      let rightOpen = isMouseDown && !isCtrlDown;
      let leftOpen = isMouseDown && isCtrlDown;
      gestureR = rightOpen ? 'open_palm' : 'fist';
      gestureL = leftOpen ? 'open_palm' : 'fist';

      results.multiHandLandmarks.push(generateSimulatedHand(mouseX, mouseY, gestureR, true));
      results.multiHandedness.push({ label: 'Right' });

      results.multiHandLandmarks.push(generateSimulatedHand(state.width - mouseX, mouseY, gestureL, false));
      results.multiHandedness.push({ label: 'Left' });
    }
    else if (state.currentProject === 'fire-ice') {
      gestureR = isMouseDown ? 'pinch' : 'open_palm';
      gestureL = isMouseDown ? 'pinch' : 'open_palm';

      results.multiHandLandmarks.push(generateSimulatedHand(mouseX, mouseY, gestureR, true));
      results.multiHandedness.push({ label: 'Right' });

      results.multiHandLandmarks.push(generateSimulatedHand(state.width - mouseX, mouseY, gestureL, false));
      results.multiHandedness.push({ label: 'Left' });
    }
    else if (state.currentProject === 'neon-lights') {
      gestureR = isMouseDown ? 'pinch' : 'open_palm';
      gestureL = isMouseDown ? 'pinch' : 'open_palm';

      results.multiHandLandmarks.push(generateSimulatedHand(mouseX, mouseY, gestureR, true));
      results.multiHandedness.push({ label: 'Right' });

      results.multiHandLandmarks.push(generateSimulatedHand(state.width - mouseX, mouseY, gestureL, false));
      results.multiHandedness.push({ label: 'Left' });
    }
    else if (state.currentProject === 'blooming') {
      const ratioY = mouseY / state.height;
      const ratioX = mouseX / state.width;

      const landmarksR = generateSimulatedHand(mouseX, mouseY, 'pinch', true);
      const pinchDistR = ratioX * 0.18 + 0.025;
      landmarksR[4].x = landmarksR[8].x + pinchDistR;

      const landmarksL = generateSimulatedHand(state.width - mouseX, mouseY, 'pinch', false);
      const pinchDistL = ratioY * 0.18 + 0.025;
      landmarksL[4].x = landmarksL[8].x - pinchDistL;

      results.multiHandLandmarks.push(landmarksR);
      results.multiHandedness.push({ label: 'Right' });

      results.multiHandLandmarks.push(landmarksL);
      results.multiHandedness.push({ label: 'Left' });
    }

    onMediaPipeResults(results);
  }

  state.updateSimulation = updateSimulation;
}

// ── Main Init ──────────────────────────────────────────────────
async function init() {
  window.addEventListener('resize', resize);
  resize();

  try {
    // Setup MediaPipe Hands
    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.68,
      minTrackingConfidence: 0.68
    });

    hands.onResults(onMediaPipeResults);
    state.handsDetector = hands;

    // Start Webcam
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
    });
    webcamEl.srcObject = stream;
    state.webcamStream = stream;

    await new Promise((resolve) => {
      webcamEl.onloadedmetadata = () => {
        webcamEl.play();
        resolve();
      };
    });

    // Start Camera Utility frame-grabber loop
    const camera = new Camera(webcamEl, {
      onFrame: async () => {
        await hands.send({ image: webcamEl });
      },
      width: 1280, height: 720
    });
    camera.start();
    state.cameraTracker = camera;

    // Complete loader animation and transition
    state.isReady = true;
    const loaderFill = document.querySelector('.loader-bar-fill');
    loaderFill.style.animation = 'none';
    loaderFill.style.width = '100%';
    loaderFill.style.transition = 'width 0.4s ease';

    setTimeout(() => {
      loadingScreen.classList.add('fade-out');
      appEl.classList.remove('hidden');
      projectSelectorContainer.classList.remove('hidden');
      cameraModeIndicator.classList.remove('hidden');
      btnHelp.classList.remove('hidden');
      
      // Default to Air Draw
      setProject('air-draw');
      showOnboarding();
    }, 600);

    setTimeout(() => {
      loadingScreen.style.display = 'none';
    }, 1200);

    // Run render loops
    renderLoop();

  } catch (error) {
    console.warn('Failed to initialize webcam, entering Mouse Simulation mode:', error);
    
    // Show simulation banner
    const simulationBanner = document.createElement('div');
    simulationBanner.id = 'simulation-banner';
    simulationBanner.innerHTML = '⚠️ Webcam unavailable. Mouse simulation active (Left Click = Action/Pinch, Shift = Reset/Fist)';
    document.body.appendChild(simulationBanner);
    
    // Setup mouse simulation listeners
    setupMouseSimulation();
    
    // Complete loader animation and transition
    state.isReady = true;
    const loaderFill = document.querySelector('.loader-bar-fill');
    if (loaderFill) {
      loaderFill.style.animation = 'none';
      loaderFill.style.width = '100%';
      loaderFill.style.transition = 'width 0.4s ease';
    }

    setTimeout(() => {
      loadingScreen.classList.add('fade-out');
      appEl.classList.remove('hidden');
      projectSelectorContainer.classList.remove('hidden');
      cameraModeIndicator.classList.remove('hidden');
      btnHelp.classList.remove('hidden');
      
      // Default to Air Draw
      setProject('air-draw');
      showOnboarding();
    }, 600);

    setTimeout(() => {
      loadingScreen.style.display = 'none';
    }, 1200);

    // Run render loops
    renderLoop();
  }
}

// Bootstrap
init();
