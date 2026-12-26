// ============================================================================
// JVERA Letras & Proyección v1.0.0 — Motor de Fondos Animados 60fps (Offline)
// 10 escenas Motion FX cinematográficas en Canvas 2D ligero (GPU composited).
// Se adapta tanto al Proyector 1080p/4K como al Monitor Preview 16:9 del Studio.
// ============================================================================
(function (global) {
  "use strict";

  class MotionBackgroundRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext("2d", { alpha: false }) : null;
      this.themeId = "golden-particles";
      this.running = false;
      this.rafId = 0;
      this.t = 0;
      this.lastTs = 0;
      this.w = 640;
      this.h = 360;
      this.particles = [];
      this.goldSprite = this.createGlowSprite("rgba(253,224,71,0.95)", "rgba(253,224,71,0)");
      this.whiteSprite = this.createGlowSprite("rgba(255,255,255,0.95)", "rgba(255,255,255,0)");
      this.initParticles();
      this._onResize = () => this.resize();
      if (typeof window !== "undefined") {
        window.addEventListener("resize", this._onResize);
      }
      if (canvas && typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(canvas);
      }
    }

    createGlowSprite(c0, c1) {
      if (typeof document === "undefined") return null;
      const off = document.createElement("canvas");
      off.width = 64;
      off.height = 64;
      const octx = off.getContext("2d");
      if (!octx) return null;
      const g = octx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      octx.fillStyle = g;
      octx.fillRect(0, 0, 64, 64);
      return off;
    }

    initParticles() {
      this.particles = [];
      for (let i = 0; i < 85; i++) {
        this.particles.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.4 + Math.random() * 2.8,
          vx: (Math.random() - 0.5) * 0.018,
          vy: -(0.008 + Math.random() * 0.028),
          phase: Math.random() * Math.PI * 2,
          speed: 0.5 + Math.random() * 1.4,
          hueShift: Math.random()
        });
      }
    }

    resize() {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      // Resolución interna adaptativa (hasta 1920x1080 para proyectores FHD y 4K sin perder 60fps)
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.max(320, Math.min(1920, Math.round((rect.width || 640) * scale)));
      const targetH = Math.max(180, Math.min(1080, Math.round((rect.height || 360) * scale)));
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      this.w = targetW;
      this.h = targetH;
    }

    setTheme(id) {
      this.themeId = id || "golden-particles";
      if (!this.running) this.renderFrame(0.016);
    }

    start() {
      if (this.running || !this.ctx) return;
      this.running = true;
      this.resize();
      this.lastTs = performance.now();
      const loop = (now) => {
        if (!this.running) return;
        const dt = Math.min(0.05, Math.max(0.004, (now - this.lastTs) / 1000));
        this.lastTs = now;
        this.renderFrame(dt);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }

    drawSoftOrb(cx, cy, radius, color0, color1) {
      const ctx = this.ctx;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      g.addColorStop(0, color0);
      g.addColorStop(1, color1);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    renderFrame(dt) {
      const ctx = this.ctx;
      if (!ctx) return;
      this.t += dt;
      const t = this.t;
      const w = this.w;
      const h = this.h;
      const minD = Math.min(w, h);
      const th = this.themeId;

      if (th === "golden-particles") {
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.28, minD * 0.05, w * 0.5, h * 0.5, w * 0.85);
        bg.addColorStop(0, "#1c2b59");
        bg.addColorStop(0.55, "#0b1224");
        bg.addColorStop(1, "#04070f");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        this.drawSoftOrb(w * (0.3 + Math.sin(t * 0.22) * 0.14), h * (0.32 + Math.cos(t * 0.18) * 0.1), minD * 0.55, "rgba(245,158,11,0.20)", "rgba(245,158,11,0)");
        this.drawSoftOrb(w * (0.72 + Math.cos(t * 0.19) * 0.12), h * (0.65 + Math.sin(t * 0.16) * 0.1), minD * 0.52, "rgba(56,189,248,0.16)", "rgba(56,189,248,0)");
        for (const p of this.particles) {
          p.x = (p.x + p.vx * dt * 0.8 + 1) % 1;
          p.y = (p.y + p.vy * dt * 1.1 + 1) % 1;
          const tw = 0.4 + 0.6 * Math.sin(t * p.speed * 1.8 + p.phase);
          const rad = p.r * (minD / 360) * (1.2 + tw * 0.5) * 3.4;
          const sprite = p.hueShift > 0.28 ? this.goldSprite : this.whiteSprite;
          if (sprite) {
            ctx.globalAlpha = 0.25 + tw * 0.55;
            ctx.drawImage(sprite, p.x * w - rad, p.y * h - rad, rad * 2, rad * 2);
          } else {
            const col = p.hueShift > 0.28 ? `rgba(253,224,71,${(0.25 + tw * 0.55).toFixed(2)})` : `rgba(255,255,255,${(0.22 + tw * 0.55).toFixed(2)})`;
            this.drawSoftOrb(p.x * w, p.y * h, rad, col, "rgba(253,224,71,0)");
          }
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "aurora-worship") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#050b1f");
        bg.addColorStop(0.55, "#0b1936");
        bg.addColorStop(1, "#040814");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        const ribbons = [
          { yBase: 0.34, amp: 0.11, freq: 2.2, spd: 0.45, c0: "rgba(56,189,248,0.28)", c1: "rgba(56,189,248,0)" },
          { yBase: 0.46, amp: 0.13, freq: 1.7, spd: -0.35, c0: "rgba(139,92,246,0.26)", c1: "rgba(139,92,246,0)" },
          { yBase: 0.60, amp: 0.09, freq: 2.6, spd: 0.28, c0: "rgba(16,185,129,0.22)", c1: "rgba(16,185,129,0)" }
        ];
        for (const rb of ribbons) {
          ctx.beginPath();
          ctx.moveTo(0, h);
          for (let i = 0; i <= 24; i++) {
            const u = i / 24;
            const yy = h * (rb.yBase + Math.sin(u * Math.PI * rb.freq + t * rb.spd) * rb.amp + Math.cos(u * 4 + t * 0.2) * 0.03);
            ctx.lineTo(u * w, yy);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, h * (rb.yBase - 0.18), 0, h * (rb.yBase + 0.32));
          g.addColorStop(0, rb.c1);
          g.addColorStop(0.45, rb.c0);
          g.addColorStop(1, rb.c1);
          ctx.fillStyle = g;
          ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "celestial-rays") {
        const bg = ctx.createRadialGradient(w * 0.5, 0, minD * 0.05, w * 0.5, h * 0.4, w * 0.95);
        bg.addColorStop(0, "#3b2c1a");
        bg.addColorStop(0.45, "#151a2e");
        bg.addColorStop(1, "#060812");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        const ox = w * 0.5;
        const oy = -h * 0.15;
        for (let i = 0; i < 9; i++) {
          const baseAng = Math.PI * 0.18 + (i / 8) * Math.PI * 0.64;
          const ang = baseAng + Math.sin(t * 0.25 + i * 1.1) * 0.045;
          const spread = 0.04 + 0.02 * Math.sin(t * 0.4 + i);
          const len = Math.max(w, h) * 1.5;
          const alpha = 0.07 + 0.05 * Math.sin(t * 0.6 + i * 1.7);
          const grad = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * len, oy + Math.sin(ang) * len);
          grad.addColorStop(0, `rgba(254,240,138,${(alpha * 2.2).toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(245,158,11,${alpha.toFixed(3)})`);
          grad.addColorStop(1, "rgba(245,158,11,0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(ang - spread) * len, oy + Math.sin(ang - spread) * len);
          ctx.lineTo(ox + Math.cos(ang + spread) * len, oy + Math.sin(ang + spread) * len);
          ctx.closePath();
          ctx.fill();
        }
        for (let i = 0; i < 40; i++) {
          const p = this.particles[i];
          p.y = (p.y + p.vy * dt * 0.55 + 1) % 1;
          const tw = 0.35 + 0.65 * Math.sin(t * 1.3 + p.phase);
          this.drawSoftOrb(p.x * w, p.y * h, p.r * (minD / 240), `rgba(254,249,195,${(tw * 0.5).toFixed(2)})`, "rgba(254,249,195,0)");
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "starfield-grace") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#030612");
        bg.addColorStop(0.5, "#0c1433");
        bg.addColorStop(1, "#050714");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        this.drawSoftOrb(w * (0.28 + Math.sin(t * 0.12) * 0.08), h * 0.38, minD * 0.6, "rgba(59,130,246,0.22)", "rgba(59,130,246,0)");
        this.drawSoftOrb(w * (0.74 + Math.cos(t * 0.14) * 0.08), h * 0.62, minD * 0.55, "rgba(124,58,237,0.20)", "rgba(124,58,237,0)");
        for (const p of this.particles) {
          p.x = (p.x + 0.004 * dt * p.speed + 1) % 1;
          const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * p.speed * 1.4 + p.phase));
          const rad = Math.max(0.8, p.r * (minD / 440));
          ctx.fillStyle = `rgba(224,242,254,${tw.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "crimson-embers") {
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.95, minD * 0.08, w * 0.5, h * 0.5, w * 0.9);
        bg.addColorStop(0, "#5c1414");
        bg.addColorStop(0.5, "#1f090e");
        bg.addColorStop(1, "#080306");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        this.drawSoftOrb(w * (0.5 + Math.sin(t * 0.3) * 0.15), h * 0.92, minD * 0.68, "rgba(234,88,12,0.34)", "rgba(234,88,12,0)");
        for (const p of this.particles) {
          p.y = (p.y + p.vy * dt * 2.1 + 1) % 1;
          p.x = (p.x + Math.sin(t * 1.2 + p.phase) * 0.015 * dt + 1) % 1;
          const glow = 0.4 + 0.6 * Math.sin(t * 2.4 + p.phase);
          const col = p.hueShift > 0.5 ? `rgba(251,146,60,${(glow * 0.85).toFixed(2)})` : `rgba(253,224,71,${(glow * 0.75).toFixed(2)})`;
          this.drawSoftOrb(p.x * w, p.y * h, p.r * (minD / 230) * 1.4, col, "rgba(234,88,12,0)");
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "ocean-waves") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#041226");
        bg.addColorStop(0.55, "#0b2e52");
        bg.addColorStop(1, "#04101f");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          const yOff = h * (0.35 + k * 0.14);
          ctx.moveTo(0, h);
          for (let i = 0; i <= 28; i++) {
            const u = i / 28;
            const y = yOff + Math.sin(u * Math.PI * (2 + k * 0.45) + t * (0.5 + k * 0.15) + k) * (h * 0.065);
            ctx.lineTo(u * w, y);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fillStyle = `rgba(56,189,248,${(0.08 + k * 0.025).toFixed(3)})`;
          ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "purple-nebula") {
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.4, minD * 0.05, w * 0.5, h * 0.5, w * 0.9);
        bg.addColorStop(0, "#3b1764");
        bg.addColorStop(0.55, "#140928");
        bg.addColorStop(1, "#06030d");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        this.drawSoftOrb(w * (0.32 + Math.sin(t * 0.26) * 0.18), h * (0.35 + Math.cos(t * 0.21) * 0.14), minD * 0.62, "rgba(192,38,211,0.28)", "rgba(192,38,211,0)");
        this.drawSoftOrb(w * (0.68 + Math.cos(t * 0.22) * 0.16), h * (0.62 + Math.sin(t * 0.24) * 0.14), minD * 0.58, "rgba(99,102,241,0.30)", "rgba(99,102,241,0)");
        this.drawSoftOrb(w * (0.52 + Math.sin(t * 0.17) * 0.12), h * (0.24 + Math.sin(t * 0.28) * 0.08), minD * 0.42, "rgba(244,114,182,0.18)", "rgba(244,114,182,0)");
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "bokeh-warm") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#1c130a");
        bg.addColorStop(0.5, "#2b1b0d");
        bg.addColorStop(1, "#0d0804");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        for (let i = 0; i < 24; i++) {
          const p = this.particles[i];
          const px = ((p.x + Math.sin(t * 0.18 + p.phase) * 0.06) + 1) % 1;
          const py = ((p.y + p.vy * dt * 0.45) + 1) % 1;
          p.y = py;
          const rad = (18 + p.r * 22) * (minD / 360);
          const alpha = 0.08 + 0.09 * Math.sin(t * 0.7 + p.phase);
          const c = p.hueShift > 0.45 ? `rgba(251,191,36,${alpha.toFixed(3)})` : `rgba(253,186,116,${alpha.toFixed(3)})`;
          this.drawSoftOrb(px * w, py * h, rad, c, "rgba(251,191,36,0)");
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      if (th === "emerald-mist") {
        const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, minD * 0.05, w * 0.5, h * 0.5, w * 0.9);
        bg.addColorStop(0, "#064e3b");
        bg.addColorStop(0.55, "#071d1a");
        bg.addColorStop(1, "#030a0a");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = "screen";
        this.drawSoftOrb(w * (0.35 + Math.cos(t * 0.2) * 0.16), h * (0.42 + Math.sin(t * 0.22) * 0.12), minD * 0.6, "rgba(16,185,129,0.24)", "rgba(16,185,129,0)");
        this.drawSoftOrb(w * (0.68 + Math.sin(t * 0.18) * 0.14), h * (0.60 + Math.cos(t * 0.19) * 0.12), minD * 0.55, "rgba(20,184,166,0.22)", "rgba(20,184,166,0)");
        for (let i = 0; i < 45; i++) {
          const p = this.particles[i];
          p.y = (p.y + p.vy * dt * 0.6 + 1) % 1;
          const a = 0.2 + 0.4 * Math.sin(t * 1.4 + p.phase);
          this.drawSoftOrb(p.x * w, p.y * h, p.r * (minD / 260), `rgba(167,243,208,${a.toFixed(2)})`, "rgba(167,243,208,0)");
        }
        ctx.globalCompositeOperation = "source-over";
        return;
      }

      // minimal-pulse
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#090e1a");
      bg.addColorStop(1, "#111827");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(56,189,248,0.14)";
      ctx.lineWidth = Math.max(1, minD / 260);
      for (let i = 0; i < 4; i++) {
        const prog = ((t * 0.14 + i * 0.25) % 1);
        const rad = minD * (0.14 + prog * 0.65);
        ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.55;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  global.JVERA_MOTION = { MotionBackgroundRenderer };
})(typeof window !== "undefined" ? window : globalThis);
