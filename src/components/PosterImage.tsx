import { useState } from 'react';
import { Film } from 'lucide-react';
import { isValidImageUrl } from '../lib/driveUtils';

interface PosterImageProps {
  src?: string;
  alt: string;
  title?: string;
  className?: string;
}

export function PosterImage({ src, alt, title, className = '' }: PosterImageProps) {
  const [failed, setFailed] = useState(false);
  const valid = Boolean(src && isValidImageUrl(src) && !failed);

  if (!valid) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#191C24] via-[#111318] to-[#0B0C10] text-[#9A9890] p-4 text-center ${className}`}
      >
        <Film className="w-8 h-8 text-[#D4A24C]/70 mb-2" strokeWidth={1.5} />
        {title && (
          <span className="text-xs font-medium text-[#F4F1EA]/80 line-clamp-2 max-w-[16ch]">
            {title}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}
