const { initServer } = require('./src/server-main');

const PORT = process.env.PORT || 7860;

initServer().then(app => {
    app.listen(PORT, () => {
        console.log(`rebl-wrld running at http://localhost:${PORT}`);
    });
}).catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
});
