"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { distanceAndBearingFeet } from "@/lib/geo";

export interface LiveGpsLocation {
  lat: number;
  lng: number;
  accuracyMeters: number;
  headingDeg: number | null;
  updatedAt: number;
}

export function useLiveGps(target?: { lat: number; lng: number } | null) {
  const [tracking, setTracking] = useState(false);
  const [location, setLocation] = useState<LiveGpsLocation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTracking(false);
  }, []);

  const startTracking = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setError("Geolocation is not supported on this device or browser.");
      return;
    }
    setError(null);
    setTracking(true);

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          headingDeg:
            typeof pos.coords.heading === "number" &&
            Number.isFinite(pos.coords.heading)
              ? Math.round(pos.coords.heading)
              : null,
          updatedAt: Date.now(),
        });
        setError(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setError("Location permission denied. Enable GPS access to walk to this grave.");
          stopTracking();
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setError("GPS signal unavailable. Step outside or check location settings.");
        } else {
          setError("Waiting for GPS lock...");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      }
    );
  }, [stopTracking]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const guidance =
    location && target
      ? distanceAndBearingFeet(location.lng, location.lat, target.lng, target.lat)
      : null;

  return {
    tracking,
    location,
    error,
    guidance,
    startTracking,
    stopTracking,
  };
}

export function buildExternalMapsUrl(
  lat: number,
  lng: number,
  provider: "google" | "apple"
): string {
  const dest = `${lat.toFixed(7)},${lng.toFixed(7)}`;
  if (provider === "apple") {
    return `https://maps.apple.com/?daddr=${dest}&dirflg=w`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=walking`;
}
