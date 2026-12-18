import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import QRCodeStyling from 'qr-code-styling';

export interface AestheticQRCodeHandle {
  getBlob: () => Promise<Blob | null>;
  getBase64Png: () => Promise<string | null>;
}

function renderSvgElementToPngBlob(svg: SVGSVGElement, exportSize = 512): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const cloned = svg.cloneNode(true) as SVGSVGElement;
      cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      cloned.setAttribute('width', String(exportSize));
      cloned.setAttribute('height', String(exportSize));
      cloned.removeAttribute('style');

      const svgMarkup = new XMLSerializer().serializeToString(cloned);
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = exportSize;
          canvas.height = exportSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(svgUrl);
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, exportSize, exportSize);
          canvas.toBlob((pngBlob) => {
            URL.revokeObjectURL(svgUrl);
            resolve(pngBlob);
          }, 'image/png');
        } catch {
          URL.revokeObjectURL(svgUrl);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(svgUrl);
        resolve(null);
      };
      img.src = svgUrl;
    } catch {
      resolve(null);
    }
  });
}

function blobToBase64(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export interface AestheticQRCodeProps {
  data: string;
  size?: number;
  dotScale?: number;
  dotsColor?: string;
  dotsGradientEnd?: string;
  cornersColor?: string;
  cornerDotColor?: string;
  backgroundColor?: string;
  className?: string;
}

const DEFAULT_DOT_SCALE = 0.66;

/**
 * Modern Aesthetic QR Code Generator
 * Uses SVG rendering with spaced circular data dots (Instagram-style negative space),
 * extra-rounded corner eyes, and Aviation/Transit theme colors.
 */
export const AestheticQRCode = forwardRef<AestheticQRCodeHandle, AestheticQRCodeProps>(({
  data,
  size = 232,
  dotScale = DEFAULT_DOT_SCALE,
  dotsColor = '#f8fafc',
  dotsGradientEnd = '#3b82f6',
  cornersColor = '#f59e0b',
  cornerDotColor = '#fbbf24',
  backgroundColor = '#090d14',
  className = '',
}, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);

  const getBlob = async (): Promise<Blob | null> => {
    const svg = containerRef.current?.querySelector('svg');
    if (svg instanceof SVGSVGElement) {
      const rendered = await renderSvgElementToPngBlob(svg, 512);
      if (rendered) return rendered;
    }
    if (!qrRef.current) return null;
    try {
      const raw = await qrRef.current.getRawData('png');
      if (raw instanceof Blob) return raw;
      if (raw) return new Blob([raw as BlobPart], { type: 'image/png' });
      return null;
    } catch (err) {
      console.warn('Failed to extract QR blob:', err);
      return null;
    }
  };

  useImperativeHandle(ref, () => ({
    getBlob,
    async getBase64Png() {
      const blob = await getBlob();
      return blob ? blobToBase64(blob) : null;
    },
  }));

  useEffect(() => {
    const clampedScale = Math.max(0.45, Math.min(0.88, dotScale));
    const options = {
      width: size,
      height: size,
      type: 'svg' as const,
      data,
      margin: 10,
      qrOptions: {
        errorCorrectionLevel: 'M' as const,
      },
      dotsOptions: {
        type: 'dots' as const,
        color: dotsColor,
        gradient: {
          type: 'linear' as const,
          rotation: Math.PI / 4,
          colorStops: [
            { offset: 0, color: dotsColor },
            { offset: 0.55, color: '#93c5fd' },
            { offset: 1, color: dotsGradientEnd },
          ],
        },
      },
      cornersSquareOptions: {
        type: 'extra-rounded' as const,
        color: cornersColor,
      },
      cornersDotOptions: {
        type: 'dot' as const,
        color: cornerDotColor,
      },
      backgroundOptions: {
        color: backgroundColor,
        round: 0.08,
      },
    };

    if (!qrRef.current) {
      qrRef.current = new QRCodeStyling(options);
    } else {
      qrRef.current.update(options);
    }

    // Shrink data-module circle radii inside qr-code-styling's dots clipPath
    // so adjacent dots have clean spacing between them instead of touching.
    qrRef.current.applyExtension((svg) => {
      svg.setAttribute('style', 'width:100%;height:auto;max-width:' + size + 'px;display:block;');
      const dotCircles = svg.querySelectorAll('clipPath[id^="clip-path-dot-color-"] circle');
      dotCircles.forEach((circle) => {
        const rAttr = circle.getAttribute('r');
        if (!rAttr) return;
        const r = Number.parseFloat(rAttr);
        if (Number.isFinite(r) && r > 0) {
          circle.setAttribute('r', (r * clampedScale).toFixed(2));
        }
      });
    });

    if (containerRef.current) {
      containerRef.current.innerHTML = '';
      qrRef.current.append(containerRef.current);
    }
  }, [data, size, dotScale, dotsColor, dotsGradientEnd, cornersColor, cornerDotColor, backgroundColor]);

  return <div ref={containerRef} className={`flex items-center justify-center select-none ${className}`} />;
});

AestheticQRCode.displayName = 'AestheticQRCode';
