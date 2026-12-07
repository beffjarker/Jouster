const express = require('express');
const { body, param, validationResult } = require('express-validator');

const router = express.Router();

// Helper function to handle validation errors
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Validate voice command input
router.post('/command', [
  body('text')
    .trim()
    .notEmpty().withMessage('Text cannot be empty')
    .isLength({ max: 500 }).withMessage('Text must not exceed 500 characters'),
  param('id')
    .optional()
    .isAlphanumeric().withMessage('ID must contain only alphanumeric characters'),
  handleValidationErrors
], (req, res) => {
  // Process voice command logic here
  console.log('Processing voice command:', req.body.text);
  res.json({ status: 'success', message: 'Command processed' });
});

// Validate voice transcription input
router.post('/transcribe', [
  body('audioData')
    .optional()
    .isBase64().withMessage('Audio data must be valid base64 string'),
  body('format')
    .optional()
    .isIn(['wav', 'mp3', 'flac']).withMessage('Unsupported audio format'),
  handleValidationErrors
], (req, res) => {
  // Process transcription logic here
  console.log('Transcribing audio:', req.body.format);
  res.json({ status: 'success', message: 'Transcription completed' });
});

// Validate voice synthesis input
router.post('/synthesize', [
  body('text')
    .trim()
    .notEmpty().withMessage('Text cannot be empty')
    .isLength({ max: 1000 }).withMessage('Text must not exceed 1000 characters'),
  body('voiceId')
    .optional()
    .isAlphanumeric().withMessage('Voice ID must contain only alphanumeric characters'),
  handleValidationErrors
], (req, res) => {
  // Process synthesis logic here
  console.log('Synthesizing voice:', req.body.text);
  res.json({ status: 'success', message: 'Synthesis completed' });
});

module.exports = router;
