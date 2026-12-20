import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/**
 * Minimalist editorial 404 recovery view aligned with Linear/Vercel typography and transit continuity.
 */
export const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  useDocumentTitle(
    '404 · Page not found',
    'The requested transit page or route could not be found.'
  );

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-theme-canvas text-theme-main flex flex-col justify-between overflow-hidden px-5 py-8 sm:px-8 sm:py-10">
      {/* Subtle architectural hairline coordinate grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-2xl mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-theme-main hover:opacity-80 transition-opacity cursor-pointer"
        >
          <span className="w-6 h-6 rounded-lg bg-theme-card border border-theme-border flex items-center justify-center text-blue-500 dark:text-blue-400">
            <Compass className="w-3.5 h-3.5" />
          </span>
          <span>ANITS Transit</span>
        </button>

        <span className="text-[11px] font-medium text-theme-muted tabular-nums">
          Error 404
        </span>
      </header>

      {/* Main Editorial Centerpiece */}
      <main className="relative z-10 w-full max-w-2xl mx-auto my-auto py-12">
        <div className="space-y-8">
          {/* Minimal broken-spur transit line indicator */}
          <div className="flex items-center gap-2 text-theme-muted/70" aria-hidden="true">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span className="h-px w-10 bg-theme-border" />
            <span className="w-2 h-2 rounded-full bg-theme-border" />
            <span className="h-px w-12 border-t border-dashed border-theme-muted/50" />
            <span className="w-2 h-2 rounded-full border border-amber-500/70 bg-transparent" />
          </div>

          {/* Typographic Status & Copy */}
          <div className="space-y-4">
            <div className="flex items-baseline gap-4 flex-wrap">
              <span className="text-5xl sm:text-6xl font-semibold tracking-tight text-theme-main tabular-nums leading-none">
                404
              </span>
              <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-theme-card border border-theme-border text-theme-muted">
                Route not found
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-theme-main">
              This page isn&rsquo;t on the map.
            </h1>

            <p className="text-sm text-theme-muted leading-relaxed max-w-md">
              No active transit view matches{' '}
              <span className="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border text-theme-main text-xs font-medium break-all">
                {location.pathname}
              </span>
              . It may have moved or been typed incorrectly.
            </p>
          </div>

          {/* Clean Dual Actions (1 Primary CTA + 1 Subtle Back Action) */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer"
            >
              Back to live map
            </button>

            <button
              type="button"
              onClick={handleGoBack}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-theme-card hover:bg-theme-hover border border-theme-border text-theme-main text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-theme-muted" />
              <span>Go back</span>
            </button>
          </div>
        </div>
      </main>

      {/* Quiet Utility Footer */}
      <footer className="relative z-10 w-full max-w-2xl mx-auto pt-6 border-t border-theme-border-subtle flex flex-wrap items-center justify-between gap-4 text-xs text-theme-muted">
        <span>ANITS Campus Transport</span>
        <nav className="flex items-center gap-5" aria-label="Quick navigation">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hover:text-theme-main transition-colors cursor-pointer"
          >
            Live map
          </button>
          <button
            type="button"
            onClick={() => navigate('/mybus')}
            className="hover:text-theme-main transition-colors cursor-pointer"
          >
            My bus
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="hover:text-theme-main transition-colors cursor-pointer"
          >
            Control tower
          </button>
        </nav>
      </footer>
    </div>
  );
};

export default NotFoundPage;
