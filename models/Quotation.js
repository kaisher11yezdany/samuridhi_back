const mongoose = require('mongoose');

const lineItemSchema = new mongoose.Schema({
  description: { type: String, required: true },
  qty:         { type: Number, default: 1 },
  rate:        { type: Number, default: 0 },
  amount:      { type: Number, default: 0 },
}, { _id: false });

const quotationSchema = new mongoose.Schema({
  quotationId:       { type: String, unique: true },

  // Customer info
  customerName:      { type: String, required: true },
  customerEmail:     { type: String },
  customerPhone:     { type: String },
  customerAddress:   { type: String },
  customerId:        { type: String },

  // Project / site reference
  projectRef:        { type: String },
  site:              { type: String },

  // Line items
  items:             [lineItemSchema],

  // Totals
  subtotal:          { type: Number, default: 0 },
  discountPercent:   { type: Number, default: 0 },
  discountAmount:    { type: Number, default: 0 },
  taxPercent:        { type: Number, default: 18 },
  taxAmount:         { type: Number, default: 0 },
  total:             { type: Number, default: 0 },

  // Meta
  validUntil:        { type: String },
  notes:             { type: String },
  terms:             { type: String, default: 'Payment due within 30 days of invoice date.' },
  status:            { type: String, enum: ['Draft','Sent','Accepted','Rejected','Paid'], default: 'Draft' },
  createdBy:         { type: String },

  // Razorpay payment link
  paymentLinkId:     { type: String },
  paymentLinkUrl:    { type: String },
  paymentLinkStatus: { type: String },
}, { timestamps: true });

// Auto-generate quotationId
quotationSchema.pre('save', async function (next) {
  if (!this.quotationId) {
    const count = await mongoose.model('Quotation').countDocuments();
    this.quotationId = `QUO-${String(count + 1).padStart(4, '0')}`;
  }
  next();
});

module.exports = mongoose.model('Quotation', quotationSchema);
