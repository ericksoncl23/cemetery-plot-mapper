import { z } from "zod";

export const STAFF_ROLES = ["ADMIN", "SEXTON", "TRUSTEE", "VIEWER"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const PLOT_STATUSES = [
  "AVAILABLE",
  "RESERVED",
  "OCCUPIED",
  "MAINTENANCE",
  "UNAVAILABLE",
] as const;

export const PLOT_TYPES = [
  "STANDARD",
  "CREMATION",
  "COMPANION",
  "FAMILY_ESTATE",
  "INFANT",
  "MAUSOLEUM",
  "VETERAN",
] as const;

export const INTERMENT_TYPES = [
  "FULL_BURIAL",
  "CREMATION",
  "CREMAINS",
  "ENTOMBMENT",
  "INURNMENT",
  "MEMORIAL_ONLY",
] as const;

export const DEED_STATUSES = ["ACTIVE", "TRANSFERRED", "REVOKED"] as const;

export const loginSchema = z.object({
  email: z.string().trim().email("A valid email address is required.").toLowerCase(),
  password: z.string().min(1, "Password is required."),
});

export const createUserSchema = z.object({
  email: z.string().trim().email("A valid email address is required.").toLowerCase(),
  name: z.string().trim().min(1, "Name is required.").max(120),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  role: z.enum(STAFF_ROLES).default("TRUSTEE"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128),
});

export const createPlotSchema = z.object({
  cemeteryId: z.string().trim().min(1, "cemeteryId is required"),
  sectionId: z.string().trim().min(1, "sectionId is required"),
  plotNumber: z.string().trim().min(1, "plotNumber is required").max(80),
  rowLabel: z.string().trim().max(40).default("A"),
  lotNumber: z.string().trim().max(40).nullable().optional(),
  graveNumber: z.string().trim().max(40).default("01"),
  plotType: z.enum(PLOT_TYPES).default("STANDARD"),
  status: z.enum(PLOT_STATUSES).default("AVAILABLE"),
  capacity: z.coerce.number().int().min(1).max(50).default(1),
  price: z.coerce.number().min(0).max(1_000_000).default(2400),
  widthFt: z.coerce.number().positive().max(200).default(4.0),
  lengthFt: z.coerce.number().positive().max(200).default(8.5),
  rotationDeg: z.coerce.number().min(-360).max(360).default(87),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  geometryGeoJson: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  monumentType: z.string().trim().max(160).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
});

export const updatePlotSchema = z.object({
  sectionId: z.string().trim().min(1).optional(),
  plotNumber: z.string().trim().min(1).max(80).optional(),
  rowLabel: z.string().trim().max(40).optional(),
  lotNumber: z.string().trim().max(40).nullable().optional(),
  graveNumber: z.string().trim().max(40).optional(),
  plotType: z.enum(PLOT_TYPES).optional(),
  status: z.enum(PLOT_STATUSES).optional(),
  capacity: z.coerce.number().int().min(1).max(50).optional(),
  price: z.coerce.number().min(0).max(1_000_000).optional(),
  widthFt: z.coerce.number().positive().max(200).optional(),
  lengthFt: z.coerce.number().positive().max(200).optional(),
  rotationDeg: z.coerce.number().min(-360).max(360).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  geometryGeoJson: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  monumentType: z.string().trim().max(160).nullable().optional(),
  headstonePhotoUrl: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
});

export const createSectionSchema = z.object({
  cemeteryId: z.string().trim().min(1),
  name: z.string().trim().min(1, "Section name is required.").max(120),
  code: z.string().trim().min(1, "Section code is required.").max(32),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code.")
    .default("#10b981"),
  description: z.string().trim().max(1000).nullable().optional(),
  boundaryGeoJson: z
    .union([z.string(), z.record(z.string(), z.unknown())])
    .optional(),
});

export const updateSectionSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().min(1).max(32).optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code.")
    .optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  boundaryGeoJson: z
    .union([z.string(), z.record(z.string(), z.unknown())])
    .optional(),
});

export const createIntermentSchema = z.object({
  plotId: z.string().trim().min(1, "plotId is required"),
  firstName: z.string().trim().min(1, "First name is required").max(100),
  middleName: z.string().trim().max(100).nullable().optional(),
  lastName: z.string().trim().min(1, "Last name is required").max(100),
  maidenName: z.string().trim().max(100).nullable().optional(),
  suffix: z.string().trim().max(40).nullable().optional(),
  birthDate: z.string().trim().max(40).nullable().optional(),
  deathDate: z.string().trim().max(40).nullable().optional(),
  burialDate: z.string().trim().max(40).nullable().optional(),
  intermentType: z.enum(INTERMENT_TYPES).default("FULL_BURIAL"),
  isVeteran: z.boolean().default(false),
  veteranBranch: z.string().trim().max(120).nullable().optional(),
  epitaph: z.string().trim().max(1000).nullable().optional(),
  obituary: z.string().trim().max(10000).nullable().optional(),
  funeralHome: z.string().trim().max(200).nullable().optional(),
  isPublic: z.boolean().default(true),
});

export const updateIntermentSchema = createIntermentSchema
  .omit({ plotId: true })
  .partial();

export const createDeedSchema = z.object({
  plotId: z.string().trim().min(1, "plotId is required"),
  deedNumber: z.string().trim().max(100).optional(),
  ownerName: z.string().trim().min(1, "Owner name is required").max(200),
  ownerEmail: z.string().trim().max(200).nullable().optional(),
  ownerPhone: z.string().trim().max(60).nullable().optional(),
  ownerAddress: z.string().trim().max(400).nullable().optional(),
  purchaseDate: z.string().trim().max(40).optional(),
  purchasePrice: z.coerce.number().min(0).max(10_000_000).optional(),
  status: z.enum(DEED_STATUSES).default("ACTIVE"),
  notes: z.string().trim().max(4000).nullable().optional(),
});

export const updateDeedSchema = createDeedSchema
  .omit({ plotId: true })
  .partial();

export async function parseJsonBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T
): Promise<
  | { data: z.infer<T>; errorResponse?: undefined }
  | { data?: undefined; errorResponse: Response }
> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      errorResponse: Response.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path?.length ? `${first.path.join(".")}: ` : "";
    return {
      errorResponse: Response.json(
        {
          error: `${field}${first?.message || "Validation failed."}`,
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 }
      ),
    };
  }

  return { data: parsed.data };
}
