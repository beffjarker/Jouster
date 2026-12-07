const express = require('express');
const router = express.Router();
const { z } = require('zod');

// Define schemas for validation
const voiceRequestSchema = z.object({
  name: z.string().min(1).max(50),
  message: z.string().min(1).max(1000)
});

const voiceResponseSchema = z.object({
  text: z.string().min(1).max(280)
});

// Middleware to validate input
function validateVoiceInput(req, res, next) {
  try {
    const data = voiceRequestSchema.parse(req.body);
    req.validatedData = data;
    return next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// Voice endpoint with validation
router.post('/voice', validateVoiceInput, (req, res) => {
  const { name, message } = req.validatedData;
  // Process voice request logic here
  console.log(`Processing voice request for ${name}: ${message}`);
  
  // Simulate response generation
  const responseData = {
    text: `Hello ${name}, you said: ${message}`
  };
  
  try {
    const validatedResponse = voiceResponseSchema.parse(responseData);
    res.json(validatedResponse);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid response format', details: error.errors });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Export router
module.exports = router;
