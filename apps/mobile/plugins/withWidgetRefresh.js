const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * expo-widgets redraws Android widgets only when the app runs. This asks Android to redraw them every 30 minutes (its
 * minimum), so a meal that has passed gives way to the next one. List it before expo-widgets, which writes the file.
 */
module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    (c) => {
      const file = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml/meal_widget_info.xml');
      const xml = fs.readFileSync(file, 'utf8');
      const next = xml.replace('android:updatePeriodMillis="0"', 'android:updatePeriodMillis="1800000"');
      if (next === xml) throw new Error('withWidgetRefresh: updatePeriodMillis not found in meal_widget_info.xml');
      fs.writeFileSync(file, next);
      return c;
    },
  ]);
