import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, containerBackground, fixedSize, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, resizable, shapes, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import { widgetArt } from '../di';
import { EMPTY_ENTRY, type WidgetEntry } from '../domain/usecases/entries';
import { EVERYDAY_LOOK, type WidgetLook } from './look';

type Props = WidgetEntry & WidgetLook & { rodoUri: string; mealUri: string };

const MealWidget = (props: Props, environment: WidgetEnvironment) => {
  'widget';
  // The widget runs on its own, so it cannot read the theme. These are its ink and surface tokens.
  const dark = environment.colorScheme === 'dark';
  const ink = dark ? props.inkDark : props.ink;
  const small = environment.widgetFamily === 'systemSmall';
  const rodo = small ? 50 : 74;
  return (
    <VStack alignment="leading" spacing={0} modifiers={[containerBackground(dark ? props.colorDark : props.color, 'widget'), widgetURL(props.url)]}>
      <HStack alignment="top" spacing={4}>
        <VStack alignment="leading" spacing={0} modifiers={[padding({ leading: 2 })]}>
          <Text modifiers={[font({ size: small ? 12 : 13, weight: 'semibold', design: 'rounded' }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.7)]}>{props.caloriesLabel}</Text>
          <Text modifiers={[font({ size: small ? 27 : 36, weight: 'heavy', design: 'rounded' }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.5)]}>{props.calories}</Text>
          {props.eaten !== undefined && !small ? <ProgressView value={props.eaten} modifiers={[tint(ink), background(ink + '33', shapes.capsule()), frame({ maxWidth: 150 })]} /> : null}
        </VStack>
        <Spacer minLength={0} />
        {props.rodoUri ? <Image uiImage={props.rodoUri} modifiers={[resizable(), frame({ width: rodo, height: rodo })]} /> : null}
      </HStack>
      <Spacer minLength={2} />
      <HStack spacing={8} modifiers={[padding({ horizontal: 10, vertical: 7 }), frame({ maxWidth: Infinity, alignment: 'leading' }), background(dark ? '#2B1B34' : '#FFFFFF', shapes.roundedRectangle({ cornerRadius: 14 }))]}>
        {props.mealUri && !small ? <Image uiImage={props.mealUri} modifiers={[resizable(), frame({ width: 36, height: 36 })]} /> : null}
        <VStack alignment="leading" spacing={1}>
          <Text modifiers={[font({ size: 11, weight: 'semibold', design: 'rounded' }), foregroundStyle(dark ? '#C3B3CD' : '#5D4B68'), lineLimit(1), minimumScaleFactor(0.7)]}>{props.mealWhen}</Text>
          <Text modifiers={[font({ size: small ? 13 : 15, weight: 'bold', design: 'rounded' }), foregroundStyle(dark ? '#F8F3FB' : '#2A1533'), lineLimit(small ? 2 : 1), fixedSize({ horizontal: false, vertical: true })]}>{props.mealName}</Text>
        </VStack>
      </HStack>
    </VStack>
  );
};

const widget = createWidget<Props>('MealWidget', MealWidget, { ...EMPTY_ENTRY, ...EVERYDAY_LOOK, rodoUri: '', mealUri: '' });

export async function updateMealWidget(entries: WidgetEntry[], look: WidgetLook): Promise<void> {
  const art = await widgetArt();
  widget.updateTimeline(entries.map((e) => ({ date: new Date(e.at), props: { ...e, ...look, rodoUri: art[look.rodo] ?? '', mealUri: art[e.mealArt] ?? '' } })));
}
