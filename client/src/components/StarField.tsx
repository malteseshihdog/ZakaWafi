import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  radius: number;
  opacity: number;
  speed: number;
  twinkleSpeed: number;
  twinkleOffset: number;
}

export function StarField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const starsRef = useRef<Star[]>([]);
  const animFrameRef = useRef<number>(0);
  const timeRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      generateStars();
    };

    const generateStars = () => {
      const count = Math.floor((canvas.width * canvas.height) / 4000);
      starsRef.current = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        radius: Math.random() * 1.5 + 0.2,
        opacity: Math.random() * 0.6 + 0.1,
        speed: Math.random() * 0.015 + 0.005,
        twinkleSpeed: Math.random() * 0.02 + 0.008,
        twinkleOffset: Math.random() * Math.PI * 2,
      }));
    };

    const draw = (timestamp: number) => {
      timeRef.current = timestamp * 0.001;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      starsRef.current.forEach((star) => {
        const twinkle = Math.sin(timeRef.current * star.twinkleSpeed * 60 + star.twinkleOffset);
        const opacity = star.opacity * (0.5 + 0.5 * twinkle);
        const radius = star.radius * (0.8 + 0.2 * Math.abs(twinkle));

        ctx.beginPath();
        ctx.arc(star.x, star.y, radius, 0, Math.PI * 2);

        const gradient = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, radius * 3);
        gradient.addColorStop(0, `rgba(180, 240, 255, ${opacity})`);
        gradient.addColorStop(0.5, `rgba(100, 200, 255, ${opacity * 0.5})`);
        gradient.addColorStop(1, `rgba(50, 100, 255, 0)`);

        ctx.fillStyle = gradient;
        ctx.fill();

        if (radius > 1.2) {
          ctx.strokeStyle = `rgba(0, 255, 255, ${opacity * 0.3})`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      });

      for (let i = 0; i < 3; i++) {
        const x = (canvas.width * (i + 1)) / 4;
        const y = canvas.height / 3 + Math.sin(timeRef.current * 0.3 + i) * 50;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, 120);
        gradient.addColorStop(0, `rgba(0, 200, 255, 0.03)`);
        gradient.addColorStop(1, `rgba(0, 100, 255, 0)`);
        ctx.beginPath();
        ctx.arc(x, y, 120, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
      }

      animFrameRef.current = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize);
    animFrameRef.current = requestAnimationFrame(draw);

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="star-field-canvas"
      style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0 }}
    />
  );
}
