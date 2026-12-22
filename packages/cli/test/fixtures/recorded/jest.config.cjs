const { withTestSelection } = require('@variance-authority/sense/jest');

/** The configuration a child run loads: it records the one suite its checkout declares. */
module.exports = withTestSelection({ transform: {} });
