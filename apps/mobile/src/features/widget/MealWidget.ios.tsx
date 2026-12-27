import { Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, containerBackground, fixedSize, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, shapes, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import { EMPTY_ENTRY, type WidgetEntry } from './entries';

const MealWidget = (props: WidgetEntry, environment: WidgetEnvironment) => {
  'widget';
  // The widget runs on its own, so it cannot read the theme. These are its yolk field, ink and surface tokens.
  const dark = environment.colorScheme === 'dark';
  const ink = dark ? '#F8F3FB' : '#2A1533';
  const small = environment.widgetFamily === 'systemSmall';
  return (
    <VStack alignment="leading" spacing={0} modifiers={[containerBackground(dark ? '#663C0E' : '#FFC933', 'widget'), widgetURL(props.url)]}>
      <Text modifiers={[font({ size: 13, weight: 'semibold', design: 'rounded' }), foregroundStyle(ink), lineLimit(1), padding({ leading: 4 })]}>{props.caloriesLabel}</Text>
      <Text modifiers={[font({ size: small ? 32 : 38, weight: 'heavy', design: 'rounded' }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.5), padding({ leading: 4 })]}>
        {props.calories}
      </Text>
      <Spacer minLength={4} />
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={[padding({ horizontal: 10, vertical: 8 }), frame({ maxWidth: Infinity, alignment: 'leading' }), background(dark ? '#2B1B34' : '#FFFFFF', shapes.roundedRectangle({ cornerRadius: 14 }))]}>
        <Text modifiers={[font({ size: 11, weight: 'semibold', design: 'rounded' }), foregroundStyle(dark ? '#C3B3CD' : '#5D4B68'), lineLimit(1), minimumScaleFactor(0.7)]}>{props.mealWhen}</Text>
        <Text modifiers={[font({ size: small ? 13 : 16, weight: 'bold', design: 'rounded' }), foregroundStyle(ink), lineLimit(small ? 2 : 1), fixedSize({ horizontal: false, vertical: true })]}>{props.mealName}</Text>
      </VStack>
    </VStack>
  );
};

const widget = createWidget('MealWidget', MealWidget, EMPTY_ENTRY);

export function updateMealWidget(entries: WidgetEntry[]): void {
  widget.updateTimeline(entries.map((e) => ({ date: new Date(e.at), props: e })));
}
