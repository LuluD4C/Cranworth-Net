// Vercel's Node.js runtime invokes this exported Express app directly per
// request - the app itself never calls .listen() when required this way
// (see the require.main === module guard at the bottom of server.js).
module.exports = require('../server.js');
