// Video export: plays the ranking reveal on a canvas and records it (video + sound) in real time
const VideoExport = {
  // items: [{rank, name, score}] ordered from 1st place down. Resolves with a blob URL (webm).
  // opts (seconds): intro = title before the first reveal, step = gap between places,
  //                 suspense = extra pause before 1st place, hold = how long the final board stays.
  run(canvas, title, items, opts = {}) {
    return new Promise((resolve, reject) => {
      if (!window.MediaRecorder) return reject(new Error('Este navegador no soporta grabación de video.'));
      const W = canvas.width = 1280, H = canvas.height = 720, g = canvas.getContext('2d');
      const N = items.length;
      const INTRO = opts.intro ?? 1.5, STEP = opts.step ?? 2, SUSPENSE = opts.suspense ?? 0, HOLD = opts.hold ?? 5;
      const revealAt = k => INTRO + (N - 1 - k) * STEP + (k === 0 ? SUSPENSE : 0); // last place appears first
      const END = revealAt(0) + HOLD;

      // Audio graph: tones go to the recording and to the speakers
      const AC = new (window.AudioContext || window.webkitAudioContext)();
      const dest = AC.createMediaStreamDestination();
      const T0 = AC.currentTime + 0.1;
      const tone = (freq, t, dur, type, vol) => {
        const o = AC.createOscillator(), gn = AC.createGain();
        o.type = type; o.frequency.value = freq;
        gn.gain.setValueAtTime(vol, T0 + t);
        gn.gain.exponentialRampToValueAtTime(0.001, T0 + t + dur);
        o.connect(gn); gn.connect(dest); gn.connect(AC.destination);
        o.start(T0 + t); o.stop(T0 + t + dur);
      };
      tone(220, 0, 0.5, 'triangle', 0.2);
      items.forEach((it, k) => {
        const t = revealAt(k);
        if (k > 0) {
          tone(300 + (N - k) * 40, t, 0.25, 'square', 0.1);
          tone(600 + (N - k) * 40, t + 0.08, 0.3, 'triangle', 0.15);
        } else {
          [523, 659, 784, 1047].forEach((fr, x) => tone(fr, t + x * 0.12, 1, 'triangle', 0.22)); // fanfare
        }
      });

      const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5e6 });
      const chunks = [];
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => { AC.close(); resolve(URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))); };

      // Confetti for the winner
      const confetti = Array.from({ length: 140 }, () => ({
        x: Math.random() * W, y0: -Math.random() * 500, vy: 160 + Math.random() * 220,
        vx: (Math.random() - 0.5) * 90, s: 6 + Math.random() * 8, c: `hsl(${Math.random() * 360},85%,60%)`
      }));

      const top = 140, rh = Math.min(90, (H - top - 30) / N);
      const fills = ['#f5c542', '#cfd6e4', '#d08a4e'];
      const clamp = v => Math.max(0, Math.min(1, v));

      const frame = () => {
        const t = (performance.now() - start) / 1000;
        const bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#10162b'); bg.addColorStop(1, '#1d2a55');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.globalAlpha = clamp(t / 0.6);
        g.fillStyle = '#fff'; g.font = 'bold 52px Georgia,serif'; g.fillText(title, W / 2, 55);
        g.fillStyle = '#9db4ff'; g.font = '24px Segoe UI,sans-serif'; g.fillText('Top ' + N, W / 2, 105);
        g.globalAlpha = 1;

        items.forEach((it, k) => {
          const y = top + k * rh, h = rh - 8, tr = revealAt(k);
          g.beginPath(); g.roundRect(120, y, W - 240, h, 12);
          if (t < tr) { // placeholder slot
            g.globalAlpha = 0.18; g.fillStyle = '#fff'; g.fill(); g.globalAlpha = 1;
            g.fillStyle = 'rgba(255,255,255,.4)'; g.font = `bold ${h * 0.5}px Georgia,serif`;
            g.textAlign = 'center'; g.fillText(it.rank, 170, y + h / 2);
            return;
          }
          const e = 1 - Math.pow(1 - clamp((t - tr) / 0.6), 3); // ease-out slide-in
          g.save(); g.translate((1 - e) * W, 0);
          const win = it.rank <= 3;
          g.beginPath(); g.roundRect(120, y, W - 240, h, 12);
          g.fillStyle = win ? fills[it.rank - 1] : '#3b4a7d'; g.fill();
          g.fillStyle = win ? '#1b1f2a' : '#fff';
          g.font = `bold ${h * 0.55}px Georgia,serif`; g.textAlign = 'center'; g.fillText(it.rank, 170, y + h / 2);
          g.font = `600 ${Math.min(40, h * 0.5)}px Segoe UI,sans-serif`; g.textAlign = 'left'; g.fillText(it.name, 230, y + h / 2);
          g.textAlign = 'right'; g.font = `bold ${Math.min(40, h * 0.5)}px Segoe UI,sans-serif`; g.fillText(it.score, W - 150, y + h / 2);
          g.restore();
        });

        if (t > revealAt(0)) { // winner confetti
          const dt = t - revealAt(0);
          confetti.forEach(p => { g.fillStyle = p.c; g.fillRect(p.x + p.vx * dt, p.y0 + p.vy * dt, p.s, p.s * 0.6); });
        }
        if (t > END) { rec.stop(); return; }
        requestAnimationFrame(frame);
      };

      let start = performance.now() + 100; // matches the 0.1s audio offset
      rec.start();
      requestAnimationFrame(frame);
    });
  }
};
