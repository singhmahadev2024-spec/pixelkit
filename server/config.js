'use strict';
const path = require('path');
const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(+v) ? +v : d);
module.exports = {
  port: num(env.PORT, 8080),
  dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, 'data')),
  wwwDir: path.resolve(env.WWW_DIR || path.join(__dirname, '..', 'www')),
  adminDir: path.join(__dirname, 'admin'),
  adminUser: env.ADMIN_USER || 'admin',
  adminPassword: env.ADMIN_PASSWORD || '',
  sessionSecret: env.SESSION_SECRET || '',
  uploadMaxMb: num(env.UPLOAD_MAX_MB, 25),
  uploadTtlHours: num(env.UPLOAD_TTL_HOURS, 1),      // files are deleted this many hours after upload
  eventRetentionDays: num(env.EVENT_RETENTION_DAYS, 0),
  trustProxy: env.TRUST_PROXY || '0',
  razorpaySecret: env.RAZORPAY_WEBHOOK_SECRET || '',
  siteName: env.SITE_NAME || 'Sutrapix',
  currency: env.CURRENCY || 'INR',
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, '')
};
