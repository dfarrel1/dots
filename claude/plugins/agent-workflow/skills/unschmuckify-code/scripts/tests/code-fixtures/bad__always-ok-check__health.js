const express = require('express');
const { pool } = require('./db');

const app = express();
app.get('/health', (req, res) => res.sendStatus(200));
app.get('/orders', async (req, res) => res.json((await pool.query('SELECT * FROM orders')).rows));
app.listen(8080);
