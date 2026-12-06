import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { db } from "./db";

const TOKEN_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString("hex");

export type UserRole = "admin" | "petugas" | "rumah_sakit" | "pendonor";

export interface AuthUser {
  id: number;
  role: UserRole;
  nama: string;
  email: string | null;
  telepon: string;
  pmi_unit_id: number | null;
  jabatan: string | null;
  hospital_id: number | null;
  default_pmi_unit_id: number | null;
  pmi_unit_name?: string | null;
  hospital_name?: string | null;
  permissions: string[];
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signAuthToken(userId: number, role: UserRole): string {
  const payload = {
    uid: userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): { uid: number; role: UserRole } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", TOKEN_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.uid || !payload.role || typeof payload.exp !== "number" || Date.now() > payload.exp) {
      return null;
    }
    return { uid: Number(payload.uid), role: payload.role as UserRole };
  } catch {
    return null;
  }
}

export function loadAuthUser(userId: number): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.role, u.nama, u.email, u.telepon, u.pmi_unit_id, u.jabatan,
              u.hospital_id, u.default_pmi_unit_id, u.is_active,
              p.nama AS pmi_unit_name, h.nama AS hospital_name
       FROM users u
       LEFT JOIN pmi_units p ON p.id = u.pmi_unit_id
       LEFT JOIN hospitals h ON h.id = u.hospital_id
       WHERE u.id = ?`
    )
    .get(userId) as (Omit<AuthUser, "permissions"> & { is_active: number }) | undefined;

  if (!row || !row.is_active) return null;

  const permRows = db
    .prepare(
      `SELECT pr.slug
       FROM permissions pr
       JOIN role_permissions rp ON rp.permission_id = pr.id
       JOIN roles r ON r.id = rp.role_id
       WHERE r.slug = ?`
    )
    .all(row.role) as { slug: string }[];

  return {
    id: row.id,
    role: row.role,
    nama: row.nama,
    email: row.email,
    telepon: row.telepon,
    pmi_unit_id: row.pmi_unit_id,
    jabatan: row.jabatan,
    hospital_id: row.hospital_id,
    default_pmi_unit_id: row.default_pmi_unit_id,
    pmi_unit_name: row.pmi_unit_name,
    hospital_name: row.hospital_name,
    permissions: permRows.map((p) => p.slug),
  };
}

export function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Autentikasi diperlukan. Silakan login terlebih dahulu." });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyAuthToken(token);
  if (!verified) {
    res.status(401).json({ error: "Sesi tidak valid atau telah berakhir." });
    return;
  }
  const user = loadAuthUser(verified.uid);
  if (!user) {
    res.status(401).json({ error: "Akun pengguna tidak aktif atau tidak ditemukan." });
    return;
  }
  req.user = user;
  next();
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const verified = verifyAuthToken(authHeader.slice(7).trim());
    if (verified) {
      const user = loadAuthUser(verified.uid);
      if (user) req.user = user;
    }
  }
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "Autentikasi diperlukan." });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "Akses ditolak. Anda tidak memiliki kewenangan untuk aksi ini." });
      return;
    }
    next();
  };
}

export function writeAuditLog(params: {
  actor?: AuthUser | null;
  action: string;
  entityType: string;
  entityId: string | number;
  statusBefore?: string | null;
  statusAfter?: string | null;
  notes?: string;
}) {
  db.prepare(
    `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, status_before, status_after, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.actor?.id ?? null,
    params.actor?.nama || "Sistem",
    params.actor?.role || "system",
    params.action,
    params.entityType,
    String(params.entityId),
    params.statusBefore ?? null,
    params.statusAfter ?? null,
    params.notes ?? ""
  );
}

export function createNotification(params: {
  userId?: number | null;
  targetRole?: UserRole | null;
  pmiUnitId?: number | null;
  hospitalId?: number | null;
  category: string;
  title: string;
  message: string;
  link?: string;
}) {
  db.prepare(
    `INSERT INTO notifications (user_id, target_role, pmi_unit_id, hospital_id, category, title, message, link)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.userId ?? null,
    params.targetRole ?? null,
    params.pmiUnitId ?? null,
    params.hospitalId ?? null,
    params.category,
    params.title,
    params.message,
    params.link ?? ""
  );
}
