const mongoose = require('mongoose');

const demoOtpSchema = new mongoose.Schema({
  sid: { type: String, required: true, unique: true },
  phone: { type: String, required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});

module.exports = mongoose.model('DemoOtp', demoOtpSchema);
