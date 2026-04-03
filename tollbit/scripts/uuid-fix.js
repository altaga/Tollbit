// uuid-fix.js
const crypto = require('crypto');

const v1 = () => crypto.randomUUID();
const v4 = () => crypto.randomUUID();
const v5 = () => crypto.randomUUID();
const v6 = () => crypto.randomUUID();
const v7 = () => crypto.randomUUID();

const uuid = {
  v1,
  v4,
  v5,
  v6,
  v7
};

// Exportación blindada para Metro/Babel
module.exports = uuid;
module.exports.v1 = v1;
module.exports.v4 = v4;
module.exports.v5 = v5;
module.exports.v6 = v6;
module.exports.v7 = v7;
module.exports.default = uuid;
module.exports.__esModule = true;