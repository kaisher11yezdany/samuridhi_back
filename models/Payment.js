const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  paymentId:          { type: String, unique: true },
  // Razorpay identifiers
  razorpayOrderId:    { type: String },
  razorpayPaymentId:  { type: String },
  razorpaySignature:  { type: String },
  razorpayLinkId:     { type: String },
  paymentLinkUrl:     { type: String },
  // What this payment is for
  module:    { type: String, enum: ['amc', 'spareparts', 'installation', 'other'], required: true },
  moduleId:  { type: mongoose.Schema.Types.ObjectId },
  // Customer & amount
  customer:     { type: String, required: true },
  customerEmail:{ type: String },
  customerPhone:{ type: String },
  amount:       { type: Number, required: true }, // in rupees (we convert to paise for Razorpay)
  currency:     { type: String, default: 'INR' },
  description:  { type: String },
  // Status
  status: { type: String, enum: ['created','link_sent','paid','failed','expired','refunded'], default: 'created' },
  paidAt: { type: Date },
  method: { type: String }, // card | upi | netbanking | wallet
  // Invoice
  invoiceNumber: { type: String },
  notes:         { type: String },
}, { timestamps: true });

paymentSchema.pre('save', async function(next) {
  if (!this.paymentId) {
    const count = await mongoose.model('Payment').countDocuments();
    this.paymentId = `PAY-${String(count + 1).padStart(4, '0')}`;
  }
  next();
});

module.exports = mongoose.model('Payment', paymentSchema);
