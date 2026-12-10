"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/** Same as the mobile_image <source> in FrontpageHeroSlideshow. */
const PORTRAIT_QUERY = "(orientation: portrait)";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

interface HeroVideoProps {
  src: string;
  /**
   * Optional portrait version (T-225 mobile_video). Offered as a <source> with
   * the same portrait query as mobile_image, before the normal video, so a
   * portrait phone picks it and landscape/desktop keeps `src`. The browser picks
   * once, when the video loads; only the picked file is downloaded.
   */
  mobileSrc?: string | null;
  /** Shown before the first frame, and the only thing shown with reduced motion. */
  poster?: string;
  /** True while this slide is the one on screen; other slides stay paused. */
  active: boolean;
  className?: string;
}

/**
 * Muted looping video for a front-page slide (T-225).
 * - Fills the box its parent gives it (object-cover); the parent is absolutely
 *   positioned, so loading the video can never move anything (no layout shift).
 * - preload="metadata": a few KB up front, the poster paints at once. The video
 *   only plays while its slide is the visible one.
 * - muted + playsInline, no controls and no autoplay attribute: iOS Safari plays
 *   it inline, with no fullscreen takeover. If the browser refuses (Low Power
 *   Mode) the poster simply stays.
 * - prefers-reduced-motion: never plays, the poster stays.
 */
export default function HeroVideo({
  src,
  mobileSrc,
  poster,
  active,
  className,
}: HeroVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const shouldPlay = active && !reducedMotion;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (shouldPlay) {
      video.play().catch(() => {
        // Autoplay refused: keep showing the poster.
      });
    } else {
      video.pause();
    }
  }, [shouldPlay, src]);

  return (
    <video
      ref={videoRef}
      // With a portrait version, the sources pick the file; a src attribute would win over them.
      src={mobileSrc ? undefined : src}
      poster={poster}
      preload="metadata"
      loop
      muted
      playsInline
      disablePictureInPicture
      disableRemotePlayback
      aria-hidden="true"
      tabIndex={-1}
      className={className}
    >
      {mobileSrc ? (
        <>
          <source src={mobileSrc} media={PORTRAIT_QUERY} type="video/mp4" />
          <source src={src} type="video/mp4" />
        </>
      ) : null}
    </video>
  );
}
