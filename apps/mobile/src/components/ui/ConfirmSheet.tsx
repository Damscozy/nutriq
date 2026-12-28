import { useState } from 'react';
import { create } from 'zustand';

import { FormError } from '@/components/forms/FormError';
import { errorMessage } from '@/core/domain/errors';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Mascot } from './Mascot';
import { Text } from './Text';

interface Question {
  title: string;
  message?: string;
  /** The button that does it, such as "Sign out". */
  action: string;
  cancel?: string;
  danger?: boolean;
  /** While a returned promise runs the button shows progress. If it fails, the sheet stays open and says why. */
  onConfirm: () => void | Promise<unknown>;
}

const useQuestion = create<{ question: Question | null; open: boolean }>(() => ({ question: null, open: false }));

/** Asks in a bottom sheet before something happens. Works from any screen or service. */
export const confirm = (question: Question) => useQuestion.setState({ question, open: true });

/** Draws the sheet for `confirm`. Mounted once, in the root layout. */
export function ConfirmSheet() {
  const { question, open } = useQuestion();
  if (!question) return null;
  const close = () => useQuestion.setState((s) => (s.question === question ? { open: false } : s));
  return (
    <BottomSheet visible={open} onClose={close} title={question.title} stands={<Mascot size={104} mood={question.danger ? 'calm' : 'happy'} />}>
      <Body question={question} close={close} />
    </BottomSheet>
  );
}

function Body({ question: q, close }: { question: Question; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setError(null);
    setBusy(true);
    try {
      await q.onConfirm();
      close();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <>
      {q.message ? <Text tone="secondary">{q.message}</Text> : null}
      <FormError message={error} />
      <Button title={q.action} variant={q.danger ? 'danger' : 'primary'} loading={busy} onPress={() => void run()} />
      <Button title={q.cancel ?? 'Cancel'} variant="ghost" onPress={close} />
    </>
  );
}
