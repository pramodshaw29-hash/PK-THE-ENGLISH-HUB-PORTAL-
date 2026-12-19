import { Tv } from 'lucide-react';
import { FALLBACK_THUMBNAIL_URL } from '../types';

interface YouTubePlayerProps {
  videoId?: string;
  title?: string;
}

export function YouTubePlayer({ videoId, title }: YouTubePlayerProps) {
  if (!videoId) {
    return (
      <div className="w-full aspect-video min-h-[220px] bg-[#0B1220] border-b border-[#24324D] relative flex flex-col items-center justify-center p-4 text-center">
        <img
          src={FALLBACK_THUMBNAIL_URL}
          alt={title || 'Classroom Stream Ready'}
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="relative z-10 bg-[#131D31] border border-[#24324D] rounded-xl px-4 py-3 max-w-sm space-y-1.5">
          <Tv className="w-6 h-6 text-[#F5B942] mx-auto" />
          <p className="text-xs font-bold text-white">No Video Linked Yet</p>
          <p className="text-[11px] text-slate-300">
            Once a YouTube Live or Video link is added by P.K. Sir, the player appears right here.
          </p>
        </div>
      </div>
    );
  }

  const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=0&rel=0&modestbranding=1&playsinline=1`;

  return (
    <div className="w-full aspect-video min-h-[220px] bg-black border-b border-[#24324D] relative">
      {/* Official unobstructed YouTube iframe (autoplay=0 so manual play counts toward views & watch hours) */}
      <iframe
        src={embedUrl}
        title={title || 'P.K. THE ENGLISH HUB Live Stream'}
        className="w-full h-full border-0 block"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
