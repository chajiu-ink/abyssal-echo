(() => {
  'use strict';

  let context;
  let master;
  let muted = false;
  const groups = new Set();
  const floor = 0.0001;
  const level = 0.64;

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || muted) return;
    try {
      if (!context || context.state === 'closed') {
        context = new Audio({ latencyHint: 'interactive' });
        master = context.createGain();
        master.gain.value = level;
        master.connect(context.destination);
      }
      if (context.state !== 'running') {
        const resumed = context.resume();
        if (resumed) resumed.catch(() => {});
      }
    } catch {
      // Visual cues remain available on devices without audio output.
    }
  }

  function ready() {
    if (muted) return false;
    if (window.navigator?.userActivation?.isActive) unlock();
    return Boolean(master && context.state !== 'closed');
  }

  function group(pan = 0, preview = false) {
    const gain = context.createGain();
    const position = context.createStereoPanner?.();
    if (position) {
      position.pan.value = Number.isFinite(pan) ? Math.max(-1, Math.min(1, pan)) : 0;
      gain.connect(position);
      position.connect(master);
    } else {
      gain.connect(master);
    }
    const channel = { gain, position, voices: new Set(), preview, ending: false };
    groups.add(channel);
    return channel;
  }

  // A pitch contour contains [seconds from onset, frequency] pairs.
  function tone(channel, at, duration, hz, volume, options = {}) {
    const { type = 'sine', attack = 0.016, hold = attack, contour = [] } = options;
    const source = context.createOscillator();
    const envelope = context.createGain();
    source.type = type;
    source.frequency.setValueAtTime(hz, at);
    for (const [time, pitch] of contour) {
      source.frequency.exponentialRampToValueAtTime(pitch, at + time);
    }
    envelope.gain.setValueAtTime(floor, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + attack);
    if (hold > attack) {
      envelope.gain.exponentialRampToValueAtTime(volume * 0.83, at + hold);
    }
    envelope.gain.exponentialRampToValueAtTime(floor, at + duration);
    source.connect(envelope);
    envelope.connect(channel.gain);
    channel.voices.add(source);
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
      channel.voices.delete(source);
      if (channel.voices.size === 0) {
        channel.gain.disconnect();
        channel.position?.disconnect();
        groups.delete(channel);
      }
    };
    source.start(at);
    source.stop(at + duration + 0.01);
  }

  function hush(channel) {
    if (channel.ending) return;
    channel.ending = true;
    const now = context.currentTime;
    channel.gain.gain.setValueAtTime(1, now);
    channel.gain.gain.linearRampToValueAtTime(0, now + 0.035);
    for (const voice of channel.voices) voice.stop(now + 0.04);
  }

  function stop() {
    for (const channel of groups) hush(channel);
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (muted) stop();
    if (master && context.state !== 'closed') {
      master.gain.setTargetAtTime(muted ? 0 : level, context.currentTime, 0.012);
    }
  }

  function jelly(channel, at, strength) {
    const notes = [[0, 587.33], [0.28, 880], [0.58, 1174.66]];
    for (const [delay, hz] of notes) {
      tone(channel, at + delay, 0.92, hz, 0.13 * strength);
      tone(channel, at + delay, 0.29, hz * 2.71, 0.027 * strength);
    }
  }

  function ray(channel, at, strength) {
    for (const [delay, multiplier, volume] of [[0, 1, 0.17], [0.075, 2, 0.042]]) {
      tone(channel, at + delay, 1.14, 220 * multiplier, volume * strength, {
        type: 'triangle', attack: 0.11, hold: 0.64,
        contour: [[0.3, 277.18 * multiplier], [0.57, 415.3 * multiplier],
          [0.74, 440 * multiplier], [1.1, 392 * multiplier]]
      });
    }
    tone(channel, at + 0.93, 0.75, 330, 0.075 * strength, {
      attack: 0.075, contour: [[0.22, 440], [0.65, 493.88]]
    });
  }

  function whale(channel, at, strength) {
    for (const [harmonic, volume] of [[1, 0.24], [2, 0.12], [3, 0.07], [4.02, 0.021]]) {
      tone(channel, at, 2.36, 147 * harmonic, volume * strength, {
        attack: 0.26, hold: 1.38, contour: [
          [0.48, 171 * harmonic], [0.75, 166 * harmonic], [0.98, 170 * harmonic],
          [1.32, 147 * harmonic], [1.75, 110 * harmonic], [2.26, 98 * harmonic]
        ]
      });
    }
  }

  const motifs = [jelly, ray, whale];
  const lengths = [1.5, 1.7, 2.36];

  function cue(kind, index = 0, pan = 0) {
    if (!['ping', 'echo', 'miss', 'found', 'complete'].includes(kind) || !ready()) return;
    for (const playing of groups) if (playing.preview) hush(playing);
    const channel = group(pan);
    const at = context.currentTime + 0.012;
    const species = Number.isInteger(index) && index >= 0 && index < 3 ? index : 0;
    if (kind === 'ping') {
      tone(channel, at, 0.64, 740, 0.2, { contour: [[0.1, 587.33], [0.61, 560]] });
      tone(channel, at + 0.2, 0.48, 587.33, 0.047);
    } else if (kind === 'echo') {
      const hz = [880, 440, 196][species];
      tone(channel, at, 0.49, hz, 0.15, { attack: 0.045, contour: [[0.4, hz * 0.94]] });
      tone(channel, at + 0.18, 0.52, hz * 1.5, 0.057);
    } else if (kind === 'miss') {
      tone(channel, at, 0.4, 176, 0.1, { type: 'triangle', contour: [[0.36, 125]] });
    } else if (kind === 'found') {
      motifs[species](channel, at, 0.9);
    } else {
      [293.66, 369.99, 440, 587.33].forEach((hz, i) => {
        tone(channel, at + i * 0.14, 1.32, hz, 0.105, { attack: 0.065 });
      });
    }
  }

  function sample(index) {
    if (!Number.isInteger(index) || !motifs[index] || !ready()) return 0;
    stop();
    motifs[index](group(0, true), context.currentTime + 0.02, 1);
    return lengths[index] + 0.02;
  }

  function replay(indices) {
    if (!Array.isArray(indices) || !ready()) return 0;
    stop();
    const start = context.currentTime + 0.025;
    let duration = 0;
    let onset = 0;
    for (const index of indices) {
      if (!Number.isInteger(index) || !motifs[index]) continue;
      const channel = group([-0.32, 0.32, 0][index], true);
      motifs[index](channel, start + onset, 0.91);
      duration = onset + lengths[index];
      onset += 1.22;
    }
    return duration > 0 ? duration + 0.025 : 0;
  }

  function strike(track, beat) {
    if (!Number.isInteger(track) || track < 0 || track > 2 || !ready()) return;
    for (const active of groups) if (active.track === track) hush(active);
    const channel = group([-0.32, 0.32, 0][track], true);
    channel.track = track;
    const at = context.currentTime + 0.012;
    const hz = [587.33, 659.25, 739.99, 880, 783.99, 739.99, 659.25, 493.88][beat % 8];
    if (track === 0) {
      tone(channel, at, 0.76, hz, 0.18);
      tone(channel, at, 0.25, hz * 2.71, 0.036);
    } else if (track === 1) {
      tone(channel, at, 0.69, hz / 2.5, 0.14, {
        type:'triangle', attack:0.08, hold:0.3, contour:[[0.24,hz/2],[0.59,hz/2.04]]
      });
    } else {
      const bass = beat < 4 ? 146.83 : 110;
      for (const harmonic of [1,2,3]) {
        tone(channel, at, 1.18, bass*harmonic, 0.17/harmonic, {
          attack:0.12, hold:0.55, contour:[[0.32,bass*harmonic*1.07],[1.02,bass*harmonic*.86]]
        });
      }
    }
  }

  window.EchoAudio = { unlock, setMuted, cue, sample, replay, strike, stop };
})();
