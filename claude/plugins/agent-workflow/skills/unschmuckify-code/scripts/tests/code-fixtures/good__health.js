const express = require('express');
const { pool } = require('./db');

const app = express();
app.get('/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.sendStatus(200);
});
app.listen(8080);
