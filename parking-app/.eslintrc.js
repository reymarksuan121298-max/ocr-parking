module.exports = {
  root: true,
  extends: "@react-native",
  rules: {
    // Prettier (see .prettierrc.js) already owns string quoting, and this code
    // base is written with double quotes. The React Native preset's default
    // `quotes: single` rule produced ~1200 warnings here, which buried the real
    // problems in noise.
    quotes: "off",
  },
};
