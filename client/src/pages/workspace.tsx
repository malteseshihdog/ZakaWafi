import { useEffect, useRef, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Editor from "@monaco-editor/react";
import {
  Box, RotateCcw, Grid3X3, Eye, EyeOff, Download,
  Maximize2, Play, Pause, Radio, Code2, Layers,
  Satellite, Globe, ChevronRight, ChevronLeft, Columns,
  ZoomIn, ZoomOut, Activity, FolderOpen, FileCode2,
  RefreshCw, Loader2, HardDrive,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import type { Project } from "@shared/schema";
import * as THREE from "three";
import { SubscriptionGate } from "@/components/SubscriptionGate";

// ─── Scene Definitions ────────────────────────────────────────────────────────
const scenes = [
  { value: "earth-radar", label: "Earth Radar — 3D Physics" },
  { value: "satellite", label: "Ground Radar Station" },
  { value: "city", label: "3D City Map" },
  { value: "circuit", label: "Circuit Board" },
  { value: "galaxy", label: "Galaxy Cluster" },
  { value: "architecture", label: "Architecture" },
];

// ─── View modes ───────────────────────────────────────────────────────────────
type ViewMode = "3d" | "split" | "code";

// ─── Satellite SSE data type ──────────────────────────────────────────────────
interface RadarSat {
  id: string; name: string;
  x: number; y: number; z: number;
  angle: number; altitude: number;
  signalStrength: number; detected: boolean;
  color: string;
}

// ─── Procedural Earth canvas texture ─────────────────────────────────────────
function generateEarthTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Deep ocean base
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, "#001133");
  grad.addColorStop(0.5, "#002244");
  grad.addColorStop(1, "#001133");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Continents (simplified blobs)
  const landColor = "#0a2a1a";
  const landBright = "#0d3322";
  const continents = [
    { x: 0.18, y: 0.35, rx: 0.10, ry: 0.18 },  // Americas
    { x: 0.52, y: 0.33, rx: 0.09, ry: 0.14 },  // Europe/Africa N
    { x: 0.55, y: 0.55, rx: 0.07, ry: 0.15 },  // Africa
    { x: 0.68, y: 0.32, rx: 0.10, ry: 0.13 },  // Asia
    { x: 0.78, y: 0.60, rx: 0.05, ry: 0.07 },  // Australia
    { x: 0.50, y: 0.80, rx: 0.09, ry: 0.04 },  // Antarctica
  ];
  for (const c of continents) {
    const lg = ctx.createRadialGradient(c.x * size, c.y * size, 0, c.x * size, c.y * size, c.rx * size * 1.5);
    lg.addColorStop(0, landBright);
    lg.addColorStop(0.6, landColor);
    lg.addColorStop(1, "transparent");
    ctx.save();
    ctx.scale(1, c.ry / c.rx);
    ctx.beginPath();
    ctx.arc(c.x * size, (c.y * size) / (c.ry / c.rx), c.rx * size, 0, Math.PI * 2);
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.restore();
  }

  // Polar ice
  for (const py of [0, size]) {
    const ig = ctx.createRadialGradient(size / 2, py, 0, size / 2, py, size * 0.18);
    ig.addColorStop(0, "rgba(200,235,255,0.9)");
    ig.addColorStop(0.5, "rgba(180,220,255,0.4)");
    ig.addColorStop(1, "transparent");
    ctx.fillStyle = ig;
    ctx.fillRect(0, 0, size, size);
  }

  // Grid lines (lat/long)
  ctx.strokeStyle = "rgba(0,255,255,0.07)";
  ctx.lineWidth = 0.5;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath(); ctx.moveTo(0, i * size / 6); ctx.lineTo(size, i * size / 6); ctx.stroke();
  }
  for (let i = 1; i < 12; i++) {
    ctx.beginPath(); ctx.moveTo(i * size / 12, 0); ctx.lineTo(i * size / 12, size); ctx.stroke();
  }

  return new THREE.CanvasTexture(canvas);
}

// ─── Earth Radar Scene ────────────────────────────────────────────────────────
function buildEarthRadar(
  group: THREE.Group,
  scene: THREE.Scene,
  sseRef: React.MutableRefObject<RadarSat[]>,
  onStats: (s: { objects: number; satellites: number; signal: number; fps: number }) => void
): (t: number) => void {

  // ── Stars background ────────────────────────────────────────────────────────
  const starCount = 4000;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const phi = Math.random() * Math.PI * 2;
    const theta = Math.acos(2 * Math.random() - 1);
    const r = 80 + Math.random() * 20;
    starPositions[i * 3] = r * Math.sin(theta) * Math.cos(phi);
    starPositions[i * 3 + 1] = r * Math.sin(theta) * Math.sin(phi);
    starPositions[i * 3 + 2] = r * Math.cos(theta);
    const brightness = 0.4 + Math.random() * 0.6;
    starColors[i * 3] = brightness * (0.8 + Math.random() * 0.2);
    starColors[i * 3 + 1] = brightness * (0.8 + Math.random() * 0.2);
    starColors[i * 3 + 2] = brightness;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starColors, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 0.18, vertexColors: true, transparent: true, opacity: 0.9 })));

  // ── Earth body ─────────────────────────────────────────────────────────────
  const earthGeo = new THREE.SphereGeometry(3, 64, 64);
  const earthTex = generateEarthTexture();
  const earthMat = new THREE.MeshPhongMaterial({
    map: earthTex,
    specularMap: earthTex,
    specular: new THREE.Color(0x002244),
    shininess: 25,
    emissive: new THREE.Color(0x001122),
    emissiveIntensity: 0.3,
  });
  const earth = new THREE.Mesh(earthGeo, earthMat);
  group.add(earth);

  // Wireframe grid overlay on Earth
  const wireGeo = new THREE.SphereGeometry(3.01, 24, 16);
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.06 });
  group.add(new THREE.Mesh(wireGeo, wireMat));

  // ── Atmosphere glow ────────────────────────────────────────────────────────
  const atmosGeo = new THREE.SphereGeometry(3.25, 32, 32);
  const atmosMat = new THREE.MeshPhongMaterial({
    color: 0x0066ff,
    transparent: true,
    opacity: 0.12,
    side: THREE.FrontSide,
    depthWrite: false,
  });
  const atmos = new THREE.Mesh(atmosGeo, atmosMat);
  group.add(atmos);

  // Outer halo
  const haloGeo = new THREE.SphereGeometry(3.55, 32, 32);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x0044bb,
    transparent: true,
    opacity: 0.06,
    side: THREE.BackSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(haloGeo, haloMat));

  // ── Cloud layer ────────────────────────────────────────────────────────────
  const cloudGeo = new THREE.SphereGeometry(3.07, 48, 48);
  const cloudCanvas = document.createElement("canvas");
  cloudCanvas.width = 256; cloudCanvas.height = 256;
  const cctx = cloudCanvas.getContext("2d")!;
  cctx.fillStyle = "black";
  cctx.fillRect(0, 0, 256, 256);
  // Cloud patches
  cctx.fillStyle = "rgba(255,255,255,0.15)";
  for (let i = 0; i < 40; i++) {
    const cx = Math.random() * 256, cy = Math.random() * 256;
    cctx.beginPath();
    cctx.ellipse(cx, cy, 15 + Math.random() * 30, 6 + Math.random() * 10, Math.random() * Math.PI, 0, Math.PI * 2);
    cctx.fill();
  }
  const cloudMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(cloudCanvas),
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const clouds = new THREE.Mesh(cloudGeo, cloudMat);
  group.add(clouds);

  // ── Equatorial ring ────────────────────────────────────────────────────────
  const eqGeo = new THREE.TorusGeometry(3.6, 0.008, 4, 128);
  const eqMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.15 });
  const eqRing = new THREE.Mesh(eqGeo, eqMat);
  eqRing.rotation.x = Math.PI / 2;
  group.add(eqRing);

  // ── Ground station marker ─────────────────────────────────────────────────
  const stationGeo = new THREE.SphereGeometry(0.08, 8, 8);
  const stationMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
  const station = new THREE.Mesh(stationGeo, stationMat);
  station.position.set(0, 3.08, 0);
  group.add(station);

  // Station pulse ring
  const pulseGeo = new THREE.TorusGeometry(0.15, 0.015, 4, 32);
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.8 });
  const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
  pulseRing.position.copy(station.position);
  pulseRing.lookAt(0, 0, 0);
  group.add(pulseRing);

  // ── Satellite system ──────────────────────────────────────────────────────
  const SAT_CONFIGS = [
    { id: "SAT-001", name: "ISS", color: 0x00ffff, orbitR: 4.2, speed: 0.28, tilt: -0.3 },
    { id: "SAT-002", name: "Starlink-1", color: 0x8800ff, orbitR: 5.0, speed: 0.22, tilt: -0.15 },
    { id: "SAT-003", name: "GPS-IIF-3", color: 0x00ff88, orbitR: 6.0, speed: 0.16, tilt: 0.0 },
    { id: "SAT-004", name: "NOAA-19", color: 0xff8800, orbitR: 7.0, speed: 0.12, tilt: 0.15 },
    { id: "SAT-005", name: "Sentinel-2A", color: 0x4488ff, orbitR: 8.0, speed: 0.09, tilt: 0.3 },
  ];

  interface SatEntry {
    dot: THREE.Mesh;
    glow: THREE.Mesh;
    pingRing: THREE.Mesh;
    signalLine: THREE.Line;
    angle: number;
    config: typeof SAT_CONFIGS[0];
    labelDiv?: HTMLDivElement;
  }

  const satEntries: SatEntry[] = [];

  // Create orbit paths
  for (const cfg of SAT_CONFIGS) {
    const orbitPts: THREE.Vector3[] = [];
    for (let a = 0; a <= 128; a++) {
      const ang = (a / 128) * Math.PI * 2;
      const x = Math.cos(ang) * cfg.orbitR;
      const y = Math.sin(cfg.tilt) * Math.sin(ang) * cfg.orbitR * 0.4;
      const z = Math.sin(ang) * cfg.orbitR;
      orbitPts.push(new THREE.Vector3(x, y, z));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
    const orbitMat = new THREE.LineBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.12 });
    scene.add(new THREE.Line(orbitGeo, orbitMat));

    // Satellite dot
    const dotGeo = new THREE.SphereGeometry(0.09, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({ color: cfg.color });
    const dot = new THREE.Mesh(dotGeo, dotMat);

    // Glow sphere around dot
    const glowGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const glowMat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.25, depthWrite: false });
    const glow = new THREE.Mesh(glowGeo, glowMat);

    // Ping ring (detection)
    const pingGeo = new THREE.TorusGeometry(0.3, 0.02, 4, 32);
    const pingMat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.0 });
    const pingRing = new THREE.Mesh(pingGeo, pingMat);

    // Signal line (ground station → satellite)
    const linePts = [new THREE.Vector3(0, 3.08, 0), new THREE.Vector3(0, 0, 0)];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const lineMat = new THREE.LineBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.0 });
    const signalLine = new THREE.Line(lineGeo, lineMat);

    scene.add(dot, glow, pingRing, signalLine);
    satEntries.push({
      dot, glow, pingRing, signalLine,
      angle: (SAT_CONFIGS.indexOf(cfg) / SAT_CONFIGS.length) * Math.PI * 2,
      config: cfg,
    });
  }

  // ── Radar sweep beam from station ─────────────────────────────────────────
  const sweepGeo = new THREE.ConeGeometry(0.5, 3, 32, 1, true, 0, Math.PI * 0.15);
  const sweepMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
  const sweep = new THREE.Mesh(sweepGeo, sweepMat);
  sweep.position.copy(station.position);
  group.add(sweep);

  let detectedCount = 0;
  let lastFpsTime = performance.now();
  let frameCount = 0;
  let fps = 60;

  return (t: number) => {
    // Earth rotation
    earth.rotation.y = t * 0.06;
    clouds.rotation.y = t * 0.07;
    atmos.rotation.y = t * 0.04;

    // Equatorial ring pulse
    (eqMat as THREE.MeshBasicMaterial).opacity = 0.12 + Math.sin(t * 2) * 0.04;

    // Station pulse
    const ps = 1 + Math.sin(t * 4) * 0.4;
    pulseRing.scale.setScalar(ps);
    (pulseMat as THREE.MeshBasicMaterial).opacity = 0.8 - ps * 0.3;

    // Sweep beam spin around station pole
    sweep.rotation.y = t * 1.5;

    // FPS counter
    frameCount++;
    const now = performance.now();
    if (now - lastFpsTime > 1000) {
      fps = Math.round(frameCount * 1000 / (now - lastFpsTime));
      frameCount = 0;
      lastFpsTime = now;
    }

    // Satellite positions — prefer live SSE data, fallback to internal physics
    const sseData = sseRef.current;
    detectedCount = 0;

    for (let i = 0; i < satEntries.length; i++) {
      const entry = satEntries[i];
      const cfg = entry.config;
      const liveData = sseData.find(s => s.id === cfg.id);

      let sx: number, sy: number, sz: number, detected = false, signal = 75;

      if (liveData) {
        // Map SSE physics coordinates to Three.js orbit positions
        const scale = cfg.orbitR / Math.max(1, Math.sqrt(liveData.x ** 2 + liveData.z ** 2) || cfg.orbitR);
        sx = liveData.x * scale;
        sy = liveData.y !== undefined ? liveData.y * 0.4 : Math.sin(cfg.tilt) * Math.sin(entry.angle) * cfg.orbitR * 0.4;
        sz = liveData.z * scale;
        detected = liveData.detected;
        signal = liveData.signalStrength;
      } else {
        // Internal physics fallback
        entry.angle += cfg.speed * 0.016;
        sx = Math.cos(entry.angle) * cfg.orbitR;
        sy = Math.sin(cfg.tilt) * Math.sin(entry.angle) * cfg.orbitR * 0.4;
        sz = Math.sin(entry.angle) * cfg.orbitR;
        detected = Math.sin(t * 0.8 + i * 1.3) > 0.6;
        signal = Math.round(70 + Math.sin(t + i) * 25);
      }

      entry.dot.position.set(sx, sy, sz);
      entry.glow.position.set(sx, sy, sz);
      entry.pingRing.position.set(sx, sy, sz);
      entry.pingRing.lookAt(0, 0, 0);

      // Signal line from station to satellite
      const linePosAttr = (entry.signalLine.geometry as THREE.BufferGeometry).getAttribute("position") as THREE.BufferAttribute;
      linePosAttr.setXYZ(1, sx, sy, sz);
      linePosAttr.needsUpdate = true;

      // Detection effects
      if (detected) {
        detectedCount++;
        // Ping ring expand and fade
        const pingScale = 1 + ((t * 2 + i) % 1.5);
        entry.pingRing.scale.setScalar(pingScale);
        (entry.pingRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - pingScale * 0.45);
        // Signal line visible
        (entry.signalLine.material as THREE.LineBasicMaterial).opacity = 0.35;
        // Glow brighter
        (entry.glow.material as THREE.MeshBasicMaterial).opacity = 0.5;
        entry.glow.scale.setScalar(1.4 + Math.sin(t * 8 + i) * 0.2);
      } else {
        (entry.pingRing.material as THREE.MeshBasicMaterial).opacity = 0;
        (entry.signalLine.material as THREE.LineBasicMaterial).opacity = 0.08;
        (entry.glow.material as THREE.MeshBasicMaterial).opacity = 0.2;
        entry.glow.scale.setScalar(1);
      }
    }

    // Stats update every 30 frames
    if (Math.floor(t * 60) % 30 === 0) {
      const avgSignal = sseData.length > 0 ? Math.round(sseData.reduce((a, s) => a + s.signalStrength, 0) / sseData.length) : Math.round(78 + Math.sin(t * 0.4) * 15);
      onStats({
        objects: detectedCount,
        satellites: 5,
        signal: avgSignal,
        fps,
      });
    }
  };
}

// ─── Legacy Scenes ────────────────────────────────────────────────────────────
function buildSatelliteRadar(group: THREE.Group, scene: THREE.Scene, onStats: (s: any) => void): (t: number) => void {
  const platformGeo = new THREE.CylinderGeometry(4, 4.5, 0.3, 32);
  group.add(new THREE.Mesh(platformGeo, new THREE.MeshLambertMaterial({ color: 0x0a1a2e })));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.05, 8, 64), new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.7 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.15; group.add(rim);
  for (let r = 1; r <= 3; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, 0.02, 8, 64), new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.15 + r * 0.05 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; group.add(ring);
  }
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.5, 8);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x1a3a5c });
  const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.y = 1.25; group.add(pole);
  const dishGroup = new THREE.Group(); dishGroup.position.y = 2.7; group.add(dishGroup);
  const dishGeo = new THREE.SphereGeometry(1.2, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.4);
  const dish = new THREE.Mesh(dishGeo, new THREE.MeshLambertMaterial({ color: 0x1a3a5c, side: THREE.DoubleSide }));
  dish.rotation.x = -Math.PI * 0.3; dishGroup.add(dish);
  const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: 0x00ffff }));
  emitter.position.y = 0.3; dishGroup.add(emitter);
  const sweep = new THREE.Mesh(new THREE.CylinderGeometry(0, 3.6, 0.05, 32, 1, false, 0, Math.PI * 0.12), new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
  sweep.position.y = 0.22; group.add(sweep);
  const trail = new THREE.Mesh(new THREE.CylinderGeometry(0, 3.6, 0.05, 32, 1, false, 0, Math.PI * 0.4), new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.06, side: THREE.DoubleSide }));
  trail.position.y = 0.22; group.add(trail);
  const satelliteData: { mesh: THREE.Group; radius: number; speed: number; angle: number; tilt: number }[] = [];
  const satColors = [0x00ffff, 0x8800ff, 0x00ff88, 0xff8800, 0x4488ff];
  for (let i = 0; i < 5; i++) {
    const radius = 5 + i * 1.5; const speed = 0.3 - i * 0.04; const tilt = (Math.random() - 0.5) * Math.PI * 0.5;
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.015, 4, 80), new THREE.MeshBasicMaterial({ color: satColors[i], transparent: true, opacity: 0.12 }));
    orbit.rotation.x = Math.PI / 2 + tilt; scene.add(orbit);
    const satGroup = new THREE.Group();
    satGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.25), new THREE.MeshLambertMaterial({ color: 0x334466 })));
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.12), new THREE.MeshLambertMaterial({ color: satColors[i] }));
      panel.position.x = s * 0.22; satGroup.add(panel);
    }
    scene.add(satGroup);
    satelliteData.push({ mesh: satGroup, radius, speed, angle: (i / 5) * Math.PI * 2, tilt });
  }
  const blipPool: { mesh: THREE.Mesh; life: number; maxLife: number }[] = [];
  const blipGeo = new THREE.SphereGeometry(0.08, 6, 6);
  let sweepAngle = 0; let detectedObjects = 0;
  return (t: number) => {
    dishGroup.rotation.y = t * 0.4;
    sweepAngle = t * 1.8;
    sweep.rotation.y = -sweepAngle; trail.rotation.y = -sweepAngle + 0.2;
    for (const sat of satelliteData) {
      sat.angle += sat.speed * 0.016;
      sat.mesh.position.set(Math.cos(sat.angle) * sat.radius, Math.sin(sat.tilt) * Math.sin(sat.angle) * sat.radius * 0.5 + 3, Math.sin(sat.angle) * sat.radius);
      sat.mesh.rotation.y += 0.02;
    }
    for (const sat of satelliteData) {
      const satAngle = Math.atan2(sat.mesh.position.z, sat.mesh.position.x);
      const diff = ((sweepAngle - satAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (diff < 0.15) {
        const dist = Math.min(Math.sqrt(sat.mesh.position.x ** 2 + sat.mesh.position.z ** 2) / 3, 3.5);
        const blip = new THREE.Mesh(blipGeo, (new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true })));
        blip.position.set(Math.cos(satAngle) * dist, 0.25, Math.sin(satAngle) * dist);
        group.add(blip); blipPool.push({ mesh: blip, life: 0, maxLife: 2 }); detectedObjects++;
      }
    }
    for (let i = blipPool.length - 1; i >= 0; i--) {
      const b = blipPool[i]; b.life += 0.016;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - b.life / b.maxLife) * 0.9;
      b.mesh.scale.setScalar(1 + b.life * 0.5);
      if (b.life >= b.maxLife) { group.remove(b.mesh); blipPool.splice(i, 1); }
    }
    emitter.scale.setScalar(1 + Math.sin(t * 8) * 0.3);
    if (Math.floor(t * 60) % 60 === 0) onStats({ objects: Math.min(detectedObjects, 99), satellites: 5, signal: Math.round(85 + Math.sin(t * 0.5) * 12), fps: 60 });
  };
}

function buildCity(g: THREE.Group) {
  const mats = [new THREE.MeshLambertMaterial({ color: 0x001844, transparent: true, opacity: 0.9 }), new THREE.MeshLambertMaterial({ color: 0x002255, transparent: true, opacity: 0.85 })];
  const wm = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.15 });
  for (let i = 0; i < 30; i++) { const h = 1 + Math.random() * 6, w = 0.4 + Math.random() * 0.8; const geo = new THREE.BoxGeometry(w, h, w); const m = new THREE.Mesh(geo, mats[Math.floor(Math.random() * 2)]); m.position.set((Math.random() - 0.5) * 16, h / 2, (Math.random() - 0.5) * 16); g.add(m, new THREE.Mesh(geo, wm)); }
}
function buildCircuit(g: THREE.Group) {
  const lm = new THREE.LineBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.6 });
  const nm = new THREE.MeshBasicMaterial({ color: 0x00ffff });
  for (let i = 0; i < 20; i++) { const pts = [new THREE.Vector3((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 14), new THREE.Vector3((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 14)]; g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm)); const n = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), nm); n.position.copy(pts[0]); g.add(n); }
}
function buildGalaxy(g: THREE.Group) {
  const count = 3000; const pos = new Float32Array(count * 3); const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { const r = Math.random() * 8, branch = (i % 3) * (Math.PI * 2 / 3), spin = r * 1.2, spread = Math.random() * 0.5 * (1 - r / 8); pos[i * 3] = Math.cos(branch + spin) * r + (Math.random() - 0.5) * spread; pos[i * 3 + 1] = (Math.random() - 0.5) * spread * 0.5; pos[i * 3 + 2] = Math.sin(branch + spin) * r + (Math.random() - 0.5) * spread; const t = r / 8; col[i * 3] = 0.2 + t * 0.8; col[i * 3 + 1] = 0.5 + t * 0.5; col[i * 3 + 2] = 1; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.08, vertexColors: true })));
}
function buildArchitecture(g: THREE.Group) {
  const m = new THREE.MeshLambertMaterial({ color: 0x001133, transparent: true, opacity: 0.8 }); const wm = new THREE.MeshBasicMaterial({ color: 0x8800ff, wireframe: true, transparent: true, opacity: 0.3 });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.2, 32), m));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, geo = new THREE.CylinderGeometry(0.15, 0.15, 5, 8); const ms = new THREE.Mesh(geo, m); ms.position.set(Math.cos(a) * 5, 2.5, Math.sin(a) * 5); g.add(ms, new THREE.Mesh(geo, wm)); }
  const rg = new THREE.ConeGeometry(6, 2, 32); const rof = new THREE.Mesh(rg, m); rof.position.y = 6; g.add(rof, new THREE.Mesh(rg, wm));
}

// ─── Three.js Hook ─────────────────────────────────────────────────────────────
function useThreeScene(containerRef: React.RefObject<HTMLDivElement>, scene: string, sseRef: React.MutableRefObject<RadarSat[]>) {
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const animFrameRef = useRef<number>(0);
  const [isAnimating, setIsAnimating] = useState(true);
  const [radarStats, setRadarStats] = useState({ objects: 0, satellites: 5, signal: 0, fps: 60 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const w = container.clientWidth, h = container.clientHeight;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      container.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#00ffff;font-family:monospace;font-size:14px;opacity:0.6;">WebGL required</div>`;
      return;
    }

    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x020308, 1);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const threeScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 500);
    if (scene === "earth-radar") {
      camera.position.set(0, 5, 12);
    } else {
      camera.position.set(0, 6, 14);
    }
    camera.lookAt(0, 0, 0);

    // Lights
    threeScene.add(new THREE.AmbientLight(0x112233, scene === "earth-radar" ? 1.5 : 0.8));
    const sunLight = new THREE.DirectionalLight(0xffeedd, scene === "earth-radar" ? 2.0 : 1.5);
    sunLight.position.set(12, 8, 5);
    threeScene.add(sunLight);
    const rimLight = new THREE.PointLight(0x0044ff, scene === "earth-radar" ? 1.0 : 0, 30);
    rimLight.position.set(-8, 0, -8);
    threeScene.add(rimLight);

    const group = new THREE.Group();
    threeScene.add(group);

    let customAnimFn: ((t: number) => void) | null = null;

    if (scene === "earth-radar") {
      customAnimFn = buildEarthRadar(group, threeScene, sseRef, setRadarStats);
    } else if (scene === "satellite") {
      const gridHelper = new THREE.GridHelper(20, 20, 0x00ffff, 0x001122);
      (gridHelper.material as THREE.LineBasicMaterial).opacity = 0.2;
      (gridHelper.material as THREE.LineBasicMaterial).transparent = true;
      group.add(gridHelper);
      customAnimFn = buildSatelliteRadar(group, threeScene, setRadarStats);
    } else if (scene === "city") {
      const gridHelper = new THREE.GridHelper(20, 20, 0x00ffff, 0x001122);
      (gridHelper.material as THREE.LineBasicMaterial).opacity = 0.2;
      (gridHelper.material as THREE.LineBasicMaterial).transparent = true;
      group.add(gridHelper);
      buildCity(group);
    } else if (scene === "circuit") {
      buildCircuit(group);
    } else if (scene === "galaxy") {
      buildGalaxy(group);
    } else {
      buildArchitecture(group);
    }

    // Mouse drag orbit
    const mouse = { dragging: false, lx: 0, ly: 0 };
    const onDown = (e: MouseEvent) => { mouse.dragging = true; mouse.lx = e.clientX; mouse.ly = e.clientY; };
    const onMove = (e: MouseEvent) => {
      if (!mouse.dragging) return;
      group.rotation.y += (e.clientX - mouse.lx) * 0.01;
      group.rotation.x += (e.clientY - mouse.ly) * 0.005;
      mouse.lx = e.clientX; mouse.ly = e.clientY;
    };
    const onUp = () => { mouse.dragging = false; };
    const onWheel = (e: WheelEvent) => { camera.position.z = Math.max(4, Math.min(30, camera.position.z + e.deltaY * 0.02)); };
    const onResize = () => {
      const nw = container.clientWidth, nh = container.clientHeight;
      camera.aspect = nw / nh; camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    container.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    container.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("resize", onResize);

    let animating = true;
    let t = 0;
    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);
      if (animating) {
        t += 0.016;
        if (scene !== "satellite" && scene !== "earth-radar") group.rotation.y += 0.003;
        if (customAnimFn) customAnimFn(t);
      }
      renderer.render(threeScene, camera);
    };
    animate();

    return () => {
      animating = false;
      cancelAnimationFrame(animFrameRef.current);
      container.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      container.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
    };
  }, [scene]);

  return { isAnimating, setIsAnimating, radarStats };
}

// ─── SSE Radar Hook ───────────────────────────────────────────────────────────
function useRadarSSE() {
  const sseRef = useRef<RadarSat[]>([]);

  useEffect(() => {
    const es = new EventSource("/api/radar/stream");
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === "radar" && Array.isArray(data.satellites)) {
          sseRef.current = data.satellites;
        }
      } catch {}
    };
    return () => es.close();
  }, []);

  return sseRef;
}

// ─── Embedded Mini Code Editor ─────────────────────────────────────────────────
const EARTH_RADAR_CODE = `// ZakaWafi Earth Radar — 3D Physics Engine
// Three.js powered satellite tracking system

import * as THREE from 'three';

interface Satellite {
  id: string;
  name: string;
  orbitRadius: number;
  speed: number;    // radians per second
  tilt: number;     // orbit inclination
  color: number;    // hex color
  altitude: number; // km
}

const SATELLITES: Satellite[] = [
  { id: "SAT-001", name: "ISS",        orbitRadius: 4.2, speed: 0.28, tilt: -0.30, color: 0x00ffff, altitude: 408  },
  { id: "SAT-002", name: "Starlink-1", orbitRadius: 5.0, speed: 0.22, tilt: -0.15, color: 0x8800ff, altitude: 550  },
  { id: "SAT-003", name: "GPS-IIF-3",  orbitRadius: 6.0, speed: 0.16, tilt:  0.00, color: 0x00ff88, altitude: 20200 },
  { id: "SAT-004", name: "NOAA-19",    orbitRadius: 7.0, speed: 0.12, tilt:  0.15, color: 0xff8800, altitude: 870  },
  { id: "SAT-005", name: "Sentinel-2A",orbitRadius: 8.0, speed: 0.09, tilt:  0.30, color: 0x4488ff, altitude: 786  },
];

class EarthRadarEngine {
  private scene: THREE.Scene;
  private earth: THREE.Mesh;
  private satellites: Map<string, THREE.Mesh> = new Map();
  private sseConnection: EventSource | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.earth = this.buildEarth();
    this.buildAtmosphere();
    this.buildSatellites();
    this.connectToRadarSSE();
  }

  private buildEarth(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(3, 64, 64);
    const mat = new THREE.MeshPhongMaterial({
      color: 0x002244,
      emissive: 0x001122,
      specular: 0x004488,
      shininess: 25,
    });
    const earth = new THREE.Mesh(geo, mat);
    this.scene.add(earth);
    return earth;
  }

  private buildAtmosphere(): void {
    const atmos = new THREE.Mesh(
      new THREE.SphereGeometry(3.25, 32, 32),
      new THREE.MeshPhongMaterial({
        color: 0x0066ff,
        transparent: true,
        opacity: 0.12,
        side: THREE.FrontSide,
      })
    );
    this.scene.add(atmos);
  }

  private buildSatellites(): void {
    for (const sat of SATELLITES) {
      // Orbit path
      const orbitPoints = Array.from({ length: 129 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2;
        return new THREE.Vector3(
          Math.cos(a) * sat.orbitRadius,
          Math.sin(sat.tilt) * Math.sin(a) * sat.orbitRadius * 0.4,
          Math.sin(a) * sat.orbitRadius
        );
      });
      this.scene.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(orbitPoints),
        new THREE.LineBasicMaterial({ color: sat.color, transparent: true, opacity: 0.12 })
      ));

      // Satellite dot
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 12),
        new THREE.MeshBasicMaterial({ color: sat.color })
      );
      this.scene.add(dot);
      this.satellites.set(sat.id, dot);
    }
  }

  private connectToRadarSSE(): void {
    this.sseConnection = new EventSource('/api/radar/stream');
    this.sseConnection.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'radar') {
        this.updateSatellitePositions(data.satellites);
      }
    };
  }

  private updateSatellitePositions(positions: any[]): void {
    for (const pos of positions) {
      const dot = this.satellites.get(pos.id);
      if (dot) {
        dot.position.set(pos.x, pos.y, pos.z);
        // Flash when detected by radar sweep
        if (pos.detected) {
          (dot.material as THREE.MeshBasicMaterial).opacity = 1.0;
        }
      }
    }
  }

  animate(t: number): void {
    this.earth.rotation.y = t * 0.06;
  }

  dispose(): void {
    this.sseConnection?.close();
  }
}

export { EarthRadarEngine, SATELLITES };
`;

// ─── Language → Monaco language ID ───────────────────────────────────────────
function extToMonaco(ext: string): string {
  const map: Record<string, string> = {
    ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
    py: "python", dart: "dart", html: "html", css: "css", json: "json",
    yaml: "yaml", yml: "yaml", md: "markdown", sh: "shell", sql: "sql",
    glsl: "glsl", vert: "glsl", frag: "glsl", txt: "plaintext",
  };
  return map[ext] || "plaintext";
}

// ─── Real File Browser + Monaco Panel ────────────────────────────────────────
function RealFilePanel() {
  const [projectId, setProjectId] = useState("scripts-workspace");
  const [openFile, setOpenFile] = useState<{ path: string; content: string; ext: string } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });

  const { data: diskData, isLoading: loadingFiles } = useQuery<{
    files: Array<{ name: string; path: string; size: number; ext: string }>;
    fileCount: number; projectDir: string;
  }>({
    queryKey: ["/api/projects", projectId, "disk-files", refresh],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${projectId}/disk-files`);
      return r.json();
    },
    refetchInterval: 5000,
  });

  const files = diskData?.files || [];

  const openDiskFile = async (filePath: string, ext: string) => {
    setLoadingFile(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/read-file?path=${encodeURIComponent(filePath)}`);
      const data = await r.json();
      setOpenFile({ path: filePath, content: data.content || "", ext });
    } catch {
      setOpenFile({ path: filePath, content: "// Error loading file", ext });
    } finally {
      setLoadingFile(false);
    }
  };

  const projectOptions = [
    { id: "scripts-workspace", label: "Scripts Workspace" },
    ...projects.map(p => ({ id: p.id, label: p.name })),
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Header bar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border/30 bg-card/50 flex-shrink-0 flex-wrap gap-y-1.5">
        <FolderOpen className="w-3.5 h-3.5 text-primary flex-shrink-0" />
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Live File Sync</span>
        <div className="ml-auto flex items-center gap-1.5">
          <select
            value={projectId}
            onChange={e => { setProjectId(e.target.value); setOpenFile(null); }}
            data-testid="select-file-project"
            className="text-[9px] bg-background/50 border border-border/40 rounded px-1.5 py-0.5 text-muted-foreground max-w-[140px]"
          >
            {projectOptions.map(p => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <button
            onClick={() => setRefresh(r => r + 1)}
            data-testid="button-refresh-files"
            className="p-1 rounded text-muted-foreground hover:text-primary transition-colors"
            title="Refresh file list"
          >
            <RefreshCw className={cn("w-3 h-3", loadingFiles && "animate-spin")} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* File sidebar */}
        <div className="w-44 flex-shrink-0 border-r border-border/20 overflow-y-auto bg-background/30">
          {loadingFiles ? (
            <div className="flex items-center justify-center h-16">
              <Loader2 className="w-4 h-4 text-muted-foreground/40 animate-spin" />
            </div>
          ) : files.length === 0 ? (
            <div className="p-3 text-center">
              <HardDrive className="w-5 h-5 text-muted-foreground/20 mx-auto mb-1.5" />
              <p className="text-[9px] text-muted-foreground/50">No files on disk yet</p>
              <p className="text-[8px] text-muted-foreground/30 mt-1">Generate a project to create files</p>
            </div>
          ) : (
            <div className="py-1">
              {files.map(f => (
                <button
                  key={f.path}
                  onClick={() => openDiskFile(f.path, f.ext)}
                  data-testid={`file-entry-${f.name}`}
                  className={cn(
                    "w-full text-left px-3 py-1.5 flex items-center gap-2 text-[9px] font-mono transition-colors hover:bg-primary/5",
                    openFile?.path === f.path ? "bg-primary/10 text-primary" : "text-muted-foreground"
                  )}
                >
                  <FileCode2 className="w-3 h-3 flex-shrink-0 text-muted-foreground/40" />
                  <span className="truncate flex-1">{f.name}</span>
                  <span className="text-[8px] text-muted-foreground/30 flex-shrink-0">{f.size > 1024 ? `${(f.size/1024).toFixed(1)}k` : `${f.size}B`}</span>
                </button>
              ))}
            </div>
          )}
          {/* Auto-refresh badge */}
          <div className="px-3 pb-2 pt-1">
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-green-400/60 animate-pulse" />
              <span className="text-[8px] text-muted-foreground/40">Auto-sync 5s</span>
            </div>
          </div>
        </div>

        {/* Monaco editor */}
        <div className="flex-1 min-w-0 min-h-0">
          {openFile ? (
            loadingFile ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="w-5 h-5 text-primary/40 animate-spin" />
              </div>
            ) : (
              <Editor
                height="100%"
                language={extToMonaco(openFile.ext)}
                value={openFile.content}
                theme="vs-dark"
                options={{
                  fontSize: 11,
                  fontFamily: "'JetBrains Mono', monospace",
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  readOnly: false,
                  padding: { top: 12 },
                  lineNumbers: "on",
                  bracketPairColorization: { enabled: true },
                  smoothScrolling: true,
                  wordWrap: "on",
                }}
              />
            )
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center gap-3 p-8">
              <Code2 className="w-10 h-10 text-muted-foreground/15" />
              <div>
                <p className="text-xs text-muted-foreground">Select a file to view its contents</p>
                <p className="text-[10px] text-muted-foreground/50 mt-1">
                  {files.length > 0
                    ? `${files.length} file${files.length !== 1 ? "s" : ""} available in ${projectId}`
                    : "Generate project files to see them appear here"}
                </p>
              </div>
              {files.length === 0 && (
                <Badge variant="outline" className="text-[9px] border-primary/20 text-primary/70">
                  Files auto-appear when generated
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Status bar */}
      {openFile && (
        <div className="flex items-center gap-3 px-3 py-1 border-t border-border/20 bg-card/30 text-[9px] text-muted-foreground flex-shrink-0">
          <span className="font-mono text-primary/70">{openFile.path}</span>
          <span className="text-border/60">·</span>
          <span>{extToMonaco(openFile.ext)}</span>
          <span className="ml-auto">{diskData?.projectDir?.replace("/home/runner/workspace/", "")}</span>
        </div>
      )}
    </div>
  );
}

// ─── Main Workspace Component ─────────────────────────────────────────────────
export default function Workspace() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeScene, setActiveScene] = useState("earth-radar");
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [showInfo, setShowInfo] = useState(true);
  const sseRef = useRadarSSE();
  const { isAnimating, setIsAnimating, radarStats } = useThreeScene(containerRef, activeScene, sseRef);

  const isEarthScene = activeScene === "earth-radar";
  const isRadarScene = activeScene === "satellite" || activeScene === "earth-radar";

  return (
    <SubscriptionGate
      requiredTier="pro"
      featureName="3D Physics Workspace"
      featureDescription="Access the real-time 3D engine, physics simulations, and live file editor with Monaco."
    >
    <div className="flex flex-col h-full" data-testid="page-workspace">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border/30 bg-card/50 backdrop-blur-sm flex-wrap gap-y-2 flex-shrink-0">
        <Box className="w-4 h-4 text-primary flex-shrink-0" />
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">3D Physics Engine</span>
        <div className="h-4 w-px bg-border/50" />

        <Select value={activeScene} onValueChange={setActiveScene}>
          <SelectTrigger data-testid="select-3d-scene" className="w-52 h-7 text-xs bg-background/50 border-border/40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {scenes.map(s => (
              <SelectItem key={s.value} value={s.value} className="text-xs">{s.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isRadarScene && (
          <div className="flex items-center gap-3 text-[10px] font-mono">
            <span className="text-primary/60">OBJ: <span className="text-primary">{radarStats.objects}</span></span>
            <span className="text-primary/60">SAT: <span className="text-primary">{radarStats.satellites}</span></span>
            <span className="text-primary/60">SIG: <span className="text-green-400">{radarStats.signal}%</span></span>
            {isEarthScene && <span className="text-muted-foreground/40">FPS: <span className="text-yellow-400">{radarStats.fps}</span></span>}
          </div>
        )}

        {isEarthScene && (
          <Badge variant="outline" className="text-[9px] border-green-400/20 text-green-400 h-5">
            <div className="w-1.5 h-1.5 rounded-full bg-green-400 mr-1.5 animate-glow-pulse" />
            Live SSE Physics
          </Badge>
        )}

        {/* View mode toggle */}
        <div className="ml-auto flex items-center gap-1 border border-border/30 rounded-md p-0.5 bg-background/30">
          {([
            { mode: "3d" as ViewMode, icon: Globe, tip: "3D Only" },
            { mode: "split" as ViewMode, icon: Columns, tip: "Split View" },
            { mode: "code" as ViewMode, icon: Code2, tip: "Code Only" },
          ] as { mode: ViewMode; icon: typeof Globe; tip: string }[]).map(({ mode, icon: Icon, tip }) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              title={tip}
              data-testid={`button-view-${mode}`}
              className={cn(
                "flex items-center gap-1 px-2 py-1 rounded text-[10px] transition-all",
                viewMode === mode
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="w-3 h-3" />
              <span className="hidden sm:inline">{tip}</span>
            </button>
          ))}
        </div>

        <Button variant="ghost" size="sm" onClick={() => setIsAnimating(!isAnimating)} className="h-7 text-xs gap-1.5" data-testid="button-toggle-animation">
          {isAnimating ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          {isAnimating ? "Pause" : "Play"}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowInfo(!showInfo)} className="h-7 text-xs" data-testid="button-toggle-info">
          {showInfo ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
        </Button>
      </div>

      {/* Main content area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">

        {/* 3D Viewport */}
        <div className={cn(
          "relative overflow-hidden transition-all duration-500 ease-in-out",
          viewMode === "3d" ? "flex-1" :
            viewMode === "split" ? "w-1/2 border-r border-border/30" :
              "w-0 overflow-hidden"
        )}>
          <div
            ref={containerRef}
            className="w-full h-full cursor-grab active:cursor-grabbing"
            style={{ display: viewMode === "code" ? "none" : "block" }}
          />

          {/* Scene info HUD */}
          {showInfo && viewMode !== "code" && (
            <div className="absolute top-4 left-4 glass rounded-lg p-4 text-xs space-y-2 pointer-events-none">
              <div className="flex items-center gap-2 text-primary mb-3">
                {isEarthScene ? <Satellite className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5" />}
                <span className="font-semibold uppercase tracking-wider">
                  {isEarthScene ? "Earth Radar Engine" : "Scene Info"}
                </span>
              </div>
              {isEarthScene ? [
                { label: "Scene", value: "Earth + Satellites" },
                { label: "Renderer", value: "WebGL 2.0" },
                { label: "Engine", value: "Three.js r168" },
                { label: "Physics", value: "Live SSE Feed" },
                { label: "Orbits", value: "5 active" },
                { label: "Earth Rot", value: "0.06 rad/s" },
                { label: "Atmos", value: "Phong glow" },
                { label: "Status", value: "TRACKING" },
              ].map(item => (
                <div key={item.label} className="flex gap-3">
                  <span className="text-muted-foreground w-20 flex-shrink-0">{item.label}</span>
                  <span className="text-foreground font-mono">{item.value}</span>
                </div>
              )) : [
                { label: "Scene", value: scenes.find(s => s.value === activeScene)?.label },
                { label: "Renderer", value: "WebGL 2.0" },
                { label: "Engine", value: "Three.js" },
                { label: "Lights", value: "2 (Dir + Ambient)" },
              ].map(item => (
                <div key={item.label} className="flex gap-3">
                  <span className="text-muted-foreground w-20 flex-shrink-0">{item.label}</span>
                  <span className="text-foreground font-mono">{item.value}</span>
                </div>
              ))}
            </div>
          )}

          {/* Satellite legend (Earth scene) */}
          {isEarthScene && showInfo && viewMode !== "code" && (
            <div className="absolute bottom-4 left-4 glass rounded-lg p-3 text-[10px] pointer-events-none">
              <p className="text-[9px] uppercase tracking-wider text-muted-foreground mb-2">Satellites</p>
              {[
                { name: "ISS", color: "#00ffff" },
                { name: "Starlink-1", color: "#8800ff" },
                { name: "GPS-IIF-3", color: "#00ff88" },
                { name: "NOAA-19", color: "#ff8800" },
                { name: "Sentinel-2A", color: "#4488ff" },
              ].map(s => (
                <div key={s.name} className="flex items-center gap-2 mb-1">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: s.color, boxShadow: `0 0 4px ${s.color}` }} />
                  <span className="text-muted-foreground font-mono">{s.name}</span>
                </div>
              ))}
            </div>
          )}

          <div className="absolute bottom-4 right-4 text-[10px] text-muted-foreground/40 pointer-events-none">
            Drag to rotate · Scroll to zoom
          </div>
        </div>

        {/* Code Editor Panel */}
        <div className={cn(
          "transition-all duration-500 ease-in-out overflow-hidden",
          viewMode === "code" ? "flex-1" :
            viewMode === "split" ? "w-1/2" :
              "w-0"
        )}>
          {viewMode !== "3d" && <RealFilePanel />}
        </div>
      </div>
    </div>
    </SubscriptionGate>
  );
}
