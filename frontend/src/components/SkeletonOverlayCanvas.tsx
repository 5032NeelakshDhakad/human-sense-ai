import React, { useEffect, useRef } from 'react';
import type { DetectedPerson } from '../types';

const DEFAULT_CONNECTIONS: Array<[number, number]> = [
  [0, 2], [2, 7], [0, 5], [5, 8],
  [11, 12],
  [11, 13], [13, 15],
  [12, 14], [14, 16],
  [11, 23], [12, 24],
  [23, 24],
  [23, 25], [25, 27], [27, 29], [27, 31],
  [24, 26], [26, 28], [28, 30], [28, 32],
];

const KEY_JOINTS = new Set([0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]);

interface SkeletonOverlayCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  persons: DetectedPerson[];
  showSkeleton: boolean;
  showLandmarks: boolean;
  showAngles: boolean;
  showBbox: boolean;
  skeletonColor: string;
  landmarkThreshold: number;
  mirrored?: boolean;
}

export const SkeletonOverlayCanvas: React.FC<SkeletonOverlayCanvasProps> = ({
  videoRef,
  persons,
  showSkeleton,
  showLandmarks,
  showAngles,
  showBbox,
  skeletonColor,
  landmarkThreshold,
  mirrored = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const rect = video.getBoundingClientRect();
    const displayW = Math.max(1, Math.round(rect.width));
    const displayH = Math.max(1, Math.round(rect.height));

    if (canvas.width !== displayW || canvas.height !== displayH) {
      canvas.width = displayW;
      canvas.height = displayH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, displayW, displayH);

    // Compute exact rendered video rectangle inside object-contain element
    const vidW = video.videoWidth || displayW;
    const vidH = video.videoHeight || displayH;
    const scale = Math.min(displayW / vidW, displayH / vidH);
    const drawW = vidW * scale;
    const drawH = vidH * scale;
    const offsetX = (displayW - drawW) / 2;
    const offsetY = (displayH - drawH) / 2;

    const toCanvasX = (nx: number) => offsetX + (mirrored ? 1 - nx : nx) * drawW;
    const toCanvasY = (ny: number) => offsetY + ny * drawH;

    const personColors = [skeletonColor, '#8B5CF6', '#10B981', '#F59E0B'];

    persons.forEach((person, idx) => {
      const color = personColors[idx % personColors.length];
      const lm = person.landmarks;

      // Bounding box
      if (showBbox && person.bbox) {
        const x1 = toCanvasX(mirrored ? person.bbox.x_max : person.bbox.x_min);
        const x2 = toCanvasX(mirrored ? person.bbox.x_min : person.bbox.x_max);
        const y1 = toCanvasY(person.bbox.y_min);
        const y2 = toCanvasY(person.bbox.y_max);
        const bw = Math.abs(x2 - x1);
        const bh = Math.abs(y2 - y1);

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(Math.min(x1, x2), y1, bw, bh);
        ctx.setLineDash([]);

        const tag = `P${person.person_id} · ${person.prediction.activity} (${Math.round(
          person.prediction.confidence * 100,
        )}%)`;
        ctx.font = '600 11px Inter, sans-serif';
        const textW = ctx.measureText(tag).width + 12;
        const bx = Math.min(x1, x2);
        const by = Math.max(4, y1 - 22);
        ctx.fillStyle = 'rgba(11, 13, 18, 0.85)';
        ctx.fillRect(bx, by, textW, 20);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, textW, 20);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(tag, bx + 6, by + 13.5);
      }

      // Skeleton lines
      if (showSkeleton && lm.length >= 33) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        for (const [a, b] of DEFAULT_CONNECTIONS) {
          const pA = lm[a];
          const pB = lm[b];
          if (pA && pB && pA.visibility >= landmarkThreshold * 0.6 && pB.visibility >= landmarkThreshold * 0.6) {
            ctx.beginPath();
            ctx.moveTo(toCanvasX(pA.x), toCanvasY(pA.y));
            ctx.lineTo(toCanvasX(pB.x), toCanvasY(pB.y));
            ctx.stroke();
          }
        }
      }

      // Landmark points + body center
      if (showLandmarks && lm.length >= 33) {
        for (const pt of lm) {
          if (!KEY_JOINTS.has(pt.id) || pt.visibility < landmarkThreshold * 0.6) continue;
          const cx = toCanvasX(pt.x);
          const cy = toCanvasY(pt.y);
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#0B0D12';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = pt.id <= 8 ? '#A78BFA' : color;
          ctx.stroke();
        }

        // Body center crosshair
        const bcx = toCanvasX(person.body_center.x);
        const bcy = toCanvasY(person.body_center.y);
        ctx.beginPath();
        ctx.arc(bcx, bcy, 6, 0, Math.PI * 2);
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Joint angle indicators directly near elbows & knees
      if (showAngles && lm.length >= 29) {
        const angleAnchors: Array<{ idx: number; val: number; label: string }> = [
          { idx: 13, val: person.joint_angles.left_elbow, label: 'LE' },
          { idx: 14, val: person.joint_angles.right_elbow, label: 'RE' },
          { idx: 25, val: person.joint_angles.left_knee, label: 'LK' },
          { idx: 26, val: person.joint_angles.right_knee, label: 'RK' },
        ];
        ctx.font = '600 10px "JetBrains Mono", monospace';
        for (const anchor of angleAnchors) {
          const pt = lm[anchor.idx];
          if (!pt || pt.visibility < landmarkThreshold * 0.6) continue;
          const px = toCanvasX(pt.x) + 8;
          const py = toCanvasY(pt.y) - 6;
          const txt = `${Math.round(anchor.val)}°`;
          ctx.fillStyle = 'rgba(11, 13, 18, 0.8)';
          ctx.fillRect(px - 2, py - 10, ctx.measureText(txt).width + 6, 13);
          ctx.fillStyle = '#22D3EE';
          ctx.fillText(txt, px + 1, py);
        }
      }
    });
  }, [
    videoRef,
    persons,
    showSkeleton,
    showLandmarks,
    showAngles,
    showBbox,
    skeletonColor,
    landmarkThreshold,
    mirrored,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};
