import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerCloudApi } from './server/cloudApi.js';

const app = express();
const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const distDirectory = path.join(rootDirectory, 'dist');
const port = Number(process.env.PORT ?? 8080);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid PORT value: ${process.env.PORT}`);
}

app.use(express.json({ limit: '1mb' }));
registerCloudApi(app);
app.use('/api', (_request, response) => {
  response.status(404).json({ error: 'API route not found.' });
});
app.use(express.static(distDirectory, { dotfiles: 'allow' }));
app.use((request, response, next) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return next();
  }

  response.sendFile(path.join(distDirectory, 'index.html'), (error) => {
    if (error) {
      next(error);
    }
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Serving production build on port ${port}`);
});
