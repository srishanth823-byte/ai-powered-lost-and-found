import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import type { ItemCategory } from '../types';
import { fetchPersistedImageDataUrl } from '../lib/firestoreService';

interface ItemImageProps {
  src?: string;
  alt: string;
  category?: ItemCategory | string;
  className?: string;
}

export function ItemImage({ src, alt, category, className = 'w-full h-48' }: ItemImageProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(src);
  const [failed, setFailed] = useState(false);
  const [triedDbRecovery, setTriedDbRecovery] = useState(false);

  useEffect(() => {
    setResolvedSrc(src);
    setFailed(false);
    setTriedDbRecovery(false);
  }, [src]);

  const handleImageError = async () => {
    if (!triedDbRecovery && src && src.startsWith('/api/uploads/')) {
      setTriedDbRecovery(true);
      const recovered = await fetchPersistedImageDataUrl(src);
      if (recovered) {
        setResolvedSrc(recovered);
        return;
      }
    }
    setFailed(true);
  };

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`${className} bg-[#F5F5F7] dark:bg-[#1C1C1F] flex flex-col items-center justify-center p-4 text-center select-none`}
        role="img"
        aria-label={alt}
      >
        <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#252528] border border-black/[0.07] dark:border-white/[0.1] flex items-center justify-center text-[#1D1D1F] dark:text-[#F5F5F7] mb-2">
          <Package className="w-5 h-5" />
        </div>
        <span className="text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] line-clamp-1 max-w-[180px]">
          {category || 'Item Report'}
        </span>
        <span className="font-mono text-[10px] text-[#86868B] dark:text-[#98989D] mt-0.5">
          No photograph attached
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={handleImageError}
      className={`${className} object-cover bg-[#F5F5F7] dark:bg-[#1C1C1F]`}
    />
  );
}
