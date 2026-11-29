// API entrypoint — starts the Express server on $PORT (4000 in ECS).
import app from './app.js';

const PORT = process.env.PORT ?? 4000;

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
