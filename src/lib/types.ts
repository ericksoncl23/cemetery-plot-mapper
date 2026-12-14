export type PlotStatus = "AVAILABLE" | "RESERVED" | "OCCUPIED" | "MAINTENANCE";

export type PlotType =
  | "STANDARD"
  | "CREMATION"
  | "COMPANION"
  | "MAUSOLEUM"
  | "VETERAN";

export type IntermentType =
  | "FULL_BURIAL"
  | "CREMATION"
  | "ENTOMBMENT"
  | "INURNMENT";

export interface IntermentRecord {
  id: string;
  plotId: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  maidenName: string | null;
  suffix: string | null;
  birthDate: string | null;
  deathDate: string | null;
  burialDate: string | null;
  intermentType: string;
  isVeteran: boolean;
  veteranBranch: string | null;
  epitaph: string | null;
  obituary: string | null;
  funeralHome: string | null;
  isPublic: boolean;
}

export interface DeedRecord {
  id: string;
  plotId: string;
  deedNumber: string;
  ownerName: string;
  ownerEmail: string | null;
  ownerPhone: string | null;
  ownerAddress: string | null;
  purchaseDate: string;
  purchasePrice: number;
  status: string;
  notes: string | null;
}

export interface SectionRecord {
  id: string;
  cemeteryId: string;
  name: string;
  code: string;
  color: string;
  description: string | null;
  boundaryGeoJson: string;
  _count?: {
    plots: number;
  };
}

export interface PlotRecord {
  id: string;
  cemeteryId: string;
  sectionId: string;
  plotNumber: string;
  rowLabel: string;
  lotNumber: string | null;
  graveNumber: string;
  plotType: string;
  status: PlotStatus;
  capacity: number;
  price: number;
  widthFt: number;
  lengthFt: number;
  rotationDeg: number;
  lat: number;
  lng: number;
  geometryGeoJson: string;
  monumentType: string | null;
  headstonePhotoUrl: string | null;
  notes: string | null;
  section?: {
    id: string;
    name: string;
    code: string;
    color: string;
  };
  interments: IntermentRecord[];
  deeds: DeedRecord[];
}

export interface ResetViewBounds {
  swLat: number;
  swLng: number;
  neLat: number;
  neLng: number;
}

export interface CemeteryEntranceConfig {
  id: string;
  name: string;
  shortLabel?: string;
  lat: number;
  lng: number;
  laneLat?: number;
  driveWestLng?: number;
}

export interface CemeteryOverview {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  hours: string | null;
  phone: string | null;
  email: string | null;
  centerLat: number;
  centerLng: number;
  defaultZoom: number;
  boundsSwLat: number | null;
  boundsSwLng: number | null;
  boundsNeLat: number | null;
  boundsNeLng: number | null;
  entranceLat: number;
  entranceLng: number;
  entranceLabel: string | null;
  entrancesJson: string | null;
  sections: SectionRecord[];
  plots: PlotRecord[];
}

export const PLOT_STATUS_META: Record<
  PlotStatus,
  { label: string; fill: string; stroke: string; badgeClass: string; dotClass: string }
> = {
  AVAILABLE: {
    label: "Available",
    fill: "#10b981",
    stroke: "#047857",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    dotClass: "bg-emerald-500",
  },
  RESERVED: {
    label: "Reserved / Deeded",
    fill: "#f59e0b",
    stroke: "#b45309",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    dotClass: "bg-amber-500",
  },
  OCCUPIED: {
    label: "Occupied",
    fill: "#3b82f6",
    stroke: "#1d4ed8",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
    dotClass: "bg-blue-500",
  },
  MAINTENANCE: {
    label: "Hold / Maintenance",
    fill: "#f43f5e",
    stroke: "#be123c",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    dotClass: "bg-rose-500",
  },
};

export const PLOT_TYPE_LABELS: Record<string, string> = {
  STANDARD: "Standard Casket",
  CREMATION: "Cremation / Urn",
  COMPANION: "Companion (Double)",
  MAUSOLEUM: "Mausoleum Crypt",
  VETERAN: "Veterans Honor Space",
};
