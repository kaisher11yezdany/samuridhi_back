const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema({
  customerId:    { type: String, unique: true },

  // ── Section 1: Customer / Organisation Details ──────────────────────────
  companyName:            { type: String, required: true },
  customerType:           { type: String, enum: ['Residential','Commercial','Industrial','Government','Association','Other'], default: 'Commercial' },
  contactPerson:          { type: String },
  designation:            { type: String },
  phone:                  { type: String },
  whatsapp:               { type: String },
  email:                  { type: String },
  altContactPerson:       { type: String },
  altMobile:              { type: String },
  billingAddress:         { type: String },
  city:                   { type: String },
  state:                  { type: String },
  pinCode:                { type: String },
  country:                { type: String, default: 'India' },
  gstNumber:              { type: String },
  preferredCommunication: { type: String, enum: ['Email','WhatsApp','Phone','SMS'], default: 'Email' },
  preferredLanguage:      { type: String, default: 'English' },

  // ── Section 2: App Account & Access ─────────────────────────────────────
  appUserName:            { type: String },
  appUserMobile:          { type: String },
  appUserEmail:           { type: String },
  additionalUsers:        { type: String },
  preferredLoginMethod:   { type: String, enum: ['Email','Mobile OTP','Google'], default: 'Email' },
  notificationPreference: { type: String, enum: ['Push','SMS','Email','All'], default: 'All' },

  // ── Section 3: Building / Site Details ──────────────────────────────────
  buildingName:           { type: String },
  siteAddress:            { type: String },
  area:                   { type: String },
  cityPin:                { type: String },
  siteContactPerson:      { type: String },
  siteContactMobile:      { type: String },
  siteOperatingHours:     { type: String },
  siteAccessInstructions: { type: String },

  // ── Section 4: Submission Details ───────────────────────────────────────
  informationProvidedBy:  { type: String },
  submissionDate:         { type: String },
  authorisedRepresentative:{ type: String },
  additionalNotes:        { type: String },

  // ── Legacy / system ─────────────────────────────────────────────────────
  address:   { type: String },
  sites:     { type: Number, default: 0 },
  status:    { type: String, enum: ['Active','Pending','Inactive'], default: 'Active' },
}, { timestamps: true });

module.exports = mongoose.model('Customer', customerSchema);
