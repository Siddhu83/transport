import { useEffect } from 'react';

const DEFAULT_TITLE = 'ANITS Campus Transit • Live Fleet Radar';
const DEFAULT_DESCRIPTION =
  'Real-time college bus GPS tracking, live arrival ETAs, route stops timeline, and emergency transit assistance for ANITS Campus.';

/**
 * Synchronizes document.title and meta description dynamically across client-side routes
 * to improve browser tab clarity and client-rendered SEO metadata.
 */
export function useDocumentTitle(title?: string, description?: string): void {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title ? `${title} | ANITS Transit` : DEFAULT_TITLE;

    let metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDesc = metaDesc?.getAttribute('content') || DEFAULT_DESCRIPTION;

    if (description) {
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.name = 'description';
        document.head.appendChild(metaDesc);
      }
      metaDesc.setAttribute('content', description);
    }

    return () => {
      document.title = previousTitle;
      if (description && metaDesc) {
        metaDesc.setAttribute('content', previousDesc);
      }
    };
  }, [title, description]);
}
