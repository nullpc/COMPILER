import { GraphicsCommand } from '../types/compiler';

/**
 * Shared Borland BGI (640x480 VGA) Canvas Renderer
 * Used both by OutputConsole live canvas AND offscreen by the PDF Lab Report generator.
 */
export function renderBgiCommandsToCanvas(
  canvas: HTMLCanvasElement,
  commands: GraphicsCommand[]
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Reset to classic DOS BGI black background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let strokeColor = '#FFFFFF';
  let bkColor = '#000000';

  commands.forEach((cmd) => {
    const p = cmd.params || {};
    switch (cmd.type) {
      case 'clear':
        ctx.fillStyle = p.bkColor || bkColor || '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        break;
      case 'color':
        strokeColor = p.color || '#FFFFFF';
        break;
      case 'bkcolor':
        bkColor = p.color || '#000000';
        ctx.fillStyle = bkColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        break;
      case 'putpixel':
        ctx.fillStyle = p.color || strokeColor;
        ctx.fillRect(p.x, p.y, 2, 2);
        break;
      case 'circle':
        ctx.beginPath();
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.arc(p.x, p.y, Math.max(0, p.r), 0, 2 * Math.PI);
        ctx.stroke();
        break;
      case 'line':
        ctx.beginPath();
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.moveTo(p.x1, p.y1);
        ctx.lineTo(p.x2, p.y2);
        ctx.stroke();
        break;
      case 'rectangle':
        ctx.beginPath();
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(p.x1, p.y1, p.x2 - p.x1, p.y2 - p.y1);
        break;
      case 'bar':
        ctx.fillStyle = p.color || strokeColor;
        ctx.fillRect(p.x1, p.y1, p.x2 - p.x1, p.y2 - p.y1);
        break;
      case 'bar3d': {
        const w = p.x2 - p.x1;
        const h = p.y2 - p.y1;
        const d = Math.max(0, p.depth || 10);
        const dx = Math.round(d * 0.7);
        const dy = -Math.round(d * 0.7);

        ctx.fillStyle = p.fillColor || p.color || strokeColor;
        ctx.fillRect(p.x1, p.y1, w, h);
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(p.x1, p.y1, w, h);

        // Right 3D face
        ctx.beginPath();
        ctx.moveTo(p.x2, p.y1);
        ctx.lineTo(p.x2 + dx, p.y1 + dy);
        ctx.lineTo(p.x2 + dx, p.y2 + dy);
        ctx.lineTo(p.x2, p.y2);
        ctx.closePath();
        ctx.stroke();

        // Top 3D face
        if (p.topflag) {
          ctx.beginPath();
          ctx.moveTo(p.x1, p.y1);
          ctx.lineTo(p.x1 + dx, p.y1 + dy);
          ctx.lineTo(p.x2 + dx, p.y1 + dy);
          ctx.lineTo(p.x2, p.y1);
          ctx.closePath();
          ctx.stroke();
        }
        break;
      }
      case 'ellipse':
        ctx.beginPath();
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.ellipse(
          p.x,
          p.y,
          Math.max(0, p.xr),
          Math.max(0, p.yr),
          0,
          (-p.end * Math.PI) / 180,
          (-p.st * Math.PI) / 180
        );
        ctx.stroke();
        break;
      case 'fillellipse':
        ctx.beginPath();
        ctx.fillStyle = p.fillColor || p.color || strokeColor;
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.ellipse(p.x, p.y, Math.max(0, p.xr), Math.max(0, p.yr), 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        break;
      case 'arc':
        ctx.beginPath();
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.arc(
          p.x,
          p.y,
          Math.max(0, p.r),
          (-p.end * Math.PI) / 180,
          (-p.st * Math.PI) / 180
        );
        ctx.stroke();
        break;
      case 'pieslice':
        ctx.beginPath();
        ctx.fillStyle = p.fillColor || p.color || strokeColor;
        ctx.strokeStyle = p.color || strokeColor;
        ctx.lineWidth = 2;
        ctx.moveTo(p.x, p.y);
        ctx.arc(
          p.x,
          p.y,
          Math.max(0, p.r),
          (-p.end * Math.PI) / 180,
          (-p.st * Math.PI) / 180
        );
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      case 'poly': {
        const pts: number[] = p.points || [];
        const n = Math.min(p.numPoints || Math.floor(pts.length / 2), Math.floor(pts.length / 2));
        if (n >= 2) {
          ctx.beginPath();
          ctx.moveTo(pts[0], pts[1]);
          for (let i = 1; i < n; i++) {
            ctx.lineTo(pts[i * 2], pts[i * 2 + 1]);
          }
          if (p.fill) {
            ctx.closePath();
            ctx.fillStyle = p.fillColor || p.color || strokeColor;
            ctx.fill();
          }
          ctx.strokeStyle = p.color || strokeColor;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        break;
      }
      case 'text':
        ctx.font = `${p.size || 16}px "JetBrains Mono", monospace`;
        ctx.fillStyle = p.color || strokeColor;
        ctx.fillText(String(p.text ?? ''), p.x, p.y);
        break;
    }
  });
}

/**
 * Generates an offscreen PNG Data URL of the BGI graphics output for embedding into PDF reports.
 */
export function renderBgiToDataUrl(commands: GraphicsCommand[]): string | null {
  if (!commands || commands.length === 0) return null;
  const hasDrawable = commands.some((c) => c.type !== 'init' && c.type !== 'color' && c.type !== 'bkcolor');
  if (!hasDrawable) return null;

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  renderBgiCommandsToCanvas(canvas, commands);
  return canvas.toDataURL('image/png');
}
