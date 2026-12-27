import * as THREE from 'three';
import type { CropDay } from '../engine/types';
import { patch } from './glsl';
import { SIGN } from './map';

const W = 512, H = 288, FONT = '"Baloo 2", system-ui, sans-serif';

/** The board by the path. It is painted again whenever the day's job changes. */
export class Signboard {
  mesh: THREE.Mesh; private canvas = document.createElement('canvas'); private tex: THREE.CanvasTexture; private now = '';
  constructor() {
    this.canvas.width = W; this.canvas.height = H; this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.72), patch(new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.85 }), { key: 'sign' }));
    this.mesh.position.set(...SIGN.face); this.mesh.rotation.set(...SIGN.turn); this.mesh.receiveShadow = true;
  }
  show(job?: CropDay) {
    const key = job ? `${job.day}` : ''; if (key === this.now && this.tex.version) return; this.now = key;
    this.paint(job);
    // The first paint can be earlier than the font
    void document.fonts?.load(`700 60px "Baloo 2"`).then(() => { if (this.now === key) this.paint(job); }).catch(() => {});
  }
  private paint(job?: CropDay) {
    const g = this.canvas.getContext('2d')!; g.fillStyle = '#f1dcb0'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(128, 85, 47, .22)'; g.lineWidth = 2; for (let y = 14; y < H; y += 19) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W * 0.3, y + 5, W * 0.6, y - 5, W, y + 2); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const fit = (lines: string[], most: number) => { let size = most; do g.font = `700 ${size}px ${FONT}`; while (lines.some((l) => g.measureText(l).width > W - 48) && (size -= 4) > 24); return size; };
    if (!job) { g.fillStyle = '#862f25'; fit(['Growlist'], 110); g.fillText('Growlist', W / 2, H / 2 + 6); this.tex.needsUpdate = true; return; }
    g.fillStyle = '#862f25'; g.fillRect(0, 0, W, 78); g.fillStyle = '#f8ecd2'; g.font = `700 54px ${FONT}`; g.fillText(`Day ${job.day}`, W / 2, 44);
    const lines = twoLines(job.short), size = fit(lines, 84); g.fillStyle = '#3a2018';
    lines.forEach((l, i) => g.fillText(l, W / 2, 78 + (H - 78) / 2 + 5 + (i - (lines.length - 1) / 2) * size * 0.98)); this.tex.needsUpdate = true;
  }
}

/** Splits a job into two lines of about the same length, so the letters can be large. */
export function twoLines(text: string): string[] {
  const words = text.split(' '); if (words.length < 2) return [text];
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  return cuts.reduce((a, b) => (Math.max(b[0].length, b[1].length) < Math.max(a[0].length, a[1].length) ? b : a));
}
