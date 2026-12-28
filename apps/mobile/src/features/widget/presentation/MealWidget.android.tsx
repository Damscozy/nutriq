import { Box, Column, Image, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import { widgetArt } from '../di';
import { EMPTY_ENTRY, type WidgetEntry } from '../domain/usecases/entries';
import { EVERYDAY_LOOK, type WidgetLook } from './look';

type Props = WidgetLook & { entries: WidgetEntry[]; art: Record<string, string> };

/** Android has no widget timeline, so the widget gets every entry and picks the current one each time it is drawn. */
const MealWidget = (props: Props, environment: WidgetEnvironment) => {
  'widget';
  // The widget runs on its own, so it cannot read the theme. These are its ink and surface tokens.
  const dark = environment.colorScheme === 'dark';
  const ink = dark ? props.inkDark : props.ink;
  const now = Date.now();
  const e = props.entries.filter((x) => x.at <= now).pop() ?? props.entries[0]!;
  const rodoUri = props.art[props.rodo];
  const mealUri = props.art[e.mealArt];
  return (
    <Box modifiers={[fillMaxSize(), background(dark ? props.colorDark : props.color), cornerRadius(24), paddingAll(12), openURL(e.url)]}>
      <Box contentAlignment="topEnd" modifiers={[fillMaxWidth()]}>
        <Column modifiers={[fillMaxWidth(), padding(4, 0, 72, 0)]}>
          <Text color={ink} maxLines={1} style={{ fontSize: 13, fontWeight: '500' }}>
            {e.caloriesLabel}
          </Text>
          <Text color={ink} maxLines={1} style={{ fontSize: 28, fontWeight: 'bold' }}>
            {e.calories}
          </Text>
          {e.eaten !== undefined ? <LinearProgressIndicator progress={e.eaten} color={ink} trackColor={ink + '33'} modifiers={[fillMaxWidth(), height(5)]} /> : null}
        </Column>
        {rodoUri ? <Image source={{ uri: rodoUri }} modifiers={[size(66, 66)]} /> : null}
      </Box>
      <Box contentAlignment="bottomCenter" modifiers={[fillMaxSize()]}>
        <Row verticalAlignment="center" modifiers={[fillMaxWidth(), background(dark ? '#2B1B34' : '#FFFFFF'), cornerRadius(14), padding(10, 6, 10, 6)]}>
          {mealUri ? <Image source={{ uri: mealUri }} modifiers={[size(36, 36)]} /> : null}
          <Spacer modifiers={[width(8)]} />
          <Column>
            <Text color={dark ? '#C3B3CD' : '#5D4B68'} maxLines={1} style={{ fontSize: 12, fontWeight: '500' }}>
              {e.mealWhen}
            </Text>
            <Text color={dark ? '#F8F3FB' : '#2A1533'} maxLines={2} style={{ fontSize: 15, fontWeight: 'bold' }}>
              {e.mealName}
            </Text>
          </Column>
        </Row>
      </Box>
    </Box>
  );
};

const widget = createWidget<Props>('MealWidget', MealWidget, { entries: [EMPTY_ENTRY], ...EVERYDAY_LOOK, art: {} });

export async function updateMealWidget(entries: WidgetEntry[], look: WidgetLook): Promise<void> {
  const art = await widgetArt();
  widget.updateSnapshot({ entries, ...look, art });
}
