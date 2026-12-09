const express = require('express');
const backend = require('./server/server');
const app = express();

app.use(backend);

if (require.main === module) {
    const PORT = Number(process.env.PORT) || 3000;

    app.listen(PORT, () => {
        console.log(`ChickConnect running at http://localhost:${PORT}`);
    });
}

module.exports = app;