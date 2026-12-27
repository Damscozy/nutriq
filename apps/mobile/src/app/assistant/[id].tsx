import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorState, OfflineBanner, Text } from '@/components/ui';
import { useChat, type PendingTurn } from '@/features/assistant/hooks';
import { useIsOnline } from '@/stores/network-store';
import { MIN_TOUCH, useTheme } from '@/theme';
import { contentFrame } from '@/utils/responsive';
import type { ChatMessage } from '@/types/api';
import { openPaywall } from '@/features/subscriptions/components/UpgradePrompt';

type Row =
  | { kind: 'message'; key: string; message: ChatMessage }
  | { kind: 'pending-user'; key: string; turn: PendingTurn }
  | { kind: 'pending-assistant'; key: string; turn: PendingTurn };

function Bubble({ role, children, error }: { role: 'user' | 'assistant'; children: React.ReactNode; error?: boolean }) {
  const { colors, radii, spacing } = useTheme();
  const mine = role === 'user';
  return (
    <View
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '88%',
        backgroundColor: error ? colors.errorSurface : mine ? colors.primary : colors.surface,
        borderColor: colors.border,
        borderWidth: mine ? 0 : 1,
        borderRadius: radii.lg,
        padding: spacing.md,
        gap: spacing.xs,
      }}>
      {children}
    </View>
  );
}

function PlanLink({ planId }: { planId: string }) {
  return <Button title="Review the draft plan" size="sm" variant="secondary" fullWidth={false} onPress={() => router.push(`/plan/${planId}`)} />;
}

export default function Chat() {
  const { id, prompt } = useLocalSearchParams<{ id: string; prompt?: string }>();
  const headerHeight = useHeaderHeight();
  const { colors, radii, spacing } = useTheme();
  const { messages, turn, send, retry } = useChat(id);
  const online = useIsOnline();
  const [draft, setDraft] = useState('');
  const list = useRef<ComponentRef<typeof FlatList<Row>>>(null);
  const sentPrompt = useRef(false);

  useEffect(() => {
    if (prompt && !sentPrompt.current && messages.isSuccess && messages.data.length === 0) {
      sentPrompt.current = true;
      void send(prompt);
    }
  }, [prompt, messages.isSuccess, messages.data, send]);

  const rows: Row[] = (messages.data ?? []).map((m) => ({ kind: 'message', key: m.id, message: m }));
  if (turn) {
    rows.push({ kind: 'pending-user', key: `u-${turn.clientId}`, turn });
    rows.push({ kind: 'pending-assistant', key: `a-${turn.clientId}`, turn });
  }

  const busy = !!turn?.sending;
  const canSend = online && !busy && draft.trim().length > 0 && draft.length <= 2000;
  const submit = () => {
    if (!canSend) return;
    const text = draft;
    setDraft('');
    void send(text);
  };

  const render = ({ item }: { item: Row }) => {
    if (item.kind === 'message') {
      const m = item.message;
      return (
        <Bubble role={m.role} error={m.status === 'error'}>
          <Text style={{ color: m.role === 'user' ? colors.onPrimary : colors.text }}>{m.content}</Text>
          {m.attachments?.meal_plan_id ? <PlanLink planId={m.attachments.meal_plan_id} /> : null}
        </Bubble>
      );
    }
    if (item.kind === 'pending-user') {
      return (
        <Bubble role="user">
          <Text style={{ color: colors.onPrimary }}>{item.turn.content}</Text>
        </Bubble>
      );
    }
    const t = item.turn;
    return (
      <Bubble role="assistant" error={!!t.error}>
        {t.streamed ? <Text>{t.streamed}</Text> : null}
        {t.sending ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text variant="caption" tone="secondary">
              {t.tool ?? 'Thinking…'}
            </Text>
          </View>
        ) : null}
        {t.proposalPlanId ? <PlanLink planId={t.proposalPlanId} /> : null}
        {t.error ? (
          <>
            <Text tone="error">{t.error}</Text>
            {t.errorCode === 'AI_LIMIT_REACHED' ? (
              <Button title="See plans" size="sm" fullWidth={false} onPress={() => openPaywall('ai_limit')} />
            ) : (
              <Button title="Retry" size="sm" fullWidth={false} disabled={!online} onPress={retry} />
            )}
          </>
        ) : null}
      </Bubble>
    );
  };

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: true, title: 'Assistant' }} />
      <OfflineBanner />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
        {messages.isError && !messages.data ? (
          <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
        ) : (
          <FlatList
            ref={list}
            data={rows}
            keyExtractor={(r) => r.key}
            renderItem={render}
            contentContainerStyle={[contentFrame, { padding: spacing.lg, gap: spacing.md, flexGrow: 1 }]}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={
              messages.isPending ? (
                <ActivityIndicator />
              ) : (
                <Text tone="secondary" align="center">
                  Ask anything about your meals, portions or plan.
                </Text>
              )
            }
          />
        )}
        <View style={{ flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={online ? 'Message your assistant' : 'You’re offline'}
            placeholderTextColor={colors.textSecondary}
            editable={online}
            multiline
            maxLength={2000}
            accessibilityLabel="Message"
            style={{ flex: 1, minHeight: MIN_TOUCH, maxHeight: 140, color: colors.text, backgroundColor: colors.surfaceMuted, borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={submit}
            style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: canSend ? colors.primary : colors.track }}>
            <Text style={{ color: colors.onPrimary }}>↑</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
