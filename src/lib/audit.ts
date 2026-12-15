import { prisma } from "./prisma";
import type { SessionStaffUser } from "./auth";

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "MOVE"
  | "BATCH_CREATE"
  | "IMPORT"
  | "BACKUP"
  | "AUTH";

export type AuditEntityType =
  | "PLOT"
  | "SECTION"
  | "INTERMENT"
  | "DEED"
  | "CEMETERY"
  | "STAFF_USER"
  | "SYSTEM";

export interface LogAuditInput {
  actor: Pick<SessionStaffUser, "id" | "email" | "name">;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  before?: unknown;
  after?: unknown;
}

function serializeAuditSnapshot(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length > 16000) {
      return serialized.slice(0, 16000) + "…(truncated)";
    }
    return serialized;
  } catch {
    return null;
  }
}

export async function logAudit(input: LogAuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actor.id || null,
        actorEmail: input.actor.email,
        actorName: input.actor.name,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        summary: input.summary.slice(0, 500),
        beforeJson: serializeAuditSnapshot(input.before),
        afterJson: serializeAuditSnapshot(input.after),
      },
    });
  } catch (error) {
    console.error("Failed to write audit log:", error);
  }
}
