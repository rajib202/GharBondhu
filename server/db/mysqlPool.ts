import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';
import type {
  AdminActivityLogRecord,
  AdminOverviewStats,
  BookingRecord,
  BookingStatus,
  CityAdminPermissions,
  CityAdminRecord,
  CityRecord,
  CityRevenueSummary,
  CityServicePricingRecord,
  CommissionRuleRecord,
  CommissionScope,
  ComplaintRecord,
  ComplaintStatus,
  InspectionCondition,
  InspectionReportRecord,
  InvoiceRecord,
  NotificationRecord,
  PartnerApprovalStatus,
  PartnerCommissionRecord,
  PaymentMethod,
  PayoutMethod,
  PricingType,
  PropertyRecord,
  ProviderAvailabilitySlot,
  ProviderAvailabilityStatus,
  ProviderEarningRecord,
  ProviderPayoutRecord,
  ProviderSuggestion,
  PublicProviderCard,
  SafeUser,
  ServiceAreaRecord,
  ServiceAreaRequestRecord,
  ServiceAreaRequestStatus,
  ServiceRecord,
  StateRecord,
  SubscriptionPlanRecord,
  SubscriptionRecord,
  SubscriptionStatus,
  UserRole,
} from '../../src/shared/types.ts';
import { ADMIN_ENV, BCRYPT_ROUNDS, MYSQL_CONFIG, formatDateOnly } from '../config.ts';
import { resolveCommissionRule, slugify } from './marketplaceData.ts';

interface UserRow extends RowDataPacket {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  role: UserRole;
  is_active: number;
  created_at: Date;
  cp_address_line?: string | null;
  cp_city?: string | null;
  cp_state?: string | null;
  cp_pincode?: string | null;
  cp_alt_phone?: string | null;
  cp_nri?: number | null;
  cp_emergency?: string | null;
  pp_skill?: string | null;
  pp_exp?: number | null;
  pp_area?: string | null;
  pp_id_type?: string | null;
  pp_id_last4?: string | null;
  pp_status?: PartnerApprovalStatus | null;
  pp_verified_at?: Date | null;
  pp_commission?: string | number | null;
  pp_bio?: string | null;
  pp_city_id?: number | null;
  pp_city_name?: string | null;
  pp_photo_url?: string | null;
  pp_bank_name?: string | null;
  pp_bank_last4?: string | null;
  pp_ifsc?: string | null;
  pp_upi?: string | null;
  pp_hours?: string | null;
  pp_avail?: ProviderAvailabilityStatus | null;
  pp_needs_review?: number | null;
  ca_city_id?: number | null;
  ca_city_name?: string | null;
  ca_approve?: number | null;
  ca_pricing?: number | null;
  ca_complaints?: number | null;
}

export class MySQLDataStore {
  readonly mode: 'live' = 'live';
  private pool: Pool;

  constructor() {
    this.pool = mysql.createPool({
      host: MYSQL_CONFIG.host,
      port: MYSQL_CONFIG.port,
      user: MYSQL_CONFIG.user,
      password: MYSQL_CONFIG.password,
      database: MYSQL_CONFIG.database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      timezone: 'Z',
      ...(MYSQL_CONFIG.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    });
  }

  async healthPing(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async pruneExpiredSessions(): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE expires_at <= NOW()');
  }

  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
    if (ADMIN_ENV.email && ADMIN_ENV.password) {
      const [rows] = await this.pool.query<RowDataPacket[]>(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [ADMIN_ENV.email]
      );
      if (rows.length === 0) {
        const hash = await bcrypt.hash(ADMIN_ENV.password, BCRYPT_ROUNDS);
        await this.pool.query(
          'INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)',
          [ADMIN_ENV.name, ADMIN_ENV.email, '+91 94350 00000', hash, 'admin']
        );
      }
    }
  }

  private mapUser(row: UserRow): SafeUser {
    const user: SafeUser = {
      id: Number(row.id),
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      isActive: Boolean(row.is_active),
      createdAt: new Date(row.created_at).toISOString(),
    };
    if (row.role === 'customer') {
      user.customerProfile = {
        addressLine: row.cp_address_line || '',
        city: row.cp_city || 'Dibrugarh',
        state: row.cp_state || 'Assam',
        pincode: row.cp_pincode || '',
        alternatePhone: row.cp_alt_phone || '',
        isNriOrOutstation: Boolean(row.cp_nri),
        emergencyContact: row.cp_emergency || '',
      };
    }
    if (row.role === 'city_admin' && row.ca_city_id) {
      user.cityAdminProfile = {
        cityId: Number(row.ca_city_id),
        cityName: row.ca_city_name || '',
        permissions: {
          canApproveProviders: Boolean(row.ca_approve),
          canManagePricing: Boolean(row.ca_pricing),
          canManageComplaints: Boolean(row.ca_complaints),
        },
      };
    }
    if (row.role === 'partner' && row.pp_skill) {
      user.partnerProfile = {
        cityId: row.pp_city_id ? Number(row.pp_city_id) : null,
        cityName: row.pp_city_name || null,
        primarySkill: row.pp_skill,
        experienceYears: Number(row.pp_exp || 0),
        serviceArea: row.pp_area || 'Local City',
        serviceAreas: [],
        servicesOffered: [],
        idProofType: row.pp_id_type || '',
        idProofLast4: row.pp_id_last4 || '',
        approvalStatus: row.pp_status || 'pending',
        verifiedAt: row.pp_verified_at ? new Date(row.pp_verified_at).toISOString() : null,
        commissionRate: Number(row.pp_commission ?? 20),
        bio: row.pp_bio || '',
        profilePhotoUrl: row.pp_photo_url || null,
        bankAccountName: row.pp_bank_name || '',
        bankAccountLast4: row.pp_bank_last4 || '',
        ifscCode: row.pp_ifsc || '',
        upiId: row.pp_upi || '',
        workingHours: row.pp_hours || '08:00 - 19:00',
        availabilityStatus: row.pp_avail || 'available',
        availabilitySlots: [],
        needsLocationReview: Boolean(row.pp_needs_review),
      };
    }
    return user;
  }

  private readonly userSelectSQL = `
    SELECT u.id, u.full_name, u.email, u.phone, u.password_hash, u.role, u.is_active, u.created_at,
           cp.address_line AS cp_address_line, cp.city AS cp_city, cp.state AS cp_state, cp.pincode AS cp_pincode,
           cp.alternate_phone AS cp_alt_phone, cp.is_nri_or_outstation AS cp_nri, cp.emergency_contact AS cp_emergency,
           pp.primary_skill AS pp_skill, pp.experience_years AS pp_exp, pp.service_area AS pp_area,
           pp.id_proof_type AS pp_id_type, pp.id_proof_last4 AS pp_id_last4, pp.approval_status AS pp_status,
           pp.verified_at AS pp_verified_at, pp.commission_rate AS pp_commission, pp.bio AS pp_bio,
           pp.city_id AS pp_city_id, pc.name AS pp_city_name, pp.profile_photo_url AS pp_photo_url,
           pp.bank_account_name AS pp_bank_name, pp.bank_account_last4 AS pp_bank_last4,
           pp.ifsc_code AS pp_ifsc, pp.upi_id AS pp_upi, pp.working_hours AS pp_hours,
           pp.availability_status AS pp_avail, pp.needs_location_review AS pp_needs_review,
           ca.city_id AS ca_city_id, cac.name AS ca_city_name,
           ca.can_approve_providers AS ca_approve, ca.can_manage_pricing AS ca_pricing, ca.can_manage_complaints AS ca_complaints
    FROM users u
    LEFT JOIN customer_profiles cp ON cp.user_id = u.id
    LEFT JOIN partner_profiles pp ON pp.user_id = u.id
    LEFT JOIN cities pc ON pc.id = pp.city_id
    LEFT JOIN city_admins ca ON ca.user_id = u.id AND ca.is_active = 1
    LEFT JOIN cities cac ON cac.id = ca.city_id
  `;

  async hasAdmin(): Promise<boolean> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
    );
    return Number(rows[0]?.cnt || 0) > 0;
  }

  async createSession(userId: number, ttlMs: number, ip?: string, ua?: string): Promise<string> {
    const id = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + ttlMs);
    await this.pool.query(
      'INSERT INTO sessions (id, user_id, expires_at, ip_address, user_agent) VALUES (?, ?, ?, ?, ?)',
      [id, userId, expires, ip || null, (ua || '').slice(0, 250) || null]
    );
    return id;
  }

  async getSessionUser(sessionId: string): Promise<SafeUser | null> {
    const [rows] = await this.pool.query<UserRow[]>(
      `${this.userSelectSQL} INNER JOIN sessions s ON s.user_id = u.id WHERE s.id = ? AND s.expires_at > NOW() AND u.is_active = 1 LIMIT 1`,
      [sessionId]
    );
    return rows.length ? this.mapUser(rows[0]) : null;
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE id = ?', [sessionId]);
  }

  async findUserByEmail(email: string): Promise<(SafeUser & { passwordHash: string }) | null> {
    const [rows] = await this.pool.query<UserRow[]>(
      `${this.userSelectSQL} WHERE u.email = ? LIMIT 1`,
      [email.trim().toLowerCase()]
    );
    if (!rows.length) return null;
    return { ...this.mapUser(rows[0]), passwordHash: rows[0].password_hash };
  }

  private async attachPartnerServiceAreas(users: SafeUser[]): Promise<void> {
    const partnerIds = users.filter((u) => u.role === 'partner' && u.partnerProfile).map((u) => u.id);
    if (!partnerIds.length) return;
    const [areaRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT psa.provider_id, psa.city_id, c.name AS city_name, psa.service_area_id, sa.name AS service_area_name, psa.approval_status
       FROM provider_service_areas psa
       INNER JOIN cities c ON c.id = psa.city_id
       INNER JOIN service_areas sa ON sa.id = psa.service_area_id
       WHERE psa.provider_id IN (?)
       ORDER BY sa.name ASC`,
      [partnerIds]
    );
    if (!areaRows.length) return;
    for (const u of users) {
      if (u.role !== 'partner' || !u.partnerProfile) continue;
      u.partnerProfile.serviceAreas = areaRows
        .filter((r) => Number(r.provider_id) === u.id)
        .map((r) => ({
          cityId: Number(r.city_id),
          cityName: String(r.city_name),
          serviceAreaId: Number(r.service_area_id),
          serviceAreaName: String(r.service_area_name),
          approvalStatus: r.approval_status,
        }));
    }
  }

  async getUserById(id: number): Promise<SafeUser | null> {
    const [rows] = await this.pool.query<UserRow[]>(
      `${this.userSelectSQL} WHERE u.id = ? LIMIT 1`,
      [id]
    );
    if (!rows.length) return null;
    const user = this.mapUser(rows[0]);
    if (user.role === 'partner') {
      await this.attachPartnerServiceAreas([user]);
    }
    return user;
  }

  async createAdmin(fullName: string, email: string, phone: string, password: string): Promise<SafeUser> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [admins] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM users WHERE role = 'admin' FOR UPDATE"
      );
      if (admins.length > 0) {
        throw new Error('Administrator account has already been configured.');
      }
      const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const [res] = await conn.query<ResultSetHeader>(
        "INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'admin', 1)",
        [fullName, email.trim().toLowerCase(), phone, hash]
      );
      await conn.query(
        "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'ADMIN_INITIALIZED', 'user', ?, 'One-time admin setup completed.')",
        [res.insertId, res.insertId]
      );
      await conn.commit();
      return (await this.getUserById(res.insertId))!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async registerCustomer(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    city?: string;
    isNriOrOutstation?: boolean;
  }): Promise<SafeUser> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [exists] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE email = ? LIMIT 1', [
        input.email.trim().toLowerCase(),
      ]);
      if (exists.length) throw new Error('An account with this email already exists.');
      const hash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
      const [res] = await conn.query<ResultSetHeader>(
        "INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'customer', 1)",
        [input.fullName, input.email.trim().toLowerCase(), input.phone, hash]
      );
      await conn.query(
        'INSERT INTO customer_profiles (user_id, city, state, is_nri_or_outstation) VALUES (?, ?, ?, ?)',
        [res.insertId, input.city || 'Dibrugarh', 'Assam', input.isNriOrOutstation ? 1 : 0]
      );
      await conn.query(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [res.insertId, 'Welcome to GharBondhu', 'Explore verified local services or add your first property to schedule inspections and home care.']
      );
      await conn.commit();
      return (await this.getUserById(res.insertId))!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async registerPartner(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    primarySkill: string;
    experienceYears: number;
    serviceArea: string;
    idProofType: string;
    idProofLast4: string;
    bio: string;
  }): Promise<SafeUser> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [exists] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE email = ? LIMIT 1', [
        input.email.trim().toLowerCase(),
      ]);
      if (exists.length) throw new Error('An account with this email already exists.');
      const hash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
      const [res] = await conn.query<ResultSetHeader>(
        "INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'partner', 1)",
        [input.fullName, input.email.trim().toLowerCase(), input.phone, hash]
      );
      await conn.query(
        `INSERT INTO partner_profiles
         (user_id, primary_skill, experience_years, service_area, id_proof_type, id_proof_last4, approval_status, commission_rate, bio)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', 20.00, ?)`,
        [
          res.insertId,
          input.primarySkill,
          input.experienceYears,
          input.serviceArea,
          input.idProofType,
          input.idProofLast4,
          input.bio,
        ]
      );
      await conn.query(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [res.insertId, 'Application Under Review', 'Your partner application is pending admin verification in Dibrugarh.']
      );
      await conn.commit();
      return (await this.getUserById(res.insertId))!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async updateProfile(user: SafeUser, patch: Record<string, unknown>): Promise<SafeUser | null> {
    if (patch.fullName || patch.phone) {
      await this.pool.query('UPDATE users SET full_name = COALESCE(?, full_name), phone = COALESCE(?, phone) WHERE id = ?', [
        patch.fullName || null,
        patch.phone || null,
        user.id,
      ]);
    }
    if (user.role === 'customer') {
      await this.pool.query(
        `UPDATE customer_profiles SET
           address_line = COALESCE(?, address_line),
           city = COALESCE(?, city),
           pincode = COALESCE(?, pincode),
           alternate_phone = COALESCE(?, alternate_phone),
           is_nri_or_outstation = COALESCE(?, is_nri_or_outstation),
           emergency_contact = COALESCE(?, emergency_contact)
         WHERE user_id = ?`,
        [
          patch.addressLine ?? null,
          patch.city ?? null,
          patch.pincode ?? null,
          patch.alternatePhone ?? null,
          patch.isNriOrOutstation === undefined ? null : patch.isNriOrOutstation ? 1 : 0,
          patch.emergencyContact ?? null,
          user.id,
        ]
      );
    }
    if (user.role === 'partner') {
      await this.pool.query(
        `UPDATE partner_profiles SET
           primary_skill = COALESCE(?, primary_skill),
           experience_years = COALESCE(?, experience_years),
           service_area = COALESCE(?, service_area),
           bio = COALESCE(?, bio)
         WHERE user_id = ?`,
        [
          patch.primarySkill ?? null,
          patch.experienceYears ?? null,
          patch.serviceArea ?? null,
          patch.bio ?? null,
          user.id,
        ]
      );
    }
    return this.getUserById(user.id);
  }

  async listUsersByRole(role: UserRole, scopedCityId?: number | null): Promise<SafeUser[]> {
    const isScoped = scopedCityId !== null && scopedCityId !== undefined;
    const clauses: string[] = ['u.role = ?'];
    const params: unknown[] = [role];
    if (isScoped && role === 'partner') {
      clauses.push('pp.city_id = ?');
      params.push(scopedCityId);
    } else if (isScoped && role === 'customer') {
      clauses.push(
        '(EXISTS (SELECT 1 FROM properties p WHERE p.customer_id = u.id AND p.city_id = ?) OR EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = u.id AND b.city_id = ?))'
      );
      params.push(scopedCityId, scopedCityId);
    }
    const [rows] = await this.pool.query<UserRow[]>(
      `${this.userSelectSQL} WHERE ${clauses.join(' AND ')} ORDER BY u.created_at DESC`,
      params
    );
    const users = rows.map((r) => this.mapUser(r));
    if (role === 'partner') {
      await this.attachPartnerServiceAreas(users);
    }
    return users;
  }

  async updatePartnerApproval(
    admin: SafeUser,
    partnerId: number,
    status: PartnerApprovalStatus,
    commissionRate?: number,
    approvedAreaIds?: number[],
    assignCityId?: number | null
  ): Promise<SafeUser | null> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [pRows] = await conn.query<RowDataPacket[]>(
        `SELECT u.id, u.full_name, pp.city_id, c.name AS city_name
         FROM users u
         INNER JOIN partner_profiles pp ON pp.user_id = u.id
         LEFT JOIN cities c ON c.id = pp.city_id
         WHERE u.id = ? AND u.role = 'partner'
         LIMIT 1
         FOR UPDATE`,
        [partnerId]
      );
      if (!pRows.length) {
        await conn.rollback();
        return null;
      }
      const partner = pRows[0];
      let targetCityId: number | null = partner.city_id !== null && partner.city_id !== undefined ? Number(partner.city_id) : null;
      let targetCityName: string | null = partner.city_name || null;

      if (admin.role === 'city_admin') {
        if (!admin.cityAdminProfile?.permissions.canApproveProviders) {
          throw new Error('Forbidden: You do not have permission to approve service providers.');
        }
        const assignedCityId = admin.cityAdminProfile.cityId ?? -1;
        if (targetCityId === null || targetCityId !== assignedCityId) {
          throw new Error('Forbidden: You can only manage providers assigned to your city.');
        }
        if (assignCityId !== undefined && assignCityId !== null && Number(assignCityId) !== assignedCityId) {
          throw new Error('Forbidden: Only Super Admin can reassign a provider city.');
        }
      } else if (admin.role !== 'admin') {
        throw new Error('Forbidden');
      }

      let cityReassigned = false;
      if (admin.role === 'admin' && assignCityId !== undefined && assignCityId !== null) {
        const [cityRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, name FROM cities WHERE id = ? LIMIT 1',
          [assignCityId]
        );
        if (!cityRows.length) throw new Error('Selected city not found.');
        targetCityId = Number(cityRows[0].id);
        targetCityName = String(cityRows[0].name);
        cityReassigned = true;
      }

      const uniqueAreaIds = approvedAreaIds ? Array.from(new Set(approvedAreaIds)) : undefined;
      let validAreaNames: string[] = [];
      if (uniqueAreaIds && uniqueAreaIds.length > 0) {
        if (!targetCityId) {
          throw new Error('Assign a city to this provider before approving service areas.');
        }
        const [areaRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, name FROM service_areas WHERE id IN (?) AND city_id = ?',
          [uniqueAreaIds, targetCityId]
        );
        if (areaRows.length !== uniqueAreaIds.length) {
          throw new Error('One or more selected service areas do not belong to the provider city.');
        }
        validAreaNames = areaRows.map((a) => String(a.name));
      }

      const effectiveCommissionRate = admin.role === 'admin' ? (commissionRate ?? null) : null;
      await conn.query(
        `UPDATE partner_profiles SET
           city_id = COALESCE(?, city_id),
           needs_location_review = IF(?, 0, needs_location_review),
           approval_status = ?,
           verified_at = IF(? = 'approved', NOW(), verified_at),
           verified_by = IF(? = 'approved', ?, verified_by),
           commission_rate = COALESCE(?, commission_rate),
           service_area = COALESCE(?, service_area)
         WHERE user_id = ?`,
        [
          cityReassigned ? targetCityId : null,
          cityReassigned ? 1 : 0,
          status,
          status,
          status,
          admin.id,
          effectiveCommissionRate,
          validAreaNames.length > 0 ? validAreaNames.join(', ').slice(0, 180) : null,
          partnerId,
        ]
      );

      if (status === 'approved' && targetCityId) {
        if (uniqueAreaIds !== undefined) {
          for (const areaId of uniqueAreaIds) {
            await conn.query(
              `INSERT INTO provider_service_areas (provider_id, city_id, service_area_id, approval_status)
               VALUES (?, ?, ?, 'approved')
               ON DUPLICATE KEY UPDATE city_id = VALUES(city_id), approval_status = 'approved'`,
              [partnerId, targetCityId, areaId]
            );
          }
        } else {
          const [existingAreas] = await conn.query<RowDataPacket[]>(
            'SELECT id FROM provider_service_areas WHERE provider_id = ? AND city_id = ?',
            [partnerId, targetCityId]
          );
          if (existingAreas.length > 0) {
            await conn.query(
              "UPDATE provider_service_areas SET approval_status = 'approved' WHERE provider_id = ? AND city_id = ?",
              [partnerId, targetCityId]
            );
          } else {
            const [defaultAreas] = await conn.query<RowDataPacket[]>(
              'SELECT id FROM service_areas WHERE city_id = ? AND is_active = 1 ORDER BY id ASC LIMIT 1',
              [targetCityId]
            );
            if (defaultAreas.length > 0) {
              await conn.query(
                `INSERT INTO provider_service_areas (provider_id, city_id, service_area_id, approval_status)
                 VALUES (?, ?, ?, 'approved')
                 ON DUPLICATE KEY UPDATE city_id = VALUES(city_id), approval_status = 'approved'`,
                [partnerId, targetCityId, Number(defaultAreas[0].id)]
              );
            }
          }
        }
      }

      await conn.query(
        'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
        [
          partnerId,
          targetCityId,
          `Account ${status.charAt(0).toUpperCase() + status.slice(1)}`.slice(0, 140),
          (status === 'approved'
            ? `Your GharBondhu provider profile is verified for ${targetCityName || 'your city'}. You can now accept assigned jobs.`
            : `Your partner status was updated to ${status}.`
          ).slice(0, 360),
        ]
      );
      await conn.query(
        "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'PARTNER_STATUS_UPDATED', 'partner', ?, ?)",
        [
          admin.id,
          partnerId,
          `${partner.full_name} → ${status}${targetCityName ? ` (${targetCityName})` : ''}${uniqueAreaIds?.length ? ` [${uniqueAreaIds.length} areas]` : ''}`.slice(0, 360),
        ]
      );
      await conn.commit();
      return this.getUserById(partnerId);
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async addNotification(userId: number, title: string, message: string, cityId?: number | null): Promise<void> {
    await this.pool.query('INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)', [
      userId,
      cityId ?? null,
      title.slice(0, 140),
      message.slice(0, 360),
    ]);
  }

  async listNotifications(userId: number): Promise<NotificationRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [userId]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      title: r.title,
      message: r.message,
      isRead: Boolean(r.is_read),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async markNotificationRead(userId: number, id?: number): Promise<void> {
    if (id) {
      await this.pool.query('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, userId]);
    } else {
      await this.pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [userId]);
    }
  }

  async addLog(
    adminId: number,
    _adminName: string,
    action: string,
    entityType: string,
    entityId: number | null,
    details: string
  ): Promise<void> {
    await this.pool.query(
      'INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
      [adminId, action.slice(0, 120), entityType.slice(0, 60), entityId, details.slice(0, 360)]
    );
  }

  async listLogs(scopedAdminId?: number | null): Promise<AdminActivityLogRecord[]> {
    const isScoped = scopedAdminId !== null && scopedAdminId !== undefined;
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT l.*, u.full_name AS admin_name FROM admin_activity_logs l
       INNER JOIN users u ON u.id = l.admin_id
       ${isScoped ? 'WHERE l.admin_id = ?' : ''}
       ORDER BY l.created_at DESC LIMIT 100`,
      isScoped ? [scopedAdminId] : []
    );
    return rows.map((r) => ({
      id: Number(r.id),
      adminId: Number(r.admin_id),
      adminName: r.admin_name,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id ? Number(r.entity_id) : null,
      details: r.details || '',
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async listServices(includeInactive = false): Promise<ServiceRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      includeInactive
        ? 'SELECT * FROM services ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM services WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    return rows.map((r) => ({
      id: Number(r.id),
      slug: r.slug,
      name: r.name,
      category: r.category,
      summary: r.summary,
      description: r.description,
      basePrice: Number(r.base_price),
      priceUnit: r.price_unit,
      pricingType: (r.pricing_type || 'fixed') as PricingType,
      durationLabel: r.duration_label,
      isActive: Boolean(r.is_active),
      sortOrder: Number(r.sort_order),
      imageUrl: r.image_url || null,
    }));
  }

  async upsertService(admin: SafeUser, id: number | null, data: Omit<ServiceRecord, 'id'>): Promise<ServiceRecord> {
    if (id) {
      await this.pool.query(
        `UPDATE services SET slug=?, name=?, category=?, summary=?, description=?, base_price=?, price_unit=?, duration_label=?, is_active=?, sort_order=?, image_url=?
         WHERE id=?`,
        [data.slug, data.name, data.category, data.summary, data.description, data.basePrice, data.priceUnit, data.durationLabel, data.isActive ? 1 : 0, data.sortOrder, data.imageUrl, id]
      );
      await this.addLog(admin.id, admin.fullName, 'SERVICE_UPDATED', 'service', id, `${data.name} (₹${data.basePrice})`);
      return { id, ...data };
    }
    const [res] = await this.pool.query<ResultSetHeader>(
      `INSERT INTO services (slug, name, category, summary, description, base_price, price_unit, duration_label, is_active, sort_order, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.slug, data.name, data.category, data.summary, data.description, data.basePrice, data.priceUnit, data.durationLabel, data.isActive ? 1 : 0, data.sortOrder, data.imageUrl]
    );
    await this.addLog(admin.id, admin.fullName, 'SERVICE_CREATED', 'service', res.insertId, `${data.name} (₹${data.basePrice})`);
    return { id: res.insertId, ...data };
  }

  async disableService(admin: SafeUser, id: number): Promise<boolean> {
    const [res] = await this.pool.query<ResultSetHeader>(
      'UPDATE services SET is_active = 0 WHERE id = ?',
      [id]
    );
    if (res.affectedRows === 0) return false;
    await this.addLog(admin.id, admin.fullName, 'SERVICE_DISABLED', 'service', id, `Disabled service #${id}`);
    return true;
  }

  async listPlans(): Promise<SubscriptionPlanRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM subscription_plans ORDER BY id ASC');
    return rows.map((r) => ({
      id: Number(r.id),
      slug: r.slug,
      name: r.name,
      tagline: r.tagline,
      priceMin: Number(r.price_min),
      priceMax: Number(r.price_max),
      defaultMonthlyPrice: Number(r.default_monthly_price),
      features: typeof r.features_json === 'string' ? JSON.parse(r.features_json) : (r.features_json || []),
      isActive: Boolean(r.is_active),
    }));
  }

  async updatePlan(admin: SafeUser, id: number, data: Partial<SubscriptionPlanRecord>): Promise<SubscriptionPlanRecord | null> {
    await this.pool.query(
      `UPDATE subscription_plans SET
         name = COALESCE(?, name),
         tagline = COALESCE(?, tagline),
         price_min = COALESCE(?, price_min),
         price_max = COALESCE(?, price_max),
         default_monthly_price = COALESCE(?, default_monthly_price),
         features_json = COALESCE(?, features_json),
         is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        data.name ?? null,
        data.tagline ?? null,
        data.priceMin ?? null,
        data.priceMax ?? null,
        data.defaultMonthlyPrice ?? null,
        data.features ? JSON.stringify(data.features) : null,
        data.isActive === undefined ? null : data.isActive ? 1 : 0,
        id,
      ]
    );
    await this.addLog(admin.id, admin.fullName, 'PLAN_UPDATED', 'subscription_plan', id, `Updated plan #${id}`);
    const plans = await this.listPlans();
    return plans.find((p) => p.id === id) || null;
  }

  async listProperties(customerId?: number, scopedCityId?: number | null): Promise<PropertyRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (customerId) {
      clauses.push('p.customer_id = ?');
      params.push(customerId);
    }
    if (scopedCityId !== null && scopedCityId !== undefined) {
      clauses.push('p.city_id = ?');
      params.push(scopedCityId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT p.*, u.full_name AS customer_name, sa.name AS service_area_name
       FROM properties p
       INNER JOIN users u ON u.id = p.customer_id
       LEFT JOIN service_areas sa ON sa.id = p.service_area_id
       ${where}
       ORDER BY p.created_at DESC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      customerId: Number(r.customer_id),
      customerName: r.customer_name,
      label: r.label,
      propertyType: r.property_type,
      areaSqft: Number(r.area_sqft),
      bedrooms: Number(r.bedrooms),
      occupancyStatus: r.occupancy_status,
      addressLine: r.address_line,
      locality: r.locality,
      city: r.city,
      cityId: r.city_id ? Number(r.city_id) : null,
      serviceAreaId: r.service_area_id ? Number(r.service_area_id) : null,
      serviceAreaName: r.service_area_name || null,
      pincode: r.pincode,
      notes: r.notes || '',
      photoUrl: r.photo_url || null,
      needsLocationReview: Boolean(r.needs_location_review),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createProperty(
    customer: SafeUser,
    input: Omit<PropertyRecord, 'id' | 'customerId' | 'customerName' | 'createdAt'>
  ): Promise<PropertyRecord> {
    const [res] = await this.pool.query<ResultSetHeader>(
      `INSERT INTO properties (customer_id, label, property_type, area_sqft, bedrooms, occupancy_status, address_line, locality, city, city_id, service_area_id, pincode, notes, photo_url, needs_location_review)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customer.id,
        input.label,
        input.propertyType,
        input.areaSqft,
        input.bedrooms,
        input.occupancyStatus,
        input.addressLine,
        input.locality,
        input.city,
        input.cityId ?? null,
        input.serviceAreaId ?? null,
        input.pincode,
        input.notes,
        input.photoUrl,
        input.cityId ? 0 : 1,
      ]
    );
    return {
      id: res.insertId,
      customerId: customer.id,
      customerName: customer.fullName,
      ...input,
      cityId: input.cityId ?? null,
      serviceAreaId: input.serviceAreaId ?? null,
      needsLocationReview: !input.cityId,
      createdAt: new Date().toISOString(),
    };
  }

  async updateProperty(
    customer: SafeUser,
    propertyId: number,
    input: Partial<Omit<PropertyRecord, 'id' | 'customerId' | 'customerName' | 'createdAt'>>
  ): Promise<PropertyRecord | null> {
    const [res] = await this.pool.query<ResultSetHeader>(
      `UPDATE properties SET
         label = COALESCE(?, label),
         property_type = COALESCE(?, property_type),
         area_sqft = COALESCE(?, area_sqft),
         bedrooms = COALESCE(?, bedrooms),
         occupancy_status = COALESCE(?, occupancy_status),
         address_line = COALESCE(?, address_line),
         locality = COALESCE(?, locality),
         city = COALESCE(?, city),
         city_id = COALESCE(?, city_id),
         service_area_id = COALESCE(?, service_area_id),
         pincode = COALESCE(?, pincode),
         notes = COALESCE(?, notes),
         photo_url = COALESCE(?, photo_url)
       WHERE id = ? AND customer_id = ?`,
      [
        input.label ?? null,
        input.propertyType ?? null,
        input.areaSqft ?? null,
        input.bedrooms ?? null,
        input.occupancyStatus ?? null,
        input.addressLine ?? null,
        input.locality ?? null,
        input.city ?? null,
        input.cityId ?? null,
        input.serviceAreaId ?? null,
        input.pincode ?? null,
        input.notes ?? null,
        input.photoUrl ?? null,
        propertyId,
        customer.id,
      ]
    );
    if (res.affectedRows === 0) return null;
    const list = await this.listProperties(customer.id);
    return list.find((p) => p.id === propertyId) || null;
  }

  async deleteProperty(customer: SafeUser, propertyId: number): Promise<boolean> {
    const [res] = await this.pool.query<ResultSetHeader>(
      'DELETE FROM properties WHERE id = ? AND customer_id = ?',
      [propertyId, customer.id]
    );
    return res.affectedRows > 0;
  }

  async listBookings(filter: {
    customerId?: number;
    partnerId?: number;
    cityId?: number | null;
    bookingId?: number;
  }): Promise<BookingRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.customerId) {
      clauses.push('b.customer_id = ?');
      params.push(filter.customerId);
    }
    if (filter.partnerId) {
      clauses.push('b.assigned_partner_id = ?');
      params.push(filter.partnerId);
    }
    if (filter.cityId !== null && filter.cityId !== undefined) {
      clauses.push('b.city_id = ?');
      params.push(filter.cityId);
    }
    if (filter.bookingId) {
      clauses.push('b.id = ?');
      params.push(filter.bookingId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT b.*, cu.full_name AS customer_name, cu.phone AS customer_phone,
              pu.full_name AS partner_name,
              p.label AS property_label, p.address_line AS property_address, p.locality AS property_locality,
              c.name AS city_name, sa.name AS service_area_name,
              s.name AS service_name, s.category AS service_category, s.pricing_type AS service_pricing_type
       FROM bookings b
       INNER JOIN users cu ON cu.id = b.customer_id
       INNER JOIN properties p ON p.id = b.property_id
       INNER JOIN services s ON s.id = b.service_id
       LEFT JOIN cities c ON c.id = b.city_id
       LEFT JOIN service_areas sa ON sa.id = b.service_area_id
       LEFT JOIN users pu ON pu.id = b.assigned_partner_id
       ${where}
       ORDER BY b.created_at DESC`,
      params
    );
    if (!rows.length) return [];
    const ids = rows.map((r) => Number(r.id));
    const [histRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT h.*, u.full_name AS changed_by_name, u.role AS changed_by_role
       FROM booking_status_history h INNER JOIN users u ON u.id = h.changed_by
       WHERE h.booking_id IN (?) ORDER BY h.changed_at ASC`,
      [ids]
    );
    const [revRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT * FROM reviews WHERE booking_id IN (?)',
      [ids]
    );
    return rows.map((r) => {
      const id = Number(r.id);
      const rev = revRows.find((x) => Number(x.booking_id) === id);
      return {
        id,
        bookingCode: r.booking_code,
        customerId: Number(r.customer_id),
        customerName: r.customer_name,
        customerPhone: r.customer_phone,
        propertyId: Number(r.property_id),
        propertyLabel: r.property_label,
        propertyAddress: r.property_address,
        propertyLocality: r.property_locality,
        cityId: r.city_id ? Number(r.city_id) : null,
        cityName: r.city_name || null,
        serviceAreaId: r.service_area_id ? Number(r.service_area_id) : null,
        serviceAreaName: r.service_area_name || null,
        serviceId: Number(r.service_id),
        serviceName: r.service_name,
        serviceCategory: r.service_category,
        assignedPartnerId: r.assigned_partner_id ? Number(r.assigned_partner_id) : null,
        assignedPartnerName: r.partner_name || null,
        preferredDate: typeof r.preferred_date === 'string' ? r.preferred_date.slice(0, 10) : formatDateOnly(new Date(r.preferred_date)),
        preferredSlot: r.preferred_slot,
        status: r.status as BookingStatus,
        quotedAmount: Number(r.quoted_amount),
        pricingType: (r.pricing_type || r.service_pricing_type || 'fixed') as PricingType,
        needsLocationReview: Boolean(r.needs_location_review),
        customerNotes: r.customer_notes || '',
        completionNotes: r.completion_notes || '',
        beforePhotoUrl: r.before_photo_url || null,
        afterPhotoUrl: r.after_photo_url || null,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
        history: histRows
          .filter((h) => Number(h.booking_id) === id)
          .map((h) => ({
            id: Number(h.id),
            bookingId: id,
            fromStatus: h.from_status || null,
            toStatus: h.to_status,
            changedByName: h.changed_by_name,
            changedByRole: h.changed_by_role,
            note: h.note || '',
            changedAt: new Date(h.changed_at).toISOString(),
          })),
        review: rev
          ? {
              rating: Number(rev.rating),
              comment: rev.comment || '',
              createdAt: new Date(rev.created_at).toISOString(),
            }
          : null,
      };
    });
  }

  async createBooking(
    customer: SafeUser,
    input: {
      propertyId: number;
      serviceId: number;
      preferredDate: string;
      preferredSlot: string;
      customerNotes: string;
      preferredProviderId?: number | null;
    }
  ): Promise<BookingRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [props] = await conn.query<RowDataPacket[]>(
        'SELECT id, label, city_id, service_area_id FROM properties WHERE id = ? AND customer_id = ? LIMIT 1',
        [input.propertyId, customer.id]
      );
      if (!props.length) throw new Error('Selected property not found.');
      const prop = props[0];
      const [svcs] = await conn.query<RowDataPacket[]>(
        'SELECT id, name, base_price, pricing_type FROM services WHERE id = ? AND is_active = 1 LIMIT 1',
        [input.serviceId]
      );
      if (!svcs.length) throw new Error('Selected service is unavailable.');
      let amount = Number(svcs[0].base_price);
      let pricingType: PricingType = (svcs[0].pricing_type || 'fixed') as PricingType;
      if (prop.city_id) {
        const [cpRows] = await conn.query<RowDataPacket[]>(
          'SELECT is_available, starting_price, pricing_type FROM city_service_pricing WHERE city_id = ? AND service_id = ? LIMIT 1',
          [prop.city_id, input.serviceId]
        );
        if (cpRows.length) {
          if (!Boolean(Number(cpRows[0].is_available))) {
            throw new Error('This service is not currently available in the selected city.');
          }
          amount = Number(cpRows[0].starting_price);
          pricingType = (cpRows[0].pricing_type || pricingType) as PricingType;
        } else {
          const [csRows] = await conn.query<RowDataPacket[]>(
            'SELECT is_available FROM city_services WHERE city_id = ? AND service_id = ? LIMIT 1',
            [prop.city_id, input.serviceId]
          );
          if (csRows.length && !Boolean(Number(csRows[0].is_available))) {
            throw new Error('This service is not currently available in the selected city.');
          }
        }
      }
      const code = `GB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      let preferredProviderNote = '';
      if (input.preferredProviderId) {
        const [provRows] = await conn.query<RowDataPacket[]>(
          `SELECT u.full_name, pp.city_id FROM users u INNER JOIN partner_profiles pp ON pp.user_id = u.id
           WHERE u.id = ? AND u.role = 'partner' AND pp.approval_status = 'approved' LIMIT 1`,
          [input.preferredProviderId]
        );
        if (!provRows.length) throw new Error('Preferred provider is unavailable.');
        if (prop.city_id && provRows[0].city_id && Number(provRows[0].city_id) !== Number(prop.city_id)) {
          throw new Error('Selected provider does not operate in the property city.');
        }
        preferredProviderNote = ` (Preferred: ${provRows[0].full_name})`;
      }
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO bookings (booking_code, customer_id, property_id, city_id, service_area_id, service_id, preferred_date, preferred_slot, status, quoted_amount, pricing_type, customer_notes, needs_location_review)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?)`,
        [
          code,
          customer.id,
          input.propertyId,
          prop.city_id ?? null,
          prop.service_area_id ?? null,
          input.serviceId,
          input.preferredDate,
          input.preferredSlot,
          amount,
          pricingType,
          `${input.customerNotes}${preferredProviderNote}`.trim(),
          prop.city_id ? 0 : 1,
        ]
      );
      await conn.query(
        "INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note) VALUES (?, NULL, 'Pending', ?, 'Booking submitted by customer')",
        [res.insertId, customer.id]
      );
      const invNum = `INV-${new Date().getFullYear()}-${String(res.insertId).padStart(4, '0')}`;
      await conn.query(
        `INSERT INTO invoices (invoice_number, customer_id, booking_id, description, subtotal, tax_amount, total_amount, status, due_date)
         VALUES (?, ?, ?, ?, ?, 0, ?, 'Unpaid', ?)`,
        [invNum, customer.id, res.insertId, `${svcs[0].name} — ${prop.label} (${code})`, amount, amount, input.preferredDate]
      );
      await conn.commit();
      await this.addNotification(customer.id, `Booking ${code} Received`, `Your ${svcs[0].name} request is pending confirmation.`);
      const list = await this.listBookings({ customerId: customer.id });
      return list.find((b) => b.id === res.insertId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async assignPartner(admin: SafeUser, bookingId: number, partnerId: number, note?: string): Promise<BookingRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [bRows] = await conn.query<RowDataPacket[]>('SELECT * FROM bookings WHERE id = ? LIMIT 1', [bookingId]);
      if (!bRows.length) throw new Error('Booking not found.');
      const booking = bRows[0];
      if (admin.role === 'city_admin') {
        const assignedCityId = admin.cityAdminProfile?.cityId ?? -1;
        if (booking.city_id === null || booking.city_id === undefined || Number(booking.city_id) !== assignedCityId) {
          throw new Error('Forbidden: Booking belongs to another city.');
        }
      }
      const [pRows] = await conn.query<RowDataPacket[]>(
        `SELECT u.id, u.full_name, pp.city_id FROM users u INNER JOIN partner_profiles pp ON pp.user_id = u.id
         WHERE u.id = ? AND u.role = 'partner' AND pp.approval_status = 'approved' LIMIT 1`,
        [partnerId]
      );
      if (!pRows.length) throw new Error('Only approved providers can be assigned.');
      if (booking.city_id && (pRows[0].city_id === null || pRows[0].city_id === undefined || Number(pRows[0].city_id) !== Number(booking.city_id))) {
        throw new Error('Cross-city assignment is blocked: provider belongs to a different city.');
      }
      if (booking.service_area_id) {
        const [areaRows] = await conn.query<RowDataPacket[]>(
          'SELECT approval_status FROM provider_service_areas WHERE provider_id = ? AND service_area_id = ? AND city_id = ? LIMIT 1',
          [partnerId, booking.service_area_id, booking.city_id]
        );
        if (!areaRows.length || areaRows[0].approval_status !== 'approved') {
          throw new Error('Provider is not approved for this booking service area.');
        }
      }
      const prev = booking.status;
      await conn.query("UPDATE bookings SET assigned_partner_id = ?, status = 'Partner Assigned' WHERE id = ?", [partnerId, bookingId]);
      await conn.query(
        "INSERT INTO booking_assignments (booking_id, partner_id, assigned_by, assignment_status) VALUES (?, ?, ?, 'assigned')",
        [bookingId, partnerId, admin.id]
      );
      await conn.query(
        "INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note) VALUES (?, ?, 'Partner Assigned', ?, ?)",
        [bookingId, prev, admin.id, note || `Assigned to ${pRows[0].full_name}`]
      );
      await conn.commit();
      const bookingCityId = booking.city_id ? Number(booking.city_id) : null;
      await this.addNotification(partnerId, `New Job Assigned: ${booking.booking_code}`, 'Open your Provider Dashboard to accept or reject.', bookingCityId);
      await this.addNotification(Number(booking.customer_id), 'Provider Assigned', `${pRows[0].full_name} has been assigned to ${booking.booking_code}.`, bookingCityId);
      await this.addLog(admin.id, admin.fullName, 'BOOKING_ASSIGNED', 'booking', bookingId, `Assigned to ${pRows[0].full_name}`);
      const list = await this.listBookings({ bookingId });
      return list[0]!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async updateBookingStatus(
    actor: SafeUser,
    bookingId: number,
    nextStatus: BookingStatus,
    note?: string,
    extra?: { completionNotes?: string; beforePhotoUrl?: string | null; afterPhotoUrl?: string | null }
  ): Promise<BookingRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT b.*, s.category AS service_category
         FROM bookings b
         INNER JOIN services s ON s.id = b.service_id
         WHERE b.id = ?
         LIMIT 1
         FOR UPDATE`,
        [bookingId]
      );
      if (!rows.length) throw new Error('Booking not found.');
      const b = rows[0];

      if (actor.role === 'customer') {
        if (Number(b.customer_id) !== actor.id || nextStatus !== 'Cancelled' || b.status === 'Completed') {
          throw new Error('Forbidden: Customers may only cancel their own open bookings.');
        }
      } else if (actor.role === 'partner') {
        const partnerAllowed: BookingStatus[] = ['Accepted', 'In Progress', 'Completed'];
        if (
          Number(b.assigned_partner_id) !== actor.id ||
          actor.partnerProfile?.approvalStatus !== 'approved' ||
          !partnerAllowed.includes(nextStatus)
        ) {
          throw new Error('Forbidden: Unauthorized partner booking status update.');
        }
      } else if (actor.role === 'city_admin') {
        const assignedCityId = actor.cityAdminProfile?.cityId ?? -1;
        if (b.city_id === null || b.city_id === undefined || Number(b.city_id) !== assignedCityId) {
          throw new Error('Forbidden: Booking belongs to another city.');
        }
      } else if (actor.role !== 'admin') {
        throw new Error('Forbidden');
      }

      const prevStatus = b.status as BookingStatus;
      await conn.query(
        `UPDATE bookings SET status = ?,
           completion_notes = COALESCE(?, completion_notes),
           before_photo_url = COALESCE(?, before_photo_url),
           after_photo_url = COALESCE(?, after_photo_url)
         WHERE id = ?`,
        [nextStatus, extra?.completionNotes ?? null, extra?.beforePhotoUrl ?? null, extra?.afterPhotoUrl ?? null, bookingId]
      );
      await conn.query(
        'INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note) VALUES (?, ?, ?, ?, ?)',
        [bookingId, prevStatus, nextStatus, actor.id, (note || `Status changed to ${nextStatus}`).slice(0, 255)]
      );
      if (actor.role === 'partner' && (nextStatus === 'Accepted' || nextStatus === 'Completed')) {
        await conn.query(
          'UPDATE booking_assignments SET assignment_status = ?, responded_at = COALESCE(responded_at, NOW()) WHERE booking_id = ? AND partner_id = ?',
          [nextStatus === 'Accepted' ? 'accepted' : 'completed', bookingId, actor.id]
        );
      }
      if (actor.role === 'admin' || actor.role === 'city_admin') {
        await conn.query(
          "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'BOOKING_STATUS_CHANGED', 'booking', ?, ?)",
          [actor.id, bookingId, `${b.booking_code}: ${prevStatus} → ${nextStatus}`]
        );
      }

      // Accrue marketplace provider_earnings inside the same transaction using configurable commission rules
      // (default 20% platform / 80% provider). Legacy partner_commissions rows are preserved untouched.
      if (nextStatus === 'Completed' && b.assigned_partner_id) {
        const [existingEarning] = await conn.query<RowDataPacket[]>(
          'SELECT id FROM provider_earnings WHERE booking_id = ? LIMIT 1 FOR UPDATE',
          [bookingId]
        );
        if (!existingEarning.length) {
          const [ruleRows] = await conn.query<RowDataPacket[]>(
            `SELECT r.*, c.name AS city_name, u.full_name AS provider_name
             FROM platform_commission_rules r
             LEFT JOIN cities c ON c.id = r.city_id
             LEFT JOIN users u ON u.id = r.provider_id
             WHERE r.is_active = 1
             ORDER BY r.id DESC`
          );
          const rules: CommissionRuleRecord[] = ruleRows.map((r) => ({
            id: Number(r.id),
            scope: r.scope as CommissionScope,
            cityId: r.city_id ? Number(r.city_id) : null,
            cityName: r.city_name || null,
            category: r.category || null,
            providerId: r.provider_id ? Number(r.provider_id) : null,
            providerName: r.provider_name || null,
            platformPercent: Number(r.platform_percent),
            providerPercent: Number(r.provider_percent),
            label: r.label,
            isActive: Boolean(r.is_active),
            createdAt: new Date(r.created_at).toISOString(),
          }));

          const bookingCityId = b.city_id ? Number(b.city_id) : null;
          const resolved = resolveCommissionRule(rules, {
            providerId: Number(b.assigned_partner_id),
            cityId: bookingCityId,
            category: b.service_category || null,
          });
          const roundCurrency = (v: number) => Math.round(v * 100) / 100;
          const gross = roundCurrency(Number(b.quoted_amount));
          const platformPercent = roundCurrency(resolved.platformPercent);
          const platformCommission = roundCurrency((gross * platformPercent) / 100);
          const providerEarning = roundCurrency(gross - platformCommission);

          await conn.query(
            `INSERT IGNORE INTO provider_earnings
             (booking_id, provider_id, city_id, gross_amount, platform_percent, platform_commission, provider_earning, commission_rule_desc, payment_status, commission_status, payout_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Accrued', NULL)`,
            [
              bookingId,
              Number(b.assigned_partner_id),
              bookingCityId,
              gross,
              platformPercent,
              platformCommission,
              providerEarning,
              (resolved.description || 'Default 80/20 Marketplace Split').slice(0, 180),
            ]
          );
        }
      }

      await conn.query(
        'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
        [
          Number(b.customer_id),
          b.city_id ?? null,
          `Booking ${b.booking_code}: ${nextStatus}`,
          (note || `Status updated to ${nextStatus}.`).slice(0, 360),
        ]
      );
      await conn.commit();
      const list = await this.listBookings({ bookingId });
      return list[0]!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async rejectPartnerJob(partner: SafeUser, bookingId: number, reason: string): Promise<BookingRecord> {
    if (partner.role !== 'partner' || partner.partnerProfile?.approvalStatus !== 'approved') {
      throw new Error('Forbidden: Only approved providers can reject assigned jobs.');
    }
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM bookings WHERE id = ? AND assigned_partner_id = ? LIMIT 1 FOR UPDATE',
        [bookingId, partner.id]
      );
      if (!rows.length) throw new Error('Assigned booking not found.');
      const booking = rows[0];
      const prevStatus = booking.status as BookingStatus;
      if (prevStatus === 'Completed' || prevStatus === 'Cancelled') {
        throw new Error('Completed or cancelled bookings cannot be rejected.');
      }
      const cleanReason = (reason || 'Unavailable').trim().slice(0, 200);
      await conn.query("UPDATE bookings SET assigned_partner_id = NULL, status = 'Rejected' WHERE id = ?", [bookingId]);
      await conn.query(
        "UPDATE booking_assignments SET assignment_status = 'rejected', rejection_reason = ?, responded_at = NOW() WHERE booking_id = ? AND partner_id = ? AND assignment_status IN ('assigned', 'accepted')",
        [cleanReason, bookingId, partner.id]
      );
      await conn.query(
        "INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note) VALUES (?, ?, 'Rejected', ?, ?)",
        [bookingId, prevStatus, partner.id, `Rejected by provider: ${cleanReason}`.slice(0, 255)]
      );
      await conn.query(
        'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
        [
          Number(booking.customer_id),
          booking.city_id ?? null,
          `Booking ${booking.booking_code} Re-assigning`,
          'The assigned provider declined due to schedule. Our local team is assigning another verified provider.',
        ]
      );
      if (booking.city_id) {
        const [cityAdmins] = await conn.query<RowDataPacket[]>(
          'SELECT user_id FROM city_admins WHERE city_id = ? AND is_active = 1',
          [booking.city_id]
        );
        for (const ca of cityAdmins) {
          await conn.query(
            'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
            [
              Number(ca.user_id),
              booking.city_id,
              `Job Rejected: ${booking.booking_code}`,
              `${partner.fullName} declined ${booking.booking_code} (${cleanReason}). Please reassign.`,
            ]
          );
        }
      }
      await conn.commit();
      const list = await this.listBookings({ bookingId });
      return list[0]!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listSubscriptions(customerId?: number, scopedCityId?: number | null): Promise<SubscriptionRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (customerId) {
      clauses.push('s.customer_id = ?');
      params.push(customerId);
    }
    if (scopedCityId !== null && scopedCityId !== undefined) {
      clauses.push('p.city_id = ?');
      params.push(scopedCityId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT s.*, u.full_name AS customer_name, p.label AS property_label, p.city_id AS city_id, c.name AS city_name, pl.name AS plan_name
       FROM subscriptions s
       INNER JOIN users u ON u.id = s.customer_id
       INNER JOIN properties p ON p.id = s.property_id
       LEFT JOIN cities c ON c.id = p.city_id
       INNER JOIN subscription_plans pl ON pl.id = s.plan_id
       ${where}
       ORDER BY s.created_at DESC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      customerId: Number(r.customer_id),
      customerName: r.customer_name,
      propertyId: Number(r.property_id),
      propertyLabel: r.property_label,
      cityId: r.city_id ? Number(r.city_id) : null,
      cityName: r.city_name || null,
      planId: Number(r.plan_id),
      planName: r.plan_name,
      monthlyFee: Number(r.monthly_fee),
      billingCycleStart: formatDateOnly(new Date(r.billing_cycle_start)),
      nextDueDate: formatDateOnly(new Date(r.next_due_date)),
      status: r.status,
      paymentMethod: r.payment_method,
      paymentReference: r.payment_reference || '',
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createSubscription(
    customer: SafeUser,
    input: { propertyId: number; planId: number; paymentMethod: PaymentMethod; paymentReference: string }
  ): Promise<SubscriptionRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [props] = await conn.query<RowDataPacket[]>('SELECT id, label FROM properties WHERE id = ? AND customer_id = ? LIMIT 1', [input.propertyId, customer.id]);
      if (!props.length) throw new Error('Property not found.');
      const [plans] = await conn.query<RowDataPacket[]>('SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1 LIMIT 1', [input.planId]);
      if (!plans.length) throw new Error('Plan not found.');
      const fee = Number(plans[0].default_monthly_price);
      const start = formatDateOnly();
      const nextDate = new Date();
      nextDate.setMonth(nextDate.getMonth() + 1);
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO subscriptions (customer_id, property_id, plan_id, monthly_fee, billing_cycle_start, next_due_date, status, payment_method, payment_reference)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending Payment', ?, ?)`,
        [customer.id, input.propertyId, input.planId, fee, start, formatDateOnly(nextDate), input.paymentMethod, input.paymentReference || null]
      );
      const invNum = `INV-SUB-${res.insertId}-${Date.now().toString().slice(-4)}`;
      const [invRes] = await conn.query<ResultSetHeader>(
        `INSERT INTO invoices (invoice_number, customer_id, subscription_id, description, subtotal, tax_amount, total_amount, status, due_date)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        [invNum, customer.id, res.insertId, `${plans[0].name} — ${props[0].label}`, fee, fee, input.paymentReference ? 'Verification Pending' : 'Unpaid', start]
      );
      if (input.paymentReference) {
        await conn.query(
          "INSERT INTO payments (invoice_id, customer_id, amount, method, utr_or_reference, verification_status, notes) VALUES (?, ?, ?, ?, ?, 'Pending Verification', 'Subscription checkout')",
          [invRes.insertId, customer.id, fee, input.paymentMethod, input.paymentReference]
        );
      }
      await conn.commit();
      const list = await this.listSubscriptions(customer.id);
      return list.find((s) => s.id === res.insertId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async updateSubscriptionStatus(admin: SafeUser, id: number, status: SubscriptionStatus): Promise<SubscriptionRecord | null> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [subRows] = await conn.query<RowDataPacket[]>(
        `SELECT s.id, s.customer_id, p.city_id, p.label AS property_label, pl.name AS plan_name
         FROM subscriptions s
         INNER JOIN properties p ON p.id = s.property_id
         INNER JOIN subscription_plans pl ON pl.id = s.plan_id
         WHERE s.id = ?
         LIMIT 1
         FOR UPDATE`,
        [id]
      );
      if (!subRows.length) {
        await conn.rollback();
        return null;
      }
      const sub = subRows[0];
      const subCityId = sub.city_id !== null && sub.city_id !== undefined ? Number(sub.city_id) : null;
      if (admin.role === 'city_admin') {
        const assignedCityId = admin.cityAdminProfile?.cityId ?? -1;
        if (subCityId === null || subCityId !== assignedCityId) {
          throw new Error('Forbidden: Subscription belongs to another city.');
        }
      } else if (admin.role !== 'admin') {
        throw new Error('Forbidden');
      }
      await conn.query('UPDATE subscriptions SET status = ? WHERE id = ?', [status, id]);
      await conn.query(
        'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
        [
          Number(sub.customer_id),
          subCityId,
          `Subscription ${status}`.slice(0, 140),
          `${sub.plan_name} for ${sub.property_label} is now ${status}.`.slice(0, 360),
        ]
      );
      await conn.query(
        "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'SUBSCRIPTION_UPDATED', 'subscription', ?, ?)",
        [admin.id, id, `${sub.plan_name} → ${status}`.slice(0, 360)]
      );
      await conn.commit();
      const scoped = admin.role === 'city_admin' ? (admin.cityAdminProfile?.cityId ?? -1) : null;
      const list = await this.listSubscriptions(undefined, scoped);
      return list.find((s) => s.id === id) || null;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listInspections(filter: { customerId?: number; inspectorId?: number; cityId?: number | null }): Promise<InspectionReportRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.customerId) {
      clauses.push('p.customer_id = ?');
      params.push(filter.customerId);
    }
    if (filter.inspectorId) {
      clauses.push('ir.inspector_id = ?');
      params.push(filter.inspectorId);
    }
    if (filter.cityId !== null && filter.cityId !== undefined) {
      clauses.push('p.city_id = ?');
      params.push(filter.cityId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT ir.*, p.label AS property_label, p.locality AS property_locality, p.customer_id,
              c.name AS city_name,
              cu.full_name AS customer_name, iu.full_name AS inspector_name
       FROM inspection_reports ir
       INNER JOIN properties p ON p.id = ir.property_id
       LEFT JOIN cities c ON c.id = p.city_id
       INNER JOIN users cu ON cu.id = p.customer_id
       INNER JOIN users iu ON iu.id = ir.inspector_id
       ${where}
       ORDER BY ir.inspection_date DESC, ir.created_at DESC`,
      params
    );
    if (!rows.length) return [];
    const ids = rows.map((r) => Number(r.id));
    const [photos] = await this.pool.query<RowDataPacket[]>('SELECT * FROM inspection_photos WHERE report_id IN (?)', [ids]);
    return rows.map((r) => {
      const id = Number(r.id);
      return {
        id,
        bookingId: r.booking_id ? Number(r.booking_id) : null,
        propertyId: Number(r.property_id),
        propertyLabel: r.property_label,
        propertyLocality: r.property_locality,
        cityName: r.city_name || null,
        customerId: Number(r.customer_id),
        customerName: r.customer_name,
        inspectorId: Number(r.inspector_id),
        inspectorName: r.inspector_name,
        inspectionDate: formatDateOnly(new Date(r.inspection_date)),
        overallCondition: r.overall_condition,
        doorsWindowsStatus: r.doors_windows_status,
        electricalIssues: r.electrical_issues,
        plumbingIssues: r.plumbing_issues,
        waterLeakageStatus: r.water_leakage_status,
        cleanlinessStatus: r.cleanliness_status,
        generalObservations: r.general_observations,
        inspectorNotes: r.inspector_notes || '',
        photos: photos
          .filter((ph) => Number(ph.report_id) === id)
          .map((ph) => ({
            id: Number(ph.id),
            reportId: id,
            photoUrl: ph.photo_url,
            caption: ph.caption || '',
            createdAt: new Date(ph.created_at).toISOString(),
          })),
        createdAt: new Date(r.created_at).toISOString(),
      };
    });
  }

  async createInspectionReport(
    actor: SafeUser,
    input: {
      bookingId: number | null;
      propertyId: number;
      inspectionDate: string;
      overallCondition: InspectionCondition;
      doorsWindowsStatus: string;
      electricalIssues: string;
      plumbingIssues: string;
      waterLeakageStatus: string;
      cleanlinessStatus: string;
      generalObservations: string;
      inspectorNotes: string;
      photos: { photoUrl: string; caption: string }[];
    }
  ): Promise<InspectionReportRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [propRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, customer_id, label, city_id FROM properties WHERE id = ? LIMIT 1',
        [input.propertyId]
      );
      if (!propRows.length) throw new Error('Property not found.');
      const propCityId = propRows[0].city_id !== null && propRows[0].city_id !== undefined ? Number(propRows[0].city_id) : null;
      if (actor.role === 'partner') {
        const [assigned] = input.bookingId
          ? await conn.query<RowDataPacket[]>(
              'SELECT id FROM bookings WHERE id = ? AND property_id = ? AND assigned_partner_id = ? LIMIT 1',
              [input.bookingId, input.propertyId, actor.id]
            )
          : await conn.query<RowDataPacket[]>(
              'SELECT id FROM bookings WHERE property_id = ? AND assigned_partner_id = ? LIMIT 1',
              [input.propertyId, actor.id]
            );
        if (!assigned.length) {
          throw new Error('Forbidden');
        }
      } else if (actor.role === 'city_admin') {
        const assignedCityId = actor.cityAdminProfile?.cityId ?? -1;
        if (propCityId === null || propCityId !== assignedCityId) {
          throw new Error('Forbidden: Property belongs to another city.');
        }
      } else if (actor.role !== 'admin') {
        throw new Error('Forbidden');
      }
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO inspection_reports
         (booking_id, property_id, inspector_id, inspection_date, overall_condition, doors_windows_status, electrical_issues, plumbing_issues, water_leakage_status, cleanliness_status, general_observations, inspector_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.bookingId,
          input.propertyId,
          actor.id,
          input.inspectionDate,
          input.overallCondition,
          input.doorsWindowsStatus,
          input.electricalIssues,
          input.plumbingIssues,
          input.waterLeakageStatus,
          input.cleanlinessStatus,
          input.generalObservations,
          input.inspectorNotes,
        ]
      );
      for (const p of input.photos) {
        await conn.query('INSERT INTO inspection_photos (report_id, photo_url, caption) VALUES (?, ?, ?)', [
          res.insertId,
          p.photoUrl,
          p.caption,
        ]);
      }
      await conn.query(
        'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
        [
          Number(propRows[0].customer_id),
          propCityId,
          'New Inspection Report Available',
          `${actor.fullName} published a ${input.overallCondition.toLowerCase()} report for ${propRows[0].label}.`.slice(0, 360),
        ]
      );
      if (actor.role === 'admin' || actor.role === 'city_admin') {
        await conn.query(
          "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'INSPECTION_CREATED', 'inspection_report', ?, ?)",
          [actor.id, res.insertId, `${propRows[0].label} (${input.overallCondition})`.slice(0, 360)]
        );
      }
      await conn.commit();
      const list = await this.listInspections({ cityId: actor.role === 'city_admin' ? (actor.cityAdminProfile?.cityId ?? -1) : undefined });
      return list.find((x) => x.id === res.insertId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listInvoices(customerId?: number, scopedCityId?: number | null): Promise<InvoiceRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (customerId) {
      clauses.push('i.customer_id = ?');
      params.push(customerId);
    }
    if (scopedCityId !== null && scopedCityId !== undefined) {
      clauses.push('COALESCE(b.city_id, sp.city_id) = ?');
      params.push(scopedCityId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT i.*, u.full_name AS customer_name,
              COALESCE(b.city_id, sp.city_id) AS city_id,
              c.name AS city_name
       FROM invoices i
       INNER JOIN users u ON u.id = i.customer_id
       LEFT JOIN bookings b ON b.id = i.booking_id
       LEFT JOIN subscriptions s ON s.id = i.subscription_id
       LEFT JOIN properties sp ON sp.id = s.property_id
       LEFT JOIN cities c ON c.id = COALESCE(b.city_id, sp.city_id)
       ${where}
       ORDER BY i.created_at DESC`,
      params
    );
    if (!rows.length) return [];
    const ids = rows.map((r) => Number(r.id));
    const [pays] = await this.pool.query<RowDataPacket[]>(
      `SELECT p.*, vu.full_name AS verified_by_name FROM payments p
       LEFT JOIN users vu ON vu.id = p.verified_by
       WHERE p.invoice_id IN (?) ORDER BY p.created_at DESC`,
      [ids]
    );
    return rows.map((r) => {
      const id = Number(r.id);
      return {
        id,
        invoiceNumber: r.invoice_number,
        customerId: Number(r.customer_id),
        customerName: r.customer_name,
        bookingId: r.booking_id ? Number(r.booking_id) : null,
        subscriptionId: r.subscription_id ? Number(r.subscription_id) : null,
        cityId: r.city_id ? Number(r.city_id) : null,
        cityName: r.city_name || null,
        description: r.description,
        subtotal: Number(r.subtotal),
        taxAmount: Number(r.tax_amount),
        totalAmount: Number(r.total_amount),
        status: r.status,
        dueDate: formatDateOnly(new Date(r.due_date)),
        paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
        payments: pays
          .filter((p) => Number(p.invoice_id) === id)
          .map((p) => ({
            id: Number(p.id),
            invoiceId: id,
            customerId: Number(p.customer_id),
            amount: Number(p.amount),
            method: p.method,
            utrOrReference: p.utr_or_reference || '',
            verificationStatus: p.verification_status,
            verifiedByName: p.verified_by_name || null,
            verifiedAt: p.verified_at ? new Date(p.verified_at).toISOString() : null,
            notes: p.notes || '',
            createdAt: new Date(p.created_at).toISOString(),
          })),
      };
    });
  }

  async submitPayment(customer: SafeUser, invoiceId: number, method: PaymentMethod, utrOrReference: string, notes: string): Promise<InvoiceRecord> {
    const [invs] = await this.pool.query<RowDataPacket[]>('SELECT * FROM invoices WHERE id = ? AND customer_id = ? LIMIT 1', [invoiceId, customer.id]);
    if (!invs.length) throw new Error('Invoice not found.');
    if (invs[0].status === 'Paid') throw new Error('Invoice is already paid.');
    await this.pool.query(
      "INSERT INTO payments (invoice_id, customer_id, amount, method, utr_or_reference, verification_status, notes) VALUES (?, ?, ?, ?, ?, 'Pending Verification', ?)",
      [invoiceId, customer.id, invs[0].total_amount, method, utrOrReference, notes]
    );
    await this.pool.query("UPDATE invoices SET status = 'Verification Pending' WHERE id = ?", [invoiceId]);
    const list = await this.listInvoices(customer.id);
    return list.find((i) => i.id === invoiceId)!;
  }

  async verifyPayment(admin: SafeUser, invoiceId: number, paymentId: number, approve: boolean, notes: string): Promise<InvoiceRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [invs] = await conn.query<RowDataPacket[]>(
        `SELECT i.*, COALESCE(b.city_id, sp.city_id) AS resolved_city_id
         FROM invoices i
         LEFT JOIN bookings b ON b.id = i.booking_id
         LEFT JOIN subscriptions s ON s.id = i.subscription_id
         LEFT JOIN properties sp ON sp.id = s.property_id
         WHERE i.id = ?
         LIMIT 1
         FOR UPDATE`,
        [invoiceId]
      );
      if (!invs.length) throw new Error('Invoice not found.');
      const inv = invs[0];
      const invCityId = inv.resolved_city_id !== null && inv.resolved_city_id !== undefined ? Number(inv.resolved_city_id) : null;
      if (admin.role === 'city_admin') {
        const assignedCityId = admin.cityAdminProfile?.cityId ?? -1;
        if (invCityId === null || invCityId !== assignedCityId) {
          throw new Error('Forbidden: Invoice belongs to another city.');
        }
      } else if (admin.role !== 'admin') {
        throw new Error('Forbidden');
      }
      const [payRes] = await conn.query<ResultSetHeader>(
        'UPDATE payments SET verification_status = ?, verified_by = ?, verified_at = NOW(), notes = COALESCE(?, notes) WHERE id = ? AND invoice_id = ?',
        [approve ? 'Verified' : 'Rejected', admin.id, notes || null, paymentId, invoiceId]
      );
      if (payRes.affectedRows === 0) throw new Error('Payment record not found.');
      if (approve) {
        await conn.query("UPDATE invoices SET status = 'Paid', paid_at = NOW() WHERE id = ?", [invoiceId]);
        if (inv.subscription_id) {
          await conn.query("UPDATE subscriptions SET status = 'Active' WHERE id = ?", [inv.subscription_id]);
        }
        await conn.query(
          'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
          [
            Number(inv.customer_id),
            invCityId,
            `Payment Verified: ${inv.invoice_number}`.slice(0, 140),
            `₹${inv.total_amount} verified. Thank you for choosing GharBondhu.`.slice(0, 360),
          ]
        );
      } else {
        await conn.query("UPDATE invoices SET status = 'Unpaid' WHERE id = ?", [invoiceId]);
        await conn.query(
          'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
          [
            Number(inv.customer_id),
            invCityId,
            `Payment Rejected: ${inv.invoice_number}`.slice(0, 140),
            (notes || 'Please verify your UTR reference or contact WhatsApp support.').slice(0, 360),
          ]
        );
      }
      await conn.query(
        'INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
        [admin.id, approve ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED', 'invoice', invoiceId, `${inv.invoice_number} — ₹${inv.total_amount}`.slice(0, 360)]
      );
      await conn.commit();
      const scoped = admin.role === 'city_admin' ? (admin.cityAdminProfile?.cityId ?? -1) : null;
      const list = await this.listInvoices(undefined, scoped);
      return list.find((i) => i.id === invoiceId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listCommissions(partnerId?: number, scopedCityId?: number | null): Promise<PartnerCommissionRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (partnerId) {
      clauses.push('pc.partner_id = ?');
      params.push(partnerId);
    }
    if (scopedCityId !== null && scopedCityId !== undefined) {
      clauses.push('b.city_id = ?');
      params.push(scopedCityId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT pc.*, u.full_name AS partner_name, b.booking_code, b.city_id AS city_id, c.name AS city_name, s.name AS service_name
       FROM partner_commissions pc
       INNER JOIN users u ON u.id = pc.partner_id
       INNER JOIN bookings b ON b.id = pc.booking_id
       LEFT JOIN cities c ON c.id = b.city_id
       INNER JOIN services s ON s.id = b.service_id
       ${where}
       ORDER BY pc.created_at DESC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      partnerId: Number(r.partner_id),
      partnerName: r.partner_name,
      bookingId: Number(r.booking_id),
      bookingCode: r.booking_code,
      serviceName: r.service_name,
      cityId: r.city_id ? Number(r.city_id) : null,
      cityName: r.city_name || null,
      grossAmount: Number(r.gross_amount),
      commissionRate: Number(r.commission_rate),
      platformFee: Number(r.platform_fee),
      partnerPayout: Number(r.partner_payout),
      payoutStatus: r.payout_status,
      paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async markCommissionPaid(admin: SafeUser, id: number): Promise<PartnerCommissionRecord | null> {
    await this.pool.query("UPDATE partner_commissions SET payout_status = 'Paid', paid_at = NOW() WHERE id = ?", [id]);
    await this.addLog(admin.id, admin.fullName, 'COMMISSION_PAID', 'partner_commission', id, `Marked commission #${id} paid`);
    const list = await this.listCommissions();
    return list.find((c) => c.id === id) || null;
  }

  async listComplaints(customerId?: number, scopedCityId?: number | null): Promise<ComplaintRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (customerId) {
      clauses.push('c.customer_id = ?');
      params.push(customerId);
    }
    if (scopedCityId !== null && scopedCityId !== undefined) {
      clauses.push('COALESCE(c.city_id, b.city_id) = ?');
      params.push(scopedCityId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.*, u.full_name AS customer_name, b.booking_code,
              COALESCE(c.city_id, b.city_id) AS resolved_city_id,
              ci.name AS city_name
       FROM complaints c
       INNER JOIN users u ON u.id = c.customer_id
       LEFT JOIN bookings b ON b.id = c.booking_id
       LEFT JOIN cities ci ON ci.id = COALESCE(c.city_id, b.city_id)
       ${where}
       ORDER BY c.created_at DESC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      customerId: Number(r.customer_id),
      customerName: r.customer_name,
      bookingId: r.booking_id ? Number(r.booking_id) : null,
      bookingCode: r.booking_code || null,
      cityId: r.resolved_city_id ? Number(r.resolved_city_id) : null,
      cityName: r.city_name || null,
      subject: r.subject,
      description: r.description,
      status: r.status,
      adminResponse: r.admin_response || '',
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createComplaint(customer: SafeUser, input: { bookingId: number | null; subject: string; description: string }): Promise<ComplaintRecord> {
    let validBookingId: number | null = null;
    let bookingCityId: number | null = null;
    if (input.bookingId) {
      const [bRows] = await this.pool.query<RowDataPacket[]>(
        'SELECT id, city_id FROM bookings WHERE id = ? AND customer_id = ? LIMIT 1',
        [input.bookingId, customer.id]
      );
      if (!bRows.length) throw new Error('Selected booking not found.');
      validBookingId = Number(bRows[0].id);
      bookingCityId = bRows[0].city_id !== null && bRows[0].city_id !== undefined ? Number(bRows[0].city_id) : null;
    }
    const [res] = await this.pool.query<ResultSetHeader>(
      "INSERT INTO complaints (customer_id, booking_id, city_id, subject, description, status) VALUES (?, ?, ?, ?, ?, 'Open')",
      [customer.id, validBookingId, bookingCityId, input.subject, input.description]
    );
    const list = await this.listComplaints(customer.id);
    return list.find((c) => c.id === res.insertId)!;
  }

  async resolveComplaint(admin: SafeUser, id: number, status: ComplaintStatus, adminResponse: string): Promise<ComplaintRecord | null> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT c.id, c.customer_id, c.subject, COALESCE(c.city_id, b.city_id) AS resolved_city_id
         FROM complaints c
         LEFT JOIN bookings b ON b.id = c.booking_id
         WHERE c.id = ?
         LIMIT 1
         FOR UPDATE`,
        [id]
      );
      if (!rows.length) {
        await conn.rollback();
        return null;
      }
      const comp = rows[0];
      const compCityId = comp.resolved_city_id !== null && comp.resolved_city_id !== undefined ? Number(comp.resolved_city_id) : null;
      if (admin.role === 'city_admin') {
        if (!admin.cityAdminProfile?.permissions.canManageComplaints) {
          throw new Error('Forbidden: You are not authorized to manage complaints.');
        }
        const assignedCityId = admin.cityAdminProfile.cityId ?? -1;
        if (compCityId === null || compCityId !== assignedCityId) {
          throw new Error('Forbidden: Complaint belongs to another city.');
        }
      } else if (admin.role !== 'admin') {
        throw new Error('Forbidden');
      }
      await conn.query(
        "UPDATE complaints SET status = ?, admin_response = ?, resolved_at = IF(? IN ('Resolved','Closed'), NOW(), resolved_at) WHERE id = ?",
        [status, adminResponse, status, id]
      );
      await conn.query(
        'INSERT INTO notifications (user_id, city_id, title, message) VALUES (?, ?, ?, ?)',
        [
          Number(comp.customer_id),
          compCityId,
          `Ticket ${status}: ${comp.subject}`.slice(0, 140),
          (adminResponse || `Your support request is now ${status}.`).slice(0, 360),
        ]
      );
      await conn.query(
        "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'COMPLAINT_UPDATED', 'complaint', ?, ?)",
        [admin.id, id, `${comp.subject} → ${status}`.slice(0, 360)]
      );
      await conn.commit();
      const scoped = admin.role === 'city_admin' ? (admin.cityAdminProfile?.cityId ?? -1) : null;
      const list = await this.listComplaints(undefined, scoped);
      return list.find((c) => c.id === id) || null;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async addReview(customer: SafeUser, bookingId: number, rating: number, comment: string): Promise<void> {
    const [b] = await this.pool.query<RowDataPacket[]>(
      "SELECT * FROM bookings WHERE id = ? AND customer_id = ? AND status = 'Completed' LIMIT 1",
      [bookingId, customer.id]
    );
    if (!b.length) throw new Error('Only completed bookings can be reviewed.');
    await this.pool.query(
      'INSERT INTO reviews (booking_id, customer_id, partner_id, rating, comment) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment)',
      [bookingId, customer.id, b[0].assigned_partner_id || null, rating, comment]
    );
  }

  async getRecentPublicReviews(cityId?: number | null): Promise<{
    id: number;
    customerName: string;
    cityName: string;
    serviceName: string;
    providerName: string;
    rating: number;
    comment: string;
    createdAt: string;
  }[]> {
    const params: unknown[] = [];
    let where = "b.status = 'Completed' AND r.rating BETWEEN 1 AND 5";
    if (cityId !== null && cityId !== undefined) {
      where += ' AND b.city_id = ?';
      params.push(cityId);
    }
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT r.id, cu.full_name AS customer_name, c.name AS city_name, s.name AS service_name,
              pu.full_name AS provider_name, r.rating, r.comment, r.created_at
       FROM reviews r
       INNER JOIN bookings b ON b.id = r.booking_id AND b.status = 'Completed'
       INNER JOIN services s ON s.id = b.service_id
       INNER JOIN users cu ON cu.id = r.customer_id
       LEFT JOIN users pu ON pu.id = r.partner_id
       LEFT JOIN cities c ON c.id = b.city_id
       WHERE ${where}
       ORDER BY r.created_at DESC
       LIMIT 6`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      customerName: String(r.customer_name || 'Customer').split(' ')[0],
      cityName: r.city_name || 'Assam',
      serviceName: String(r.service_name),
      providerName: r.provider_name || 'Verified Provider',
      rating: Number(r.rating),
      comment: String(r.comment || ''),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async listPartnerReviews(partnerId: number): Promise<{
    bookingCode: string;
    serviceName: string;
    customerName: string;
    rating: number;
    comment: string;
    createdAt: string;
  }[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT b.booking_code, s.name AS service_name, cu.full_name AS customer_name,
              r.rating, r.comment, r.created_at
       FROM reviews r
       INNER JOIN bookings b ON b.id = r.booking_id AND b.status = 'Completed'
       INNER JOIN services s ON s.id = b.service_id
       INNER JOIN users cu ON cu.id = r.customer_id
       WHERE r.partner_id = ? AND r.rating BETWEEN 1 AND 5
       ORDER BY r.created_at DESC`,
      [partnerId]
    );
    return rows.map((r) => ({
      bookingCode: String(r.booking_code),
      serviceName: String(r.service_name),
      customerName: String(r.customer_name || 'Customer'),
      rating: Number(r.rating),
      comment: String(r.comment || ''),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async getOverviewStats(scopedCityId?: number | null): Promise<AdminOverviewStats> {
    const isScoped = scopedCityId !== null && scopedCityId !== undefined;
    const [[cust]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? `SELECT COUNT(DISTINCT u.id) AS c FROM users u
           WHERE u.role = 'customer'
             AND (EXISTS (SELECT 1 FROM properties p WHERE p.customer_id = u.id AND p.city_id = ?)
               OR EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = u.id AND b.city_id = ?))`
        : "SELECT COUNT(*) AS c FROM users WHERE role = 'customer'",
      isScoped ? [scopedCityId, scopedCityId] : []
    );
    const [[prop]] = await this.pool.query<RowDataPacket[]>(
      isScoped ? 'SELECT COUNT(*) AS c FROM properties WHERE city_id = ?' : 'SELECT COUNT(*) AS c FROM properties',
      isScoped ? [scopedCityId] : []
    );
    const [[bk]] = await this.pool.query<RowDataPacket[]>(
      isScoped ? 'SELECT COUNT(*) AS c FROM bookings WHERE city_id = ?' : 'SELECT COUNT(*) AS c FROM bookings',
      isScoped ? [scopedCityId] : []
    );
    const [[pbk]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? "SELECT COUNT(*) AS c FROM bookings WHERE status IN ('Pending','Confirmed','Rejected') AND city_id = ?"
        : "SELECT COUNT(*) AS c FROM bookings WHERE status IN ('Pending','Confirmed','Rejected')",
      isScoped ? [scopedCityId] : []
    );
    const [[sub]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? `SELECT COUNT(*) AS c FROM subscriptions s
           INNER JOIN properties p ON p.id = s.property_id
           WHERE s.status = 'Active' AND p.city_id = ?`
        : "SELECT COUNT(*) AS c FROM subscriptions WHERE status = 'Active'",
      isScoped ? [scopedCityId] : []
    );
    const [[rev]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? `SELECT COALESCE(SUM(i.total_amount),0) AS s
           FROM invoices i
           LEFT JOIN bookings b ON b.id = i.booking_id
           LEFT JOIN subscriptions s ON s.id = i.subscription_id
           LEFT JOIN properties sp ON sp.id = s.property_id
           WHERE i.status = 'Paid'
             AND COALESCE(b.city_id, sp.city_id) = ?
             AND MONTH(COALESCE(i.paid_at, i.created_at)) = MONTH(NOW())
             AND YEAR(COALESCE(i.paid_at, i.created_at)) = YEAR(NOW())`
        : "SELECT COALESCE(SUM(total_amount),0) AS s FROM invoices WHERE status = 'Paid' AND MONTH(COALESCE(paid_at, created_at)) = MONTH(NOW()) AND YEAR(COALESCE(paid_at, created_at)) = YEAR(NOW())",
      isScoped ? [scopedCityId] : []
    );
    const [[comm]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? 'SELECT COALESCE(SUM(platform_commission),0) AS s FROM provider_earnings WHERE city_id = ?'
        : 'SELECT COALESCE(SUM(platform_commission),0) AS s FROM provider_earnings',
      isScoped ? [scopedCityId] : []
    );
    const [[pp]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? "SELECT COUNT(*) AS c FROM partner_profiles WHERE approval_status = 'pending' AND city_id = ?"
        : "SELECT COUNT(*) AS c FROM partner_profiles WHERE approval_status = 'pending'",
      isScoped ? [scopedCityId] : []
    );
    const [[oc]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? `SELECT COUNT(*) AS c FROM complaints c
           LEFT JOIN bookings b ON b.id = c.booking_id
           WHERE c.status IN ('Open','In Review') AND COALESCE(c.city_id, b.city_id) = ?`
        : "SELECT COUNT(*) AS c FROM complaints WHERE status IN ('Open','In Review')",
      isScoped ? [scopedCityId] : []
    );
    const [[pay]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? `SELECT COUNT(*) AS c FROM invoices i
           LEFT JOIN bookings b ON b.id = i.booking_id
           LEFT JOIN subscriptions s ON s.id = i.subscription_id
           LEFT JOIN properties sp ON sp.id = s.property_id
           WHERE i.status = 'Verification Pending' AND COALESCE(b.city_id, sp.city_id) = ?`
        : "SELECT COUNT(*) AS c FROM invoices WHERE status = 'Verification Pending'",
      isScoped ? [scopedCityId] : []
    );
    const [[citiesCount]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? 'SELECT COUNT(*) AS c FROM cities WHERE is_active = 1 AND id = ?'
        : 'SELECT COUNT(*) AS c FROM cities WHERE is_active = 1',
      isScoped ? [scopedCityId] : []
    );
    const [[provCount]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? `SELECT COUNT(*) AS c FROM users u
           INNER JOIN partner_profiles pp ON pp.user_id = u.id
           WHERE u.role = 'partner' AND pp.city_id = ?`
        : "SELECT COUNT(*) AS c FROM users WHERE role = 'partner'",
      isScoped ? [scopedCityId] : []
    );
    const [[areaReq]] = await this.pool.query<RowDataPacket[]>(
      isScoped
        ? "SELECT COUNT(*) AS c FROM service_area_requests WHERE status = 'Open' AND city_id = ?"
        : "SELECT COUNT(*) AS c FROM service_area_requests WHERE status = 'Open'",
      isScoped ? [scopedCityId] : []
    );
    let legacyReviewCount = 0;
    if (!isScoped) {
      const [[lp]] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS c FROM properties WHERE needs_location_review = 1');
      const [[lb]] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS c FROM bookings WHERE needs_location_review = 1');
      const [[lpp]] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS c FROM partner_profiles WHERE needs_location_review = 1');
      legacyReviewCount = Number(lp.c) + Number(lb.c) + Number(lpp.c);
    }
    return {
      totalCustomers: Number(cust.c),
      totalProperties: Number(prop.c),
      totalBookings: Number(bk.c),
      pendingBookings: Number(pbk.c),
      activeSubscriptions: Number(sub.c),
      monthlyRevenue: Number(rev.s),
      totalPlatformCommission: Number(comm.s),
      pendingPartnerApprovals: Number(pp.c),
      openComplaints: Number(oc.c),
      pendingPayments: Number(pay.c),
      activeCities: Number(citiesCount.c),
      totalProviders: Number(provCount.c),
      openAreaRequests: Number(areaReq.c),
      legacyReviewCount,
    };
  }

  // ---------- GharBondhu Multi-City Marketplace Methods (MySQL) ----------
  async listStates(): Promise<StateRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM states WHERE is_active = 1 ORDER BY name ASC');
    return rows.map((r) => ({
      id: Number(r.id),
      country: r.country,
      name: r.name,
      code: r.code || '',
      isActive: Boolean(r.is_active),
    }));
  }

  async listCities(includeInactive = false): Promise<CityRecord[]> {
    const [cityRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.*, s.name AS state_name, s.country
       FROM cities c JOIN states s ON s.id = c.state_id
       ${includeInactive ? '' : 'WHERE c.is_active = 1'}
       ORDER BY c.launch_order ASC, c.name ASC`
    );
    const [areaRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT sa.* FROM service_areas sa ${includeInactive ? '' : 'WHERE sa.is_active = 1'} ORDER BY sa.name ASC`
    );
    const [pinRows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM pincodes WHERE is_active = 1');

    const pinsByArea = new Map<number, string[]>();
    for (const p of pinRows) {
      const aid = Number(p.service_area_id);
      const arr = pinsByArea.get(aid) || [];
      arr.push(String(p.code));
      pinsByArea.set(aid, arr);
    }

    return cityRows.map((c) => {
      const cid = Number(c.id);
      const areas: ServiceAreaRecord[] = areaRows
        .filter((a) => Number(a.city_id) === cid)
        .map((a) => ({
          id: Number(a.id),
          cityId: cid,
          name: a.name,
          slug: a.slug,
          isActive: Boolean(a.is_active),
          pincodes: pinsByArea.get(Number(a.id)) || [],
        }));
      return {
        id: cid,
        stateId: Number(c.state_id),
        stateName: c.state_name,
        country: c.country,
        name: c.name,
        slug: c.slug,
        isActive: Boolean(c.is_active),
        launchOrder: Number(c.launch_order),
        areas,
      };
    });
  }

  async upsertCity(admin: SafeUser, id: number | null, input: { stateId?: number; name: string; isActive: boolean; launchOrder?: number }): Promise<CityRecord> {
    const slug = slugify(input.name);
    if (id) {
      await this.pool.query('UPDATE cities SET name=?, slug=?, is_active=?, launch_order=COALESCE(?, launch_order) WHERE id=?', [
        input.name.trim(),
        slug,
        input.isActive ? 1 : 0,
        input.launchOrder ?? null,
        id,
      ]);
      await this.addLog(admin.id, admin.fullName, 'CITY_UPDATED', 'city', id, `${input.name} updated`);
      const list = await this.listCities(true);
      return list.find((c) => c.id === id)!;
    }
    const [res] = await this.pool.query<ResultSetHeader>(
      'INSERT INTO cities (state_id, name, slug, is_active, launch_order) VALUES (?, ?, ?, ?, ?)',
      [input.stateId || 1, input.name.trim(), slug, input.isActive ? 1 : 0, input.launchOrder ?? 100]
    );
    await this.pool.query(
      'INSERT IGNORE INTO city_services (city_id, service_id, is_available) SELECT ?, id, 1 FROM services WHERE is_active = 1',
      [res.insertId]
    );
    await this.pool.query(
      'INSERT IGNORE INTO city_service_pricing (city_id, service_id, starting_price, pricing_type, is_available) SELECT ?, id, base_price, pricing_type, 1 FROM services WHERE is_active = 1',
      [res.insertId]
    );
    await this.addLog(admin.id, admin.fullName, 'CITY_CREATED', 'city', res.insertId, `Added city ${input.name}`);
    const list = await this.listCities(true);
    return list.find((c) => c.id === res.insertId)!;
  }

  async addOrUpdateServiceArea(
    admin: SafeUser,
    cityId: number,
    areaId: number | null,
    input: { name: string; pincodes: string[]; isActive: boolean }
  ): Promise<ServiceAreaRecord> {
    const slug = slugify(input.name);
    let targetId = areaId;
    if (areaId) {
      await this.pool.query('UPDATE service_areas SET name=?, slug=?, is_active=? WHERE id=? AND city_id=?', [
        input.name.trim(),
        slug,
        input.isActive ? 1 : 0,
        areaId,
        cityId,
      ]);
    } else {
      const [res] = await this.pool.query<ResultSetHeader>(
        'INSERT INTO service_areas (city_id, name, slug, is_active) VALUES (?, ?, ?, ?)',
        [cityId, input.name.trim(), slug, input.isActive ? 1 : 0]
      );
      targetId = res.insertId;
    }
    const cleanPins = Array.from(new Set(input.pincodes.map((p) => p.trim()).filter((p) => /^\d{6}$/.test(p))));
    if (targetId && cleanPins.length > 0) {
      for (const pin of cleanPins) {
        await this.pool.query(
          'INSERT IGNORE INTO pincodes (city_id, service_area_id, code, is_active) VALUES (?, ?, ?, 1)',
          [cityId, targetId, pin]
        );
      }
    }
    await this.addLog(admin.id, admin.fullName, areaId ? 'AREA_UPDATED' : 'AREA_CREATED', 'service_area', targetId || null, input.name);
    return { id: targetId!, cityId, name: input.name.trim(), slug, isActive: input.isActive, pincodes: cleanPins };
  }

  async listCityAdmins(): Promise<CityAdminRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT ca.*, u.full_name, u.email, u.phone, c.name AS city_name
       FROM city_admins ca
       JOIN users u ON u.id = ca.user_id
       JOIN cities c ON c.id = ca.city_id
       ORDER BY ca.created_at DESC`
    );
    return rows.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      fullName: r.full_name,
      email: r.email,
      phone: r.phone,
      cityId: Number(r.city_id),
      cityName: r.city_name,
      permissions: {
        canApproveProviders: Boolean(r.can_approve_providers),
        canManagePricing: Boolean(r.can_manage_pricing),
        canManageComplaints: Boolean(r.can_manage_complaints),
      },
      isActive: Boolean(r.is_active),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createCityAdmin(
    superAdmin: SafeUser,
    input: { fullName: string; email: string; phone: string; password: string; cityId: number; permissions: CityAdminPermissions }
  ): Promise<CityAdminRecord> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can create City Admins.');
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [uRes] = await conn.query<ResultSetHeader>(
        "INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, 'city_admin', 1)",
        [input.fullName.trim(), input.email.trim().toLowerCase(), input.phone.trim(), passwordHash]
      );
      const [caRes] = await conn.query<ResultSetHeader>(
        'INSERT INTO city_admins (user_id, city_id, can_approve_providers, can_manage_pricing, can_manage_complaints, is_active, created_by) VALUES (?, ?, ?, ?, ?, 1, ?)',
        [
          uRes.insertId,
          input.cityId,
          input.permissions.canApproveProviders ? 1 : 0,
          input.permissions.canManagePricing ? 1 : 0,
          input.permissions.canManageComplaints ? 1 : 0,
          superAdmin.id,
        ]
      );
      await conn.commit();
      await this.addLog(superAdmin.id, superAdmin.fullName, 'CITY_ADMIN_CREATED', 'city_admin', caRes.insertId, input.fullName);
      const list = await this.listCityAdmins();
      return list.find((a) => a.id === caRes.insertId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async updateCityAdmin(
    superAdmin: SafeUser,
    id: number,
    patch: { cityId?: number; permissions?: CityAdminPermissions; isActive?: boolean }
  ): Promise<CityAdminRecord> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can update City Admins.');
    await this.pool.query(
      `UPDATE city_admins SET
        city_id = COALESCE(?, city_id),
        can_approve_providers = COALESCE(?, can_approve_providers),
        can_manage_pricing = COALESCE(?, can_manage_pricing),
        can_manage_complaints = COALESCE(?, can_manage_complaints),
        is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        patch.cityId ?? null,
        patch.permissions ? (patch.permissions.canApproveProviders ? 1 : 0) : null,
        patch.permissions ? (patch.permissions.canManagePricing ? 1 : 0) : null,
        patch.permissions ? (patch.permissions.canManageComplaints ? 1 : 0) : null,
        patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : null,
        id,
      ]
    );
    const list = await this.listCityAdmins();
    const rec = list.find((a) => a.id === id);
    if (!rec) throw new Error('City Admin not found.');
    if (patch.isActive !== undefined) {
      await this.pool.query('UPDATE users SET is_active = ? WHERE id = ?', [patch.isActive ? 1 : 0, rec.userId]);
    }
    return rec;
  }

  async deleteCityAdmin(superAdmin: SafeUser, id: number): Promise<boolean> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can remove City Admins.');
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT user_id FROM city_admins WHERE id = ?', [id]);
    if (!rows.length) return false;
    await this.pool.query('UPDATE users SET is_active = 0 WHERE id = ?', [rows[0].user_id]);
    await this.pool.query('DELETE FROM city_admins WHERE id = ?', [id]);
    await this.addLog(superAdmin.id, superAdmin.fullName, 'CITY_ADMIN_REMOVED', 'city_admin', id, 'Removed city admin');
    return true;
  }

  async listCityServicePricing(cityId?: number): Promise<CityServicePricingRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.id AS city_id, c.name AS city_name, s.id AS service_id, s.name AS service_name, s.category,
              COALESCE(csp.is_available, cs.is_available, 1) AS is_available,
              COALESCE(csp.starting_price, s.base_price) AS starting_price,
              COALESCE(csp.pricing_type, s.pricing_type) AS pricing_type
       FROM cities c
       CROSS JOIN services s
       LEFT JOIN city_service_pricing csp ON csp.city_id = c.id AND csp.service_id = s.id
       LEFT JOIN city_services cs ON cs.city_id = c.id AND cs.service_id = s.id
       ${cityId ? 'WHERE c.id = ?' : ''}
       ORDER BY c.launch_order ASC, s.sort_order ASC`,
      cityId ? [cityId] : []
    );
    return rows.map((r) => ({
      cityId: Number(r.city_id),
      cityName: r.city_name,
      serviceId: Number(r.service_id),
      serviceName: r.service_name,
      category: r.category,
      isAvailable: Boolean(Number(r.is_available)),
      startingPrice: Number(r.starting_price),
      pricingType: (r.pricing_type || 'fixed') as PricingType,
    }));
  }

  async upsertCityServicePricing(
    actor: SafeUser,
    input: { cityId: number; serviceId: number; isAvailable: boolean; startingPrice: number; pricingType: PricingType }
  ): Promise<CityServicePricingRecord> {
    if (actor.role === 'city_admin') {
      if (!actor.cityAdminProfile?.permissions.canManagePricing) {
        throw new Error('Forbidden: You are not authorized to edit city pricing.');
      }
      if (input.cityId !== actor.cityAdminProfile.cityId) {
        throw new Error('Forbidden: You can only edit pricing for your assigned city.');
      }
    } else if (actor.role !== 'admin') {
      throw new Error('Forbidden');
    }

    const availableFlag = input.isAvailable ? 1 : 0;
    const conn = await this.pool.getConnection();
    let cityName = `City ${input.cityId}`;
    let serviceName = `Service #${input.serviceId}`;
    try {
      await conn.beginTransaction();
      const [cityRows] = await conn.query<RowDataPacket[]>('SELECT id, name FROM cities WHERE id = ? LIMIT 1', [
        input.cityId,
      ]);
      const [svcRows] = await conn.query<RowDataPacket[]>('SELECT id, name FROM services WHERE id = ? LIMIT 1', [
        input.serviceId,
      ]);
      if (!cityRows.length || !svcRows.length) {
        throw new Error('City or service not found.');
      }
      cityName = String(cityRows[0].name);
      serviceName = String(svcRows[0].name);

      await conn.query(
        `INSERT INTO city_service_pricing (city_id, service_id, starting_price, pricing_type, is_available)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           starting_price = VALUES(starting_price),
           pricing_type = VALUES(pricing_type),
           is_available = VALUES(is_available)`,
        [input.cityId, input.serviceId, input.startingPrice, input.pricingType, availableFlag]
      );
      await conn.query(
        `INSERT INTO city_services (city_id, service_id, is_available)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE is_available = VALUES(is_available)`,
        [input.cityId, input.serviceId, availableFlag]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    await this.addLog(
      actor.id,
      actor.fullName,
      'CITY_PRICING_UPDATED',
      'city_service_pricing',
      input.serviceId,
      `${serviceName} in ${cityName}: ₹${input.startingPrice} (${input.isAvailable ? 'available' : 'unavailable'})`
    );
    const list = await this.listCityServicePricing(input.cityId);
    return list.find((r) => r.serviceId === input.serviceId)!;
  }

  async listServicesForLocation(cityId?: number | null): Promise<ServiceRecord[]> {
    const base = await this.listServices(false);
    if (!cityId) return base;
    const pricing = await this.listCityServicePricing(cityId);
    const pMap = new Map(pricing.map((p) => [p.serviceId, p]));
    return base.map((s) => {
      const info = pMap.get(s.id);
      return {
        ...s,
        cityPrice: info ? info.startingPrice : s.basePrice,
        pricingType: info ? info.pricingType : s.pricingType,
        isAvailableInCity: info ? info.isAvailable : true,
      };
    });
  }

  async listPublicProviders(filters: {
    cityId?: number;
    serviceAreaId?: number;
    serviceId?: number;
    category?: string;
    q?: string;
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    availableOnly?: boolean;
  }): Promise<PublicProviderCard[]> {
    const params: unknown[] = [];
    let where = "u.role = 'partner' AND u.is_active = 1 AND pp.approval_status = 'approved'";
    if (filters.availableOnly) where += " AND pp.availability_status = 'available'";
    if (filters.cityId) {
      where += ' AND pp.city_id = ?';
      params.push(filters.cityId);
    }
    if (filters.serviceAreaId) {
      where += " AND EXISTS (SELECT 1 FROM provider_service_areas psa WHERE psa.provider_id = u.id AND psa.service_area_id = ? AND psa.approval_status = 'approved')";
      params.push(filters.serviceAreaId);
    }
    if (filters.serviceId) {
      where += ' AND EXISTS (SELECT 1 FROM provider_services ps WHERE ps.provider_id = u.id AND ps.service_id = ? AND ps.is_active = 1)';
      params.push(filters.serviceId);
    }
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT u.id, u.full_name, pp.profile_photo_url, pp.primary_skill, pp.experience_years, pp.bio,
              pp.city_id, c.name AS city_name, pp.working_hours, pp.availability_status,
              COALESCE(rev.rating_avg, 0) AS rating_avg,
              COALESCE(rev.rating_count, 0) AS rating_count,
              (SELECT COUNT(*) FROM bookings b WHERE b.assigned_partner_id = u.id AND b.status = 'Completed') AS completed_jobs
       FROM users u
       JOIN partner_profiles pp ON pp.user_id = u.id
       LEFT JOIN cities c ON c.id = pp.city_id
       LEFT JOIN (
         SELECT r.partner_id,
                AVG(r.rating) AS rating_avg,
                COUNT(*) AS rating_count
         FROM reviews r
         INNER JOIN bookings rb ON rb.id = r.booking_id AND rb.status = 'Completed'
         WHERE r.partner_id IS NOT NULL AND r.rating BETWEEN 1 AND 5
         GROUP BY r.partner_id
       ) rev ON rev.partner_id = u.id
       WHERE ${where}
       ORDER BY rating_avg DESC, completed_jobs DESC`,
      params
    );

    const providerIds = rows.map((r) => Number(r.id));
    const approvedAreasByProvider = new Map<number, string[]>();
    if (providerIds.length > 0) {
      const [areaRows] = await this.pool.query<RowDataPacket[]>(
        `SELECT psa.provider_id, sa.name
         FROM provider_service_areas psa
         INNER JOIN service_areas sa ON sa.id = psa.service_area_id
         WHERE psa.provider_id IN (?) AND psa.approval_status = 'approved'
         ORDER BY sa.name ASC`,
        [providerIds]
      );
      for (const ar of areaRows) {
        const pid = Number(ar.provider_id);
        const list = approvedAreasByProvider.get(pid);
        if (list) {
          list.push(String(ar.name));
        } else {
          approvedAreasByProvider.set(pid, [String(ar.name)]);
        }
      }
    }

    return rows.map((r) => ({
      id: Number(r.id),
      fullName: r.full_name,
      profilePhotoUrl: r.profile_photo_url || null,
      primarySkill: r.primary_skill,
      experienceYears: Number(r.experience_years || 0),
      bio: r.bio || '',
      cityId: Number(r.city_id || 0),
      cityName: r.city_name || 'Assam',
      approvedAreaNames: approvedAreasByProvider.get(Number(r.id)) || [],
      serviceIds: [],
      serviceNames: [],
      startingPrice: 0,
      pricingType: 'fixed',
      workingHours: r.working_hours || '08:00 - 19:00',
      availabilityStatus: (r.availability_status || 'available') as ProviderAvailabilityStatus,
      ratingAvg: Number(Number(r.rating_avg || 0).toFixed(1)),
      ratingCount: Number(r.rating_count || 0),
      completedJobs: Number(r.completed_jobs || 0),
      isVerified: true,
    }));
  }

  async listCommissionRules(): Promise<CommissionRuleRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT r.*, c.name AS city_name, u.full_name AS provider_name
       FROM platform_commission_rules r
       LEFT JOIN cities c ON c.id = r.city_id
       LEFT JOIN users u ON u.id = r.provider_id
       ORDER BY r.id DESC`
    );
    return rows.map((r) => ({
      id: Number(r.id),
      scope: r.scope as CommissionScope,
      cityId: r.city_id ? Number(r.city_id) : null,
      cityName: r.city_name || null,
      category: r.category || null,
      providerId: r.provider_id ? Number(r.provider_id) : null,
      providerName: r.provider_name || null,
      platformPercent: Number(r.platform_percent),
      providerPercent: Number(r.provider_percent),
      label: r.label,
      isActive: Boolean(r.is_active),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async upsertCommissionRule(
    superAdmin: SafeUser,
    id: number | null,
    input: {
      scope: CommissionScope;
      cityId?: number | null;
      category?: string | null;
      providerId?: number | null;
      platformPercent: number;
      label: string;
      isActive: boolean;
    }
  ): Promise<CommissionRuleRecord> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can configure commission rules.');
    const platformPercent = Math.round(input.platformPercent * 100) / 100;
    const providerPercent = Math.round((100 - platformPercent) * 100) / 100;
    let targetId = id;
    if (id) {
      await this.pool.query(
        'UPDATE platform_commission_rules SET scope=?, city_id=?, category=?, provider_id=?, platform_percent=?, provider_percent=?, label=?, is_active=? WHERE id=?',
        [input.scope, input.cityId || null, input.category || null, input.providerId || null, platformPercent, providerPercent, input.label, input.isActive ? 1 : 0, id]
      );
    } else {
      const [res] = await this.pool.query<ResultSetHeader>(
        'INSERT INTO platform_commission_rules (scope, city_id, category, provider_id, platform_percent, provider_percent, label, is_active, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [input.scope, input.cityId || null, input.category || null, input.providerId || null, platformPercent, providerPercent, input.label, input.isActive ? 1 : 0, superAdmin.id]
      );
      targetId = res.insertId;
    }
    const list = await this.listCommissionRules();
    return list.find((r) => r.id === targetId)!;
  }

  async deleteCommissionRule(superAdmin: SafeUser, id: number): Promise<boolean> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can delete commission rules.');
    const [res] = await this.pool.query<ResultSetHeader>("DELETE FROM platform_commission_rules WHERE id = ? AND scope <> 'global'", [id]);
    return res.affectedRows > 0;
  }

  async listProviderEarnings(filter?: { providerId?: number; cityId?: number | null }): Promise<ProviderEarningRecord[]> {
    const conds: string[] = [];
    const params: unknown[] = [];
    if (filter?.providerId) {
      conds.push('e.provider_id = ?');
      params.push(filter.providerId);
    }
    if (filter?.cityId) {
      conds.push('e.city_id = ?');
      params.push(filter.cityId);
    }
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT e.*, b.booking_code, s.name AS service_name, u.full_name AS provider_name, c.name AS city_name
       FROM provider_earnings e
       JOIN bookings b ON b.id = e.booking_id
       JOIN services s ON s.id = b.service_id
       JOIN users u ON u.id = e.provider_id
       LEFT JOIN cities c ON c.id = e.city_id
       ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
       ORDER BY e.created_at DESC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      bookingId: Number(r.booking_id),
      bookingCode: r.booking_code,
      serviceName: r.service_name,
      providerId: Number(r.provider_id),
      providerName: r.provider_name,
      cityId: r.city_id ? Number(r.city_id) : null,
      cityName: r.city_name || null,
      grossAmount: Number(r.gross_amount),
      platformPercent: Number(r.platform_percent),
      platformCommission: Number(r.platform_commission),
      providerEarning: Number(r.provider_earning),
      commissionRuleDesc: r.commission_rule_desc,
      paymentStatus: r.payment_status,
      commissionStatus: r.commission_status,
      payoutId: r.payout_id ? Number(r.payout_id) : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async listProviderPayouts(filter?: { providerId?: number; cityId?: number | null }): Promise<ProviderPayoutRecord[]> {
    const conds: string[] = [];
    const params: unknown[] = [];
    if (filter?.providerId) {
      conds.push('p.provider_id = ?');
      params.push(filter.providerId);
    }
    if (filter?.cityId) {
      conds.push('p.city_id = ?');
      params.push(filter.cityId);
    }
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT p.*, u.full_name AS provider_name, c.name AS city_name, adm.full_name AS confirmed_by_name
       FROM provider_payouts p
       JOIN users u ON u.id = p.provider_id
       JOIN users adm ON adm.id = p.confirmed_by
       LEFT JOIN cities c ON c.id = p.city_id
       ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
       ORDER BY p.paid_at DESC`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      providerId: Number(r.provider_id),
      providerName: r.provider_name,
      cityId: r.city_id ? Number(r.city_id) : null,
      cityName: r.city_name || null,
      amount: Number(r.amount),
      paymentMethod: r.payment_method as PayoutMethod,
      paymentReference: r.payment_reference,
      confirmedByName: r.confirmed_by_name,
      notes: r.notes || '',
      paidAt: new Date(r.paid_at).toISOString(),
    }));
  }

  async recordProviderPayout(
    superAdmin: SafeUser,
    input: { providerId: number; earningIds: number[]; paymentMethod: PayoutMethod; paymentReference: string; notes: string }
  ): Promise<ProviderPayoutRecord> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can record provider payouts.');
    const ref = input.paymentReference.trim();
    if (ref.length < 4) throw new Error('A valid payment confirmation reference is required.');
    const uniqueIds = Array.from(new Set(input.earningIds));
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        "SELECT * FROM provider_earnings WHERE provider_id = ? AND id IN (?) AND payment_status = 'Pending' FOR UPDATE",
        [input.providerId, uniqueIds]
      );
      if (rows.length !== uniqueIds.length) {
        throw new Error('One or more selected earnings are unavailable, already paid, or belong to another provider.');
      }
      const amount = Math.round(rows.reduce((s, r) => s + Number(r.provider_earning), 0) * 100) / 100;
      const cityId = rows[0].city_id ? Number(rows[0].city_id) : null;
      const [res] = await conn.query<ResultSetHeader>(
        'INSERT INTO provider_payouts (provider_id, city_id, amount, payment_method, payment_reference, confirmed_by, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [input.providerId, cityId, amount, input.paymentMethod, ref, superAdmin.id, input.notes.trim()]
      );
      await conn.query(
        "UPDATE provider_earnings SET payment_status = 'Paid', commission_status = 'Settled', payout_id = ? WHERE id IN (?)",
        [res.insertId, rows.map((r) => r.id)]
      );
      await conn.query(
        "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'PROVIDER_PAYOUT_RECORDED', 'provider_payout', ?, ?)",
        [superAdmin.id, res.insertId, `Provider #${input.providerId}: ₹${amount} (Ref ${ref})`.slice(0, 360)]
      );
      await conn.commit();
      const list = await this.listProviderPayouts({ providerId: input.providerId });
      return list.find((p) => p.id === res.insertId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listServiceAreaRequests(cityId?: number | null): Promise<ServiceAreaRequestRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT * FROM service_area_requests ${cityId ? 'WHERE city_id = ?' : ''} ORDER BY created_at DESC`,
      cityId ? [cityId] : []
    );
    return rows.map((r) => ({
      id: Number(r.id),
      userId: r.user_id ? Number(r.user_id) : null,
      requesterName: r.requester_name,
      requesterPhone: r.requester_phone,
      cityId: r.city_id ? Number(r.city_id) : null,
      cityName: r.city_name,
      serviceAreaId: r.service_area_id ? Number(r.service_area_id) : null,
      areaName: r.area_name,
      serviceId: r.service_id ? Number(r.service_id) : null,
      serviceName: r.service_name,
      notes: r.notes || '',
      status: r.status as ServiceAreaRequestStatus,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createServiceAreaRequest(
    user: SafeUser | null,
    input: { requesterName: string; requesterPhone: string; cityId?: number | null; cityName: string; serviceAreaId?: number | null; areaName: string; serviceId?: number | null; serviceName: string; notes?: string }
  ): Promise<ServiceAreaRequestRecord> {
    const [res] = await this.pool.query<ResultSetHeader>(
      'INSERT INTO service_area_requests (user_id, requester_name, requester_phone, city_id, city_name, service_area_id, area_name, service_id, service_name, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [user?.id ?? null, input.requesterName.trim(), input.requesterPhone.trim(), input.cityId ?? null, input.cityName.trim(), input.serviceAreaId ?? null, input.areaName.trim(), input.serviceId ?? null, input.serviceName.trim(), (input.notes || '').trim()]
    );
    const list = await this.listServiceAreaRequests();
    return list.find((r) => r.id === res.insertId)!;
  }

  async updateServiceAreaRequestStatus(actor: SafeUser, id: number, status: ServiceAreaRequestStatus): Promise<ServiceAreaRequestRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM service_area_requests WHERE id = ? LIMIT 1 FOR UPDATE',
        [id]
      );
      if (!rows.length) throw new Error('Request not found.');
      const rowCityId = rows[0].city_id !== null && rows[0].city_id !== undefined ? Number(rows[0].city_id) : null;
      if (actor.role === 'city_admin') {
        const assignedCityId = actor.cityAdminProfile?.cityId ?? -1;
        if (rowCityId === null || rowCityId !== assignedCityId) {
          throw new Error('Forbidden: Area request belongs to another city.');
        }
      } else if (actor.role !== 'admin') {
        throw new Error('Forbidden');
      }
      await conn.query('UPDATE service_area_requests SET status = ? WHERE id = ?', [status, id]);
      await conn.query(
        "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'AREA_REQUEST_UPDATED', 'service_area_request', ?, ?)",
        [actor.id, id, status]
      );
      await conn.commit();
      const scoped = actor.role === 'city_admin' ? (actor.cityAdminProfile?.cityId ?? -1) : null;
      const list = await this.listServiceAreaRequests(scoped);
      const rec = list.find((r) => r.id === id);
      if (!rec) throw new Error('Request not found.');
      return rec;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async suggestProvidersForBooking(bookingId: number): Promise<ProviderSuggestion[]> {
    const [bRows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM bookings WHERE id = ?', [bookingId]);
    if (!bRows.length || !bRows[0].city_id) return [];
    const b = bRows[0];
    const providers = await this.listPublicProviders({
      cityId: Number(b.city_id),
      serviceAreaId: b.service_area_id ? Number(b.service_area_id) : undefined,
      serviceId: Number(b.service_id),
    });
    return providers.map((p) => ({
      providerId: p.id,
      fullName: p.fullName,
      primarySkill: p.primarySkill,
      ratingAvg: p.ratingAvg,
      completedJobs: p.completedJobs,
      availabilityStatus: p.availabilityStatus,
      workingHours: p.workingHours,
      approvedAreaNames: p.approvedAreaNames,
      customPrice: null,
      pricingType: 'fixed',
      matchScore: Math.round((p.availabilityStatus === 'available' ? 50 : 10) + p.ratingAvg * 8 + Math.min(p.completedJobs, 10)),
    }));
  }

  async getCityRevenueSummaries(scopedCityId?: number | null): Promise<CityRevenueSummary[]> {
    const isScoped = scopedCityId !== null && scopedCityId !== undefined;
    const cities = await this.listCities(false);
    const target = isScoped ? cities.filter((c) => c.id === scopedCityId) : cities;
    if (!target.length) return [];
    const [earnings, bookingRows, invoiceRows, providerRows, customerRows] = await Promise.all([
      this.listProviderEarnings({ cityId: scopedCityId }),
      this.pool.query<RowDataPacket[]>(
        isScoped
          ? 'SELECT city_id, COUNT(*) AS cnt, SUM(CASE WHEN status = \'Completed\' THEN 1 ELSE 0 END) AS completed_cnt FROM bookings WHERE city_id = ? GROUP BY city_id'
          : 'SELECT city_id, COUNT(*) AS cnt, SUM(CASE WHEN status = \'Completed\' THEN 1 ELSE 0 END) AS completed_cnt FROM bookings WHERE city_id IS NOT NULL GROUP BY city_id',
        isScoped ? [scopedCityId] : []
      ),
      this.pool.query<RowDataPacket[]>(
        isScoped
          ? `SELECT COALESCE(b.city_id, sp.city_id) AS city_id, COALESCE(SUM(i.total_amount),0) AS gross
             FROM invoices i
             LEFT JOIN bookings b ON b.id = i.booking_id
             LEFT JOIN subscriptions s ON s.id = i.subscription_id
             LEFT JOIN properties sp ON sp.id = s.property_id
             WHERE i.status = 'Paid' AND COALESCE(b.city_id, sp.city_id) = ?
             GROUP BY COALESCE(b.city_id, sp.city_id)`
          : `SELECT COALESCE(b.city_id, sp.city_id) AS city_id, COALESCE(SUM(i.total_amount),0) AS gross
             FROM invoices i
             LEFT JOIN bookings b ON b.id = i.booking_id
             LEFT JOIN subscriptions s ON s.id = i.subscription_id
             LEFT JOIN properties sp ON sp.id = s.property_id
             WHERE i.status = 'Paid' AND COALESCE(b.city_id, sp.city_id) IS NOT NULL
             GROUP BY COALESCE(b.city_id, sp.city_id)`,
        isScoped ? [scopedCityId] : []
      ),
      this.pool.query<RowDataPacket[]>(
        isScoped
          ? "SELECT pp.city_id, COUNT(*) AS cnt FROM partner_profiles pp INNER JOIN users u ON u.id = pp.user_id WHERE u.role = 'partner' AND pp.approval_status = 'approved' AND pp.city_id = ? GROUP BY pp.city_id"
          : "SELECT pp.city_id, COUNT(*) AS cnt FROM partner_profiles pp INNER JOIN users u ON u.id = pp.user_id WHERE u.role = 'partner' AND pp.approval_status = 'approved' AND pp.city_id IS NOT NULL GROUP BY pp.city_id",
        isScoped ? [scopedCityId] : []
      ),
      this.pool.query<RowDataPacket[]>(
        isScoped
          ? `SELECT city_id, COUNT(DISTINCT customer_id) AS cnt FROM (
               SELECT city_id, customer_id FROM properties WHERE city_id = ?
               UNION
               SELECT city_id, customer_id FROM bookings WHERE city_id = ?
             ) t GROUP BY city_id`
          : `SELECT city_id, COUNT(DISTINCT customer_id) AS cnt FROM (
               SELECT city_id, customer_id FROM properties WHERE city_id IS NOT NULL
               UNION
               SELECT city_id, customer_id FROM bookings WHERE city_id IS NOT NULL
             ) t GROUP BY city_id`,
        isScoped ? [scopedCityId, scopedCityId] : []
      ),
    ]);
    const bkMap = new Map(bookingRows[0].map((r) => [Number(r.city_id), { cnt: Number(r.cnt), completed: Number(r.completed_cnt || 0) }]));
    const revMap = new Map(invoiceRows[0].map((r) => [Number(r.city_id), Number(r.gross || 0)]));
    const provMap = new Map(providerRows[0].map((r) => [Number(r.city_id), Number(r.cnt || 0)]));
    const custMap = new Map(customerRows[0].map((r) => [Number(r.city_id), Number(r.cnt || 0)]));
    return target.map((city) => {
      const cityEarnings = earnings.filter((e) => e.cityId === city.id);
      const bkInfo = bkMap.get(city.id);
      return {
        cityId: city.id,
        cityName: city.name,
        bookingsCount: bkInfo?.cnt || 0,
        completedBookings: bkInfo?.completed ?? cityEarnings.length,
        grossRevenue: revMap.get(city.id) || 0,
        platformCommission: Math.round(cityEarnings.reduce((s, e) => s + e.platformCommission, 0) * 100) / 100,
        providerEarnings: Math.round(cityEarnings.reduce((s, e) => s + e.providerEarning, 0) * 100) / 100,
        activeProviders: provMap.get(city.id) || 0,
        activeCustomers: custMap.get(city.id) || 0,
      };
    });
  }

  async updateProviderMarketplaceSettings(
    partnerId: number,
    input: {
      services?: { serviceId: number; customPrice: number | null; pricingType: PricingType; isActive: boolean }[];
      serviceAreaIds?: number[];
      availabilityStatus?: ProviderAvailabilityStatus;
      workingHours?: string;
      availabilitySlots?: ProviderAvailabilitySlot[];
    }
  ): Promise<SafeUser | null> {
    if (input.availabilityStatus) {
      await this.pool.query('UPDATE partner_profiles SET availability_status = ? WHERE user_id = ?', [input.availabilityStatus, partnerId]);
    }
    if (input.workingHours) {
      await this.pool.query('UPDATE partner_profiles SET working_hours = ? WHERE user_id = ?', [input.workingHours, partnerId]);
    }
    if (input.services) {
      for (const s of input.services) {
        await this.pool.query(
          'INSERT INTO provider_services (provider_id, service_id, custom_price, pricing_type, is_active) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE custom_price=VALUES(custom_price), pricing_type=VALUES(pricing_type), is_active=VALUES(is_active)',
          [partnerId, s.serviceId, s.customPrice, s.pricingType, s.isActive ? 1 : 0]
        );
      }
    }
    if (input.serviceAreaIds) {
      const [ppRows] = await this.pool.query<RowDataPacket[]>(
        'SELECT city_id FROM partner_profiles WHERE user_id = ? LIMIT 1',
        [partnerId]
      );
      const partnerCityId = ppRows[0]?.city_id !== null && ppRows[0]?.city_id !== undefined ? Number(ppRows[0].city_id) : null;
      if (partnerCityId && input.serviceAreaIds.length > 0) {
        const uniqueAreaIds = Array.from(new Set(input.serviceAreaIds));
        const [validAreas] = await this.pool.query<RowDataPacket[]>(
          'SELECT id, name FROM service_areas WHERE id IN (?) AND city_id = ?',
          [uniqueAreaIds, partnerCityId]
        );
        if (validAreas.length !== uniqueAreaIds.length) {
          throw new Error('One or more selected service areas do not belong to your assigned city.');
        }
        const [existing] = await this.pool.query<RowDataPacket[]>(
          'SELECT service_area_id, approval_status FROM provider_service_areas WHERE provider_id = ? AND city_id = ?',
          [partnerId, partnerCityId]
        );
        const existingMap = new Map(existing.map((r) => [Number(r.service_area_id), String(r.approval_status)]));
        await this.pool.query('DELETE FROM provider_service_areas WHERE provider_id = ? AND city_id = ?', [partnerId, partnerCityId]);
        for (const areaId of uniqueAreaIds) {
          const prevStatus = existingMap.get(areaId);
          const nextStatus = prevStatus === 'approved' ? 'approved' : 'pending';
          await this.pool.query(
            'INSERT INTO provider_service_areas (provider_id, city_id, service_area_id, approval_status) VALUES (?, ?, ?, ?)',
            [partnerId, partnerCityId, areaId, nextStatus]
          );
        }
        await this.pool.query('UPDATE partner_profiles SET service_area = ? WHERE user_id = ?', [
          validAreas.map((a) => String(a.name)).join(', ').slice(0, 180),
          partnerId,
        ]);
      }
    }
    if (input.availabilitySlots) {
      for (const sl of input.availabilitySlots) {
        await this.pool.query(
          'INSERT INTO provider_availability (provider_id, day_of_week, start_time, end_time, is_available) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE start_time=VALUES(start_time), end_time=VALUES(end_time), is_available=VALUES(is_available)',
          [partnerId, sl.dayOfWeek, sl.startTime, sl.endTime, sl.isAvailable ? 1 : 0]
        );
      }
    }
    return this.getUserById(partnerId);
  }

  async assignLegacyLocation(
    superAdmin: SafeUser,
    entityType: 'property' | 'booking' | 'partner',
    entityId: number,
    cityId: number,
    serviceAreaId: number | null
  ): Promise<void> {
    if (superAdmin.role !== 'admin') throw new Error('Only Super Admin can update legacy location assignments.');
    if (entityType === 'property') {
      await this.pool.query('UPDATE properties SET city_id = ?, service_area_id = ?, needs_location_review = 0 WHERE id = ?', [cityId, serviceAreaId, entityId]);
    } else if (entityType === 'booking') {
      await this.pool.query('UPDATE bookings SET city_id = ?, service_area_id = ?, needs_location_review = 0 WHERE id = ?', [cityId, serviceAreaId, entityId]);
    } else {
      await this.pool.query('UPDATE partner_profiles SET city_id = ?, needs_location_review = 0 WHERE user_id = ?', [cityId, entityId]);
    }
    await this.addLog(superAdmin.id, superAdmin.fullName, 'LEGACY_LOCATION_ASSIGNED', entityType, entityId, `City ${cityId}`);
  }

  async resolveCommissionForBooking(providerId: number, cityId: number | null, category: string) {
    const rules = await this.listCommissionRules();
    return resolveCommissionRule(rules, { providerId, cityId, category });
  }

  async checkUploadAccess(user: SafeUser, uploadUrl: string): Promise<'allow' | 'deny' | 'unlinked'> {
    if (user.role === 'admin') return 'allow';

    const cityAdminCityId =
      user.role === 'city_admin' ? (user.cityAdminProfile?.cityId ?? null) : null;
    const partnerLookupId = user.role === 'partner' ? user.id : -1;
    let found = false;

    const isAllowedCity = (cityIdVal: unknown): boolean =>
      user.role === 'city_admin' &&
      cityAdminCityId !== null &&
      cityIdVal !== null &&
      cityIdVal !== undefined &&
      Number(cityIdVal) === cityAdminCityId;

    // 1. Property photos
    const [propRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT p.id, p.customer_id, p.city_id,
              EXISTS (SELECT 1 FROM bookings b WHERE b.property_id = p.id AND b.assigned_partner_id = ?) AS is_assigned_partner
       FROM properties p
       WHERE p.photo_url = ?`,
      [partnerLookupId, uploadUrl]
    );
    if (propRows.length > 0) {
      found = true;
      for (const r of propRows) {
        if (user.role === 'customer' && Number(r.customer_id) === user.id) return 'allow';
        if (user.role === 'partner' && Boolean(r.is_assigned_partner)) return 'allow';
        if (isAllowedCity(r.city_id)) return 'allow';
      }
    }

    // 2. Inspection report photos
    const [inspRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT ip.id, p.customer_id, p.city_id, ir.inspector_id,
              b.assigned_partner_id AS booking_partner_id,
              EXISTS (SELECT 1 FROM bookings pb WHERE pb.property_id = p.id AND pb.assigned_partner_id = ?) AS is_property_partner
       FROM inspection_photos ip
       INNER JOIN inspection_reports ir ON ir.id = ip.report_id
       INNER JOIN properties p ON p.id = ir.property_id
       LEFT JOIN bookings b ON b.id = ir.booking_id
       WHERE ip.photo_url = ?`,
      [partnerLookupId, uploadUrl]
    );
    if (inspRows.length > 0) {
      found = true;
      for (const r of inspRows) {
        if (user.role === 'customer' && Number(r.customer_id) === user.id) return 'allow';
        if (
          user.role === 'partner' &&
          (Number(r.inspector_id) === user.id ||
            (r.booking_partner_id !== null && Number(r.booking_partner_id) === user.id) ||
            Boolean(r.is_property_partner))
        ) {
          return 'allow';
        }
        if (isAllowedCity(r.city_id)) return 'allow';
      }
    }

    // 3. Booking before/after photos
    const [bookingRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT b.id, b.customer_id, b.assigned_partner_id, b.city_id
       FROM bookings b
       WHERE b.before_photo_url = ? OR b.after_photo_url = ?`,
      [uploadUrl, uploadUrl]
    );
    if (bookingRows.length > 0) {
      found = true;
      for (const r of bookingRows) {
        if (user.role === 'customer' && Number(r.customer_id) === user.id) return 'allow';
        if (user.role === 'partner' && r.assigned_partner_id !== null && Number(r.assigned_partner_id) === user.id) {
          return 'allow';
        }
        if (isAllowedCity(r.city_id)) return 'allow';
      }
    }

    // 4. Partner profile photos
    const [partnerRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT pp.user_id, pp.city_id, pp.approval_status
       FROM partner_profiles pp
       WHERE pp.profile_photo_url = ?`,
      [uploadUrl]
    );
    if (partnerRows.length > 0) {
      found = true;
      for (const r of partnerRows) {
        if (Number(r.user_id) === user.id) return 'allow';
        if (String(r.approval_status) === 'approved') return 'allow';
        if (isAllowedCity(r.city_id)) return 'allow';
      }
    }

    // 5. Public catalog service images (for authenticated users)
    const [serviceRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT id FROM services WHERE image_url = ? LIMIT 1`,
      [uploadUrl]
    );
    if (serviceRows.length > 0) {
      return 'allow';
    }

    return found ? 'deny' : 'unlinked';
  }
}
