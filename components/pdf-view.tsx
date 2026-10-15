"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PdfDocument = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
  destroy: () => Promise<void>;
};

type PdfPage = {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void>; cancel: () => void };
};

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface PdfViewProps {
  src: string;
  filename: string;
  className?: string;
}

/**
 * Renders a PDF to canvas with pdf.js, so the preview works in every browser
 * — including mobile Chrome/Safari and anything that refuses to show PDFs
 * inside an iframe. The library (and its worker) load on demand.
 */
export function PdfView({ src, filename, className }: PdfViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PdfDocument | null>(null);
  const [page, setPage] = useState(1);
  const [zoomIdx, setZoomIdx] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);

  // Load the document.
  useEffect(() => {
    let cancelled = false;
    let loaded: PdfDocument | null = null;
    setDoc(null);
    setError(null);
    setPage(1);

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url
        ).toString();
        const task = pdfjs.getDocument({ url: src });
        const pdf = (await task.promise) as unknown as PdfDocument;
        if (cancelled) {
          pdf.destroy();
          return;
        }
        loaded = pdf;
        setDoc(pdf);
      } catch (e) {
        if (!cancelled) {
          console.error("PDF load failed:", e);
          setError("Couldn't load this PDF in the browser.");
        }
      }
    })();

    return () => {
      cancelled = true;
      loaded?.destroy();
    };
  }, [src]);

  // Render the current page at the current zoom.
  useEffect(() => {
    if (!doc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { promise: Promise<void>; cancel: () => void } | null = null;
    setRendering(true);

    (async () => {
      try {
        const pdfPage = await doc.getPage(page);
        if (cancelled) return;
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Fit the page to the container width, then apply the zoom step.
        const containerWidth = containerRef.current?.clientWidth || 640;
        const base = pdfPage.getViewport({ scale: 1 });
        const fit = Math.min(1.5, (containerWidth - 2) / base.width);
        const scale = fit * ZOOM_STEPS[zoomIdx];
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: scale * dpr });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch (e) {
        // RenderingCancelledException is expected when the page/zoom changes mid-render.
        if (!cancelled && !(e instanceof Error && e.name === "RenderingCancelledException")) {
          console.error("PDF render failed:", e);
          setError("Couldn't render this page.");
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [doc, page, zoomIdx]);

  // Keyboard paging when the viewer is focused.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!doc) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      setPage((p) => Math.min(doc.numPages, p + 1));
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      setPage((p) => Math.max(1, p - 1));
    }
  };

  if (error) {
    return (
      <div className={cn("flex flex-col items-center gap-3 py-6 text-center animate-fade", className)}>
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button asChild variant="outline" size="sm" className="h-8">
          <a href={src} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Open in new tab
          </a>
        </Button>
      </div>
    );
  }

  const total = doc?.numPages ?? 0;
  const ctrl =
    "h-7 w-7 p-0 transition-[background-color,transform] duration-150 ease-out active:scale-90 disabled:active:scale-100";

  return (
    <div
      ref={containerRef}
      className={cn("w-full flex flex-col gap-2 outline-none", className)}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label={`PDF preview of ${filename}`}
    >
      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card/80 px-1.5 py-1 text-xs">
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="sm"
            className={ctrl}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={!doc || page <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <span className="min-w-16 text-center font-mono tabular-nums text-muted-foreground">
            {doc ? (
              <span key={page} className="inline-block animate-fade">
                {page} / {total}
              </span>
            ) : (
              "– / –"
            )}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className={ctrl}
            onClick={() => setPage((p) => Math.min(total, p + 1))}
            disabled={!doc || page >= total}
            aria-label="Next page"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="sm"
            className={ctrl}
            onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
            disabled={!doc || zoomIdx === 0}
            aria-label="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </Button>
          <span className="min-w-11 text-center font-mono tabular-nums text-muted-foreground">
            {Math.round(ZOOM_STEPS[zoomIdx] * 100)}%
          </span>
          <Button
            variant="ghost"
            size="sm"
            className={ctrl}
            onClick={() => setZoomIdx((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
            disabled={!doc || zoomIdx === ZOOM_STEPS.length - 1}
            aria-label="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </Button>
          <Button asChild variant="ghost" size="sm" className={cn(ctrl, "ml-1")} aria-label="Open in new tab">
            <a href={src} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </Button>
        </div>
      </div>

      <div className="relative w-full max-h-[70vh] overflow-auto rounded-md border border-border bg-muted/40 flex justify-center">
        {(!doc || rendering) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-xs text-muted-foreground bg-muted/30 backdrop-blur-[1px] animate-fade">
            <Loader2 className="w-4 h-4 animate-spin" /> {doc ? "Rendering…" : "Loading PDF…"}
          </div>
        )}
        <canvas
          ref={canvasRef}
          className={cn(
            "my-2 bg-white shadow-sm transition-opacity duration-200 ease-out",
            rendering ? "opacity-60" : "opacity-100"
          )}
          style={{ minHeight: doc ? undefined : 240 }}
        />
      </div>
    </div>
  );
}
