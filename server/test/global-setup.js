const { execSync } = require('child_process');
module.exports = async () => {
  require('./env.js');
  execSync('npx prisma migrate deploy', { stdio: 'ignore', env: process.env, cwd: __dirname + '/..' });
};
