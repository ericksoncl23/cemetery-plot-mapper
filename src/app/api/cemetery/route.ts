import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { seedDatabase } from "@/lib/seed-data";
import { getAuthenticatedStaff, requireAdminApi } from "@/lib/auth";

let seedChecked = false;

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("mode");
  const slim = request.nextUrl.searchParams.get("slim") === "1";
  const staff = mode === "public" ? null : await getAuthenticatedStaff();
  const isPublic = mode === "public" || !staff;

  try {
    if (!seedChecked) {
      await seedDatabase(false);
      seedChecked = true;
    }

    const cemetery = await prisma.cemetery.findFirst({
      include: {
        sections: {
          orderBy: { name: "asc" },
          include: {
            _count: { select: { plots: true } },
          },
        },
        plots: {
          orderBy: { plotNumber: "asc" },
          include: {
            section: {
              select: { id: true, name: true, code: true, color: true },
            },
            interments: slim
              ? {
                  where: isPublic ? { isPublic: true } : undefined,
                  orderBy: isPublic ? { deathDate: "desc" } : { createdAt: "desc" },
                  select: {
                    id: true,
                    plotId: true,
                    firstName: true,
                    middleName: true,
                    lastName: true,
                    maidenName: true,
                    suffix: true,
                    birthDate: true,
                    deathDate: true,
                    burialDate: true,
                    intermentType: true,
                    isVeteran: true,
                    veteranBranch: true,
                    isPublic: true,
                  },
                }
              : isPublic
                ? {
                    where: { isPublic: true },
                    orderBy: { deathDate: "desc" },
                  }
                : {
                    orderBy: { createdAt: "desc" },
                  },
            deeds:
              isPublic || slim
                ? false
                : {
                    orderBy: { createdAt: "desc" },
                  },
          },
        },
      },
    });

    if (!cemetery) {
      return Response.json({ error: "No cemetery found" }, { status: 404 });
    }

    const normalized =
      isPublic || slim
        ? {
            ...cemetery,
            plots: cemetery.plots.map((p) => ({
              ...p,
              notes: isPublic ? null : p.notes,
              interments: p.interments.map((i) => ({
                epitaph: null,
                obituary: null,
                funeralHome: null,
                ...i,
              })),
              deeds: isPublic || slim ? [] : (p as { deeds?: unknown[] }).deeds || [],
            })),
          }
        : cemetery;

    return Response.json(normalized);
  } catch (error) {
    console.error("GET /api/cemetery error:", error);
    return Response.json(
      { error: "Failed to load cemetery workspace" },
      { status: 500 }
    );
  }
}

function toNullableString(val: unknown, fallback: string | null): string | null {
  if (val === undefined) return fallback;
  if (val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isValidLat(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= -90 && val <= 90;
}

function isValidLng(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= -180 && val <= 180;
}

function slugifyName(name: string): string {
  const bounded = name.slice(0, 200).toLowerCase();
  let slug = "";
  let pendingHyphen = false;

  for (let i = 0; i < bounded.length && slug.length < 80; i++) {
    const code = bounded.charCodeAt(i);
    const isAlphaNum =
      (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    if (isAlphaNum) {
      if (pendingHyphen && slug.length > 0) {
        if (slug.length >= 79) break;
        slug += "-";
      }
      slug += bounded[i];
      pendingHyphen = false;
    } else if (slug.length > 0) {
      pendingHyphen = true;
    }
  }

  return slug || "cemetery";
}

export async function PATCH(request: Request) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const cemetery = await prisma.cemetery.findFirst();
    if (!cemetery) {
      return Response.json({ error: "No cemetery found" }, { status: 404 });
    }

    const nextName =
      typeof body.name === "string" && body.name.trim().length > 0
        ? body.name.trim()
        : cemetery.name;

    let nextSlug = cemetery.slug;
    if (typeof body.slug === "string" && body.slug.trim().length > 0) {
      nextSlug = slugifyName(body.slug.trim());
    } else if (nextName !== cemetery.name) {
      nextSlug = slugifyName(nextName);
    }

    let boundsSwLat = cemetery.boundsSwLat;
    let boundsSwLng = cemetery.boundsSwLng;
    let boundsNeLat = cemetery.boundsNeLat;
    let boundsNeLng = cemetery.boundsNeLng;

    if (body.clearBounds === true) {
      boundsSwLat = null;
      boundsSwLng = null;
      boundsNeLat = null;
      boundsNeLng = null;
    } else if (
      body.boundsSwLat !== undefined ||
      body.boundsSwLng !== undefined ||
      body.boundsNeLat !== undefined ||
      body.boundsNeLng !== undefined
    ) {
      if (
        body.boundsSwLat === null &&
        body.boundsSwLng === null &&
        body.boundsNeLat === null &&
        body.boundsNeLng === null
      ) {
        boundsSwLat = null;
        boundsSwLng = null;
        boundsNeLat = null;
        boundsNeLng = null;
      } else if (
        isValidLat(body.boundsSwLat) &&
        isValidLng(body.boundsSwLng) &&
        isValidLat(body.boundsNeLat) &&
        isValidLng(body.boundsNeLng)
      ) {
        const minLat = Math.min(body.boundsSwLat, body.boundsNeLat);
        const maxLat = Math.max(body.boundsSwLat, body.boundsNeLat);
        const minLng = Math.min(body.boundsSwLng, body.boundsNeLng);
        const maxLng = Math.max(body.boundsSwLng, body.boundsNeLng);

        if (maxLat - minLat < 0.00005 || maxLng - minLng < 0.00005) {
          return Response.json(
            {
              error:
                "Reset View map area is too small. Draw or frame a slightly larger area around the cemetery grounds.",
            },
            { status: 400 }
          );
        }

        boundsSwLat = Number(minLat.toFixed(7));
        boundsSwLng = Number(minLng.toFixed(7));
        boundsNeLat = Number(maxLat.toFixed(7));
        boundsNeLng = Number(maxLng.toFixed(7));
      } else {
        return Response.json(
          { error: "Invalid Reset View bounding box coordinates." },
          { status: 400 }
        );
      }
    }

    const nextCenterLat = isValidLat(body.centerLat)
      ? Number(body.centerLat.toFixed(7))
      : boundsSwLat !== null && boundsNeLat !== null
        ? Number(((boundsSwLat + boundsNeLat) / 2).toFixed(7))
        : cemetery.centerLat;

    const nextCenterLng = isValidLng(body.centerLng)
      ? Number(body.centerLng.toFixed(7))
      : boundsSwLng !== null && boundsNeLng !== null
        ? Number(((boundsSwLng + boundsNeLng) / 2).toFixed(7))
        : cemetery.centerLng;

    const nextDefaultZoom =
      typeof body.defaultZoom === "number" &&
      Number.isFinite(body.defaultZoom) &&
      body.defaultZoom >= 10 &&
      body.defaultZoom <= 22.5
        ? Number(body.defaultZoom.toFixed(2))
        : cemetery.defaultZoom;

    let nextEntranceLat = isValidLat(body.entranceLat)
      ? Number(body.entranceLat.toFixed(7))
      : cemetery.entranceLat;

    let nextEntranceLng = isValidLng(body.entranceLng)
      ? Number(body.entranceLng.toFixed(7))
      : cemetery.entranceLng;

    let nextEntranceLabel = toNullableString(
      body.entranceLabel,
      cemetery.entranceLabel
    );

    let nextEntrancesJson = cemetery.entrancesJson;

    if (Array.isArray(body.entrances)) {
      if (body.entrances.length === 0) {
        return Response.json(
          { error: "Please configure at least one cemetery entrance pin." },
          { status: 400 }
        );
      }

      const normalizedEntrances = [];
      for (let i = 0; i < body.entrances.length; i++) {
        const raw = body.entrances[i];
        if (!raw || !isValidLat(raw.lat) || !isValidLng(raw.lng)) {
          return Response.json(
            {
              error: `Entrance #${i + 1} has invalid GPS coordinates.`,
            },
            { status: 400 }
          );
        }
        const cleanName =
          typeof raw.name === "string" && raw.name.trim().length > 0
            ? raw.name.trim().slice(0, 80)
            : `Entrance ${i + 1}`;
        const cleanShort =
          typeof raw.shortLabel === "string" && raw.shortLabel.trim().length > 0
            ? raw.shortLabel.trim().slice(0, 80)
            : cleanName;
        const lat = Number(raw.lat.toFixed(7));
        const lng = Number(raw.lng.toFixed(7));
        const entry: Record<string, unknown> = {
          id:
            typeof raw.id === "string" && raw.id.trim().length > 0
              ? raw.id.trim().slice(0, 40)
              : `ent-${i + 1}`,
          name: cleanName,
          shortLabel: cleanShort,
          lat,
          lng,
          laneLat:
            isValidLat(raw.laneLat) && Math.abs(raw.laneLat - lat) < 0.001
              ? Number(raw.laneLat.toFixed(7))
              : lat,
        };
        if (
          isValidLng(raw.driveWestLng) &&
          Math.abs(raw.driveWestLng - lng) < 0.01
        ) {
          entry.driveWestLng = Number(raw.driveWestLng.toFixed(7));
        }
        normalizedEntrances.push(entry);
      }

      nextEntrancesJson = JSON.stringify(normalizedEntrances);
      const primary = normalizedEntrances[0];
      nextEntranceLat = primary.lat as number;
      nextEntranceLng = primary.lng as number;
      nextEntranceLabel = primary.name as string;
    }

    const updated = await prisma.cemetery.update({
      where: { id: cemetery.id },
      data: {
        name: nextName,
        slug: nextSlug,
        description: toNullableString(body.description, cemetery.description),
        address: toNullableString(body.address, cemetery.address),
        city: toNullableString(body.city, cemetery.city),
        state: toNullableString(body.state, cemetery.state),
        zip: toNullableString(body.zip, cemetery.zip),
        hours: toNullableString(body.hours, cemetery.hours),
        phone: toNullableString(body.phone, cemetery.phone),
        email: toNullableString(body.email, cemetery.email),
        centerLat: nextCenterLat,
        centerLng: nextCenterLng,
        defaultZoom: nextDefaultZoom,
        boundsSwLat,
        boundsSwLng,
        boundsNeLat,
        boundsNeLng,
        entranceLat: nextEntranceLat,
        entranceLng: nextEntranceLng,
        entranceLabel: nextEntranceLabel,
        entrancesJson: nextEntrancesJson,
      },
    });

    return Response.json(updated);
  } catch (error) {
    console.error("PATCH /api/cemetery error:", error);
    return Response.json(
      { error: "Failed to update cemetery settings" },
      { status: 500 }
    );
  }
}
