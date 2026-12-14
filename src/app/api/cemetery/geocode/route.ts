import { NextRequest } from "next/server";
import { requireStaffApi } from "@/lib/auth";

export interface GeocodeSearchCandidate {
  label: string;
  lat: number;
  lng: number;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  bbox: {
    swLat: number;
    swLng: number;
    neLat: number;
    neLng: number;
  } | null;
}

interface ArcGisCandidate {
  address?: string;
  location?: { x?: number; y?: number };
  extent?: { xmin?: number; ymin?: number; xmax?: number; ymax?: number };
  attributes?: {
    StAddr?: string;
    City?: string;
    RegionAbbr?: string;
    Region?: string;
    Postal?: string;
    PlaceName?: string;
    Match_addr?: string;
  };
}

interface NominatimCandidate {
  display_name?: string;
  lat?: string;
  lon?: string;
  boundingbox?: [string, string, string, string];
  address?: {
    house_number?: string;
    road?: string;
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    state?: string;
    postcode?: string;
  };
}

function clampReasonableParcelBbox(
  swLat: number,
  swLng: number,
  neLat: number,
  neLng: number
): GeocodeSearchCandidate["bbox"] {
  if (
    !Number.isFinite(swLat) ||
    !Number.isFinite(swLng) ||
    !Number.isFinite(neLat) ||
    !Number.isFinite(neLng)
  ) {
    return null;
  }
  const minLat = Math.min(swLat, neLat);
  const maxLat = Math.max(swLat, neLat);
  const minLng = Math.min(swLng, neLng);
  const maxLng = Math.max(swLng, neLng);
  const dLat = maxLat - minLat;
  const dLng = maxLng - minLng;

  // Only return extent directly if it's parcel-scale (~60 ft to ~1.2 miles);
  // city-wide or point-tiny extents will fall back to a clean cemetery parcel box in the UI.
  if (dLat < 0.0002 || dLng < 0.0002 || dLat > 0.02 || dLng > 0.025) {
    return null;
  }
  return {
    swLat: Number(minLat.toFixed(7)),
    swLng: Number(minLng.toFixed(7)),
    neLat: Number(maxLat.toFixed(7)),
    neLng: Number(maxLng.toFixed(7)),
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireStaffApi();
  if (auth.errorResponse) return auth.errorResponse;

  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) {
    return Response.json({ results: [] });
  }

  // Allow direct "lat, lng" coordinate input in the search bar as well
  const coordMatch = q.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/
  );
  if (coordMatch) {
    const a = Number(coordMatch[1]);
    const b = Number(coordMatch[2]);
    if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
      return Response.json({
        results: [
          {
            label: `GPS Coordinates (${a.toFixed(6)}°, ${b.toFixed(6)}°)`,
            lat: Number(a.toFixed(7)),
            lng: Number(b.toFixed(7)),
            address: null,
            city: null,
            state: null,
            zip: null,
            bbox: null,
          } satisfies GeocodeSearchCandidate,
        ],
      });
    }
  }

  // 1. Primary lookup: Esri ArcGIS World Geocoder (matches the Esri World Imagery satellite basemap)
  try {
    const arcUrl = new URL(
      "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates"
    );
    arcUrl.searchParams.set("f", "json");
    arcUrl.searchParams.set("SingleLine", q);
    arcUrl.searchParams.set("maxLocations", "6");
    arcUrl.searchParams.set(
      "outFields",
      "StAddr,City,RegionAbbr,Region,Postal,PlaceName,Match_addr"
    );

    const arcRes = await fetch(arcUrl.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });

    if (arcRes.ok) {
      const arcData = (await arcRes.json()) as {
        candidates?: ArcGisCandidate[];
      };
      const candidates = (arcData.candidates || [])
        .filter(
          (c) =>
            typeof c.location?.y === "number" &&
            typeof c.location?.x === "number"
        )
        .map((c): GeocodeSearchCandidate => {
          const attrs = c.attributes || {};
          const lat = Number((c.location!.y as number).toFixed(7));
          const lng = Number((c.location!.x as number).toFixed(7));
          const bbox =
            c.extent &&
            typeof c.extent.ymin === "number" &&
            typeof c.extent.xmin === "number" &&
            typeof c.extent.ymax === "number" &&
            typeof c.extent.xmax === "number"
              ? clampReasonableParcelBbox(
                  c.extent.ymin,
                  c.extent.xmin,
                  c.extent.ymax,
                  c.extent.xmax
                )
              : null;

          return {
            label:
              attrs.PlaceName &&
              attrs.Match_addr &&
              !attrs.Match_addr.toLowerCase().startsWith(
                attrs.PlaceName.toLowerCase()
              )
                ? `${attrs.PlaceName} — ${attrs.Match_addr}`
                : c.address || attrs.Match_addr || `${lat}, ${lng}`,
            lat,
            lng,
            address: attrs.StAddr || null,
            city: attrs.City || null,
            state: attrs.RegionAbbr || attrs.Region || null,
            zip: attrs.Postal || null,
            bbox,
          };
        });

      if (candidates.length > 0) {
        return Response.json({ results: candidates });
      }
    }
  } catch (err) {
    console.warn("ArcGIS geocode lookup warning:", err);
  }

  // 2. Fallback lookup: OpenStreetMap Nominatim
  try {
    const nomUrl = new URL("https://nominatim.openstreetmap.org/search");
    nomUrl.searchParams.set("format", "jsonv2");
    nomUrl.searchParams.set("addressdetails", "1");
    nomUrl.searchParams.set("limit", "6");
    nomUrl.searchParams.set("q", q);

    const nomRes = await fetch(nomUrl.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "PlotMapper-GIS/1.0",
      },
      signal: AbortSignal.timeout(6000),
    });

    if (nomRes.ok) {
      const nomData = (await nomRes.json()) as NominatimCandidate[];
      const results: GeocodeSearchCandidate[] = (nomData || [])
        .filter((item) => item.lat && item.lon)
        .map((item) => {
          const lat = Number(Number(item.lat).toFixed(7));
          const lng = Number(Number(item.lon).toFixed(7));
          const addr = item.address || {};
          const street = [addr.house_number, addr.road]
            .filter(Boolean)
            .join(" ")
            .trim();
          const bbox =
            item.boundingbox && item.boundingbox.length === 4
              ? clampReasonableParcelBbox(
                  Number(item.boundingbox[0]),
                  Number(item.boundingbox[2]),
                  Number(item.boundingbox[1]),
                  Number(item.boundingbox[3])
                )
              : null;

          return {
            label: item.display_name || `${lat}, ${lng}`,
            lat,
            lng,
            address: street || null,
            city:
              addr.city || addr.town || addr.village || addr.hamlet || null,
            state: addr.state || null,
            zip: addr.postcode || null,
            bbox,
          };
        });

      return Response.json({ results });
    }
  } catch (err) {
    console.warn("Nominatim geocode lookup warning:", err);
  }

  return Response.json(
    { error: "Location lookup service unavailable. You can still enter GPS coordinates directly." },
    { status: 502 }
  );
}
