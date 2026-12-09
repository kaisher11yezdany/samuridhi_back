const mongoose = require('mongoose');

const confirmationSchema = new mongoose.Schema({
  role:        { type: String },
  name:        { type: String },
  remarks:     { type: String },
  confirmedAt: { type: Date, default: Date.now },
}, { _id: false });

const approvalSchema = new mongoose.Schema({
  approvalId:   { type: String, unique: true },
  type:         { type: String, enum: ['Purchase Order','Leave Request','Expense Claim','Contract Change','Customer Discount','Other'], required: true },
  reference:    { type: String },
  description:  { type: String },
  requestedBy:  { type: String },
  requestedByRole: { type: String },
  priority:     { type: String, enum: ['LOW','MEDIUM','HIGH','CRITICAL'], default: 'MEDIUM' },

  // Role confirmations — any non-admin role adds their sign-off here
  confirmations: [confirmationSchema],

  // Admin decision — the final authority
  adminStatus:   { type: String, enum: ['Pending','Approved','Rejected'], default: 'Pending' },
  adminRemarks:  { type: String },
  adminApprovedBy: { type: String },
  adminApprovedAt: { type: Date },

  // Derived overall status
  // Pending → no confirmations, admin not yet acted
  // Role Confirmed → at least one role confirmation exists, admin not yet acted
  // Approved → admin approved
  // Rejected → admin rejected
  status: { type: String, enum: ['Pending','Role Confirmed','Approved','Rejected'], default: 'Pending' },
}, { timestamps: true });

module.exports = mongoose.model('Approval', approvalSchema);
