/* ==========================================================================
   BACKEND/MODELS/COLLECTIONS.JS — ĐỊNH NGHĨA 13 MONGOOSE MODELS (vieclamviet_db)
   ========================================================================== */

const mongoose = require('mongoose');

function createDynamicModel(modelName, collectionName) {
  const schema = new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true }
    },
    {
      strict: false,
      versionKey: false,
      timestamps: true,
      collection: collectionName
    }
  );
  return mongoose.models[modelName] || mongoose.model(modelName, schema);
}

const MODELS = {
  categories: createDynamicModel('Category', 'categories'),
  locations: createDynamicModel('Location', 'locations'),
  perkTags: createDynamicModel('PerkTag', 'perk_tags'),
  bannedKeywords: createDynamicModel('BannedKeyword', 'banned_keywords'),
  rolePermissions: createDynamicModel('RolePermission', 'role_permissions'),
  users: createDynamicModel('User', 'users'),
  jobs: createDynamicModel('Job', 'jobs'),
  interviews: createDynamicModel('Interview', 'interviews'),
  companies: createDynamicModel('Company', 'companies'),
  reports: createDynamicModel('Report', 'reports'),
  notifications: createDynamicModel('Notification', 'notifications'),
  messages: createDynamicModel('Message', 'messages'),
  companyReviews: createDynamicModel('CompanyReview', 'company_reviews')
};

const COLLECTION_KEYS = Object.keys(MODELS);

module.exports = {
  MODELS,
  COLLECTION_KEYS
};
