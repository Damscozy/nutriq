import { Column, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import { EMPTY_ENTRY, type WidgetEntry } from './entries';

/** Android has no widget timeline, so the widget gets every entry and picks the current one each time it is drawn. */
const MealWidget = (props: { entries: WidgetEntry[] }, environment: WidgetEnvironment) => {
  'widget';
  // The widget runs on its own, so it cannot read the theme. These are its yolk field, ink and surface tokens.
  const dark = environment.colorScheme === 'dark';
  const ink = dark ? '#F8F3FB' : '#2A1533';
  const now = Date.now();
  const e = props.entries.filter((x) => x.at <= now).pop() ?? props.entries[0]!;
  return (
    <Column modifiers={[fillMaxSize(), background(dark ? '#663C0E' : '#FFC933'), cornerRadius(24), paddingAll(14), openURL(e.url)]}>
      <Text color={ink} maxLines={1} style={{ fontSize: 13, fontWeight: '500' }}>
        {e.caloriesLabel}
      </Text>
      <Text color={ink} maxLines={1} style={{ fontSize: 30, fontWeight: 'bold' }}>
        {e.calories}
      </Text>
      <Spacer modifiers={[height(6)]} />
      <Column modifiers={[fillMaxWidth(), background(dark ? '#2B1B34' : '#FFFFFF'), cornerRadius(14), padding(12, 8, 12, 8)]}>
        <Text color={dark ? '#C3B3CD' : '#5D4B68'} maxLines={1} style={{ fontSize: 12, fontWeight: '500' }}>
          {e.mealWhen}
        </Text>
        <Text color={ink} maxLines={1} style={{ fontSize: 16, fontWeight: 'bold' }}>
          {e.mealName}
        </Text>
      </Column>
    </Column>
  );
};

const widget = createWidget('MealWidget', MealWidget, { entries: [EMPTY_ENTRY] });

export function updateMealWidget(entries: WidgetEntry[]): void {
  widget.updateSnapshot({ entries });
}
