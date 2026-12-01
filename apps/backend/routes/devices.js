const express = require('express');
const router = express.Router();

// Mock data store - replace with actual DB query in production
let devices = [
  { id: 'dev_001', name: 'Desktop-Workstation', type: 'desktop', status: 'online' },
  { id: 'dev_002', name: 'Mobile-Phone', type: 'mobile', status: 'online' }
];

/**
 * GET /api/devices
 * Returns a list of all devices currently registered on the network.
 */
router.get('/', (req, res) => {
  // In production, this would query the database:
  // const devices = await db.query('SELECT * FROM devices WHERE active = true');
  
  res.json({
    success: true,
    count: devices.length,
    data: devices
  });
});

module.exports = router;