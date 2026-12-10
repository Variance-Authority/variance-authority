// The parents' snapshots, read from copies whose header names the link Jest 30 expects.
const { dirname, basename, join, sep } = require('node:path');
module.exports = {
  resolveSnapshotPath: (test, ext) => join(dirname(test), '..', '..', 'snapshots', dirname(dirname(test)).split(sep).pop(), basename(test) + ext),
  resolveTestPath: (snap, ext) => join(dirname(snap), '..', '..', basename(dirname(snap)), '__tests__', basename(snap).slice(0, -ext.length)),
  testPathForConsistencyCheck: join(sep, 'runs', 'I1', '__tests__', 'base.js'),
};
