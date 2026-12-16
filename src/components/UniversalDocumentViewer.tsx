import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FileText,
  Layers,
  Grid,
  StickyNote,
  Search,
  Loader2,
  AlertCircle,
  ExternalLink,
  Code,
  Eye,
} from 'lucide-react';
import {
  detectDocumentKind,
  dataUrlToUint8Array,
  parseDocxFromBytes,
  parsePptxFromBytes,
  parseXlsxFromBytes,
  parseOpenDocumentFromBytes,
  parseCsvText,
  extractRtfText,
  extractLegacyBinaryText,
  pdfjsLib,
  type DocumentKind,
  type ParsedPptxSlide,
  type ParsedSpreadsheetSheet,
} from '../utils/documentParser';
import {
  buildGeneratedMarkdownIframeDoc,
  buildStyledHtmlIframeDoc,
  dataUrlToBlobUrl,
} from '../utils/iframePreview';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface UniversalDocumentViewerProps {
  title: string;
  mimeType?: string;
  dataUrl?: string;
  textContent?: string;
  isImage?: boolean;
  isGenerated?: boolean;
  darkMode: boolean;
  accentHex: string;
  heightClassName?: string;
}

/* ========================= PDF PAGE CANVAS COMPONENT ========================= */
interface PdfPageCanvasProps {
  pdfDoc: any;
  pageNumber: number;
  scale: number;
  darkMode: boolean;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(
  ({ pdfDoc, pageNumber, scale, darkMode }) => {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const measuredSizeRef = useRef<{ width: number; height: number } | null>(null);
    const [isVisible, setIsVisible] = useState(pageNumber <= 2);
    const [rendering, setRendering] = useState(true);

    // Continuously observe viewport proximity so offscreen PDF pages release GPU canvas backing stores
    useEffect(() => {
      const node = wrapperRef.current;
      if (!node || typeof IntersectionObserver === 'undefined') {
        setIsVisible(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          const intersecting = entries.some((entry) => entry.isIntersecting);
          setIsVisible((prev) => (prev === intersecting ? prev : intersecting));
        },
        { rootMargin: '850px 0px' }
      );
      observer.observe(node);
      return () => observer.disconnect();
    }, []);

    // Release canvas backing store immediately on unmount
    useEffect(() => {
      return () => {
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
    }, []);

    useEffect(() => {
      if (!isVisible) {
        const canvas = canvasRef.current;
        if (canvas && (canvas.width > 0 || canvas.height > 0)) {
          canvas.width = 0;
          canvas.height = 0;
          canvas.style.width = '0px';
          canvas.style.height = '0px';
        }
        setRendering(true);
        return;
      }
      let cancelled = false;
      let renderTask: any = null;

      async function renderPage() {
        if (!pdfDoc || !canvasRef.current) return;
        setRendering(true);
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;
          const viewport = page.getViewport({ scale });
          // Cap DPR at 1.5x for sharp typography with ~44% less iGPU fill-rate
          const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
          const canvas = canvasRef.current;
          if (!canvas) return;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          const cssW = Math.floor(viewport.width);
          const cssH = Math.floor(viewport.height);
          measuredSizeRef.current = { width: cssW, height: cssH };

          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${cssW}px`;
          canvas.style.height = `${cssH}px`;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, viewport.width, viewport.height);
          renderTask = page.render({ canvasContext: ctx, viewport });
          await renderTask.promise;
        } catch (err: any) {
          if (err?.name !== 'RenderingCancelledException') {
            // Swallow cancelled render errors silently
          }
        } finally {
          if (!cancelled) setRendering(false);
        }
      }

      void renderPage();
      return () => {
        cancelled = true;
        try {
          renderTask?.cancel?.();
        } catch {
          // ignore
        }
      };
    }, [pdfDoc, pageNumber, scale, isVisible]);

    const estWidth = measuredSizeRef.current?.width ?? Math.round(595 * scale);
    const estHeight = measuredSizeRef.current?.height ?? Math.round(842 * scale);

    return (
      <div ref={wrapperRef} className="flex flex-col items-center gap-1.5">
        <div
          className={`relative rounded-lg overflow-hidden shadow-xl border ${
            darkMode ? 'border-white/10 bg-white' : 'border-slate-300 bg-white'
          }`}
          style={
            !isVisible || rendering
              ? { minWidth: `${Math.min(estWidth, 680)}px`, minHeight: `${Math.min(estHeight, 880)}px` }
              : undefined
          }
        >
          <canvas ref={canvasRef} className="block max-w-full" />
          {(!isVisible || rendering) && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/10">
              <Loader2 className="w-5 h-5 animate-spin text-slate-600" />
            </div>
          )}
        </div>
        <span className="text-[10px] font-mono opacity-60">Page {pageNumber}</span>
      </div>
    );
  }
);
PdfPageCanvas.displayName = 'PdfPageCanvas';

/* ========================= INTERACTIVE PDF VIEWER ========================= */
const PdfDocumentViewer: React.FC<{
  title: string;
  dataUrl: string;
  darkMode: boolean;
  accentHex: string;
  heightClassName: string;
}> = ({ title, dataUrl, darkMode, accentHex, heightClassName }) => {
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [viewMode, setViewMode] = useState<'scroll' | 'single' | 'native'>('scroll');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  // Only allocate a Blob URL when native browser embed mode is active (avoids duplicating full PDF bytes in memory)
  useEffect(() => {
    if (viewMode !== 'native') {
      setBlobUrl(null);
      return;
    }
    const url = dataUrlToBlobUrl(dataUrl, 'application/pdf');
    setBlobUrl(url);
    return () => {
      if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
    };
  }, [dataUrl, viewMode]);

  useEffect(() => {
    let cancelled = false;
    let loadedPdf: any = null;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      try {
        const bytes = dataUrlToUint8Array(dataUrl);
        if (!bytes) {
          throw new Error('Could not decode PDF data.');
        }
        const task = pdfjsLib.getDocument({
          data: bytes,
          useSystemFonts: true,
        });
        loadedPdf = await task.promise;
        if (cancelled) {
          void loadedPdf.destroy?.();
          return;
        }
        setPdfDoc(loadedPdf);
        setNumPages(loadedPdf.numPages || 1);
        setCurrentPage(1);
      } catch (err: any) {
        if (!cancelled) {
          // Seamlessly fall back to browser's built-in PDF viewer if pdf.js worker fails
          setError(err?.message || 'Unable to parse PDF with built-in renderer.');
          setViewMode('native');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadPdf();
    return () => {
      cancelled = true;
      try {
        void loadedPdf?.destroy?.();
      } catch {
        // ignore
      }
    };
  }, [dataUrl]);

  const pageNumbers = useMemo(() => {
    if (!numPages) return [];
    if (viewMode === 'single') return [currentPage];
    return Array.from({ length: numPages }, (_, i) => i + 1);
  }, [numPages, viewMode, currentPage]);

  return (
    <div className={`flex flex-col w-full ${heightClassName} overflow-hidden rounded-xl`}>
      {/* PDF Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b shrink-0 text-xs ${
          darkMode
            ? 'bg-slate-900/90 border-white/10 text-slate-200'
            : 'bg-slate-100 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase"
            style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
          >
            PDF
          </span>
          {numPages > 0 && viewMode !== 'native' && (
            <div className="flex items-center gap-1">
              {viewMode === 'single' && (
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded-md hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  title="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              )}
              <span className="font-mono text-[11px] px-1">
                {viewMode === 'single' ? `${currentPage} / ${numPages}` : `${numPages} page${numPages === 1 ? '' : 's'}`}
              </span>
              {viewMode === 'single' && (
                <button
                  type="button"
                  disabled={currentPage >= numPages}
                  onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                  className="p-1 rounded-md hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  title="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {viewMode !== 'native' && (
            <>
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.55, +(s - 0.15).toFixed(2)))}
                className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] w-11 text-center">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.35, +(s + 0.15).toFixed(2)))}
                className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setScale(1.15)}
                className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
                title="Reset zoom"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <div className="h-4 w-px bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'scroll' ? 'single' : 'scroll'))}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                  darkMode ? 'border-white/10 hover:bg-white/10' : 'border-slate-300 hover:bg-slate-200'
                }`}
              >
                {viewMode === 'scroll' ? 'Single Page' : 'All Pages'}
              </button>
            </>
          )}
          {Boolean(dataUrl) && (
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'native' ? 'scroll' : 'native'))}
              className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1 transition cursor-pointer ${
                viewMode === 'native'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : darkMode
                  ? 'border-white/10 hover:bg-white/10'
                  : 'border-slate-300 hover:bg-slate-200'
              }`}
              title="Toggle browser native PDF embed"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{viewMode === 'native' ? 'Canvas Renderer' : 'Browser Embed'}</span>
            </button>
          )}
        </div>
      </div>

      {/* PDF Body */}
      {viewMode === 'native' && blobUrl ? (
        <iframe src={blobUrl} title={title} className="w-full flex-1 border-0 bg-white" />
      ) : loading ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2.5 p-6 opacity-75">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentHex }} />
          <p className="text-xs font-mono">Rendering PDF pages...</p>
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertCircle className="w-8 h-8 text-amber-400" />
          <p className="text-xs max-w-md opacity-80">{error}</p>
          {Boolean(dataUrl) && (
            <button
              type="button"
              onClick={() => setViewMode('native')}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-white/20 hover:bg-white/10 cursor-pointer"
            >
              Try Browser PDF Embed
            </button>
          )}
        </div>
      ) : (
        <div
          className={`flex-1 overflow-auto p-4 sm:p-6 space-y-6 ${
            darkMode ? 'bg-slate-950/80' : 'bg-slate-200/75'
          }`}
        >
          {pageNumbers.map((pageNum) => (
            <PdfPageCanvas
              key={`${pageNum}-${scale}`}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              scale={scale}
              darkMode={darkMode}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/* ========================= INTERACTIVE PPTX SLIDE VIEWER ========================= */
const PptxSlideViewer: React.FC<{
  slides: ParsedPptxSlide[];
  darkMode: boolean;
  accentHex: string;
  heightClassName: string;
}> = ({ slides, darkMode, accentHex, heightClassName }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
  }, [slides]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showGrid) return;
      if (e.key === 'ArrowRight') setActiveIndex((i) => Math.min(slides.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setActiveIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length, showGrid]);

  if (slides.length === 0) {
    return (
      <div className={`flex items-center justify-center ${heightClassName} text-xs opacity-70`}>
        No slides found inside this presentation.
      </div>
    );
  }

  const currentSlide = slides[Math.min(activeIndex, slides.length - 1)];

  return (
    <div className={`flex flex-col w-full ${heightClassName} overflow-hidden rounded-xl`}>
      {/* PPTX Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b shrink-0 text-xs ${
          darkMode
            ? 'bg-slate-900/90 border-white/10 text-slate-200'
            : 'bg-slate-100 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase"
            style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
          >
            PPTX Slides
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="p-1 rounded-md hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              title="Previous slide (Left Arrow)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] px-1">
              Slide {activeIndex + 1} / {slides.length}
            </span>
            <button
              type="button"
              disabled={activeIndex >= slides.length - 1}
              onClick={() => setActiveIndex((i) => Math.min(slides.length - 1, i + 1))}
              className="p-1 rounded-md hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              title="Next slide (Right Arrow)"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {currentSlide.notes && (
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1 cursor-pointer ${
                showNotes
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                  : darkMode
                  ? 'border-white/10 hover:bg-white/10'
                  : 'border-slate-300 hover:bg-slate-200'
              }`}
            >
              <StickyNote className="w-3 h-3" />
              <span>Notes</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1 cursor-pointer ${
              showGrid
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                : darkMode
                ? 'border-white/10 hover:bg-white/10'
                : 'border-slate-300 hover:bg-slate-200'
            }`}
          >
            {showGrid ? <Layers className="w-3 h-3" /> : <Grid className="w-3 h-3" />}
            <span>{showGrid ? 'Stage View' : 'All Slides'}</span>
          </button>
        </div>
      </div>

      {/* PPTX Body */}
      {showGrid ? (
        <div
          className={`flex-1 overflow-auto p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 ${
            darkMode ? 'bg-slate-950/80' : 'bg-slate-100'
          }`}
        >
          {slides.map((sl, idx) => (
            <button
              key={sl.index}
              type="button"
              onClick={() => {
                setActiveIndex(idx);
                setShowGrid(false);
              }}
              className={`text-left rounded-xl border p-3.5 transition flex flex-col gap-2 cursor-pointer ${
                idx === activeIndex
                  ? 'ring-2'
                  : darkMode
                  ? 'border-white/10 bg-slate-900/80 hover:border-white/25'
                  : 'border-slate-200 bg-white hover:border-slate-400'
              }`}
              style={
                idx === activeIndex
                  ? { borderColor: accentHex, boxShadow: `0 0 0 1px ${accentHex}` }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono opacity-60">SLIDE {sl.index}</span>
                {sl.images.length > 0 && (
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10">
                    {sl.images.length} img
                  </span>
                )}
              </div>
              <h4 className="text-xs font-bold line-clamp-2">{sl.title}</h4>
              <p className="text-[11px] opacity-70 line-clamp-3">
                {sl.paragraphs.map((p) => p.text).join(' · ') || 'Visual slide'}
              </p>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Active 16:9 Slide Stage */}
          <div
            className={`flex-1 overflow-auto p-4 sm:p-6 flex items-start justify-center ${
              darkMode ? 'bg-slate-950/85' : 'bg-slate-200/70'
            }`}
          >
            <div
              className={`w-full max-w-3xl min-h-[340px] rounded-2xl border shadow-2xl p-6 sm:p-8 flex flex-col gap-4 ${
                darkMode
                  ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border-white/15 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              {/* Accent top bar */}
              <div
                className="h-1 w-16 rounded-full"
                style={{ backgroundColor: accentHex }}
              />
              <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug">
                {currentSlide.title}
              </h2>

              {currentSlide.paragraphs.length > 0 && (
                <ul className="space-y-2 text-sm leading-relaxed">
                  {currentSlide.paragraphs.map((p, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5"
                      style={{ paddingLeft: `${Math.min(3, p.level) * 18}px` }}
                    >
                      <span
                        className="mt-2 w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: accentHex }}
                      />
                      <span className={p.isTitle ? 'font-semibold opacity-90' : ''}>{p.text}</span>
                    </li>
                  ))}
                </ul>
              )}

              {currentSlide.tables.map((tbl, tIdx) => (
                <div key={tIdx} className="overflow-x-auto rounded-lg border border-white/10">
                  <table className="w-full text-xs border-collapse">
                    <tbody>
                      {tbl.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? darkMode
                                ? 'bg-white/10 font-bold'
                                : 'bg-slate-100 font-bold'
                              : darkMode
                              ? 'border-t border-white/10'
                              : 'border-t border-slate-200'
                          }
                        >
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 border-r last:border-r-0 border-inherit">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

              {currentSlide.images.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {currentSlide.images.map((src, imgIdx) => (
                    <img
                      key={imgIdx}
                      src={src}
                      alt={`Slide ${currentSlide.index} graphic ${imgIdx + 1}`}
                      className="max-h-60 w-full object-contain rounded-xl border border-white/10 bg-black/15"
                    />
                  ))}
                </div>
              )}

              {currentSlide.paragraphs.length === 0 &&
                currentSlide.tables.length === 0 &&
                currentSlide.images.length === 0 && (
                  <p className="text-xs opacity-60 italic">Title / visual divider slide</p>
                )}
            </div>
          </div>

          {/* Optional Speaker Notes */}
          {showNotes && currentSlide.notes && (
            <div
              className={`shrink-0 px-4 py-2.5 border-t max-h-28 overflow-y-auto text-xs ${
                darkMode
                  ? 'bg-amber-950/30 border-amber-500/20 text-amber-100'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div className="text-[10px] font-mono uppercase tracking-wider opacity-70 mb-1">
                Speaker Notes · Slide {currentSlide.index}
              </div>
              <p className="whitespace-pre-wrap leading-relaxed">{currentSlide.notes}</p>
            </div>
          )}

          {/* Bottom Slide Strip */}
          {slides.length > 1 && (
            <div
              className={`shrink-0 flex items-center gap-2 overflow-x-auto px-3 py-2 border-t ${
                darkMode ? 'bg-slate-900/90 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {slides.map((sl, idx) => (
                <button
                  key={sl.index}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-left max-w-[160px] transition cursor-pointer ${
                    idx === activeIndex
                      ? 'font-bold'
                      : darkMode
                      ? 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-300'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                  style={
                    idx === activeIndex
                      ? {
                          borderColor: accentHex,
                          backgroundColor: `${accentHex}22`,
                          color: darkMode ? '#ffffff' : '#0f172a',
                        }
                      : undefined
                  }
                >
                  <div className="text-[9px] font-mono opacity-65">Slide {sl.index}</div>
                  <div className="text-[11px] truncate">{sl.title}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ========================= INTERACTIVE SPREADSHEET VIEWER ========================= */
function columnIndexToLetters(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const SpreadsheetViewer: React.FC<{
  sheets: ParsedSpreadsheetSheet[];
  badgeLabel: string;
  darkMode: boolean;
  accentHex: string;
  heightClassName: string;
}> = ({ sheets, badgeLabel, darkMode, accentHex, heightClassName }) => {
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setActiveSheetIdx(0);
    setSearchQuery('');
  }, [sheets]);

  const currentSheet = sheets[Math.min(activeSheetIdx, Math.max(0, sheets.length - 1))];
  const rows = currentSheet?.rows || [];
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r, idx) => idx === 0 || r.some((cell) => cell.toLowerCase().includes(q)));
  }, [rows, searchQuery]);

  const colCount = useMemo(
    () => rows.reduce((max, r) => Math.max(max, r.length), 0),
    [rows]
  );

  return (
    <div className={`flex flex-col w-full ${heightClassName} overflow-hidden rounded-xl`}>
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b shrink-0 text-xs ${
          darkMode
            ? 'bg-slate-900/90 border-white/10 text-slate-200'
            : 'bg-slate-100 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase shrink-0"
            style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
          >
            {badgeLabel}
          </span>
          {sheets.map((sh, idx) => (
            <button
              key={`${sh.name}-${idx}`}
              type="button"
              onClick={() => setActiveSheetIdx(idx)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition shrink-0 cursor-pointer ${
                idx === activeSheetIdx
                  ? 'text-slate-950'
                  : darkMode
                  ? 'hover:bg-white/10 text-slate-300'
                  : 'hover:bg-slate-200 text-slate-700'
              }`}
              style={idx === activeSheetIdx ? { backgroundColor: accentHex } : undefined}
            >
              {sh.name}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter rows..."
            className={`pl-7 pr-2.5 py-1 rounded-lg text-[11px] border focus:outline-none w-40 ${
              darkMode
                ? 'bg-slate-950 border-white/15 text-slate-100 placeholder-slate-500'
                : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
            }`}
          />
        </div>
      </div>

      <div className={`flex-1 overflow-auto ${darkMode ? 'bg-slate-950/90' : 'bg-white'}`}>
        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-xs opacity-60">No matching cells found.</div>
        ) : (
          <table className="w-full border-collapse text-xs font-mono">
            <thead className="sticky top-0 z-10">
              <tr className={darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-100 text-slate-600'}>
                <th className="w-10 px-2 py-1.5 border border-white/10 text-center font-normal">#</th>
                {Array.from({ length: colCount }, (_, cIdx) => (
                  <th
                    key={cIdx}
                    className="px-2.5 py-1.5 border border-white/10 text-left font-semibold whitespace-nowrap"
                  >
                    {columnIndexToLetters(cIdx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={
                    rIdx === 0
                      ? darkMode
                        ? 'bg-white/5 font-semibold text-white'
                        : 'bg-slate-50 font-semibold text-slate-950'
                      : darkMode
                      ? 'hover:bg-white/5 text-slate-200'
                      : 'hover:bg-slate-50 text-slate-800'
                  }
                >
                  <td
                    className={`px-2 py-1.5 border text-center opacity-50 select-none ${
                      darkMode ? 'border-white/10 bg-slate-900/50' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    {rIdx + 1}
                  </td>
                  {Array.from({ length: colCount }, (_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-2.5 py-1.5 border max-w-[280px] truncate ${
                        darkMode ? 'border-white/10' : 'border-slate-200'
                      }`}
                      title={row[cIdx] || ''}
                    >
                      {row[cIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

/* ========================= INTERACTIVE IMAGE VIEWER ========================= */
const ZoomableImageViewer: React.FC<{
  title: string;
  src: string;
  darkMode: boolean;
  accentHex: string;
  heightClassName: string;
}> = ({ title, src, darkMode, accentHex, heightClassName }) => {
  const [zoom, setZoom] = useState(1);

  return (
    <div className={`flex flex-col w-full ${heightClassName} overflow-hidden rounded-xl`}>
      <div
        className={`flex items-center justify-between px-3 py-2 border-b shrink-0 text-xs ${
          darkMode
            ? 'bg-slate-900/90 border-white/10 text-slate-200'
            : 'bg-slate-100 border-slate-200 text-slate-800'
        }`}
      >
        <span
          className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase"
          style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
        >
          Image
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.2).toFixed(2)))}
            className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] w-11 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(2)))}
            className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-1 rounded-md hover:bg-white/10 cursor-pointer"
            title="Fit to view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div
        className={`flex-1 overflow-auto flex items-center justify-center p-4 ${
          darkMode ? 'bg-slate-950/90' : 'bg-slate-100'
        }`}
      >
        <img
          src={src}
          alt={title}
          className="rounded-xl shadow-2xl object-contain transition-transform duration-150"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
            maxWidth: zoom <= 1 ? '100%' : 'none',
            maxHeight: zoom <= 1 ? '100%' : 'none',
          }}
        />
      </div>
    </div>
  );
};

/* ========================= UNIVERSAL DOCUMENT VIEWER ========================= */
export const UniversalDocumentViewer: React.FC<UniversalDocumentViewerProps> = ({
  title,
  mimeType,
  dataUrl,
  textContent,
  isImage,
  isGenerated,
  darkMode,
  accentHex,
  heightClassName = 'h-[66vh]',
}) => {
  const kind: DocumentKind = useMemo(
    () => detectDocumentKind(title, mimeType, dataUrl, isImage),
    [title, mimeType, dataUrl, isImage]
  );

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [docxRawText, setDocxRawText] = useState<string | null>(null);
  const [docxMode, setDocxMode] = useState<'formatted' | 'text'>('formatted');
  const [pptxSlides, setPptxSlides] = useState<ParsedPptxSlide[] | null>(null);
  const [sheets, setSheets] = useState<ParsedSpreadsheetSheet[] | null>(null);
  const [extractedFallbackText, setExtractedFallbackText] = useState<string | null>(null);
  const [mediaBlobUrl, setMediaBlobUrl] = useState<string | null>(null);

  // Audio / Video blob URL creation
  useEffect(() => {
    if ((kind !== 'audio' && kind !== 'video') || !dataUrl) {
      setMediaBlobUrl(null);
      return;
    }
    const url = dataUrlToBlobUrl(dataUrl, mimeType);
    setMediaBlobUrl(url);
    return () => {
      if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
    };
  }, [kind, dataUrl, mimeType]);

  // Parse Office / CSV / RTF / OpenDocument files on demand
  useEffect(() => {
    let cancelled = false;
    setParseError(null);
    setDocxHtml(null);
    setDocxRawText(null);
    setPptxSlides(null);
    setSheets(null);
    setExtractedFallbackText(null);

    async function parseDocument() {
      // CSV / TSV from textContent or dataUrl
      if (kind === 'csv') {
        const delimiter = title.toLowerCase().endsWith('.tsv') ? '\t' : ',';
        let raw = textContent || '';
        if (!raw && dataUrl) {
          const bytes = dataUrlToUint8Array(dataUrl);
          if (bytes) raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        }
        if (!cancelled && raw) {
          setSheets([{ name: title, rows: parseCsvText(raw, delimiter) }]);
        }
        return;
      }

      if (!dataUrl) return;
      const bytes = dataUrlToUint8Array(dataUrl);
      if (!bytes) return;

      if (
        kind === 'docx' ||
        kind === 'pptx' ||
        kind === 'xlsx' ||
        kind === 'odt' ||
        kind === 'odp' ||
        kind === 'ods' ||
        kind === 'rtf' ||
        kind === 'doc' ||
        kind === 'ppt' ||
        kind === 'xls'
      ) {
        setParsing(true);
        try {
          if (kind === 'docx') {
            const res = await parseDocxFromBytes(bytes);
            if (!cancelled) {
              setDocxHtml(res.html);
              setDocxRawText(res.rawText);
            }
          } else if (kind === 'pptx') {
            const res = await parsePptxFromBytes(bytes);
            if (!cancelled) {
              setPptxSlides(res.slides);
            }
          } else if (kind === 'xlsx') {
            const res = await parseXlsxFromBytes(bytes);
            if (!cancelled) {
              setSheets(res.sheets);
            }
          } else if (kind === 'odt' || kind === 'odp' || kind === 'ods') {
            const res = await parseOpenDocumentFromBytes(bytes, kind);
            if (!cancelled) {
              setDocxHtml(res.html);
              setDocxRawText(res.rawText);
            }
          } else if (kind === 'rtf') {
            const raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
            if (!cancelled) {
              setExtractedFallbackText(extractRtfText(raw));
            }
          } else if (kind === 'doc' || kind === 'ppt' || kind === 'xls') {
            const extracted = extractLegacyBinaryText(bytes);
            if (!cancelled) {
              setExtractedFallbackText(extracted);
            }
          }
        } catch (err: any) {
          if (!cancelled) {
            setParseError(
              err?.message || `Could not parse ${kind.toUpperCase()} preview directly.`
            );
          }
        } finally {
          if (!cancelled) setParsing(false);
        }
      }
    }

    void parseDocument();
    return () => {
      cancelled = true;
    };
  }, [kind, dataUrl, textContent, title]);

  // 1. Generated Markdown documents (e.g. Aether-Notebook Studio outputs)
  if (isGenerated && textContent) {
    return (
      <iframe
        sandbox=""
        srcDoc={buildGeneratedMarkdownIframeDoc(title, textContent, darkMode, accentHex)}
        title={title}
        className={`w-full ${heightClassName} border-0 rounded-xl`}
      />
    );
  }

  // 2. Images
  if (kind === 'image' && dataUrl) {
    return (
      <ZoomableImageViewer
        title={title}
        src={dataUrl}
        darkMode={darkMode}
        accentHex={accentHex}
        heightClassName={heightClassName}
      />
    );
  }

  // 3. PDFs (Canvas-based pdfjs-dist renderer + Browser Embed fallback)
  if (kind === 'pdf' && dataUrl) {
    return (
      <PdfDocumentViewer
        title={title}
        dataUrl={dataUrl}
        darkMode={darkMode}
        accentHex={accentHex}
        heightClassName={heightClassName}
      />
    );
  }

  // 4. Audio / Video
  if (kind === 'audio' && mediaBlobUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-4 p-8 ${heightClassName} ${
          darkMode ? 'bg-slate-950/80' : 'bg-slate-100'
        }`}
      >
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg"
          style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
        >
          <FileText className="w-8 h-8" />
        </div>
        <p className="text-sm font-bold text-center max-w-md truncate">{title}</p>
        <audio controls src={mediaBlobUrl} className="w-full max-w-md" />
      </div>
    );
  }

  if (kind === 'video' && mediaBlobUrl) {
    return (
      <div
        className={`flex items-center justify-center p-4 ${heightClassName} bg-black rounded-xl overflow-hidden`}
      >
        <video controls src={mediaBlobUrl} className="max-w-full max-h-full rounded-lg" />
      </div>
    );
  }

  // Loading state for Office parsers
  if (parsing) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2.5 p-8 ${heightClassName}`}>
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: accentHex }} />
        <p className="text-xs font-mono opacity-75">Parsing {kind.toUpperCase()} document...</p>
      </div>
    );
  }

  // 5. DOCX / ODT / ODP / ODS rich HTML viewer
  if (docxHtml) {
    return (
      <div className={`flex flex-col w-full ${heightClassName} overflow-hidden rounded-xl`}>
        <div
          className={`flex items-center justify-between px-3 py-2 border-b shrink-0 text-xs ${
            darkMode
              ? 'bg-slate-900/90 border-white/10 text-slate-200'
              : 'bg-slate-100 border-slate-200 text-slate-800'
          }`}
        >
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase"
            style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
          >
            {kind.toUpperCase()} Document
          </span>
          {docxRawText && (
            <button
              type="button"
              onClick={() => setDocxMode((m) => (m === 'formatted' ? 'text' : 'formatted'))}
              className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1 cursor-pointer ${
                darkMode ? 'border-white/10 hover:bg-white/10' : 'border-slate-300 hover:bg-slate-200'
              }`}
            >
              {docxMode === 'formatted' ? <Code className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span>{docxMode === 'formatted' ? 'Plain Text' : 'Formatted View'}</span>
            </button>
          )}
        </div>
        {docxMode === 'formatted' ? (
          <iframe
            sandbox=""
            srcDoc={buildStyledHtmlIframeDoc(
              title,
              docxHtml,
              darkMode,
              accentHex,
              `${kind.toUpperCase()} Document`
            )}
            title={title}
            className="w-full flex-1 border-0"
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-4">
            <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap select-text">
              {docxRawText}
            </pre>
          </div>
        )}
      </div>
    );
  }

  // 6. PPTX Interactive Slide Deck Viewer
  if (pptxSlides) {
    return (
      <PptxSlideViewer
        slides={pptxSlides}
        darkMode={darkMode}
        accentHex={accentHex}
        heightClassName={heightClassName}
      />
    );
  }

  // 7. XLSX / CSV / TSV Interactive Spreadsheet Viewer
  if (sheets && sheets.length > 0) {
    return (
      <SpreadsheetViewer
        sheets={sheets}
        badgeLabel={kind.toUpperCase()}
        darkMode={darkMode}
        accentHex={accentHex}
        heightClassName={heightClassName}
      />
    );
  }

  // 8. Legacy DOC / PPT / XLS / RTF extracted text preview
  if (extractedFallbackText) {
    return (
      <div className={`flex flex-col w-full ${heightClassName} overflow-hidden rounded-xl`}>
        <div
          className={`flex items-center justify-between px-3 py-2 border-b shrink-0 text-xs ${
            darkMode
              ? 'bg-slate-900/90 border-white/10 text-slate-200'
              : 'bg-slate-100 border-slate-200 text-slate-800'
          }`}
        >
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase"
            style={{ backgroundColor: `${accentHex}25`, color: accentHex }}
          >
            {kind.toUpperCase()} Extracted View
          </span>
          <span className="text-[10px] opacity-65">
            Legacy binary format · text extracted locally
          </span>
        </div>
        <div className={`flex-1 overflow-y-auto p-5 ${darkMode ? 'bg-slate-950/80' : 'bg-white'}`}>
          <div className="max-w-3xl mx-auto text-sm leading-relaxed whitespace-pre-wrap select-text">
            {extractedFallbackText}
          </div>
        </div>
      </div>
    );
  }

  // 9. Parse error notice (still shows textContent if present)
  if (parseError) {
    return (
      <div className={`flex flex-col ${heightClassName} p-5 gap-3 overflow-y-auto`}>
        <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{parseError}</span>
        </div>
        {textContent && (
          <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap select-text opacity-90">
            {textContent}
          </pre>
        )}
      </div>
    );
  }

  // 10. Markdown documents
  if (kind === 'markdown' && textContent) {
    return (
      <div
        className={`flex-1 ${heightClassName} overflow-y-auto p-5 text-sm leading-relaxed ${
          darkMode ? 'bg-slate-950/75 text-slate-100' : 'bg-white text-slate-900'
        }`}
      >
        <MarkdownRenderer content={textContent} darkMode={darkMode} />
      </div>
    );
  }

  // 11. Code / Plain Text fallback
  const fallbackText =
    textContent ||
    (dataUrl
      ? (() => {
          const bytes = dataUrlToUint8Array(dataUrl);
          if (!bytes) return '';
          return extractLegacyBinaryText(bytes);
        })()
      : '');

  return (
    <div
      className={`flex-1 ${heightClassName} overflow-y-auto p-4 ${
        darkMode ? 'bg-slate-950/75 text-slate-100' : 'bg-white text-slate-900'
      }`}
    >
      {fallbackText ? (
        kind === 'text' ? (
          <div className="text-sm leading-relaxed whitespace-pre-wrap select-text font-sans">
            {fallbackText}
          </div>
        ) : (
          <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap select-text">
            {fallbackText}
          </pre>
        )
      ) : (
        <div className="h-full flex flex-col items-center justify-center gap-2 opacity-65 text-xs">
          <FileText className="w-8 h-8 opacity-50" />
          <p>Preview unavailable for this file format. Use the Download button above to open it locally.</p>
        </div>
      )}
    </div>
  );
};
