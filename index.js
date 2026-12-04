const express = require('express');
const backend = require('./server/server');
const app = express();

app.use(backend);

module.exports = app;
