/**
 * Homepage preview of the committed synthetic complex. The only animation is a camera
 * rocking loop and an illustrative opacity change of the hybrid ligand, not MD coordinates.
 * Capture API: window.cupotentialPreview.pause(); await .setTime(seconds); .status().
 */
import { createRoot } from "react-dom/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LangProvider, useLang } from "./i18n";
import { DEFAULT_VIEW_STATE } from "./mol/api";
import type { MolCamera, MolViewHandle, MolViewState } from "./mol/api";
import { MolView } from "./mol/MolView";
import { parsePdb, polymerResidues, residuesNearHetero } from "./mol/pdb";
import sample from "./data/sample.json";
import "./index.css";
import "./preview.css";

const LOOP_SECONDS = 16;
const params = new URLSearchParams(location.search);
const capture = params.get("capture") === "1";
const site = sample.structures.tyk2_site;
const parsed = parsePdb(site.pdb);
const residueKeys = new Set(polymerResidues(parsed).map((r) => r.key));
const pocket = site.pocket_residues.filter((key) => residueKeys.has(key));
const structure = { id: "preview:synthetic-complex", title: "Synthetic complex", pdb: site.pdb };
const view: MolViewState = {
  ...DEFAULT_VIEW_STATE,
  theme: "dark",
  protein: { repr: "cartoon", color: "secondary", opacity: 0.36 },
  sticksFor: pocket.length ? pocket : residuesNearHetero(parsed, 4.5),
  groupOpacity: { LIG: 1, LGA: 1, LGB: 0 },
  showInteractions: true,
  showPocketSurface: false,
  labels: [{ key: "L:3", anchorKeys: ["L:2", "L:3"], text: "H → CH₃", leader: true }],
  spin: false,
};

interface PreviewApi {
  pause(): void;
  play(): void;
  setTime(seconds: number): Promise<void>;
  renderAt(milliseconds: number): Promise<void>;
  exportPng(scale?: number): Promise<string>;
  status(): { ready: boolean; playing: boolean; visible: boolean; time: number; lambda: number; camera: MolCamera | null; loopSeconds: number };
}
declare global { interface Window { cupotentialPreview?: PreviewApi } }

function rotatedCamera(camera: MolCamera, angle: number): MolCamera {
  const position = camera.position as number[];
  const target = camera.target as number[];
  const up = camera.up as number[];
  const length = Math.hypot(...up);
  const axis = up.map((v) => v / length);
  const delta = position.map((v, i) => v - target[i]);
  const dot = delta.reduce((sum, v, i) => sum + v * axis[i], 0);
  const cross = [axis[1] * delta[2] - axis[2] * delta[1], axis[2] * delta[0] - axis[0] * delta[2], axis[0] * delta[1] - axis[1] * delta[0]];
  const c = Math.cos(angle), s = Math.sin(angle);
  return { ...camera, position: delta.map((v, i) => target[i] + v * c + cross[i] * s + axis[i] * dot * (1 - c)) };
}

function Preview() {
  const { setLang } = useLang();
  const reduced = useRef(matchMedia("(prefers-reduced-motion: reduce)"));
  const [wantsPlay, setWantsPlay] = useState(() => params.get("autoplay") !== "0" && !reduced.current.matches);
  const [parentVisible, setParentVisible] = useState(window.parent === window);
  const [documentVisible, setDocumentVisible] = useState(!document.hidden);
  const [ready, setReady] = useState(false);
  const handle = useRef<MolViewHandle | null>(null);
  const baseCamera = useRef<MolCamera | null>(null);
  const time = useRef(0);
  const lambda = useRef(0);
  const lambdaLabel = useRef<HTMLSpanElement>(null);
  const root = useRef<HTMLElement>(null);
  const readyTimer = useRef<number>();
  const running = ready && wantsPlay && parentVisible && documentVisible;
  const latest = useRef({ ready, running, parentVisible });
  latest.current = { ready, running, parentVisible };

  const setTime = useCallback((seconds: number) => {
    if (!Number.isFinite(seconds) || !handle.current || !baseCamera.current) return;
    time.current = ((seconds % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
    const phase = time.current / LOOP_SECONDS * Math.PI * 2;
    lambda.current = (1 - Math.cos(phase)) / 2;
    // ±10 degrees in 16 seconds: the end position and velocity meet exactly.
    const angle = Math.sin(phase) * Math.PI / 18;
    handle.current.setCamera(rotatedCamera(baseCamera.current, angle));
    handle.current.setState({ groupOpacity: { LIG: 1, LGA: 1 - lambda.current, LGB: lambda.current }, spin: false });
    if (lambdaLabel.current) lambdaLabel.current.textContent = lambda.current.toFixed(2);
    if (root.current) root.current.dataset.time = time.current.toFixed(4);
  }, []);

  useEffect(() => { setLang("en"); }, [setLang]);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== parent) return;
      if (event.data?.type === "demo-visibility" && typeof event.data.visible === "boolean") setParentVisible(event.data.visible);
    };
    const onVisibility = () => setDocumentVisible(!document.hidden);
    const onReducedMotion = () => { if (reduced.current.matches) setWantsPlay(false); };
    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onVisibility);
    reduced.current.addEventListener("change", onReducedMotion);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.current.removeEventListener("change", onReducedMotion);
      clearTimeout(readyTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      setTime(time.current + Math.min(0.1, (now - previous) / 1000));
      previous = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, setTime]);

  useEffect(() => {
    const api: PreviewApi = {
      pause: () => setWantsPlay(false),
      play: () => setWantsPlay(true),
      setTime: async (seconds) => {
        setTime(seconds);
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      },
      renderAt: async (milliseconds) => {
        if (!Number.isFinite(milliseconds)) throw new Error("Capture time must be finite");
        setTime(milliseconds / 1000);
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      },
      exportPng: async (scale = 1) => {
        if (!handle.current || !latest.current.ready) throw new Error("Preview is not ready");
        return handle.current.toPng(scale, "Synthetic sample · illustrative ligand transformation");
      },
      status: () => ({ ready: latest.current.ready, playing: latest.current.running, visible: latest.current.parentVisible && !document.hidden, time: time.current, lambda: lambda.current, camera: handle.current?.getCamera() ?? null, loopSeconds: LOOP_SECONDS }),
    };
    window.cupotentialPreview = api;
    return () => { delete window.cupotentialPreview; };
  }, [setTime]);

  const onShown = useCallback(() => {
    baseCamera.current = handle.current?.getCamera() ?? null;
    setTime(0);
    // Give the first shader passes a moment before allowing capture or playback.
    readyTimer.current = window.setTimeout(() => setReady(true), 700);
  }, [setTime]);
  const onHandle = useCallback((value: MolViewHandle | null) => { handle.current = value; }, []);

  return (
    <main ref={root} className={`preview ${capture ? "capture" : ""}`} data-ready={ready} data-playing={running}>
      <div className="preview-stage" onPointerDown={() => { if (!capture) setWantsPlay(false); }}>
        <MolView structure={structure} state={view} focus="ligand" onHandle={onHandle} onShown={onShown} tooltip={false} label="Synthetic protein–ligand complex. Camera motion and an illustrative ligand transformation; no molecular dynamics trajectory." />
      </div>
      <div className="preview-heading"><span className="preview-title">Protein–ligand complex</span><span className="sample-badge">Synthetic sample</span></div>
      <div className="preview-caption"><span>Illustrative ligand transformation</span><span className="preview-lambda">λ <span ref={lambdaLabel}>0.00</span></span></div>
      {!capture && <button className="preview-toggle" type="button" onClick={() => setWantsPlay((value) => !value)} disabled={!ready} aria-label={wantsPlay ? "Pause animation" : "Play animation"}>{wantsPlay ? <><span aria-hidden="true">Ⅱ</span> Pause</> : <><span aria-hidden="true">▷</span> Play</>}</button>}
      {!capture && <p className="preview-note">Synthetic coordinates · visual demonstration only</p>}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<LangProvider><Preview /></LangProvider>);
