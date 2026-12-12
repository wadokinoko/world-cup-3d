import * as THREE from 'three';
import { HostCountry, MatchBallItem, Nation } from '../types/game';

export function drawFlagOnCanvas(ctx: CanvasRenderingContext2D, nation: Nation, w: number, h: number) {
  const { type, colors } = nation.flagSpec;
  ctx.clearRect(0, 0, w, h);

  if (type === 'circle') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colors[1];
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'tricolor_v') {
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((w / colors.length) * i, 0, w / colors.length + 1, h);
    });
  } else if (type === 'tricolor_h' || type === 'spain') {
    if (type === 'spain') {
      ctx.fillStyle = colors[0];
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = colors[1];
      ctx.fillRect(0, h * 0.25, w, h * 0.5);
      ctx.fillStyle = colors[0];
      ctx.fillRect(w * 0.2, h * 0.36, w * 0.12, h * 0.28);
    } else {
      colors.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(0, (h / colors.length) * i, w, h / colors.length + 1);
      });
    }
  } else if (type === 'cross') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colors[1];
    ctx.fillRect(w * 0.42, 0, w * 0.16, h);
    ctx.fillRect(0, h * 0.4, w, h * 0.2);
  } else if (type === 'brazil') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colors[1];
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.14);
    ctx.lineTo(w * 0.86, h / 2);
    ctx.lineTo(w / 2, h * 0.86);
    ctx.lineTo(w * 0.14, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = colors[2];
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'argentina') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colors[1];
    ctx.fillRect(0, h / 3, w, h / 3);
    ctx.fillStyle = colors[2];
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'portugal') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w * 0.4, h);
    ctx.fillStyle = colors[1];
    ctx.fillRect(w * 0.4, 0, w * 0.6, h);
    ctx.fillStyle = colors[2];
    ctx.beginPath();
    ctx.arc(w * 0.4, h / 2, h * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'croatia') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h / 3);
    ctx.fillStyle = colors[1];
    ctx.fillRect(0, h / 3, w, h / 3);
    ctx.fillStyle = colors[2];
    ctx.fillRect(0, (h * 2) / 3, w, h / 3);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ff0000' : '#ffffff';
        ctx.fillRect(w * 0.41 + c * (w * 0.06), h * 0.3 + r * (h * 0.12), w * 0.06, h * 0.12);
      }
    }
  } else if (type === 'morocco') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = colors[1];
    ctx.lineWidth = Math.max(2, w * 0.03);
    ctx.beginPath();
    const cx = w / 2;
    const cy = h / 2;
    const rad = h * 0.22;
    for (let i = 0; i <= 5; i++) {
      const a = ((i * 2) % 5) * ((Math.PI * 2) / 5) - Math.PI / 2;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (type === 'korea') {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colors[1];
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.24, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = colors[2];
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.24, 0, Math.PI);
    ctx.fill();
  } else if (type === 'canton') {
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 === 0 ? colors[0] : colors[1];
      ctx.fillRect(0, (h / 7) * i, w, h / 7 + 1);
    }
    ctx.fillStyle = colors[2];
    ctx.fillRect(0, 0, w * 0.44, h * 0.56);
  } else {
    ctx.fillStyle = nation.primaryColor;
    ctx.fillRect(0, 0, w, h);
  }
}

export function createFlagTexture(nation: Nation, anisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 170;
  const ctx = canvas.getContext('2d')!;
  drawFlagOnCanvas(ctx, nation, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 0; y < canvas.height; y += 4) {
    ctx.fillRect(0, y, canvas.width, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createJerseyTexture(
  nation: Nation,
  shirtNumber: number,
  isGK: boolean,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const primary = isGK ? nation.gkColor : nation.primaryColor;
  const secondary = isGK ? '#0f172a' : nation.secondaryColor;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 512);

  if (!isGK) {
    if (nation.kitPattern === 'stripes') {
      ctx.fillStyle = secondary;
      for (let x = 0; x < 512; x += 64) {
        ctx.fillRect(x, 0, 30, 512);
      }
    } else if (nation.kitPattern === 'sash') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(0, 80);
      ctx.lineTo(512, 340);
      ctx.lineTo(512, 430);
      ctx.lineTo(0, 170);
      ctx.closePath();
      ctx.fill();
    } else if (nation.kitPattern === 'hoops') {
      ctx.fillStyle = secondary;
      for (let y = 0; y < 512; y += 64) {
        for (let x = 0; x < 512; x += 64) {
          if (((x / 64) + (y / 64)) % 2 === 0) {
            ctx.fillRect(x, y, 64, 64);
          }
        }
      }
    } else if (nation.kitPattern === 'halves') {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 0, 256, 512);
    } else {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, 0, 512, 38);
      ctx.fillRect(0, 476, 512, 36);
    }
  } else {
    // Subtle geometric GK chest pattern
    ctx.fillStyle = 'rgba(15,23,42,0.16)';
    for (let y = 60; y < 440; y += 48) {
      ctx.fillRect(0, y, 512, 14);
    }
  }

  // Breathable mesh fabric micro-weave & subtle athletic rib shading
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = 0; y < 512; y += 6) {
    ctx.fillRect(0, y, 512, 2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let x = 0; x < 512; x += 8) {
    ctx.fillRect(x, 0, 2, 512);
  }

  // Side ventilation panels
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(244, 140, 24, 340);
  ctx.fillRect(0, 140, 14, 340);
  ctx.fillRect(498, 140, 14, 340);

  // LatheGeometry wraps U=0.25 (x≈128) back/front depending on seam: place crest at front-chest (x≈358) and crisp number on back (x=128) & chest-center (x=384)
  // Embroidered Federation Shield Crest on Front Left Chest
  ctx.fillStyle = secondary;
  ctx.beginPath();
  ctx.arc(348, 165, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.stroke();

  const textColor =
    primary.toLowerCase() === '#f8fafc' || primary.toLowerCase() === '#facc15' ? '#0f172a' : '#ffffff';
  const outlineColor = textColor === '#ffffff' ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.85)';

  // Nation code banner across upper back
  ctx.fillStyle = textColor;
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(nation.code, 128, 142);

  // Large bold back jersey number with metallic outline
  ctx.font = 'bold 116px sans-serif';
  ctx.lineWidth = 7;
  ctx.strokeStyle = outlineColor;
  ctx.strokeText(String(shirtNumber), 128, 250);
  ctx.fillStyle = textColor;
  ctx.fillText(String(shirtNumber), 128, 250);

  // Small front chest jersey number
  ctx.font = 'bold 42px sans-serif';
  ctx.lineWidth = 4;
  ctx.strokeText(String(shirtNumber), 384, 225);
  ctx.fillText(String(shirtNumber), 384, 225);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createTurfTexture(
  pattern: HostCountry['turfPattern'],
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1360;
  const ctx = canvas.getContext('2d')!;

  const pitchW = canvas.width;
  const pitchH = canvas.height;

  ctx.fillStyle = '#1f7a38';
  ctx.fillRect(0, 0, pitchW, pitchH);

  if (pattern === 'stripes') {
    const bands = 18;
    const bw = pitchW / bands;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#23863e' : '#1b6d31';
      ctx.fillRect(i * bw, 0, bw + 1, pitchH);
    }
  } else if (pattern === 'checker') {
    const cols = 16;
    const rows = 10;
    const cw = pitchW / cols;
    const ch = pitchH / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#23863e' : '#1b6d31';
        ctx.fillRect(c * cw, r * ch, cw + 1, ch + 1);
      }
    }
  } else {
    ctx.fillStyle = '#1b6d31';
    ctx.fillRect(0, 0, pitchW, pitchH);
    for (let r = 12; r >= 1; r--) {
      ctx.fillStyle = r % 2 === 0 ? '#248940' : '#1b6d31';
      ctx.beginPath();
      ctx.arc(pitchW / 2, pitchH / 2, r * 95, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(Math.random() * pitchW, Math.random() * pitchH, 3, 2);
  }

  const mx = 74;
  const my = 52;
  const fw = pitchW - mx * 2;
  const fh = pitchH - my * 2;

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 6;

  ctx.strokeRect(mx, my, fw, fh);

  ctx.beginPath();
  ctx.moveTo(pitchW / 2, my);
  ctx.lineTo(pitchW / 2, my + fh);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pitchW / 2, pitchH / 2, fh * 0.135, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(pitchW / 2, pitchH / 2, 7, 0, Math.PI * 2);
  ctx.fill();

  const penW = fw * 0.157;
  const penH = fh * 0.593;
  const penY = my + (fh - penH) / 2;

  const sixW = fw * 0.052;
  const sixH = fh * 0.269;
  const sixY = my + (fh - sixH) / 2;

  ctx.strokeRect(mx, penY, penW, penH);
  ctx.strokeRect(mx, sixY, sixW, sixH);
  ctx.beginPath();
  ctx.arc(mx + fw * 0.105, pitchH / 2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx + fw * 0.105, pitchH / 2, fh * 0.135, -0.64, 0.64);
  ctx.stroke();

  ctx.strokeRect(mx + fw - penW, penY, penW, penH);
  ctx.strokeRect(mx + fw - sixW, sixY, sixW, sixH);
  ctx.beginPath();
  ctx.arc(mx + fw - fw * 0.105, pitchH / 2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx + fw - fw * 0.105, pitchH / 2, fh * 0.135, Math.PI - 0.64, Math.PI + 0.64);
  ctx.stroke();

  const cr = 22;
  ctx.beginPath();
  ctx.arc(mx, my, cr, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx + fw, my, cr, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx + fw, my + fh, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx, my + fh, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createBallTexture(ball: MatchBallItem, anisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = ball.primaryColor;
  ctx.fillRect(0, 0, 512, 256);

  if (ball.pattern === 'classic_pentagon') {
    ctx.fillStyle = ball.accentColor;
    for (let y = 32; y < 256; y += 64) {
      for (let x = 32; x < 512; x += 64) {
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
          const px = x + Math.cos(a) * 18;
          const py = y + Math.sin(a) * 18;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (ball.pattern === 'gold_final') {
    ctx.strokeStyle = ball.accentColor;
    ctx.lineWidth = 8;
    for (let x = 0; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 40, 85, x - 40, 170, x, 256);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = ball.accentColor;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.ellipse(i * 64 + 32, 128 + ((i % 2 === 0 ? 1 : -1) * 42), 26, 14, i * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    for (let x = 0; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 32, 128);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createAdBoardTexture(
  host: HostCountry,
  home: Nation,
  away: Nation,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1324';
  ctx.fillRect(0, 0, 1024, 128);

  const blocks = [
    { bg: '#0f172a', fg: '#facc15', text: `WORLD CUP CHAMPIONSHIP · ${host.cityJa.toUpperCase()}` },
    { bg: home.primaryColor, fg: '#ffffff', text: `${home.nameEn.toUpperCase()} NATIONAL TEAM` },
    { bg: '#1e293b', fg: '#38bdf8', text: 'FIFA OFFICIAL MATCH RULES · FAIR PLAY' },
    { bg: away.primaryColor, fg: '#ffffff', text: `${away.nameEn.toUpperCase()} NATIONAL TEAM` },
  ];

  blocks.forEach((b, i) => {
    const x = i * 256;
    ctx.fillStyle = b.bg;
    ctx.fillRect(x, 0, 256, 128);
    ctx.fillStyle = b.fg;
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text.slice(0, 24), x + 128, 64);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = anisotropy;
  return tex;
}
