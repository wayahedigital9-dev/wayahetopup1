import { useEffect, useState } from 'react';

export type DeviceClass = 'xs' | 'mobile' | 'tablet' | 'desktop' | 'wide';
export type ViewportOrientation = 'portrait' | 'landscape';

export interface ViewportProfile {
  width: number;
  height: number;
  deviceClass: DeviceClass;
  orientation: ViewportOrientation;
  isXs: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isWide: boolean;
  isTouch: boolean;
  keyboardOpen: boolean;
}

function resolveDeviceClass(width: number): DeviceClass {
  if (width < 380) return 'xs';
  if (width < 640) return 'mobile';
  if (width < 1024) return 'tablet';
  if (width < 1440) return 'desktop';
  return 'wide';
}

function readViewportProfile(): ViewportProfile {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 800,
      deviceClass: 'desktop',
      orientation: 'landscape',
      isXs: false,
      isMobile: false,
      isTablet: false,
      isDesktop: true,
      isWide: false,
      isTouch: false,
      keyboardOpen: false,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const vvHeight = window.visualViewport?.height ?? height;
  const deviceClass = resolveDeviceClass(width);
  const orientation: ViewportOrientation = width >= height ? 'landscape' : 'portrait';
  const isTouch =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : 'ontouchstart' in window;
  const keyboardOpen = isTouch && height - vvHeight > 140;

  return {
    width,
    height,
    deviceClass,
    orientation,
    isXs: deviceClass === 'xs',
    isMobile: deviceClass === 'xs' || deviceClass === 'mobile',
    isTablet: deviceClass === 'tablet',
    isDesktop: deviceClass === 'desktop' || deviceClass === 'wide',
    isWide: deviceClass === 'wide',
    isTouch,
    keyboardOpen,
  };
}

export function useViewportProfile(): ViewportProfile {
  const [profile, setProfile] = useState<ViewportProfile>(() => readViewportProfile());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;

    const sync = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const next = readViewportProfile();
        document.documentElement.dataset.device = next.deviceClass;
        document.documentElement.dataset.orientation = next.orientation;
        setProfile((prev) =>
          prev.width === next.width &&
          prev.height === next.height &&
          prev.deviceClass === next.deviceClass &&
          prev.orientation === next.orientation &&
          prev.keyboardOpen === next.keyboardOpen
            ? prev
            : next
        );
      });
    };

    sync();
    window.addEventListener('resize', sync, { passive: true });
    window.addEventListener('orientationchange', sync, { passive: true });
    window.visualViewport?.addEventListener('resize', sync, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
    };
  }, []);

  return profile;
}
