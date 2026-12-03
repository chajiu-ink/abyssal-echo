(function () {
  'use strict';

  const signals = [
    { id: 'jelly', name: '灯笼水母', hold: 5000, drift: 2 },
    { id: 'ray', name: '幽翼蝠鲼', hold: 4200, drift: 29 },
    { id: 'whale', name: '远歌抹香鲸', hold: 3500, drift: 11 }
  ];
  const saveKey = 'abyssal-echo.dive.v1';
  const tau = Math.PI * 2;
  const clamp = (number, min, max) => Math.max(min, Math.min(max, number));

  function freshDive(session = 1) {
    // Vary the route each dive, with enough separation that the last catch cannot give away the next one.
    const lanes = [0.27, 0.52, 0.76];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    const targets = lanes.map(x => ({ x: x + (Math.random() - 0.5) * 0.085, y: 0.32 + Math.random() * 0.31 }));
    return { session, targets, phase: 'ready', pings: 0, history: [] };
  }

  function readDive() {
    try {
      const saved = JSON.parse(localStorage.getItem(saveKey));
      if (!saved || !Number.isSafeInteger(saved.session) || saved.session < 1 ||
          !Number.isSafeInteger(saved.pings) || !Array.isArray(saved.history) || saved.history.length > 3 ||
          !Array.isArray(saved.targets) || saved.targets.length !== 3) return freshDive();
      if (!saved.targets.every(p => p && p.x >= 0.18 && p.x <= 0.83 && p.y >= 0.26 && p.y <= 0.7) ||
          !saved.history.every((item, i) => item && item.id === signals[i].id && Number.isSafeInteger(item.pings) && item.pings > 0) ||
          saved.pings < saved.history.reduce((total, item) => total + item.pings, 0)) return freshDive();
      if (saved.history.length === 3) saved.phase = 'complete';
      else if (saved.history.length > 0 && saved.phase === 'found') saved.phase = 'found';
      else saved.phase = saved.pings ? 'search' : 'ready';
      return saved;
    } catch { return freshDive(); }
  }

  function create({ canvas, onState = () => {}, onCue = () => {} }) {
    const ctx = canvas.getContext('2d');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let dive = readDive();
    let message = restoredMessage();
    let width = 1, height = 1, density = 1;
    let simTime = 0, lastFrame = 0, lastPaint = -100;
    let paused = false, hovered = false, dragging = null, aimByKey = false;
    let aim = { x: 0.5, y: 0.6 };
    let sweep = null, echo = null, miss = null;
    let lastSent = -Infinity;
    const flecks = Array.from({ length: 24 }, () => ({
      x: Math.random(), y: Math.random(), size: 0.45 + Math.random() * 0.9,
      light: 0.07 + Math.random() * 0.20, speed: Math.random() * 0.8 + 0.3
    }));

    function restoredMessage() {
      if (dive.phase === 'complete') return '三道回声已归档，本航次采录完成。';
      if (dive.phase === 'found') return `已采录${signals[dive.history.length - 1].name}，可以继续下潜。`;
      if (dive.phase === 'search') return '航程已恢复，发射声呐重新追踪回波。';
      return '发射第一束声呐，寻找回应的生物。';
    }

    function persist() {
      try { localStorage.setItem(saveKey, JSON.stringify(dive)); } catch { /* Play without storage. */ }
    }

    function getState() {
      return {
        phase: dive.phase, found: dive.history.length, pings: dive.pings, session: dive.session,
        history: dive.history.map(item => ({ ...item })), message
      };
    }

    function tell(text) {
      message = text;
      onState(getState());
    }

    function signalIndex() {
      return (dive.phase === 'found' || dive.phase === 'complete')
        ? dive.history.length - 1 : dive.history.length;
    }

    function target(at = simTime) {
      const i = signalIndex();
      const pos = dive.targets[i];
      const sway = motion.matches ? 0 : Math.min(signals[i].drift, hitRadius() * 0.75) * Math.min(1, width / 600);
      const period = i === 1 ? 1020 : 1700;
      return { x: pos.x * width + sway * Math.sin(at / period + i), y: pos.y * height + sway * 0.6 * Math.cos(at / (period * 1.4) + i) };
    }

    function hitRadius() { return clamp(Math.min(width, height) * 0.12, 27, 47); }

    function ping() {
      if (paused || dive.phase === 'complete' || simTime - lastSent < 450) return;
      const startOfLeg = dive.phase === 'found' || dive.phase === 'ready';
      if (startOfLeg) { aim = { x: 0.5, y: 0.67 }; aimByKey = false; }
      dive.phase = 'search';
      const source = { x: aim.x * width, y: aim.y * height };
      const point = target();
      const velocity = Math.max(360, Math.hypot(width, height) * 0.86);
      const reach = Math.hypot(point.x - source.x, point.y - source.y) / velocity * 1000;
      sweep = { x: aim.x, y: aim.y, sent: simTime, arrival: simTime + Math.max(220, reach), velocity, returned: false };
      lastSent = simTime;
      echo = null;
      miss = null;
      dive.pings++;
      persist();
      onCue('ping', signalIndex(), aim.x * 2 - 1);
      tell('脉冲已发出，留意海中亮起的回波。');
      canvas.focus({ preventScroll: true });
    }

    function advance() {
      if (sweep && !sweep.returned && simTime >= sweep.arrival) {
        sweep.returned = true;
        const i = signalIndex();
        echo = { started: simTime, expires: simTime + signals[i].hold };
        dive.phase = 'echo';
        onCue('echo', i, clamp(target().x / width * 2 - 1, -1, 1));
        const hints = ['发现回波！点中发光的声源，或移动准星后按 Enter。', '声源正在滑翔。跟随它的翼尖，点中移动的光影。', '岩壁反射出多道回音。找到藏有鲸影的那一道。'];
        tell(hints[i]);
      }
      if (sweep && simTime - sweep.sent > 1650) sweep = null;
      if (echo && dive.phase === 'echo' && simTime >= echo.expires) {
        dive.phase = 'search';
        tell('回波渐弱。凭记忆定位，或再发射一次声呐。');
      }
      if (miss && simTime - miss.at > 750) miss = null;
    }

    function locate() {
      if (paused || dive.phase === 'found' || dive.phase === 'complete') return;
      if (dive.phase === 'ready') { ping(); return; }
      if (!echo) { if (!sweep) tell('发射声呐，待回声亮起后定位。'); return; }
      const point = target();
      const dx = point.x - aim.x * width, dy = point.y - aim.y * height;
      const i = signalIndex();
      const radius = hitRadius();
      if (Math.hypot(dx, dy) > radius) {
        miss = { x: aim.x, y: aim.y, at: simTime };
        const direction = `${Math.abs(dx) > radius * 0.5 ? (dx < 0 ? '左' : '右') : ''}${Math.abs(dy) > radius * 0.5 ? (dy < 0 ? '上' : '下') : ''}`;
        onCue('miss', i, aim.x * 2 - 1);
        tell(`声源在准星${direction}方。调整位置，或再发一次声呐。`);
        return;
      }
      const recorded = dive.history.reduce((total, item) => total + item.pings, 0);
      dive.history.push({ id: signals[i].id, pings: dive.pings - recorded });
      sweep = null;
      miss = null;
      echo = { started: simTime, expires: Infinity };
      lastSent = -Infinity;
      dive.phase = dive.history.length === signals.length ? 'complete' : 'found';
      persist();
      onCue('found', i, point.x / width * 2 - 1);
      if (dive.phase === 'complete') onCue('complete', i, 0);
      tell(dive.phase === 'complete' ? '三道回声已归档，本航次采录完成。' : `已采录${signals[i].name}。继续下潜，寻找下一道回声。`);
    }

    function reset() {
      dive = freshDive(dive.session + 1);
      sweep = echo = miss = null;
      lastSent = -Infinity;
      aim = { x: 0.5, y: 0.6 };
      aimByKey = false;
      persist();
      tell(restoredMessage());
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      density = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
      draw();
    }

    function ring(x, y, r, color, lineWidth = 1) {
      if (r <= 0.25) return;
      ctx.beginPath(); ctx.arc(x, y, r, 0, tau);
      ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.stroke();
    }

    function strokeShape(commands) {
      ctx.beginPath(); commands(); ctx.stroke();
    }

    // A brief phosphor tracing accompanies each animal's own echo envelope.
    function traceAnimal(i, wave) {
      if (i === 0) {
        strokeShape(() => {
          ctx.moveTo(-15, 0); ctx.bezierCurveTo(-16, -22, 15, -23, 15, 0);
          ctx.quadraticCurveTo(8, -4, 3, 0); ctx.quadraticCurveTo(-2, -4, -6, 0); ctx.quadraticCurveTo(-10, -3, -15, 0);
        });
        for (let k = 0; k < 5; k++) {
          const x = k * 5.2 - 10.4, bend = Math.sin(wave + k * 0.7) * 4;
          strokeShape(() => { ctx.moveTo(x, 2); ctx.bezierCurveTo(x - 4, 8, x + bend + 4, 12, x + bend, 17 + (k % 2) * 5); });
        }
      } else if (i === 1) {
        const lift = Math.sin(wave) * 3;
        strokeShape(() => {
          ctx.moveTo(-3, -7); ctx.quadraticCurveTo(-11, -1, -29, -8 + lift);
          ctx.quadraticCurveTo(-18, 5, -4, 7); ctx.lineTo(0, 12); ctx.lineTo(4, 7);
          ctx.quadraticCurveTo(17, 4, 29, -8 + lift); ctx.quadraticCurveTo(11, -1, 3, -7);
          ctx.quadraticCurveTo(0, -10, -3, -7); ctx.moveTo(0, 11); ctx.quadraticCurveTo(0, 17, 5, 24);
        });
      } else {
        strokeShape(() => {
          ctx.moveTo(-23, -6); ctx.bezierCurveTo(-13, -13, 1, -8, 12, -3);
          ctx.quadraticCurveTo(17, 0, 21, -1); ctx.lineTo(27, -8); ctx.quadraticCurveTo(29, -2, 24, 2);
          ctx.lineTo(29, 6); ctx.quadraticCurveTo(24, 7, 20, 3);
          ctx.bezierCurveTo(10, 3, 7, 8, -8, 7); ctx.lineTo(-5, 12); ctx.quadraticCurveTo(-12, 11, -15, 6);
          ctx.quadraticCurveTo(-25, 6, -25, 2); ctx.quadraticCurveTo(-26, -4, -23, -6);
        });
      }
    }

    function drawTarget() {
      const found = dive.phase === 'found' || dive.phase === 'complete';
      if (!found && dive.phase !== 'echo') return;
      const point = target(), radius = hitRadius();
      const age = echo ? simTime - echo.started : 400;
      const fade = found ? 0.92 : clamp((echo.expires - simTime) / 1050, 0, 1);
      const progress = motion.matches ? 0.3 : (age % 1350) / 1350;
      const ink = found ? '255,190,113' : '139,255,236';
      if (!found && signalIndex() === 2) {
        // The canyon gives back two diffuse reflections. Only the direct return resolves a body.
        for (const side of [-1, 1]) {
          let x = point.x + side * width * 0.22;
          if (x < width * 0.12 || x > width * 0.88) x = point.x - side * width * 0.36;
          const y = clamp(point.y + side * height * 0.16, height * 0.23, height * 0.76);
          const beat = motion.matches ? 0.4 : ((age + side * 240 + 1350) % 1350) / 1350;
          ring(x, y, radius * (0.5 + beat), `rgba(${ink},${fade * (0.6 - beat * 0.43)})`);
          ring(x, y, radius * 0.56, `rgba(${ink},${fade * 0.23})`);
        }
      }
      if (!found && signalIndex() === 1 && !motion.matches) {
        for (const delay of [480, 840]) {
          const tail = target(simTime - delay);
          ctx.save(); ctx.translate(tail.x, tail.y); ctx.strokeStyle = `rgba(${ink},${fade * (delay === 480 ? 0.19 : 0.09)})`;
          ctx.lineWidth = 1; traceAnimal(1, (simTime - delay) / 450); ctx.restore();
        }
      }
      ctx.save(); ctx.translate(point.x, point.y);
      ctx.globalAlpha = fade;
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, radius * 2.1);
      glow.addColorStop(0, `rgba(${ink},0.27)`); glow.addColorStop(0.45, `rgba(${ink},0.12)`); glow.addColorStop(1, `rgba(${ink},0)`);
      ctx.fillStyle = glow; ctx.fillRect(-radius * 2.2, -radius * 2.2, radius * 4.4, radius * 4.4);
      if (!motion.matches) ring(0, 0, radius * (0.8 + progress * 1.1), `rgba(${ink},${0.65 * (1 - progress)})`);
      ctx.setLineDash([3, 5]); ring(0, 0, radius * 0.97, `rgba(${ink},0.55)`); ctx.setLineDash([]);
      ctx.strokeStyle = `rgb(${ink})`; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = `rgb(${ink})`; ctx.shadowBlur = 7;
      const scale = clamp(radius / 37, 0.78, 1.12);
      ctx.scale(scale, scale); traceAnimal(signalIndex(), motion.matches ? 0 : simTime / 450);
      ctx.restore();
    }

    function draw() {
      if (!ctx) return;
      ctx.setTransform(density, 0, 0, density, 0, 0); ctx.clearRect(0, 0, width, height);
      if (!motion.matches) {
        for (const f of flecks) {
          const x = (f.x * width + simTime / 1200 * f.speed) % width;
          const y = (f.y * height - simTime / 770 * f.speed % height + height) % height;
          ctx.beginPath(); ctx.arc(x, y, f.size, 0, tau); ctx.fillStyle = `rgba(181,241,238,${f.light})`; ctx.fill();
        }
      }
      if (sweep && !motion.matches) {
        const age = (simTime - sweep.sent) / 1000;
        const r = Math.max(0, age * sweep.velocity), x = sweep.x * width, y = sweep.y * height;
        const alpha = clamp(1 - age / 1.45, 0, 1);
        if (r > 2 && alpha > 0) {
          const front = ctx.createRadialGradient(x, y, Math.max(0, r - 24), x, y, r);
          front.addColorStop(0, 'rgba(112,246,222,0)'); front.addColorStop(1, `rgba(112,246,222,${alpha * 0.14})`);
          ctx.beginPath(); ctx.arc(x, y, r, 0, tau); ctx.fillStyle = front; ctx.fill();
          ring(x, y, r, `rgba(153,255,229,${alpha * 0.88})`, 1.4);
          ring(x, y, r - 11, `rgba(126,231,215,${alpha * 0.25})`);
        }
      }
      drawTarget();
      if ((aimByKey || hovered) && (dive.phase === 'search' || dive.phase === 'echo')) {
        const x = aim.x * width, y = aim.y * height;
        ctx.save(); ctx.translate(x, y); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(225,255,244,.83)';
        strokeShape(() => {
          ctx.moveTo(-12, 0); ctx.lineTo(-5, 0); ctx.moveTo(5, 0); ctx.lineTo(12, 0);
          ctx.moveTo(0, -12); ctx.lineTo(0, -5); ctx.moveTo(0, 5); ctx.lineTo(0, 12);
        }); ring(0, 0, 2, 'rgba(225,255,244,.75)'); ctx.restore();
      }
      if (miss) {
        const age = (simTime - miss.at) / 750, x = miss.x * width, y = miss.y * height;
        ring(x, y, 12 + (motion.matches ? 0 : age * 12), `rgba(255,156,99,${1 - age})`, 1.5);
      }
    }

    function frame(now) {
      if (!paused && !document.hidden) {
        const delta = lastFrame ? clamp(now - lastFrame, 0, 90) : 0;
        simTime += delta;
        advance();
        const active = sweep || dive.phase === 'echo' || miss || aimByKey || hovered;
        if (now - lastPaint >= (active ? 15 : 55)) { draw(); lastPaint = now; }
      }
      lastFrame = now;
      requestAnimationFrame(frame);
    }

    function moveAim(event) {
      const rect = canvas.getBoundingClientRect();
      aim = { x: clamp((event.clientX - rect.left) / rect.width, 0, 1), y: clamp((event.clientY - rect.top) / rect.height, 0, 1) };
    }

    canvas.tabIndex = 0;
    if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', '声呐视野，空格发射，方向键瞄准，回车采录');
    canvas.addEventListener('pointerdown', event => {
      if (paused || !event.isPrimary || event.button !== 0) return;
      dragging = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    canvas.addEventListener('pointermove', event => {
      if (paused || !event.isPrimary || event.pointerType === 'touch') return;
      hovered = true; aimByKey = false; moveAim(event);
    });
    canvas.addEventListener('pointerleave', () => { hovered = false; });
    canvas.addEventListener('pointercancel', () => { dragging = null; });
    canvas.addEventListener('pointerup', event => {
      if (paused || !dragging || event.pointerId !== dragging.id) return;
      const tap = Math.hypot(event.clientX - dragging.x, event.clientY - dragging.y) < 18;
      dragging = null;
      if (!tap) return;
      aimByKey = false; moveAim(event); canvas.focus({ preventScroll: true }); locate();
    });
    canvas.addEventListener('keydown', event => {
      if (paused || event.altKey || event.ctrlKey || event.metaKey) return;
      const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
      const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
      const space = event.code === 'Space' || event.key === ' ';
      if (!dx && !dy && !space && event.key !== 'Enter') return;
      event.preventDefault(); event.stopPropagation();
      if (dx || dy) {
        const step = event.shiftKey ? 6 : clamp(Math.min(width, height) * 0.06, 13, 24);
        aimByKey = true; aim.x = clamp(aim.x + dx * step / width, 0.03, 0.97); aim.y = clamp(aim.y + dy * step / height, 0.05, 0.95); draw();
      } else if (!event.repeat) { if (space) ping(); else locate(); }
    });
    canvas.addEventListener('blur', () => { aimByKey = false; });
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { lastFrame = 0; });
    resize();
    requestAnimationFrame(frame);
    queueMicrotask(() => onState(getState()));
    return {
      getState, ping, locate, reset,
      setPaused(value) { paused = !!value; dragging = null; lastFrame = 0; }
    };
  }

  window.SonarGame = { create };
})();
