const app = require('./index');
const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
    console.log(`ChickConnect running at http://localhost:${PORT}`);
});
