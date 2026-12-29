// PM2 config for VPS without Docker:
//   npm run build && npm i -g pm2 && pm2 start ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [
    {
      name: 'tokencords',
      script: 'server.mjs',
      instances: 1,
      autorestart: true,
      env: { PORT: 4173, HOST: '0.0.0.0' },
    },
  ],
};
