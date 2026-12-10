"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ImageField,
  LinkToMediaField,
  asImageSrc,
  asImageWidthSrcSet,
  isFilled,
} from "@prismicio/client";
import HeroVideo from "@/components/HeroVideo";
import { useTheme } from "@/contexts/ThemeContext";
import { analyzeImageBrightness } from "@/utils/imageAnalysis";
import {
  getSectionDirection,
  getSectionVariants,
  sectionTransition,
} from "@/utils/animationConfig";
import {
  slideshowConfig,
  getFramerTransitionConfig,
} from "@/utils/slideshowConfig";

interface Slide {
  image: ImageField;
  /** Optional portrait-phone version (T-201 #3); missing until the field exists in Prismic. */
  mobile_image?: ImageField;
  /** Optional video (T-225); missing until the fields exist in Prismic. Without it the slide is just the image. */
  video?: LinkToMediaField;
  /** Optional portrait-phone version of the video (T-225). */
  mobile_video?: LinkToMediaField;
  /** "Split screen" puts the video next to the image; anything else is full screen. */
  video_layout?: string | null;
  /** Optional poster; falls back to the slide image. */
  video_poster?: ImageField;
  /** Split screen: video on the right, image on the left. */
  video_on_right?: boolean;
}

/** The video file's URL, or null if the slide has no video. */
function videoUrl(slide: Slide): string | null {
  return slide.video && isFilled.linkToMedia(slide.video)
    ? slide.video.url
    : null;
}

function mobileVideoUrl(slide: Slide): string | null {
  return slide.mobile_video && isFilled.linkToMedia(slide.mobile_video)
    ? slide.mobile_video.url
    : null;
}

function isSplit(slide: Slide): boolean {
  return slide.video_layout === "Split screen";
}

/**
 * Preview-only (T-225): on Vercel preview builds, ?hero=full, ?hero=split or
 * ?hero=split-right puts a small sample clip on the first slide (with a
 * portrait clip as mobile_video; ?hero=no-mobile is full screen without it), so the
 * layouts can be seen before the Prismic fields exist. NEXT_PUBLIC_HERO_FIXTURE
 * is set by next.config.ts on preview builds only; on production it is empty,
 * this is never used and the bundler drops it. Delete this block, the
 * next.config.ts line and public/preview-fixtures/ once the editors have
 * signed off.
 */
function subscribeNothing() {
  return () => {};
}

const HERO_FIXTURE_ENABLED = process.env.NEXT_PUBLIC_HERO_FIXTURE === "1";

function fixtureSlide(slide: Slide, mode: string | null): Slide {
  if (!mode) return slide;
  const file = (path: string) =>
    ({ link_type: "Media", url: path }) as unknown as LinkToMediaField;
  const poster = {
    url: "/preview-fixtures/hero-sample-poster.jpg",
    dimensions: { width: 1280, height: 720 },
    alt: null,
    copyright: null,
    id: "hero-fixture-poster",
    edit: { x: 0, y: 0, zoom: 1, background: "transparent" },
  } as unknown as ImageField;
  if (mode === "full") {
    return {
      ...slide,
      video: file("/preview-fixtures/hero-sample.mp4"),
      mobile_video: file("/preview-fixtures/hero-sample-portrait.mp4"),
      video_poster: poster,
      video_layout: "Full screen",
    };
  }
  if (mode === "no-mobile") {
    return {
      ...slide,
      video: file("/preview-fixtures/hero-sample.mp4"),
      video_poster: poster,
      video_layout: "Full screen",
    };
  }
  if (mode === "split" || mode === "split-right") {
    return {
      ...slide,
      video: file("/preview-fixtures/hero-sample.mp4"),
      mobile_video: file("/preview-fixtures/hero-sample-portrait.mp4"),
      video_poster: poster,
      video_layout: "Split screen",
      video_on_right: mode === "split-right",
    };
  }
  return slide;
}

/** Poster for the video: the poster field if set, else the slide image. */
function posterUrl(slide: Slide): string | undefined {
  const field =
    slide.video_poster && isFilled.image(slide.video_poster)
      ? slide.video_poster
      : isFilled.image(slide.image)
        ? slide.image
        : null;
  // Preview fixture poster is a same-origin path; imgix params only apply to Prismic URLs.
  if (field?.url?.startsWith("/")) return field.url;
  return field
    ? (asImageSrc(field, { w: 1920, auto: ["format", "compress"] }) ?? undefined)
    : undefined;
}

/** Same widths as before plus 1920, which a 1440px desktop screen picks (as with next/image). */
const SLIDE_WIDTHS = [640, 828, 1200, 1920, 2048, 3840];

/** Portrait screens (phones held upright) get the mobile image or the uncropped layout. */
const PORTRAIT_QUERY = "(orientation: portrait)";

function hasMobileImage(slide: Slide): boolean {
  return Boolean(slide.mobile_image && isFilled.image(slide.mobile_image));
}

/** The image actually on screen, for the brightness check behind the logo colour. */
function shownImageUrl(slide: Slide): string | null | undefined {
  if (videoUrl(slide) && !isSplit(slide)) {
    return slide.video_poster?.url || slide.image?.url;
  }
  if (hasMobileImage(slide) && window.matchMedia(PORTRAIT_QUERY).matches) {
    return slide.mobile_image?.url;
  }
  return slide.image?.url;
}

interface SlideImageProps {
  slide: Slide;
  eager: boolean;
  /** Split screen: the image fills its half and is cropped to fit, like the project pairs. */
  cover?: boolean;
  sizes?: string;
}

/**
 * One slide (T-201 #3). Desktop and landscape: the image fills the screen as
 * before. Portrait phones: the slide's mobile image fills the screen if the
 * editor added one; otherwise the whole desktop image is shown, centred on a
 * blurred copy of itself, instead of a centre crop that cut most of it off.
 * A <picture> lets the browser download only the version it shows.
 */
function SlideImage({
  slide,
  eager,
  cover = false,
  sizes = "100vw",
}: SlideImageProps) {
  if (!isFilled.image(slide.image)) return null;
  const desktop = asImageWidthSrcSet(slide.image, { widths: SLIDE_WIDTHS });
  const mobile =
    !cover && slide.mobile_image && isFilled.image(slide.mobile_image)
      ? asImageWidthSrcSet(slide.mobile_image, { widths: SLIDE_WIDTHS })
      : null;
  const loading = eager ? "eager" : "lazy";

  return (
    <>
      {!mobile && !cover ? (
        // Tiny blurred fill behind the uncropped portrait layout; never shown in landscape.
        // eslint-disable-next-line @next/next/no-img-element -- imgix URL, 64px decorative fill
        <img
          aria-hidden="true"
          alt=""
          src={asImageSrc(slide.image, { w: 64, blur: 40 }) ?? undefined}
          loading="lazy"
          className="absolute inset-0 hidden h-full w-full scale-150 object-cover blur-2xl portrait:block"
        />
      ) : null}
      <picture>
        {mobile ? (
          <source media={PORTRAIT_QUERY} srcSet={mobile.srcset} sizes={sizes} />
        ) : null}
        <img
          src={desktop.src}
          srcSet={desktop.srcset}
          sizes={sizes}
          alt=""
          loading={loading}
          fetchPriority={eager ? "high" : "auto"}
          className={`absolute inset-0 h-full w-full object-cover ${
            mobile || cover ? "" : "portrait:object-contain"
          }`}
        />
      </picture>
    </>
  );
}

interface SlideMediaProps {
  slide: Slide;
  eager: boolean;
  active: boolean;
}

/**
 * What one slide shows (T-225). No video: the image, exactly as before.
 * Video, full screen: the video fills the screen over its poster.
 * Video, split screen: the project pages' two-column row (`project-row`), the
 * video in one half and the image in the other, stacked on phones.
 */
function SlideMedia({ slide, eager, active }: SlideMediaProps) {
  const src = videoUrl(slide);
  if (!src) return <SlideImage slide={slide} eager={eager} />;

  const poster = posterUrl(slide);

  // Split screen needs an image for the other half; without one, go full screen.
  if (!isSplit(slide) || !isFilled.image(slide.image)) {
    return (
      <HeroVideo
        src={src}
        mobileSrc={mobileVideoUrl(slide)}
        poster={poster}
        active={active}
        className="absolute inset-0 h-full w-full object-cover"
      />
    );
  }

  const video = (
    <div key="video" className="relative h-full overflow-hidden">
      <HeroVideo
        src={src}
        mobileSrc={mobileVideoUrl(slide)}
        poster={poster}
        active={active}
        className="absolute inset-0 h-full w-full object-cover"
      />
    </div>
  );
  const image = (
    <div key="image" className="relative h-full overflow-hidden">
      <SlideImage
        slide={slide}
        eager={eager}
        cover
        sizes="(min-width: 1024px) 50vw, 100vw"
      />
    </div>
  );

  return (
    <div
      className="project-row project-row--full hero-split absolute inset-0"
      style={{ ["--project-cols" as string]: 2 }}
    >
      {slide.video_on_right ? [image, video] : [video, image]}
    </div>
  );
}

interface FrontpageHeroSlideshowProps {
  slides: Slide[];
  interval?: number;
}
const sectionVariants = getSectionVariants();

export default function FrontpageHeroSlideshow({
  slides: cmsSlides,
  interval = slideshowConfig.slideInterval,
}: FrontpageHeroSlideshowProps) {
  const fixtureMode = useSyncExternalStore(
    subscribeNothing,
    () =>
      HERO_FIXTURE_ENABLED
        ? new URLSearchParams(window.location.search).get("hero")
        : null,
    () => null,
  );
  const slides = useMemo(
    () =>
      HERO_FIXTURE_ENABLED && fixtureMode && cmsSlides.length > 0
        ? [fixtureSlide(cmsSlides[0], fixtureMode), ...cmsSlides.slice(1)]
        : cmsSlides,
    [cmsSlides, fixtureMode],
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [lastInteraction, setLastInteraction] = useState(0);
  const { setIsDark, activeSection, previousSection } = useTheme();
  const direction = getSectionDirection(activeSection, previousSection);

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + slides.length) % slides.length);
    setLastInteraction(Date.now());
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % slides.length);
    setLastInteraction(Date.now());
  };

  // Only run slideshow when this section is active
  useEffect(() => {
    if (slides.length <= 1 || activeSection !== 0) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % slides.length);
    }, interval);

    return () => clearInterval(timer);
  }, [slides.length, interval, activeSection, lastInteraction]);

  // Only analyze brightness when this section is active
  useEffect(() => {
    if (activeSection !== 0) return;

    const currentSlide = slides[currentIndex];
    const url = currentSlide ? shownImageUrl(currentSlide) : null;
    if (url) {
      analyzeImageBrightness(url).then((isDark) => {
        setIsDark(isDark);
      });
    }
  }, [currentIndex, slides, setIsDark, activeSection]);

  // Don't render if no slides
  if (!slides || slides.length === 0) return null;

  return (
    <AnimatePresence mode="wait" initial={false} custom={direction}>
      {activeSection === 0 && (
        <motion.div
          key="hero-section"
          custom={direction}
          variants={sectionVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={sectionTransition}
          className="fixed inset-0 w-screen h-screen"
        >
          {slides.map((slide, index) => (
            <motion.div
              key={index}
              initial={false}
              animate={{ opacity: index === currentIndex ? 1 : 0 }}
              transition={getFramerTransitionConfig()}
              className="absolute inset-0 w-full h-full overflow-hidden"
            >
              <SlideMedia
                slide={slide}
                eager={index === 0}
                active={index === currentIndex}
              />
            </motion.div>
          ))}

          {/* Navigation overlays */}
          <div className="absolute inset-0 flex justify-between">
            {/* Left 25% - Previous */}
            <div
              className="w-1/4 cursor-w-resize"
              onClick={goToPrevious}
            />

            {/* Right 25% - Next */}
            <div
              className="w-1/4 cursor-e-resize"
              onClick={goToNext}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
