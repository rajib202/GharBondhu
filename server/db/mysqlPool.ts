import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';
import type {
  AdminActivityLogRecord,
  AdminOverviewStats,
  BookingRecord,
  BookingStatus,
  ComplaintRecord,
  ComplaintStatus,
  InspectionCondition,
  InspectionReportRecord,
  InvoiceRecord,
  NotificationRecord,
  PartnerApprovalStatus,
  PartnerCommissionRecord,
  PaymentMethod,
  PropertyRecord,
  SafeUser,
  ServiceRecord,
  SubscriptionPlanRecord,
  SubscriptionRecord,
  SubscriptionStatus,
  UserRole,
} from '../../src/shared/types.ts';
import { ADMIN_ENV, BCRYPT_ROUNDS, MYSQL_CONFIG, formatDateOnly } from '../config.ts';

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
    if (row.role === 'partner' && row.pp_skill) {
      user.partnerProfile = {
        primarySkill: row.pp_skill,
        experienceYears: Number(row.pp_exp || 0),
        serviceArea: row.pp_area || 'Dibrugarh Town',
        idProofType: row.pp_id_type || '',
        idProofLast4: row.pp_id_last4 || '',
        approvalStatus: row.pp_status || 'pending',
        verifiedAt: row.pp_verified_at ? new Date(row.pp_verified_at).toISOString() : null,
        commissionRate: Number(row.pp_commission ?? 18),
        bio: row.pp_bio || '',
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
           pp.verified_at AS pp_verified_at, pp.commission_rate AS pp_commission, pp.bio AS pp_bio
    FROM users u
    LEFT JOIN customer_profiles cp ON cp.user_id = u.id
    LEFT JOIN partner_profiles pp ON pp.user_id = u.id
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

  async getUserById(id: number): Promise<SafeUser | null> {
    const [rows] = await this.pool.query<UserRow[]>(
      `${this.userSelectSQL} WHERE u.id = ? LIMIT 1`,
      [id]
    );
    return rows.length ? this.mapUser(rows[0]) : null;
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
        [res.insertId, 'Welcome to GharSathi', 'Add your first property in Dibrugarh to schedule inspections or home services.']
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
         VALUES (?, ?, ?, ?, ?, ?, 'pending', 18.00, ?)`,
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

  async listUsersByRole(role: UserRole): Promise<SafeUser[]> {
    const [rows] = await this.pool.query<UserRow[]>(
      `${this.userSelectSQL} WHERE u.role = ? ORDER BY u.created_at DESC`,
      [role]
    );
    return rows.map((r) => this.mapUser(r));
  }

  async updatePartnerApproval(
    admin: SafeUser,
    partnerId: number,
    status: PartnerApprovalStatus,
    commissionRate?: number
  ): Promise<SafeUser | null> {
    await this.pool.query(
      `UPDATE partner_profiles SET
         approval_status = ?,
         verified_at = IF(? = 'approved', NOW(), verified_at),
         verified_by = IF(? = 'approved', ?, verified_by),
         commission_rate = COALESCE(?, commission_rate)
       WHERE user_id = ?`,
      [status, status, status, admin.id, commissionRate ?? null, partnerId]
    );
    await this.addNotification(
      partnerId,
      `Account ${status.charAt(0).toUpperCase() + status.slice(1)}`,
      status === 'approved'
        ? 'Your GharSathi partner profile is verified. You can now accept assigned jobs.'
        : `Your partner status was updated to ${status}.`
    );
    await this.addLog(admin.id, admin.fullName, 'PARTNER_STATUS_UPDATED', 'partner', partnerId, `Status → ${status}`);
    return this.getUserById(partnerId);
  }

  async addNotification(userId: number, title: string, message: string): Promise<void> {
    await this.pool.query('INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)', [
      userId,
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

  async listLogs(): Promise<AdminActivityLogRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT l.*, u.full_name AS admin_name FROM admin_activity_logs l
       INNER JOIN users u ON u.id = l.admin_id
       ORDER BY l.created_at DESC LIMIT 100`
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

  async listProperties(customerId?: number): Promise<PropertyRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      customerId
        ? `SELECT p.*, u.full_name AS customer_name FROM properties p INNER JOIN users u ON u.id = p.customer_id WHERE p.customer_id = ? ORDER BY p.created_at DESC`
        : `SELECT p.*, u.full_name AS customer_name FROM properties p INNER JOIN users u ON u.id = p.customer_id ORDER BY p.created_at DESC`,
      customerId ? [customerId] : []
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
      pincode: r.pincode,
      notes: r.notes || '',
      photoUrl: r.photo_url || null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createProperty(
    customer: SafeUser,
    input: Omit<PropertyRecord, 'id' | 'customerId' | 'customerName' | 'createdAt'>
  ): Promise<PropertyRecord> {
    const [res] = await this.pool.query<ResultSetHeader>(
      `INSERT INTO properties (customer_id, label, property_type, area_sqft, bedrooms, occupancy_status, address_line, locality, city, pincode, notes, photo_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [customer.id, input.label, input.propertyType, input.areaSqft, input.bedrooms, input.occupancyStatus, input.addressLine, input.locality, input.city, input.pincode, input.notes, input.photoUrl]
    );
    return { id: res.insertId, customerId: customer.id, customerName: customer.fullName, ...input, createdAt: new Date().toISOString() };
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

  async listBookings(filter: { customerId?: number; partnerId?: number }): Promise<BookingRecord[]> {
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
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT b.*, cu.full_name AS customer_name, cu.phone AS customer_phone,
              pu.full_name AS partner_name,
              p.label AS property_label, p.address_line AS property_address, p.locality AS property_locality,
              s.name AS service_name, s.category AS service_category
       FROM bookings b
       INNER JOIN users cu ON cu.id = b.customer_id
       INNER JOIN properties p ON p.id = b.property_id
       INNER JOIN services s ON s.id = b.service_id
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
        serviceId: Number(r.service_id),
        serviceName: r.service_name,
        serviceCategory: r.service_category,
        assignedPartnerId: r.assigned_partner_id ? Number(r.assigned_partner_id) : null,
        assignedPartnerName: r.partner_name || null,
        preferredDate: typeof r.preferred_date === 'string' ? r.preferred_date.slice(0, 10) : formatDateOnly(new Date(r.preferred_date)),
        preferredSlot: r.preferred_slot,
        status: r.status as BookingStatus,
        quotedAmount: Number(r.quoted_amount),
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
    input: { propertyId: number; serviceId: number; preferredDate: string; preferredSlot: string; customerNotes: string }
  ): Promise<BookingRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [props] = await conn.query<RowDataPacket[]>(
        'SELECT id, label FROM properties WHERE id = ? AND customer_id = ? LIMIT 1',
        [input.propertyId, customer.id]
      );
      if (!props.length) throw new Error('Selected property not found.');
      const [svcs] = await conn.query<RowDataPacket[]>(
        'SELECT id, name, base_price FROM services WHERE id = ? AND is_active = 1 LIMIT 1',
        [input.serviceId]
      );
      if (!svcs.length) throw new Error('Selected service is unavailable.');
      const code = `GS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const amount = Number(svcs[0].base_price);
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO bookings (booking_code, customer_id, property_id, service_id, preferred_date, preferred_slot, status, quoted_amount, customer_notes)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
        [code, customer.id, input.propertyId, input.serviceId, input.preferredDate, input.preferredSlot, amount, input.customerNotes]
      );
      await conn.query(
        "INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note) VALUES (?, NULL, 'Pending', ?, 'Booking submitted by customer')",
        [res.insertId, customer.id]
      );
      const invNum = `INV-${new Date().getFullYear()}-${String(res.insertId).padStart(4, '0')}`;
      await conn.query(
        `INSERT INTO invoices (invoice_number, customer_id, booking_id, description, subtotal, tax_amount, total_amount, status, due_date)
         VALUES (?, ?, ?, ?, ?, 0, ?, 'Unpaid', ?)`,
        [invNum, customer.id, res.insertId, `${svcs[0].name} — ${props[0].label} (${code})`, amount, amount, input.preferredDate]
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
      const [pRows] = await conn.query<RowDataPacket[]>(
        "SELECT u.id, u.full_name FROM users u INNER JOIN partner_profiles pp ON pp.user_id = u.id WHERE u.id = ? AND u.role = 'partner' AND pp.approval_status = 'approved' LIMIT 1",
        [partnerId]
      );
      if (!pRows.length) throw new Error('Only approved partners can be assigned.');
      const prev = bRows[0].status;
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
      await this.addNotification(partnerId, `New Job Assigned: ${bRows[0].booking_code}`, 'Open your Partner Dashboard to accept or decline.');
      await this.addNotification(Number(bRows[0].customer_id), `Partner Assigned`, `${pRows[0].full_name} has been assigned to ${bRows[0].booking_code}.`);
      await this.addLog(admin.id, admin.fullName, 'BOOKING_ASSIGNED', 'booking', bookingId, `Assigned to ${pRows[0].full_name}`);
      const list = await this.listBookings({});
      return list.find((b) => b.id === bookingId)!;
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
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM bookings WHERE id = ? LIMIT 1', [bookingId]);
      if (!rows.length) throw new Error('Booking not found.');
      const b = rows[0];
      if (actor.role === 'customer' && (Number(b.customer_id) !== actor.id || nextStatus !== 'Cancelled' || b.status === 'Completed')) {
        throw new Error('Forbidden');
      }
      if (actor.role === 'partner' && (Number(b.assigned_partner_id) !== actor.id || actor.partnerProfile?.approvalStatus !== 'approved')) {
        throw new Error('Forbidden');
      }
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
        [bookingId, b.status, nextStatus, actor.id, note || `Status changed to ${nextStatus}`]
      );
      if (actor.role === 'partner' && (nextStatus === 'Accepted' || nextStatus === 'Completed')) {
        await conn.query(
          'UPDATE booking_assignments SET assignment_status = ?, responded_at = COALESCE(responded_at, NOW()) WHERE booking_id = ? AND partner_id = ?',
          [nextStatus === 'Accepted' ? 'accepted' : 'completed', bookingId, actor.id]
        );
      }
      if (actor.role === 'admin') {
        await conn.query(
          "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'BOOKING_STATUS_CHANGED', 'booking', ?, ?)",
          [actor.id, bookingId, `${b.booking_code}: ${b.status} → ${nextStatus}`]
        );
      }
      if (nextStatus === 'Completed' && b.assigned_partner_id) {
        const [pp] = await conn.query<RowDataPacket[]>(
          'SELECT commission_rate FROM partner_profiles WHERE user_id = ? LIMIT 1',
          [b.assigned_partner_id]
        );
        const rate = Number(pp[0]?.commission_rate ?? 18);
        const gross = Number(b.quoted_amount);
        const fee = Math.round((gross * rate) / 100);
        await conn.query(
          `INSERT IGNORE INTO partner_commissions (partner_id, booking_id, gross_amount, commission_rate, platform_fee, partner_payout, payout_status)
           VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
          [b.assigned_partner_id, bookingId, gross, rate, fee, gross - fee]
        );
      }
      await conn.query(
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [Number(b.customer_id), `Booking ${b.booking_code}: ${nextStatus}`, (note || `Status updated to ${nextStatus}.`).slice(0, 360)]
      );
      await conn.commit();
      const list = await this.listBookings({});
      return list.find((x) => x.id === bookingId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async rejectPartnerJob(partner: SafeUser, bookingId: number, reason: string): Promise<BookingRecord> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM bookings WHERE id = ? AND assigned_partner_id = ? LIMIT 1',
        [bookingId, partner.id]
      );
      if (!rows.length) throw new Error('Assigned booking not found.');
      await conn.query("UPDATE bookings SET assigned_partner_id = NULL, status = 'Confirmed' WHERE id = ?", [bookingId]);
      await conn.query(
        "UPDATE booking_assignments SET assignment_status = 'rejected', rejection_reason = ?, responded_at = NOW() WHERE booking_id = ? AND partner_id = ?",
        [reason, bookingId, partner.id]
      );
      await conn.query(
        "INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note) VALUES (?, ?, 'Confirmed', ?, ?)",
        [bookingId, rows[0].status, partner.id, `Declined by partner: ${reason || 'Unavailable'}`]
      );
      await conn.commit();
      const list = await this.listBookings({});
      return list.find((x) => x.id === bookingId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listSubscriptions(customerId?: number): Promise<SubscriptionRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT s.*, u.full_name AS customer_name, p.label AS property_label, pl.name AS plan_name
       FROM subscriptions s
       INNER JOIN users u ON u.id = s.customer_id
       INNER JOIN properties p ON p.id = s.property_id
       INNER JOIN subscription_plans pl ON pl.id = s.plan_id
       ${customerId ? 'WHERE s.customer_id = ?' : ''}
       ORDER BY s.created_at DESC`,
      customerId ? [customerId] : []
    );
    return rows.map((r) => ({
      id: Number(r.id),
      customerId: Number(r.customer_id),
      customerName: r.customer_name,
      propertyId: Number(r.property_id),
      propertyLabel: r.property_label,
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
    await this.pool.query('UPDATE subscriptions SET status = ? WHERE id = ?', [status, id]);
    await this.addLog(admin.id, admin.fullName, 'SUBSCRIPTION_UPDATED', 'subscription', id, `Status → ${status}`);
    const list = await this.listSubscriptions();
    return list.find((s) => s.id === id) || null;
  }

  async listInspections(filter: { customerId?: number; inspectorId?: number }): Promise<InspectionReportRecord[]> {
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
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT ir.*, p.label AS property_label, p.locality AS property_locality, p.customer_id,
              cu.full_name AS customer_name, iu.full_name AS inspector_name
       FROM inspection_reports ir
       INNER JOIN properties p ON p.id = ir.property_id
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
        'SELECT id, customer_id, label FROM properties WHERE id = ? LIMIT 1',
        [input.propertyId]
      );
      if (!propRows.length) throw new Error('Property not found.');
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
        'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
        [
          Number(propRows[0].customer_id),
          'New Inspection Report Available',
          `${actor.fullName} published a ${input.overallCondition.toLowerCase()} report for ${propRows[0].label}.`,
        ]
      );
      if (actor.role === 'admin') {
        await conn.query(
          "INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, 'INSPECTION_CREATED', 'inspection_report', ?, ?)",
          [actor.id, res.insertId, `${propRows[0].label} (${input.overallCondition})`]
        );
      }
      await conn.commit();
      const list = await this.listInspections({});
      return list.find((x) => x.id === res.insertId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listInvoices(customerId?: number): Promise<InvoiceRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT i.*, u.full_name AS customer_name FROM invoices i
       INNER JOIN users u ON u.id = i.customer_id
       ${customerId ? 'WHERE i.customer_id = ?' : ''}
       ORDER BY i.created_at DESC`,
      customerId ? [customerId] : []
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
      const [invs] = await conn.query<RowDataPacket[]>('SELECT * FROM invoices WHERE id = ? FOR UPDATE', [invoiceId]);
      if (!invs.length) throw new Error('Invoice not found.');
      const [payRes] = await conn.query<ResultSetHeader>(
        'UPDATE payments SET verification_status = ?, verified_by = ?, verified_at = NOW(), notes = COALESCE(?, notes) WHERE id = ? AND invoice_id = ?',
        [approve ? 'Verified' : 'Rejected', admin.id, notes || null, paymentId, invoiceId]
      );
      if (payRes.affectedRows === 0) throw new Error('Payment record not found.');
      if (approve) {
        await conn.query("UPDATE invoices SET status = 'Paid', paid_at = NOW() WHERE id = ?", [invoiceId]);
        if (invs[0].subscription_id) {
          await conn.query("UPDATE subscriptions SET status = 'Active' WHERE id = ?", [invs[0].subscription_id]);
        }
        await conn.query(
          'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
          [Number(invs[0].customer_id), `Payment Verified: ${invs[0].invoice_number}`, `₹${invs[0].total_amount} verified. Thank you for choosing GharSathi.`]
        );
      } else {
        await conn.query("UPDATE invoices SET status = 'Unpaid' WHERE id = ?", [invoiceId]);
        await conn.query(
          'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
          [Number(invs[0].customer_id), `Payment Rejected: ${invs[0].invoice_number}`, notes || 'Please verify your UTR reference or contact WhatsApp support.']
        );
      }
      await conn.query(
        'INSERT INTO admin_activity_logs (admin_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
        [admin.id, approve ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED', 'invoice', invoiceId, `${invs[0].invoice_number} — ₹${invs[0].total_amount}`]
      );
      await conn.commit();
      const list = await this.listInvoices();
      return list.find((i) => i.id === invoiceId)!;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async listCommissions(partnerId?: number): Promise<PartnerCommissionRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT pc.*, u.full_name AS partner_name, b.booking_code, s.name AS service_name
       FROM partner_commissions pc
       INNER JOIN users u ON u.id = pc.partner_id
       INNER JOIN bookings b ON b.id = pc.booking_id
       INNER JOIN services s ON s.id = b.service_id
       ${partnerId ? 'WHERE pc.partner_id = ?' : ''}
       ORDER BY pc.created_at DESC`,
      partnerId ? [partnerId] : []
    );
    return rows.map((r) => ({
      id: Number(r.id),
      partnerId: Number(r.partner_id),
      partnerName: r.partner_name,
      bookingId: Number(r.booking_id),
      bookingCode: r.booking_code,
      serviceName: r.service_name,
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

  async listComplaints(customerId?: number): Promise<ComplaintRecord[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.*, u.full_name AS customer_name, b.booking_code
       FROM complaints c
       INNER JOIN users u ON u.id = c.customer_id
       LEFT JOIN bookings b ON b.id = c.booking_id
       ${customerId ? 'WHERE c.customer_id = ?' : ''}
       ORDER BY c.created_at DESC`,
      customerId ? [customerId] : []
    );
    return rows.map((r) => ({
      id: Number(r.id),
      customerId: Number(r.customer_id),
      customerName: r.customer_name,
      bookingId: r.booking_id ? Number(r.booking_id) : null,
      bookingCode: r.booking_code || null,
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
    if (input.bookingId) {
      const [bRows] = await this.pool.query<RowDataPacket[]>(
        'SELECT id FROM bookings WHERE id = ? AND customer_id = ? LIMIT 1',
        [input.bookingId, customer.id]
      );
      if (!bRows.length) throw new Error('Selected booking not found.');
      validBookingId = Number(bRows[0].id);
    }
    const [res] = await this.pool.query<ResultSetHeader>(
      "INSERT INTO complaints (customer_id, booking_id, subject, description, status) VALUES (?, ?, ?, ?, 'Open')",
      [customer.id, validBookingId, input.subject, input.description]
    );
    const list = await this.listComplaints(customer.id);
    return list.find((c) => c.id === res.insertId)!;
  }

  async resolveComplaint(admin: SafeUser, id: number, status: ComplaintStatus, adminResponse: string): Promise<ComplaintRecord | null> {
    await this.pool.query(
      "UPDATE complaints SET status = ?, admin_response = ?, resolved_at = IF(? IN ('Resolved','Closed'), NOW(), resolved_at) WHERE id = ?",
      [status, adminResponse, status, id]
    );
    await this.addLog(admin.id, admin.fullName, 'COMPLAINT_UPDATED', 'complaint', id, `Status → ${status}`);
    const list = await this.listComplaints();
    return list.find((c) => c.id === id) || null;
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

  async getOverviewStats(): Promise<AdminOverviewStats> {
    const [[cust]] = await this.pool.query<RowDataPacket[]>("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'");
    const [[prop]] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS c FROM properties');
    const [[bk]] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS c FROM bookings');
    const [[pbk]] = await this.pool.query<RowDataPacket[]>("SELECT COUNT(*) AS c FROM bookings WHERE status IN ('Pending','Confirmed')");
    const [[sub]] = await this.pool.query<RowDataPacket[]>("SELECT COUNT(*) AS c FROM subscriptions WHERE status = 'Active'");
    const [[rev]] = await this.pool.query<RowDataPacket[]>(
      "SELECT COALESCE(SUM(total_amount),0) AS s FROM invoices WHERE status = 'Paid' AND MONTH(COALESCE(paid_at, created_at)) = MONTH(NOW()) AND YEAR(COALESCE(paid_at, created_at)) = YEAR(NOW())"
    );
    const [[pp]] = await this.pool.query<RowDataPacket[]>("SELECT COUNT(*) AS c FROM partner_profiles WHERE approval_status = 'pending'");
    const [[oc]] = await this.pool.query<RowDataPacket[]>("SELECT COUNT(*) AS c FROM complaints WHERE status IN ('Open','In Review')");
    const [[pay]] = await this.pool.query<RowDataPacket[]>("SELECT COUNT(*) AS c FROM invoices WHERE status = 'Verification Pending'");
    return {
      totalCustomers: Number(cust.c),
      totalProperties: Number(prop.c),
      totalBookings: Number(bk.c),
      pendingBookings: Number(pbk.c),
      activeSubscriptions: Number(sub.c),
      monthlyRevenue: Number(rev.s),
      pendingPartnerApprovals: Number(pp.c),
      openComplaints: Number(oc.c),
      pendingPayments: Number(pay.c),
    };
  }
}
