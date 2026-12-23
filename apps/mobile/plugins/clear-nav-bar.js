const { withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

/**
 * Android's Back, Home and Recents bar: no gray sheet behind it, and dark buttons, because every page of Kadao is
 * light down there. React Native reads the first value when it draws the app edge to edge; Android reads the second.
 */
module.exports = (config) => withAndroidStyles(config, (c) => {
  const parent = AndroidConfig.Styles.getAppThemeGroup();
  const set = (name, value) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, { add: true, parent, name, value });
  };
  set('android:enforceNavigationBarContrast', 'false');
  set('android:windowLightNavigationBar', 'true');
  return c;
});
